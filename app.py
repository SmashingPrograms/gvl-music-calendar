import json
import os
import re
import secrets
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import click
from authlib.integrations.flask_client import OAuth
from flask import (
    Flask,
    abort,
    g,
    redirect,
    request,
    send_from_directory,
    session,
    url_for,
)
from icalendar import Calendar, Event
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

from events import FIELDS, SEARCH, ZONE, parse, validate

ROOT = Path(__file__).resolve().parent


def index(db, key, data):
    db.execute("DELETE FROM search WHERE rowid=?", (key,))
    db.execute(
        "INSERT INTO search(rowid,content) VALUES(?,?)",
        (key, "\n".join(data[k] for k in SEARCH)),
    )


def ingest(db, raw):
    counts = {"added": 0, "updated": 0, "skipped": 0}
    # Parse the whole file before writing. A malformed event rejects only its file.
    entries = list(parse(raw))
    with db:
        db.execute("BEGIN IMMEDIATE")
        for uid, rev, data in entries:
            old = db.execute("SELECT * FROM events WHERE uid=?", (uid,)).fetchone()
            original = json.dumps(data)
            if old:
                prev = json.loads(old["original"])
                version = (old["sequence"], old["stamp"])
                if rev < version or (rev == version and data == prev):
                    counts["skipped"] += 1
                    continue
                # Keep local edits where the incoming source has not changed.
                current = json.loads(old["data"])
                for field in data:
                    if data[field] == prev[field]:
                        data[field] = current[field]
                validate(data)
                key = old["id"]
                db.execute(
                    "UPDATE events SET sequence=?,stamp=?,original=?,data=? WHERE id=?",
                    (*rev, original, json.dumps(data), key),
                )
                counts["updated"] += 1
            else:
                key = db.execute(
                    "INSERT INTO events(uid,sequence,stamp,original,data) VALUES(?,?,?,?,?)",
                    (uid, *rev, original, original),
                ).lastrowid
                counts["added"] += 1
            index(db, key, data)
    return counts


