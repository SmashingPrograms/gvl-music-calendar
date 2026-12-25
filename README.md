# Greenville Music Calendar

A responsive React show calendar served by Flask. SQLite stores shows, users and saved calendars. FTS5 searches titles, artists, venues, addresses, cities, organizers, descriptions and genres. The application runs independently of the old code and credentials in `legacy/`.

## Start locally

Use Python 3.12–3.14 with SQLite 3.38+ and FTS5, and Node 22.12+.

```sh
python3.14 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
npm run build
.venv/bin/python app.py
```

Open http://127.0.0.1:5050 and choose **Sign in**. On an empty installation, create the first administrator from localhost before exposing the site to others. For development, keep Flask running and use `npm run dev` in a second terminal for hot reload. Rebuild after frontend changes to update the Flask-served version.

- The first initialization imports files from the local, Git-ignored `sample_ics/` directory if present. Set `SEED_SAMPLES=0` on first run to start empty. The sample dates are December 26, 28 and 29, 2026. Choose **All dates** to see them after December.
- The database and session signing key live under `instance/`. Set `CALENDAR_DIR` to choose another folder. Back up the folder with the server stopped. Keep it private.
- Public visitors can browse, search, filter and view a permanent link to each show. The calendar highlights start dates. Search defaults to all dates until you choose a period. Times are Eastern. The calendar treats floating times as local.
- Sign in to heart shows and build **My Calendar**. Sharing is opt-in. Anyone with the link can see your display name and saved events. Signed-in users can follow shared calendars. Stopping sharing invalidates the link and removes followers.
- The administrator can select their username to grant or revoke contributor access. Contributors can import and edit all shows. Only the administrator can delete shows.

## Import and update

Select **Import ICS** and drop or select multiple files, then choose **Import files**. Valid shows are published immediately. Each file succeeds or fails independently. Limits are 50 files, 2 MB per file, 16 MB per request and 500 events per file. Supply individual occurrences for recurring events. Recurrence rules are rejected with an explanation.

The importer uses UID and optional recurrence ID for identity, compares sequence and revision timestamps, and skips unchanged or older exports. A revised export keeps local edits to fields unchanged by the source. There is no live synchronization. Reimport a newer export or edit the show to communicate changes.

Open a show and choose **Edit show** to review the venue and city inferred from LOCATION, and to set the band, genre, age restriction, ticket and poster links, price, description, times or status. An empty price means unknown. Enter 0 for free. A ticket link enables the purchase button for active shows. Only ICS files can create new shows.

## Optional Google sign-in

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server environment for an OpenID Connect web client. Register the exact callback URL, e.g. `http://127.0.0.1:5050/auth/callback`. This uses identity scopes only. Local usernames and Google identities are separate accounts.

## Containers and hosting

```sh
docker compose build
docker compose run --rm calendar flask --app app init-admin owner
docker compose up
```

The CLI prompts for a password on a fresh installation. The compose service uses Waitress, a persistent data volume, a read-only sample directory and a loopback port. Stop the native server first. Before hosting publicly, initialize the administrator, configure HTTPS with an appropriate trusted proxy and request limits, set `HTTPS_ONLY=1`, and restrict authentication attempts at the proxy. The local Flask server is for development.

## Verification

```sh
.venv/bin/python -m unittest discover -s tests
npm run build
npm test
```

Browser tests use Brave on macOS when available. Otherwise install Chromium with `npx playwright install chromium`. The test server uses an isolated database on port 5098.
