"""Deliver applications to the fixed ERP endpoint and keep retry receipts."""

import hmac
import json
from pathlib import Path
import re
import secrets
import sqlite3
import time
from urllib import error, request
from urllib.parse import urlsplit


class Refused(ValueError):
    """Only non-sensitive operator diagnostics belong in these messages."""


class ReceiptConflict(Refused):
    """The same key identifies a different submission."""


class Throttled(Refused):
    """The ERP intake rate limit was reached."""


def require(ok, message):
    if not ok:
        raise Refused(message)


def canon(value):
    return json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode()


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def send(endpoint, database, origin, secret, model, key, payload):
    dest = urlsplit(endpoint)
    require(
        (
            dest.scheme == "https"
            or (
                dest.scheme == "http"
                and dest.hostname == "127.0.0.1"
                and dest.port
            )
        )
        and dest.hostname
        and not dest.username
        and not dest.password
        and dest.path in ("", "/")
        and not dest.query
        and not dest.fragment,
        "Alamat ERP tidak sah.",
    )
    headers = {
        "Authorization": "Bearer " + secret,
        "Content-Type": "application/json",
        "X-ERP-Database": database,
        "Idempotency-Key": key,
        "X-ERP-Intake-Origin": origin,
    }
    req = request.Request(
        endpoint.rstrip("/") + "/erp/json/2/" + model + "/create",
        canon(payload),
        headers,
        method="POST",
    )
    try:
        handlers = [request.ProxyHandler({}), NoRedirect]
        with request.build_opener(*handlers).open(req, timeout=25) as response:
            require(response.status == 200, "Respons ERP belum terkonfirmasi.")
            result = json.loads(response.read(4096))
            require(
                isinstance(result, list)
                and len(result) == 1
                and type(result[0]) is int
                and result[0] > 0,
                "Respons create ERP belum terkonfirmasi.",
            )
            return result[0]
    except error.HTTPError as exc:
        if exc.code == 429:
            raise Throttled("Batas pengiriman tercapai.") from None
    except (error.URLError, TimeoutError, OSError, ValueError):
        pass
    raise Refused("Pengiriman ke ERP belum terkonfirmasi. Gunakan referensi yang sama.")


def deliver_prepared(
    database,
    model,
    receipt,
    payload,
    *,
    state,
    endpoint,
    origin,
    key_file,
    transport,
    check_new=None,
):
    """Bind a submission to its first payload, credential and target before dispatch."""
    key_file = Path(key_file)
    require(not key_file.stat().st_mode & 0o077, "Mode file kunci terlalu terbuka.")
    secret = key_file.read_text().strip()
    require(bool(secret) and not re.search(r"\s", secret), "Kunci tidak sah.")
    state = Path(state)
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    require(not state.stat().st_mode & 0o077, "Direktori kuitansi harus privat.")
    with sqlite3.connect(state / "receipts.sqlite") as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS signer (id INTEGER PRIMARY KEY CHECK(id=1), key BLOB NOT NULL)"
        )
        db.execute(
            "INSERT OR IGNORE INTO signer VALUES(1,?)", (secrets.token_bytes(32),)
        )
        signing_key = db.execute("SELECT key FROM signer WHERE id=1").fetchone()[0]
        payload_hash = hmac.digest(
            signing_key, canon([endpoint, origin, model, payload]), "sha256"
        )
        credential = hmac.digest(signing_key, secret.encode(), "sha256")
        db.execute("""CREATE TABLE IF NOT EXISTS delivery(id TEXT PRIMARY KEY,payload BLOB NOT NULL,
                   credential BLOB NOT NULL,first_seen INTEGER NOT NULL,accepted INTEGER NOT NULL DEFAULT 0)""")
        now = int(time.time())
        created = db.execute(
            "INSERT OR IGNORE INTO delivery VALUES(?,?,?,?,0)",
            (receipt, payload_hash, credential, now),
        )
        previous, first_key, started, accepted = db.execute(
            "SELECT payload,credential,first_seen,accepted FROM delivery WHERE id=?",
            (receipt,),
        ).fetchone()
        if not hmac.compare_digest(previous, payload_hash):
            raise ReceiptConflict("Referensi pernah dipakai untuk isian berbeda.")
        if accepted:
            return {"accepted": True}
        if created.rowcount and check_new is not None:
            check_new()
        # RPC deduplicates for at least one hour; unknown older writes need reconciliation.
        require(
            hmac.compare_digest(first_key, credential) and 0 <= now - started < 3000,
            "Pengiriman terdahulu perlu direkonsiliasi dengan ERP.",
        )
    transport(endpoint, database, origin, secret, model, receipt, payload)
    with sqlite3.connect(state / "receipts.sqlite") as db:
        db.execute(
            "UPDATE delivery SET accepted=1 WHERE id=? AND payload=?",
            (receipt, payload_hash),
        )
    return {"accepted": True}
