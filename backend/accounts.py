"""Email and Google identities with revocable PostgreSQL sessions."""
import hashlib
import os
import re
import secrets
from uuid import uuid4

from flask import abort, jsonify, request
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request
from google.oauth2.id_token import verify_oauth2_token
from werkzeug.security import check_password_hash, generate_password_hash

SESSION = "folio_session"
NONCE = "folio_google_nonce"
SESSION_SECONDS = 7 * 86400
DUMMY_HASH = generate_password_hash(secrets.token_urlsafe(32))


def digest(value):
    return hashlib.sha256(value.encode()).digest()


def current_profile(conn):
    token = request.cookies.get(SESSION)
    if token:
        return conn.execute("""
            SELECT p.id, p.email FROM profiles p JOIN account_sessions s ON s.profile_id=p.id
            WHERE s.token_hash=%s AND s.expires_at > now()
        """, (digest(token),)).fetchone()
    return None


def cookie(response, name, value, age):
    response.set_cookie(name, value, max_age=age, httponly=True, samesite="Lax",
                        secure=request.is_secure or os.getenv("FOLIO_RENDER_EDGE") == "1", path="/")


def signed_in(conn, profile):
    previous = request.cookies.get(SESSION)
    if previous:
        conn.execute("DELETE FROM account_sessions WHERE token_hash=%s", (digest(previous),))
    token = secrets.token_urlsafe(32)
    conn.execute("""INSERT INTO account_sessions VALUES (%s,%s,now()+interval '7 days')""",
                 (digest(token), profile["id"]))
    response = jsonify(email=profile["email"])
    cookie(response, SESSION, token, SESSION_SECONDS)
    cookie(response, NONCE, "", 0)
    return response


def email_address(value):
    if not isinstance(value, str):
        abort(400)
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^@\s\x00-\x1f]+@[^@\s\x00-\x1f]+\.[^@\s\x00-\x1f]+", email):
        abort(400)
    return email


def register_accounts(app, limiter, connect):
    @app.after_request
    def private_account_response(response):
        if request.path.startswith("/api/account"):
            response.cache_control.no_store = True
        return response

    @app.get("/api/account")
    def account():
        with connect() as conn:
            profile = current_profile(conn)
        client_id = os.getenv("GOOGLE_CLIENT_ID")
        nonce = None
        if client_id and not profile:
            nonce = request.cookies.get(NONCE) or secrets.token_urlsafe(32)
        response = jsonify(email=profile["email"] if profile else None, googleClientId=client_id, nonce=nonce)
        if nonce:
            cookie(response, NONCE, nonce, 600)
        return response

    @app.post("/api/account/<action>")
    @limiter.limit("10 per minute")
    def authenticate(action):
        # Only same-origin JS can send JSON; the API does not grant cross-origin access.
        body = request.get_json()
        if not isinstance(body, dict):
            abort(400)
        if action in ("signup", "login"):
            email = email_address(body.get("email"))
            password = body.get("password")
            if not isinstance(password, str) or not 1 <= len(password) <= 256:
                abort(400)
            with connect() as conn:
                if action == "signup":
                    if len(password) < 12:
                        abort(400)
                    profile = conn.execute("""
                        INSERT INTO profiles(id,email,password_hash) VALUES (%s,%s,%s)
                        ON CONFLICT DO NOTHING RETURNING id,email
                    """, (uuid4(), email, generate_password_hash(password))).fetchone()
                    if not profile:
                        abort(409)
                else:
                    profile = conn.execute("SELECT id,email,password_hash FROM profiles WHERE email=%s",
                                           (email,)).fetchone()
                    password_hash = (profile or {}).get("password_hash") or DUMMY_HASH
                    if not check_password_hash(password_hash, password) or not profile or not profile["password_hash"]:
                        abort(401)
                return signed_in(conn, profile)
        if action == "google":
            client_id = os.getenv("GOOGLE_CLIENT_ID")
            if not client_id:
                abort(503)
            credential = body.get("credential")
            nonce = request.cookies.get(NONCE)
            if not nonce or not isinstance(credential, str):
                abort(401)
            try:
                claims = verify_oauth2_token(credential, Request(), client_id)
            except TransportError:
                abort(503)
            except (ValueError, GoogleAuthError):
                abort(401)
            if (claims.get("nonce") != nonce or claims.get("email_verified") is not True
                    or not isinstance(claims.get("sub"), str) or not claims["sub"]):
                abort(401)
            email = email_address(claims.get("email"))
            with connect() as conn:
                conn.execute("""
                    INSERT INTO profiles(id,email,google_subject) VALUES (%s,%s,%s)
                    ON CONFLICT DO NOTHING
                """, (uuid4(), email, claims["sub"]))
                profile = conn.execute("SELECT id,email FROM profiles WHERE google_subject=%s",
                                       (claims["sub"],)).fetchone()
                if not profile:
                    abort(409)
                return signed_in(conn, profile)
        if action in ("logout", "delete"):
            with connect() as conn:
                if action == "delete":
                    profile = current_profile(conn)
                    if not profile:
                        abort(401)
                    conn.execute("DELETE FROM orders WHERE profile_id=%s", (profile["id"],))
                    conn.execute("DELETE FROM profiles WHERE id=%s", (profile["id"],))
                else:
                    conn.execute("DELETE FROM account_sessions WHERE token_hash=%s",
                                 (digest(request.cookies.get(SESSION, "")),))
            response = jsonify(email=None)
            cookie(response, SESSION, "", 0)
            cookie(response, NONCE, "", 0)
            return response
        abort(404)
