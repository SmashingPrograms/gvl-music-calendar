import React, { useEffect, useRef, useState } from "react";
import {
  X,
  ChevronRight,
  ChevronLeft,
  Heart,
  Clock3,
  MapPin,
  ArrowUpRight,
  Ticket,
} from "lucide-react";

export async function api(path, data, method) {
  const body = data instanceof FormData ? data : JSON.stringify(data);
  const res = await fetch("/api/" + path, {
    method: method || (body ? "POST" : "GET"),
    body,
    headers:
      body instanceof FormData
        ? { "X-Calendar": "1" }
        : { "X-Calendar": "1", "Content-Type": "application/json" },
  });
  const result = await res
    .json()
    .catch(() => ({ error: "Server unavailable." }));
  if (!res.ok || result.error) throw Error(result.error || "Request failed.");
  return result;
}
export const day = (d) => d.toLocaleDateString("en-US", { weekday: "short" });
export const month = (d) => d.toLocaleDateString("en-US", { month: "short" });
export const long = (d) =>
  new Date(d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
const time = (d) =>
  new Date(d).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const hours = (e) =>
  e.allDay
    ? "All day"
    : time(e.start) + (e.end !== e.start ? " – " + time(e.end) : "");
export const price = (e) =>
  e.price === "" ? "" : Number(e.price) === 0 ? "Free" : "$" + e.price;
export const clean = (s) =>
  s.replace(/^[🎤🎶🎵🎧🎸\s]+|[🎤🎶🎵🎧🎸\s]+$/gu, "") || s;
export const statuses = ["Confirmed", "Canceled", "Postponed", "Tentative"];
export const colors = (e) => "tone" + ((e.id - 1) % 4);
export const active = (e) => !["Canceled", "Postponed"].includes(e.status);
export function Modal({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    let el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      aria-label={title}
    >
      <section>
        <div className="row between">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Calendar({ today, days, date, onPick }) {
  const [ym, setYm] = useState((date || today).slice(0, 7));
  const first = new Date(ym + "-01T12:00");
  function move(n) {
    first.setMonth(first.getMonth() + n);
    setYm(
      first.getFullYear() + "-" + String(first.getMonth() + 1).padStart(2, "0"),
    );
  }
  const end = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return (
    <section className="calendar">
      <div className="row between">
        <h3>
          {first.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </h3>
        <div className="row">
          <button aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="days">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((x) => (
          <small key={x}>{x}</small>
        ))}
        {Array.from({ length: first.getDay() }, (_, i) => (
          <span key={"b" + i} />
        ))}
        {Array.from({ length: end }, (_, i) => {
          let value = ym + "-" + String(i + 1).padStart(2, "0");
          let has = days.includes(value);
          return (
            <button
              key={value}
              className={[
                has ? "has" : "",
                value === date ? "selected" : "",
                value === today ? "today" : "",
              ].join(" ")}
              aria-label={long(value + "T12:00") + (has ? ", shows" : "")}
              onClick={() => onPick(value === date ? "" : value)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="row between legend">
        <span>
          <i /> Show dates
        </span>
        <button
          onClick={() => {
            setYm(today.slice(0, 7));
            onPick(today);
          }}
        >
          Today
        </button>
      </div>
    </section>
  );
}
export function HeartButton({ event, save }) {
  return (
    <button
      className="heart"
      aria-label={
        event.saved ? "Remove from my calendar" : "Save to my calendar"
      }
      aria-pressed={event.saved}
      onClick={() => save(event)}
    >
      <Heart fill={event.saved ? "currentColor" : "none"} />
    </button>
  );
}
export function ShowCard({ event: e, save }) {
  const d = new Date(e.start);
  const url = "/shows/" + e.id;
  const buy = e.tickets && active(e);
  return (
    <article className={"show " + colors(e)}>
      <div className="stamp">
        <span>{day(d)}</span>
        <b>{d.getDate()}</b>
        <span>{month(d)}</span>
      </div>
      <div className="copy">
        {e.status !== "Confirmed" && (
          <strong className="flag">{e.status}</strong>
        )}
        <h3>
          <a className="stretch" href={url}>
            {clean(e.title)}
          </a>
        </h3>
        <div className="meta">
          <span>
            <Clock3 />
            {hours(e)}
          </span>
          {price(e) && (
            <span>
              <Ticket />
              {price(e)}
            </span>
          )}
        </div>
        <div className="place">
          <MapPin />
          {[e.venue || e.address, e.city].filter(Boolean).join(" · ") ||
            "Location to be announced"}
        </div>
      </div>
      <div className="actions">
        <HeartButton event={e} save={save} />
        <a
          className="pink small"
          href={buy ? e.tickets : url}
          target={buy ? "_blank" : undefined}
          rel="noreferrer"
        >
          {buy ? "Buy tickets" : "Details"}
          <ArrowUpRight />
        </a>
      </div>
    </article>
  );
}
export function Select({ title, value, options, onChange, empty }) {
  return (
    <label>
      {title}
      <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
        {empty && <option value="">{empty}</option>}
        {options.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
    </label>
  );
}
