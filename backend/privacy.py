"""Private requests are identified by a visitor-held secret. Operators reply via the CLI."""
import argparse
from hashlib import sha256
import os
from uuid import UUID, uuid4

import psycopg
from flask import abort, request


def digest(reference):
    return sha256(UUID(reference).bytes).hexdigest()


def register_requests(app, limiter, connect):
    @app.post("/api/privacy/requests")
    @limiter.limit("3 per hour")
    def create_request():
        body = request.get_json()
        if not isinstance(body, dict) or set(body) != {"topic", "message"}:
            abort(400, "Invalid request.")
        topic, message = body["topic"], body["message"]
        if topic not in ("access", "correction", "deletion", "objection", "other"):
            abort(400, "Select a request topic.")
        if not isinstance(message, str) or not 1 <= len(message.strip()) <= 1000:
            abort(400, "Provide a message of up to 1000 characters.")
        reference = str(uuid4())
        with connect() as conn:
            conn.execute("INSERT INTO privacy_requests (reference_hash,topic,message) VALUES (%s,%s,%s)",
                         (digest(reference), topic, message.strip()))
        return {"reference":reference}, 201, {"Cache-Control":"no-store"}

    @app.get("/api/privacy/requests/reply")
    @limiter.limit("10 per minute")
    def read_reply():
        auth = request.authorization
        try:
            key = digest(auth.token) if auth and auth.type == "bearer" and auth.token else None
        except ValueError:
            key = None
        if not key:
            abort(401, "Provide the private request reference.")
        with connect() as conn:
            row = conn.execute("SELECT reply FROM privacy_requests WHERE reference_hash=%s", (key,)).fetchone()
        if not row:
            abort(404, "Request not found.")
        return {"reply":row["reply"]}, 200, {"Cache-Control":"no-store"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Private demo rights-request queue")
    parser.add_argument("--reply-to", metavar="REFERENCE_HASH")
    args = parser.parse_args()
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        if args.reply_to:
            reply = input("Reply: ").strip()
            if not reply or len(reply) > 2000:
                parser.error("Reply must contain 1–2000 characters.")
            result = conn.execute("UPDATE privacy_requests SET reply=%s WHERE reference_hash=%s", (reply,args.reply_to))
            if not result.rowcount:
                parser.error("Unknown request.")
        else:
            for row in conn.execute("SELECT reference_hash,topic,message FROM privacy_requests WHERE reply IS NULL ORDER BY created_at"):
                print(row[0], row[1], ascii(row[2]))