def connect(path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def require(*roles):
    if not g.user:
        abort(401, "Please sign in.")
    if roles and g.user["role"] not in roles:
        abort(403, "Contributor approval required.")


def create_app(directory=None):
    app = Flask(__name__, static_folder="dist/assets", static_url_path="/assets")
    folder = Path(directory or os.getenv("CALENDAR_DIR", ROOT / "instance"))
    folder.mkdir(exist_ok=True, parents=True)
    secret = folder / "secret"
    if not secret.exists():
        secret.write_text(secrets.token_hex(32))
        secret.chmod(0o600)
    app.config.update(
        SECRET_KEY=secret.read_text(),
        MAX_CONTENT_LENGTH=16_000_000,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.getenv("HTTPS_ONLY") == "1",
    )
    path = folder / "calendar.sqlite"
    db = connect(path)
    db.executescript((ROOT / "schema.sql").read_text())
    if not db.execute("PRAGMA user_version").fetchone()[0]:
        if os.getenv("SEED_SAMPLES", "1") == "1":
            for f in sorted((ROOT / "sample_ics").glob("*.ics")):
                ingest(db, f.read_bytes())
        db.execute("PRAGMA user_version=1")
    db.close()
    google = None
    if os.getenv("GOOGLE_CLIENT_ID") and os.getenv("GOOGLE_CLIENT_SECRET"):
        google = OAuth(app).register(
            "google",
            client_id=os.environ["GOOGLE_CLIENT_ID"],
            client_secret=os.environ["GOOGLE_CLIENT_SECRET"],
            server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
            client_kwargs={"scope": "openid email profile"},
        )

    @app.cli.command("init-admin")
    @click.argument("name")
    @click.password_option()
    def init_admin(name, password):
        """Bootstrap an empty installation without a localhost browser."""
        if (
            not re.fullmatch(r"[a-zA-Z0-9_.-]{3,40}", name)
            or not 10 <= len(password) <= 256
        ):
            raise click.ClickException(
                "Use a 3–40 character username and a 10–256 character password."
            )
        db = connect(path)
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                if db.execute("SELECT 1 FROM users LIMIT 1").fetchone():
                    raise click.ClickException("An administrator already exists.")
                db.execute(
                    "INSERT INTO users(email,password,name,role) VALUES(?,?,?,?)",
                    (name, generate_password_hash(password), name, "admin"),
                )
        finally:
            db.close()

    @app.before_request
    def load():
        if (
            request.method not in {"GET", "HEAD"}
            and request.headers.get("X-Calendar") != "1"
        ):
            abort(403)
        g.db = connect(path)
        g.id = session.get("id")
        g.user = g.db.execute(
            "SELECT id,name,role,share FROM users WHERE id=?", (g.id,)
        ).fetchone()

    @app.teardown_request
    def close(error):
        if "db" in g:
            g.db.close()

    @app.errorhandler(HTTPException)
    def error(exc):
        return {"error": exc.description}, exc.code

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.path.startswith("/api"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/admin/google-calendar")
    def google_calendar_preview():
        if not g.user or g.user["role"] != "admin":
            return redirect("/")
        return home()

    @app.get("/")
    @app.get("/shows/<int:key>")
    @app.get("/calendar/<code>")
    @app.get("/venues")
    @app.get("/saved")
    def home(**kwargs):
        return send_from_directory(ROOT / "dist", "index.html")

    def local_setup():
        return (
            request.remote_addr in ("127.0.0.1", "::1")
            and request.host.split(":")[0] in ("localhost", "127.0.0.1")
            and not request.headers.get("X-Forwarded-For")
        )

    def first():
        return not g.db.execute("SELECT 1 FROM users LIMIT 1").fetchone()

    @app.get("/api/me")
    def me():
        return {
            "user": dict(g.user) if g.user else None,
            "setup": first(),
            "google": bool(google),
            "today": datetime.now(ZONE).date().isoformat(),
        }

    def register(login, password, name, sub=None):
        with g.db:
            g.db.execute("BEGIN IMMEDIATE")
            admin = first()
            if admin and not local_setup():
                abort(
                    403,
                    "Create the first administrator on localhost before opening registration.",
                )
            try:
                return g.db.execute(
                    "INSERT INTO users(email,password,name,role,google) VALUES(?,?,?,?,?)",
                    (login, password, name, "admin" if admin else "listener", sub),
                ).lastrowid
            except sqlite3.IntegrityError:
                abort(409, "Username taken.")

    @app.post("/api/auth/<mode>")
    def auth(mode):
        if mode == "logout":
            session.clear()
            return {}
        body = request.json
        if not isinstance(body, dict) or not all(
            isinstance(body.get(k), str) for k in ("name", "password")
        ):
            abort(400, "Enter a username and password.")
        name, pw = body["name"].strip(), body["password"]
        if mode == "register":
            if (
                not re.fullmatch(r"[a-zA-Z0-9_.-]{3,40}", name)
                or not 10 <= len(pw) <= 256
            ):
                abort(
                    400,
                    "Use a 3–40 character username (letters, digits, _ . -) and 10–256 character password.",
                )
            key = register(name, generate_password_hash(pw), name)
        elif mode == "login":
            row = g.db.execute(
                "SELECT * FROM users WHERE email=? AND google IS NULL", (name,)
            ).fetchone()
            if not row or not check_password_hash(row["password"], pw):
                abort(401, "Check your username and password.")
            key = row["id"]
        else:
            abort(404)
        session.clear()
        session["id"] = key
        return {}

    @app.get("/auth/google")
    def signin():
        if not google:
            abort(404)
        return google.authorize_redirect(url_for("callback", _external=True))

    @app.get("/auth/callback")
    def callback():
        if not google:
            abort(404)
        info = google.authorize_access_token()["userinfo"]
        if not info["email_verified"]:
            abort(403)
        row = g.db.execute(
            "SELECT id FROM users WHERE google=?", (info["sub"],)
        ).fetchone()
        session.clear()
        session["id"] = (
            row[0] if row else register(info["email"], None, info["name"], info["sub"])
        )
        return redirect("/")

    @app.get("/api/users")
    def users():
        require("admin")
        return [
            dict(r)
            for r in g.db.execute("SELECT id,name,email,role FROM users ORDER BY id")
        ]

    @app.post("/api/role/<int:key>")
    def role(key):
        require("admin")
        with g.db:
            g.db.execute(
                "UPDATE users SET role=? WHERE id=? AND role!='admin'",
                ("contributor" if request.json["allow"] else "listener", key),
            )
        return {}

    @app.post("/api/import")
    def upload():
        require("admin", "contributor")
        files = request.files.getlist("files")
        if not 1 <= len(files) <= 50:
            abort(400, "Select 1–50 files at a time.")
        results = []
        for file in files:
            try:
                if not file.filename.lower().endswith(".ics"):
                    raise ValueError("Select an .ics file.")
                result = ingest(g.db, file.read())
            except ValueError as exc:
                result = {"error": str(exc)[:160]}
            except Exception:
                app.logger.exception("Import failure")
                result = {"error": "Could not import. Check the ICS format and dates."}
            results.append({"file": file.filename, **result})
        return results

    @app.get("/api/shows/<int:key>.ics")
    def download(key):
        row = g.db.execute("SELECT uid, data FROM events WHERE id=?", (key,)).fetchone()
        if not row:
            abort(404, "Show not found.")
        data = json.loads(row["data"])
        calendar = Calendar()
        calendar.add("prodid", "-//Greenville Music Calendar//EN")
        calendar.add("version", "2.0")
        show = Event()
        show.add("uid", row["uid"])
        show.add("dtstamp", datetime.now(UTC))
        show.add("summary", data["title"])
        for field in ("start", "end"):
            value = datetime.fromisoformat(data[field])
            if field == "end" and value == datetime.fromisoformat(data["start"]):
                continue
            show.add(
                "dt" + field,
                value.date()
                if data["allDay"]
                else value.replace(tzinfo=ZONE).astimezone(UTC),
            )
        location = data["address"] or data["venue"]
        if data["city"] and data["city"] not in location:
            location = ", ".join(filter(None, (location, data["city"])))
        show.add("location", location)
        show.add("description", data["description"])
        show.add("url", data["source"] or url_for("home", key=key, _external=True))
        status = {"Canceled": "CANCELLED", "Postponed": "TENTATIVE"}
        show.add("status", status.get(data["status"], data["status"].upper()))
        if data["status"] == "Postponed":
            show["summary"] = "Postponed: " + data["title"]
        calendar.add_component(show)
        return app.response_class(
            calendar.to_ical(),
            mimetype="text/calendar",
            headers={"Content-Disposition": f'attachment; filename="show-{key}.ics"'},
        )

    @app.route("/api/shows/<int:key>", methods=["GET", "PUT", "DELETE"])
    def event(key):
        row = g.db.execute("SELECT data FROM events WHERE id=?", (key,)).fetchone()
        if not row:
            abort(404, "Show not found.")
        data = json.loads(row[0])
        if request.method == "GET":
            return dict(
                data,
                id=key,
                saved=bool(
                    g.db.execute(
                        "SELECT 1 FROM saved WHERE user=? AND event=?", (g.id, key)
                    ).fetchone()
                ),
            )
        require("admin", "contributor")
        with g.db:
            g.db.execute("BEGIN IMMEDIATE")
            current = g.db.execute(
                "SELECT data FROM events WHERE id=?", (key,)
            ).fetchone()
            if not current:
                abort(404, "Show not found.")
            data = json.loads(current[0])
            if request.method == "DELETE":
                require("admin")
                g.db.execute("DELETE FROM events WHERE id=?", (key,))
                g.db.execute("DELETE FROM search WHERE rowid=?", (key,))
            else:
                try:
                    data.update({k: request.json[k] for k in FIELDS})
                    if isinstance(request.json.get("allDay"), bool):
                        data["allDay"] = request.json["allDay"]
                    validate(data)
                except (ValueError, KeyError, TypeError) as exc:
                    abort(400, str(exc))
                g.db.execute(
                    "UPDATE events SET data=? WHERE id=?", (json.dumps(data), key)
                )
                index(g.db, key, data)
        return {}

    @app.post("/api/save/<int:key>")
    def save(key):
        require()
        with g.db:
            if not g.db.execute("SELECT id FROM events WHERE id=?", (key,)).fetchone():
                abort(404)
            g.db.execute(
                "INSERT OR IGNORE INTO saved VALUES(?,?)"
                if request.json["save"]
                else "DELETE FROM saved WHERE user=? AND event=?",
                (g.id, key),
            )
        return {}

    @app.post("/api/share")
    def share():
        require()
        with g.db:
            code = secrets.token_urlsafe(18) if request.json["share"] else None
            g.db.execute("UPDATE users SET share=? WHERE id=?", (code, g.id))
            if not code:
                g.db.execute("DELETE FROM following WHERE owner=?", (g.id,))
        return {}

    def owner(code):
        row = g.db.execute(
            "SELECT id,name FROM users WHERE share=?", (code,)
        ).fetchone()
        if not row:
            abort(404, "This calendar is private or no longer shared.")
        return row

    @app.route("/api/follow", methods=["POST", "GET"])
    def follow():
        require()
        if request.method == "GET":
            return [
                dict(r)
                for r in g.db.execute(
                    "SELECT share,name FROM users JOIN following ON owner=id WHERE user=?",
                    (g.id,),
                )
            ]
        key = owner(request.json["code"])["id"]
        with g.db:
            g.db.execute(
                "INSERT OR IGNORE INTO following VALUES(?,?)"
                if request.json["follow"]
                else "DELETE FROM following WHERE user=? AND owner=?",
                (g.id, key),
            )
        return {}

    @app.get("/api/shows")
    def listing():
        args = request.args
        where, params = ["1"], []

        def add(expr, value):
            where.append(expr)
            params.append(value)

        name = ""
        if args.get("calendar"):
            user = owner(args["calendar"])
            name = user["name"]
            add("id IN (SELECT event FROM saved WHERE user=?)", user["id"])
        elif args.get("saved"):
            require()
            add("id IN (SELECT event FROM saved WHERE user=?)", g.id)
        words = re.findall(r"\w+", args.get("q", "")[:250])
        if words:
            add(
                "id IN (SELECT rowid FROM search WHERE search MATCH ?)",
                " AND ".join(f'"{word}"*' for word in words),
            )
        for k in ("city", "venue", "artist", "genre", "status"):
            if args.get(k):
                add(f"data->>'$.{k}'=? COLLATE NOCASE", args[k])
        if args.get("free"):
            where.append("data->>'$.price'!='' AND CAST(data->>'$.price' AS REAL)=0")
        base = " FROM events WHERE " + " AND ".join(where)
        days = [
            r[0]
            for r in g.db.execute(
                "SELECT DISTINCT substr(data->>'$.start',1,10)" + base, params
            )
        ]
        if args.get("date"):
            add("substr(data->>'$.start',1,10)=?", args["date"])
        elif args.get("period", "upcoming") != "all":
            op = "<" if args.get("period") == "past" else ">="
            add(
                "data->>'$.end' " + op + " ?",
                datetime.now(ZONE).isoformat(timespec="seconds"),
            )
        base = " FROM events WHERE " + " AND ".join(where)
        sort = args.get("sort")
        order = {
            "latest": "data->>'$.start' DESC,",
            "price": "NULLIF(data->>'$.price','') IS NULL,CAST(data->>'$.price' AS REAL),",
        }
        for k in ("city", "artist", "venue"):
            order[k] = f"NULLIF(data->>'$.{k}','') COLLATE NOCASE ASC NULLS LAST,"
        total = g.db.execute("SELECT COUNT(*)" + base, params).fetchone()[0]
        rows = g.db.execute(
            "SELECT id,data,id IN (SELECT event FROM saved WHERE user=?)"
            + base
            + " ORDER BY "
            + order.get(sort, "")
            + " data->>'$.start',id LIMIT 20 OFFSET ?",
            [g.id, *params, max(0, args.get("offset", 0, type=int))],
        )
        return {
            "events": [
                dict(json.loads(data), id=key, saved=bool(saved))
                for key, data, saved in rows
            ],
            "total": total,
            "days": days,
            "name": name,
        }

    @app.get("/api/options")
    def options():
        values = {}
        for key in ("city", "artist", "genre", "venue"):
            values[key] = [
                r[0]
                for r in g.db.execute(
                    f"SELECT DISTINCT data->>'$.{key}' AS v FROM events WHERE v!='' ORDER BY v COLLATE NOCASE"
                )
            ]
        values["venues"] = [
            dict(row)
            for row in g.db.execute("""
            SELECT data->>'$.venue' AS venue, data->>'$.address' AS address, data->>'$.city' AS city,
                   COUNT(*) AS total, MAX(data->>'$.start') AS latest
            FROM events WHERE venue!='' GROUP BY venue ORDER BY venue COLLATE NOCASE""")
        ]
        return values

    return app


if __name__ == "__main__":
    create_app().run(port=5050)
