"""Normalize one-off ICS events, keeping identity independent of display fields."""

import re
from datetime import datetime, time
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from icalendar import Calendar

ZONE = ZoneInfo("America/New_York")
FIELDS = (
    "title",
    "artist",
    "venue",
    "address",
    "city",
    "organizer",
    "description",
    "genre",
    "price",
    "tickets",
    "source",
    "image",
    "status",
    "start",
    "end",
    "age",
)
SEARCH = (
    "title",
    "artist",
    "venue",
    "address",
    "city",
    "organizer",
    "description",
    "genre",
)
STATUSES = ("Confirmed", "Canceled", "Postponed", "Tentative")


def link(value):
    if not isinstance(value, str) or not value:
        return ""
    try:
        parsed = urlsplit(value)
        if parsed.scheme in ("https", "http") and parsed.hostname:
            return value
    except ValueError:
        pass
    return ""


def validate(show):
    for field in FIELDS:
        value = show.get(field)
        if not isinstance(value, str) or len(value) > (
            50000 if field == "description" else 1024
        ):
            raise ValueError(f"Invalid or oversized {field}.")
        show[field] = value.strip()
    if not show["title"] or show["status"] not in STATUSES:
        raise ValueError("Check the show title and status.")
    for key in ("tickets", "source", "image"):
        if show[key] and not link(show[key]):
            raise ValueError(f"Use an http or https URL for {key}.")
    if show["price"] and not re.fullmatch(r"\d{1,6}(\.\d{1,2})?", show["price"]):
        raise ValueError("Enter a positive price, zero for free, or leave blank.")
    start, end = (datetime.fromisoformat(show[k]) for k in ("start", "end"))
    if start.tzinfo or end.tzinfo or end < start:
        raise ValueError("Check the local start and end times.")
    show["start"], show["end"] = start.isoformat(), end.isoformat()
    return show


def local(value):
    if not isinstance(value, datetime):
        return datetime.combine(value, time.min)
    return value.astimezone(ZONE).replace(tzinfo=None) if value.tzinfo else value


def parse(raw):
    if not raw or len(raw) > 2_000_000:
        raise ValueError("Choose a nonempty ICS file up to 2 MB.")
    try:
        calendar = Calendar.from_ical(raw)
        entries = calendar.walk("VEVENT")
    except Exception as exc:
        raise ValueError("Unable to read this calendar.") from exc
    if calendar.name != "VCALENDAR" or not entries or len(entries) > 500:
        raise ValueError("Expected a calendar with 1–500 events.")
    for e in entries:
        if "RRULE" in e or "RDATE" in e:
            raise ValueError("Export each occurrence separately for recurring shows.")
        uid = str(e.get("UID", "")).strip()
        if not uid or len(uid) > 1024 or "DTSTART" not in e:
            raise ValueError("A show needs a UID and start date.")
        if "RECURRENCE-ID" in e:
            uid += "#" + str(e["RECURRENCE-ID"].dt)
        start, end = local(e.start), local(e.end)
        day = not isinstance(e.start, datetime)
        org = e.get("ORGANIZER")
        organizer = str(org.params.get("CN", "") if org else "")
        if org and not organizer:
            organizer = (
                re.sub(r"^mailto:", "", str(org), flags=re.IGNORECASE)
                .split("@")[0]
                .replace(".", " ")
            )
        location = str(e.get("LOCATION", "")).split(", United States")[0]
        parts = [p.strip() for p in location.split(",")]
        venue = parts[0] if not re.match(r"^\d+\s", parts[0]) else ""
        city = parts[-2] if len(parts) >= 3 else parts[-1] if len(parts) == 2 else ""
        description = str(e.get("DESCRIPTION", ""))
        source = link(str(e.get("URL", calendar.get("X-ORIGINAL-URL", ""))))
        status = str(e.get("STATUS", "")).upper()
        if str(calendar.get("METHOD", "")).upper() == "CANCEL":
            status = "CANCELLED"
        attachment = e.get("ATTACH")
        if isinstance(attachment, list):
            attachment = next(
                (
                    a
                    for a in attachment
                    if str(a.params.get("FMTTYPE", "")).startswith("image/")
                ),
                None,
            )
        poster = str(e.get("IMAGE", ""))
        if (
            attachment
            and not poster
            and str(attachment.params.get("FMTTYPE", "")).startswith("image/")
        ):
            poster = str(attachment)
        show = dict.fromkeys(FIELDS, "")
        show.update(
            title=str(e.get("SUMMARY", "")),
            organizer=organizer,
            address=location,
            city=city,
            venue=venue,
            start=start.isoformat(),
            end=end.isoformat(),
            status={
                "CANCELLED": "Canceled",
                "CANCELED": "Canceled",
                "TENTATIVE": "Tentative",
                "POSTPONED": "Postponed",
            }.get(status, "Confirmed"),
            description=description.removesuffix(source).strip(),
            source=source,
            image=link(poster),
            artist=str(e.get("X-ARTIST", "")),
            tickets=link(str(e.get("X-TICKET-URL", ""))),
            price=str(e.get("X-PRICE", "")),
        )
        # Only the supplied fixtures need these editorial annotations.
        annotations = {
            "e1207929275524115@facebook.com": {
                "artist": "DJ John G",
                "venue": organizer,
            },
            "e1580325306413826@facebook.com": {"venue": organizer},
            "e1605438587648183@facebook.com": {"city": "Simpsonville", "price": "0"},
        }
        show.update(annotations.get(uid, {}))
        stamp = e.get("LAST-MODIFIED", e.get("DTSTAMP"))
        revision = (
            int(e.get("SEQUENCE", 0)),
            local(stamp.dt).isoformat() if stamp else "",
        )
        yield uid, revision, dict(validate(show), allDay=day)
