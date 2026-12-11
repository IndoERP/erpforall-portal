"""Same-origin careers WSGI service. Run one instance per database and hiring company."""

import base64
import binascii
import json
import os
import re
import stat
import unicodedata
import uuid
from http import HTTPStatus
from pathlib import Path
from urllib.parse import urlsplit

from delivery import ReceiptConflict, Throttled, deliver_prepared, send

CONTACT = {"name": 256, "email": 320, "phone": 64}
MAX_CV = 1024 * 1024

JOBS = "/portal/api/v1/careers/jobs"
SOURCE = "Portal karier /portal/karier/"
MAX_BODY = 4 * ((MAX_CV + 2) // 3) + 16384
CV_LIMIT = 4 * ((MAX_CV + 2) // 3)
COLUMNS = "id,title,company,department,openings"
ERRORS = {
    400: "invalid_form",
    403: "forbidden",
    404: "job_not_found",
    405: "method_not_allowed",
    409: "submission_conflict",
    413: "payload_too_large",
    415: "expected_json",
    429: "too_many_requests",
    503: "temporarily_unavailable",
}


class Rejected(Exception):
    def __init__(self, status):
        self.status = status


def object_fields(pairs):
    value = {}
    for name, field in pairs:
        if name in value:
            raise ValueError("duplicate field")
        value[name] = field
    return value


def parse_config(path):
    config_path = Path(path)
    if config_path.stat().st_mode & 0o022:
        raise ValueError("CAREERS_CONFIG must not be group or world writable")
    cfg = json.loads(config_path.read_text(), object_pairs_hook=object_fields)
    keys = {
        "origin",
        "erp_endpoint",
        "company_id",
        "database",
        "reader",
        "key_file",
        "state",
    }
    if not isinstance(cfg, dict) or set(cfg) != keys:
        raise ValueError("Missing or unexpected careers configuration")
    if not all(isinstance(cfg[key], str) for key in keys - {"company_id"}):
        raise ValueError("Invalid careers configuration")
    for key in ("origin", "erp_endpoint"):
        raw = cfg[key]
        url = urlsplit(raw)
        local = key == "erp_endpoint" and url.hostname == "127.0.0.1" and url.port
        if (
            not (url.scheme == "https" or (local and url.scheme == "http"))
            or not url.hostname
        ):
            raise ValueError("Invalid configured origin or ERP endpoint")
        if (
            url.username is not None
            or url.password is not None
            or raw != f"{url.scheme}://{url.netloc}"
            or not raw.isascii()
        ):
            raise ValueError("Expected a fixed origin without a path or credentials")
    if not all(
        re.fullmatch(r"[a-z][a-z0-9_]{0,62}", cfg[key])
        for key in ("database", "reader")
    ):
        raise ValueError("Invalid database or reader")
    if type(cfg["company_id"]) is not int or not 0 < cfg["company_id"] < 2**63:
        raise ValueError("Invalid hiring company")
    if not all(Path(cfg[key]).is_absolute() for key in ("key_file", "state")):
        raise ValueError("Expected absolute private paths")
    return cfg


def published(cfg, job_id=None):
    import psycopg
    from psycopg.rows import dict_row

    # The service binds a dedicated local reader to one database; its view enforces the hiring company.
    with psycopg.connect(
        host=os.environ.get("PGHOST", "/var/run/postgresql"),
        port=os.environ.get("PGPORT", "5432"),
        dbname=cfg["database"],
        user=cfg["reader"],
        connect_timeout=3,
        options="-c default_transaction_read_only=on -c statement_timeout=2500",
        row_factory=dict_row,
        autocommit=True,
    ) as db:
        query = f"SELECT {COLUMNS} FROM portal_careers.published_jobs WHERE company_id=%s"
        if job_id is not None:
            return db.execute(
                query + " AND id=%s", (cfg["company_id"], job_id)
            ).fetchone()
        return db.execute(query + " ORDER BY title,id", (cfg["company_id"],)).fetchall()


def has_key_file(cfg):
    path = cfg["key_file"]
    try:
        meta = os.stat(path)
    except OSError:
        return False
    return (
        stat.S_ISREG(meta.st_mode)
        and not meta.st_mode & 0o077
        and meta.st_size > 0
        and os.access(path, os.R_OK)
    )


def clean_text(value, limit):
    if (
        not isinstance(value, str)
        or len(value) > limit
        or any(unicodedata.category(c) in ("Cc", "Cs") for c in value)
    ):
        raise Rejected(400)
    return value.strip()


def candidate(body):
    if (
        not isinstance(body, dict)
        or not {"name", "email"} <= body.keys()
        or body.keys() - CONTACT.keys() - {"cv"}
    ):
        raise Rejected(400)
    vals = {k: clean_text(body[k], n) for k, n in CONTACT.items() if k in body}
    if not vals["name"] or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", vals["email"]):
        raise Rejected(400)
    if "cv" in body:
        cv = body["cv"]
        if not isinstance(cv, dict) or set(cv) != {"filename", "content"}:
            raise Rejected(400)
        filename = clean_text(cv["filename"], 255)
        encoded = cv["content"]
        if (
            not filename.lower().endswith(".pdf")
            or "/" in filename
            or "\\" in filename
            or not isinstance(encoded, str)
        ):
            raise Rejected(400)
        if len(encoded) > CV_LIMIT:
            raise Rejected(413)
        try:
            raw = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            raise Rejected(400) from None
        if len(raw) > MAX_CV:
            raise Rejected(413)
        if not raw.startswith(b"%PDF-") or not raw.rstrip().endswith(b"%%EOF"):
            raise Rejected(400)
        vals["cv"] = base64.b64encode(raw).decode("ascii")
    return vals


def parse_body(env):
    if (
        env.get("CONTENT_TYPE", "").split(";", 1)[0].strip().lower()
        != "application/json"
    ):
        raise Rejected(415)
    length = env.get("CONTENT_LENGTH", "")
    if not re.fullmatch(r"[0-9]{1,10}", length):
        raise Rejected(400)
    size = int(length)
    if size > MAX_BODY:
        raise Rejected(413)
    data = env["wsgi.input"].read(size)
    if len(data) != size:
        raise Rejected(400)
    try:
        return json.loads(data.decode("utf-8"), object_pairs_hook=object_fields)
    except (ValueError, RecursionError):
        raise Rejected(400) from None


def submit(cfg, job, key, body, lookup, transport):
    try:
        submission = uuid.UUID(key)
        if submission.version != 4 or str(submission) != key:
            raise ValueError
    except (ValueError, TypeError, AttributeError):
        raise Rejected(400) from None
    vals = {
        **candidate(body),
        "company_id": cfg["company_id"],
        "job_id": job,
        "source": SOURCE,
    }
    receipt = str(
        uuid.uuid5(
            uuid.NAMESPACE_URL,
            f"{cfg['origin']}/{cfg['database']}/careers/{submission}",
        )
    )

    def check_new():
        if lookup(cfg, job) is None:
            raise Rejected(404)

    # Confirm a replay even after unpublishing. For a new submission only the public view
    # admits the position, and the native create operation locks and rechecks the job.
    return deliver_prepared(
        cfg["database"],
        "hr.applicant",
        receipt,
        {"vals_list": [vals]},
        state=cfg["state"],
        endpoint=cfg["erp_endpoint"],
        origin=cfg["origin"],
        key_file=cfg["key_file"],
        transport=transport,
        check_new=check_new,
    )


def application(cfg, *, lookup=published, transport=send):
    host = urlsplit(cfg["origin"]).netloc
    detail_path = re.compile(re.escape(JOBS) + r"/([1-9][0-9]{0,18})(/applications)?")

    def serve(env):
        if env.get("HTTP_HOST") != host:
            raise Rejected(403)
        path, method = env.get("PATH_INFO", ""), env.get("REQUEST_METHOD", "")
        if env.get("QUERY_STRING"):
            raise Rejected(400)
        if path == JOBS:
            if method != "GET":
                raise Rejected(405)
            return {"jobs": lookup(cfg)}
        match = detail_path.fullmatch(path)
        if not match or int(match[1]) >= 2**63:
            raise Rejected(404)
        job = int(match[1])
        if match[2]:
            if method != "POST":
                raise Rejected(405)
            if env.get("HTTP_ORIGIN") != cfg["origin"]:
                raise Rejected(403)
            if not has_key_file(cfg):
                raise Rejected(503)
            return submit(
                cfg,
                job,
                env.get("HTTP_IDEMPOTENCY_KEY", ""),
                parse_body(env),
                lookup,
                transport,
            )
        if method != "GET":
            raise Rejected(405)
        row = lookup(cfg, job)
        if row is None:
            raise Rejected(404)
        # The native position has no fields for HR-approved public copy.
        return {**row, "description": "", "requirements": ""}

    def respond(env, start_response):
        status = 200
        try:
            reply = serve(env)
        except Rejected as exc:
            status = exc.status
        except ReceiptConflict:
            status = 409
        except Throttled:
            status = 429
        except Exception:
            # Refused, DB and transport errors can include private connection or form data.
            # Never relay them to the browser or to the WSGI exception logger.
            status = 503
        if status != 200:
            reply = {"error": ERRORS[status]}
        data = json.dumps(reply, ensure_ascii=False, separators=(",", ":")).encode()
        headers = [
            ("Content-Type", "application/json; charset=utf-8"),
            ("Content-Length", str(len(data))),
            ("Cache-Control", "no-store"),
            ("X-Content-Type-Options", "nosniff"),
        ]
        if status in (429, 503):
            headers.append(("Retry-After", "60"))
        if status == 200 and env.get("REQUEST_METHOD") == "GET":
            headers.append(
                (
                    "X-Careers-Applications",
                    "configured" if has_key_file(cfg) else "unavailable",
                )
            )
        start_response(f"{status} {HTTPStatus(status).phrase}", headers)
        return [data]

    return respond


def create_app():
    return application(parse_config(os.environ["CAREERS_CONFIG"]))
