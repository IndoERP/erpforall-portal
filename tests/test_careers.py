"""Synthetic careers API with the same durable receipt path as the live WSGI service."""

import base64
import io
import json
from pathlib import Path
import sys
import uuid

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "gateway"))
import careers
from delivery import Refused, Throttled


JOB = {"id": 7, "title": "Analis", "company": "Contoh", "department": "", "openings": 2}
FORM = {"name": "Pelamar Contoh", "email": "contoh@example.invalid"}
ORIGIN = "https://portal.example.invalid"


@pytest.fixture
def backend(tmp_path):
    key = tmp_path / "applicant.key"
    key.write_text("fixture-only")
    key.chmod(0o600)
    cfg = {
        "company_id": 12,
        "origin": ORIGIN,
        "erp_endpoint": "http://127.0.0.1:17000",
        "database": "contoh_qa",
        "key_file": str(key),
        "reader": "contoh_reader",
        "state": str(tmp_path / "state"),
    }
    conf = tmp_path / "config.json"
    conf.write_text(json.dumps(cfg))
    jobs = {7: JOB}
    writes = []

    def lookup(config, job=None):
        assert config["company_id"] == 12
        return jobs.get(job) if job is not None else list(jobs.values())

    def transport(*args):
        writes.append(args)
        return 37

    return (
        cfg,
        jobs,
        writes,
        careers.application(
            careers.parse_config(conf), lookup=lookup, transport=transport
        ),
        lookup,
    )


def call(
    app, path=careers.JOBS, *, method="GET", body=None, raw=None, key=None, **overrides
):
    data = json.dumps(body).encode() if raw is None else raw
    env = {
        "HTTP_HOST": "portal.example.invalid",
        "HTTP_ORIGIN": ORIGIN,
        "PATH_INFO": path,
        "REQUEST_METHOD": method,
        "wsgi.input": io.BytesIO(data),
        "CONTENT_TYPE": "application/json",
        "CONTENT_LENGTH": str(len(data)),
        "HTTP_IDEMPOTENCY_KEY": key or "",
    }
    env.update(overrides)
    response = []
    raw = b"".join(
        app(
            env,
            lambda status, headers: response.append(
                (int(status.split()[0]), dict(headers))
            ),
        )
    )
    code, headers = response[0]
    assert headers["Cache-Control"] == "no-store"
    return code, json.loads(raw)


def apply(app, key, *, job=7, fields=FORM, **headers):
    return call(
        app,
        f"{careers.JOBS}/{job}/applications",
        method="POST",
        key=key,
        body=fields,
        **headers,
    )


def test_reads_only_live_public_projection_even_without_a_key(backend):
    cfg, jobs, writes, app, _ = backend
    Path(cfg["key_file"]).unlink()
    assert call(app) == (200, {"jobs": [JOB]})
    assert call(app, careers.JOBS + "/7") == (
        200,
        {**JOB, "description": "", "requirements": ""},
    )
    jobs.clear()
    assert call(app) == (200, {"jobs": []})
    assert call(app, careers.JOBS + "/7")[0] == 404
    assert writes == []


def test_server_binds_candidate_to_one_job_company_and_private_cv(backend):
    cfg, jobs, writes, app, _ = backend
    key = str(uuid.uuid4())
    encoded = base64.b64encode(b"%PDF-1.4\nfixture\n%%EOF").decode()
    fields = {
        **FORM,
        "phone": "+620000",
        "cv": {"filename": "contoh.pdf", "content": encoded},
    }
    assert apply(app, key, fields=fields) == (200, {"accepted": True})
    endpoint, database, origin, secret, model, receipt, kwargs = writes[0]
    assert (endpoint, database, origin, secret, model) == (
        cfg["erp_endpoint"],
        cfg["database"],
        ORIGIN,
        "fixture-only",
        "hr.applicant",
    )
    assert uuid.UUID(receipt) != uuid.UUID(key)
    assert kwargs == {
        "vals_list": [
            {
                **FORM,
                "phone": "+620000",
                "company_id": 12,
                "job_id": 7,
                "source": "Portal karier /portal/karier/",
                "cv": encoded,
            }
        ]
    }
    jobs.clear()
    assert apply(app, key, fields=fields) == (200, {"accepted": True})
    assert apply(app, key, fields={**fields, "name": "Lain"})[0] == 409
    assert apply(app, key, job=8, fields=fields)[0] == 409
    assert apply(app, str(uuid.uuid4()), fields=fields)[0] == 404
    assert len(writes) == 1
    receipt_data = (Path(cfg["state"]) / "receipts.sqlite").read_bytes()
    assert all(
        value.encode() not in receipt_data
        for value in (
            FORM["email"],
            FORM["name"],
            encoded,
            "contoh.pdf",
            "fixture-only",
        )
    )


