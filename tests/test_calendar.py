import os
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock

from app import create_app
from events import parse


def fixture(uid="abc", title="Band – Live", sequence=1, extra=""):
    return f"""BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:{uid}
SEQUENCE:{sequence}
SUMMARY:{title}
DTSTART:20300608T010000Z
DTEND:20300608T030000Z
LOCATION:Stage\\, Greenville\\, SC
{extra}
END:VEVENT
END:VCALENDAR""".encode()


class CalendarTests(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        with mock.patch.dict(os.environ, SEED_SAMPLES="0"):
            self.app = create_app(folder.name)
        self.app.testing = True
        self.client = self.account("admin")

    def account(self, name):
        client = self.app.test_client()
        client.environ_base["HTTP_X_CALENDAR"] = "1"
        response = client.post(
            "/api/auth/register", json={"name": name, "password": "test-password"}
        )
        self.assertEqual(response.status_code, 200)
        return client

    def upload(self, *files):
        return self.client.post(
            "/api/import", data={"files": [(BytesIO(f), "event.ics") for f in files]}
        ).json

    def shows(self, query=""):
        return self.client.get("/api/shows?period=all&" + query).json["events"]

    def test_user_roles(self):
        self.assertEqual(self.app.test_client().post("/api/import").status_code, 403)
        client = self.account("reader")
        self.assertEqual(client.post("/api/import").status_code, 403)
        self.assertEqual(client.get("/api/users").status_code, 403)
        self.client.post("/api/role/2", json={"allow": True})
        self.assertEqual(
            client.post(
                "/api/import", data={"files": (BytesIO(fixture()), "test.ics")}
            ).status_code,
            200,
        )
        self.assertEqual(client.delete("/api/shows/1").status_code, 403)
        self.client.post("/api/role/2", json={"allow": False})
        self.assertEqual(client.put("/api/shows/1", json={}).status_code, 403)

    def test_upload_and_search(self):
        results = self.upload(
            fixture(), b"invalid", fixture(), fixture("two", "Pop", extra="X-PRICE:0")
        )
        self.assertEqual(results[0]["added"], 1)
        self.assertIn("error", results[1])
        self.assertEqual(results[2]["skipped"], 1)
        self.assertEqual(len(self.shows("q=ban&city=greenville")), 1)
        self.assertEqual(len(self.shows("q=%22OR%22")), 0)
        self.assertEqual(self.shows("free=1")[0]["title"], "Pop")
        self.assertEqual(len(self.shows("date=2030-06-07")), 2)
        self.assertEqual(self.shows()[0]["start"], "2030-06-07T21:00:00")

    def test_revisions_edit_and_delete(self):
        self.upload(fixture())
        entry = self.shows()[0]
        entry.update(artist="Ella", status="Postponed", tickets="javascript:alert(1)")
        self.assertEqual(self.client.put("/api/shows/1", json=entry).status_code, 400)
        entry["tickets"] = ""
        self.assertEqual(self.client.put("/api/shows/1", json=entry).status_code, 200)
        self.upload(fixture(sequence=2, extra="STATUS:CANCELLED"), fixture())
        self.assertEqual(self.shows("q=ella")[0]["status"], "Canceled")
        self.client.delete("/api/shows/1")
        self.assertEqual(self.shows(), [])

    def test_pagination(self):
        self.upload(*(fixture(str(i)) for i in range(22)))
        self.assertEqual(len(self.shows()), 20)
        self.assertEqual(len(self.shows("offset=20")), 2)

    def test_private_sharing(self):
        self.upload(fixture())
        c = self.account("alice")
        c.post("/api/save/1", json={"save": True})
        self.assertFalse(self.shows()[0]["saved"])
        c.post("/api/share", json={"share": True})
        code = c.get("/api/me").json["user"]["share"]
        self.assertEqual(len(self.shows("calendar=" + code)), 1)
        self.client.post("/api/follow", json={"code": code, "follow": True})
        self.assertEqual(len(self.client.get("/api/follow").json), 1)
        c.post("/api/share", json={"share": False})
        self.assertEqual(
            self.client.get("/api/shows?calendar=" + code).status_code, 404
        )
        self.assertFalse(self.client.get("/api/follow").json)

    def test_facebook_files(self):
        files = sorted(Path("sample_ics").glob("*.ics"))
        if not files:
            self.skipTest("No local samples")
        shows = [e for f in files for _, _, e in parse(f.read_bytes())]
        self.assertTrue(
            any(
                e["start"] == "2026-12-26T21:00:00" and e["city"] == "Simpsonville"
                for e in shows
            )
        )
        self.assertTrue(any("three songs" in e["description"] for e in shows))
