import React, { useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";

function calendarId(value) {
  let id = value.trim();
  if (id.startsWith("https://")) {
    try {
      const url = new URL(id);
      if (
        url.hostname !== "calendar.google.com" ||
        url.pathname !== "/calendar/embed" ||
        url.searchParams.getAll("src").length !== 1
      )
        return "";
      id = url.searchParams.get("src");
    } catch {
      return "";
    }
  }
  return /^[^\s/:?#@]+@[^\s/:?#@]+\.[^\s/:?#@]+$/.test(id) ? id : "";
}

export default function GoogleCalendar() {
  const [value, set] = useState("");
  const [preview, show] = useState(null);
  return (
    <>
      <a className="back" href="/">
        <ArrowLeft />
        Back to shows
      </a>
      <section className="detail integration">
        <div className="banner tone1">
          <b>ADMIN · PREVIEW ONLY</b>
          <h1>Add Google Calendar</h1>
          Nothing is saved or sent to Google. This preview won’t import shows.
        </div>
        <div className="detailbody">
          <section>
            <h2>Find your calendar ID</h2>
            <ol>
              <li>
                On a computer, open Google Calendar with the account that
                manages the shows.
              </li>
              <li>
                Under <b>My calendars</b>, hover over the calendar you want.
                Click <b>⋮</b> and choose <b>Settings and sharing</b>.
              </li>
              <li>
                In the left sidebar, click <b>Integrate calendar</b> under that
                calendar’s name.
              </li>
              <li>
                Copy the entire <b>Calendar ID</b>, including everything after
                @. Alternatively, copy the <b>Public URL to this calendar</b>{" "}
                from the same section.
              </li>
            </ol>
            <a
              className="border"
              href="https://calendar.google.com/"
              target="_blank"
              rel="noreferrer"
            >
              Open Google Calendar <ExternalLink />
            </a>
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              show(calendarId(value));
            }}
          >
            <label>
              Google Calendar URL or ID
              <input
                required
                autoComplete="off"
                placeholder="example@group.calendar.google.com"
                value={value}
                onChange={(e) => {
                  set(e.target.value);
                  show(null);
                }}
              />
            </label>
            <span>
              Leave sharing settings unchanged. Never paste the secret iCal
              address.
            </span>
            <button className="pink">Preview calendar</button>
            {preview === "" && (
              <p role="alert">
                Use the Calendar ID or a single public calendar link containing
                /calendar/embed?src=.
              </p>
            )}
            {preview && (
              <section aria-live="polite">
                <b>Calendar ID</b>
                <p>{preview}</p>
                <b>Calendar URL</b>
                <p>
                  https://calendar.google.com/calendar/embed?src=
                  {encodeURIComponent(preview)}
                </p>
                <span>Format checked only. Access hasn’t been verified.</span>
              </section>
            )}
          </form>
        </div>
      </section>
    </>
  );
}