@pytest.mark.parametrize(
    "field",
    [
        "company_id",
        "job_id",
        "model",
        "erp_endpoint",
        "host",
        "message",
        "stage",
        "source",
        "cv_attachment_id",
        "context",
    ],
)
def test_browser_cannot_supply_routing_or_unsupported_fields(backend, field):
    _, _, writes, app, _ = backend
    assert apply(app, str(uuid.uuid4()), fields={**FORM, field: "unexpected"})[0] == 400
    assert writes == []


def test_request_envelope_and_cv_limits_precede_any_create(backend):
    _, _, writes, app, _ = backend
    key = str(uuid.uuid4())
    assert apply(app, key, HTTP_HOST="other.invalid")[0] == 403
    assert apply(app, key, HTTP_ORIGIN="https://other.invalid")[0] == 403
    assert apply(app, key, CONTENT_TYPE="text/plain")[0] == 415
    assert apply(app, key, CONTENT_LENGTH=str(careers.MAX_BODY + 1))[0] == 413
    assert apply(app, key, QUERY_STRING="company_id=2")[0] == 400
    assert apply(app, "missing")[0] == 400
    assert apply(app, str(uuid.uuid1()))[0] == 400
    assert (
        call(
            app,
            careers.JOBS + "/7/applications",
            method="POST",
            key=key,
            raw=b'{"name":"a","name":"b","email":"example@example.invalid"}',
        )[0]
        == 400
    )
    assert apply(app, key, fields={**FORM, "name": "A" * 257})[0] == 400
    for cv in [
        {"filename": "../note.pdf", "content": "AA=="},
        {"filename": "file.pdf", "content": "https://example.invalid"},
        {"filename": "file.pdf", "content": "UmFuZG9t"},
    ]:
        assert apply(app, key, fields={**FORM, "cv": cv})[0] == 400
    assert not writes


def test_timeout_and_rate_limit_do_not_ack_or_duplicate_an_uncertain_submission(
    backend,
):
    cfg, _, _, _, lookup = backend
    key = str(uuid.uuid4())
    called = []
    attempted = set()

    def upstream(*args):
        called.append(args[5])
        if len(called) == 1:
            raise Throttled("synthetic")
        attempted.add(args[5])
        if len(called) == 2:
            raise Refused("synthetic lost response before acknowledgement")
        return 37

    app = careers.application(cfg, lookup=lookup, transport=upstream)
    assert apply(app, key)[0] == 429
    assert apply(app, key)[0] == 503
    assert apply(app, key) == (200, {"accepted": True})
    assert apply(app, key) == (200, {"accepted": True})
    assert len(called) == 3 and len(set(called)) == len(attempted) == 1


def test_unknown_delivery_is_not_resent_under_another_credential(backend):
    cfg, _, _, _, lookup = backend
    called = []

    def upstream(*args):
        called.append(1)
        raise TimeoutError

    app = careers.application(cfg, lookup=lookup, transport=upstream)
    key = str(uuid.uuid4())
    assert apply(app, key)[0] == 503
    Path(cfg["key_file"]).write_text("replacement-fixture")
    assert apply(app, key)[0] == 503
    assert len(called) == 1


def test_confirmed_receipt_survives_credential_rotation(backend):
    cfg, _, writes, app, _ = backend
    key = str(uuid.uuid4())
    assert apply(app, key) == (200, {"accepted": True})
    Path(cfg["key_file"]).write_text("replacement-fixture")
    assert apply(app, key) == (200, {"accepted": True})
    assert len(writes) == 1


def test_readiness_header_method_and_private_errors(backend, capsys):
    cfg, _, writes, _, lookup = backend

    def upstream(*args):
        raise RuntimeError("private synthetic details")

    app = careers.application(cfg, lookup=lookup, transport=upstream)
    assert apply(app, str(uuid.uuid4())) == (503, {"error": "temporarily_unavailable"})
    assert call(app, f"{careers.JOBS}/7", method="POST")[0] == 405
    assert call(app, f"{careers.JOBS}/7/applications")[0] == 405
    assert call(app, f"{careers.JOBS}/-7")[0] == 404
    for state in ("configured", "unavailable"):
        env = {
            "HTTP_HOST": "portal.example.invalid",
            "PATH_INFO": careers.JOBS,
            "REQUEST_METHOD": "GET",
        }
        response = []
        assert app(env, lambda status, headers: response.extend(headers))
        assert dict(response)["X-Careers-Applications"] == state
        Path(cfg["key_file"]).unlink(missing_ok=True)
    assert apply(app, str(uuid.uuid4())) == (503, {"error": "temporarily_unavailable"})
    assert not writes and not any(capsys.readouterr())
