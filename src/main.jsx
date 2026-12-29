import GoogleCalendar from "./GoogleCalendar";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AudioLines,
  Upload,
  Download,
  Search,
  ArrowUpDown,
  CalendarDays,
  SlidersHorizontal,
  MapPin,
  Heart,
  Clock3,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  UserRound,
  X,
  Menu,
  Ticket,
  Music2,
} from "lucide-react";
import "@fontsource/anton/latin-400.css";
import "@fontsource-variable/dm-sans/index.css";
import "./style.css";
import { Auth, Account, Edit, Upload as Importer, Personal } from "./forms";
import {
  Modal,
  api,
  statuses,
  clean,
  Calendar,
  HeartButton,
  ShowCard,
  Select,
  colors,
  long,
  hours,
  price,
  active,
} from "./common";

const path = location.pathname,
  id = path.match(/^\/shows\/(\d+)/)?.[1],
  code = path.split("/calendar/")[1];
const googlePreview = path === "/admin/google-calendar";
const saved = path === "/saved",
  venues = path === "/venues";
const sorts = {
  date: "Date",
  latest: "Latest first",
  venue: "Venue",
  city: "City",
  artist: "Band",
  price: "Price",
};
const fields = {
  city: "City",
  venue: "Venue",
  artist: "Band",
  genre: "Genre",
  status: "Status",
};
const params = (values) =>
  new URLSearchParams(Object.entries(values).filter(([k, v]) => v)).toString();
const venueUrl = (venue) => "/?" + params({ venue, period: "all" });
function Header({ me, open }) {
  const [menu, toggle] = useState(false);
  return (
    <header>
      <div className="shell row">
        <a href="/" className="logo">
          <AudioLines />
          <div>
            <b>Greenville</b>
            <span>Music Calendar</span>
          </div>
        </a>
        <nav className={menu ? "open" : ""}>
          {[
            ["/", "Shows"],
            ["/venues", "Venues"],
            ["/saved", "My Calendar"],
          ].map(([url, title]) => (
            <a
              key={url}
              className={path === url || (url === "/" && id) ? "current" : ""}
              href={url}
            >
              {title}
            </a>
          ))}
        </nav>
        <div className="row tools">
          {me.user?.role !== "listener" && (
            <button
              className="border"
              aria-label="Import ICS"
              onClick={() => open(me.user ? "upload" : "auth")}
            >
              <Upload />
              <span>Import ICS</span>
            </button>
          )}
          <button
            className="pink"
            onClick={() => open(me.user ? "account" : "auth")}
          >
            <UserRound />
            <span>{me.user?.name || "Sign in"}</span>
          </button>
          <button
            className="menu"
            aria-label="Navigation"
            aria-expanded={menu}
            onClick={() => toggle(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Filters({ filters, options, apply, close }) {
  const [state, set] = useState(filters);
  return (
    <Modal title="Filter shows" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(state);
        }}
      >
        {Object.entries(fields).map(([k, title]) => (
          <Select
            title={title}
            key={k}
            value={state[k]}
            empty="Any"
            options={k === "status" ? statuses : options[k] || []}
            onChange={(v) => set({ ...state, [k]: v })}
          />
        ))}
        <label>
          Date
          <input
            type="date"
            value={state.date || ""}
            onChange={(e) => set({ ...state, date: e.target.value })}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={!!state.free}
            onChange={(e) =>
              set({ ...state, free: e.target.checked ? "1" : "" })
            }
          />
          Free shows only
        </label>
        <button className="pink">Apply filters</button>
        <button
          type="button"
          onClick={() => apply({ q: state.q, sort: state.sort })}
        >
          Clear filters
        </button>
      </form>
    </Modal>
  );
}

function Detail({ event: e, save, open, edit }) {
  return (
    <>
      <a
        href="/"
        className="back"
        onClick={(ev) => {
          if (
            document.referrer.startsWith(location.origin + "/") &&
            history.length > 1
          ) {
            ev.preventDefault();
            history.back();
          }
        }}
      >
        <ArrowLeft /> Back to shows
      </a>
      <article className={"detail " + colors(e)}>
        <div className="banner">
          <div className="row between">
            <b>{long(e.start)}</b>
            <HeartButton event={e} save={save} />
          </div>
          <h1>{clean(e.title)}</h1>
          <div className="row wrap">
            <Clock3 />
            {hours(e)} ET{" "}
            {price(e) && (
              <>
                <Ticket />
                {price(e)}
              </>
            )}
            {e.status !== "Confirmed" && (
              <strong className="flag">{e.status}</strong>
            )}
          </div>
        </div>
        <div className="detailbody">
          <section>
            {e.image && (
              <img
                referrerPolicy="no-referrer"
                src={e.image}
                alt="Show poster"
              />
            )}
            <h2>About the show</h2>
            <p className="description">
              {e.description || "No description provided."}
            </p>
            {Object.entries({
              Artist: e.artist,
              Genre: e.genre,
              Organizer: e.organizer,
              Ages: e.age,
            }).map(
              ([k, v]) =>
                v && (
                  <p key={k}>
                    <b>{k}</b> · {v}
                  </p>
                ),
            )}
          </section>
          <aside>
            <h2>{e.venue || "Location"}</h2>
            <p>
              {[
                e.address !== e.venue && e.address,
                e.city && !e.address.includes(e.city) && e.city,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
            {e.venue && (
              <a href={venueUrl(e.venue)}>
                See shows at this venue <ArrowRight />
              </a>
            )}
            {e.tickets && active(e) && (
              <a
                className="pink"
                href={e.tickets}
                target="_blank"
                rel="noreferrer"
              >
                Buy tickets <ArrowUpRight />
              </a>
            )}
            {e.source && (
              <a
                className="border"
                href={e.source}
                target="_blank"
                rel="noreferrer"
              >
                Original event <ArrowUpRight />
              </a>
            )}
            <a className="border" href={`/api/shows/${e.id}.ics`} download>
              <Download /> Download ICS
            </a>
            {edit && (
              <button className="border" onClick={() => open("edit")}>
                Edit show
              </button>
            )}
          </aside>
        </div>
      </article>
    </>
  );
}

function App() {
  const [me, user] = useState(null),
    [modal, open] = useState(""),
    [options, opts] = useState({}),
    [error, err] = useState("");
  const [reload, bump] = useState(0),
    refresh = () => bump((n) => n + 1);
  const [filters, set] = useState(
    Object.fromEntries(new URLSearchParams(location.search)),
  );
  const [result, show] = useState(null),
    [event, detail] = useState(null),
    [loading, wait] = useState(false);
  const more = useRef(),
    version = useRef(0);
  const close = () => open("");
  const change = (o) => {
    const next = { ...o };
    history.replaceState(
      null,
      "",
      path + (params(next) ? "?" + params(next) : ""),
    );
    set(next);
    close();
  };
  const update = (o) => change({ ...filters, ...o });
  const period =
    filters.period || (filters.q || saved || code ? "all" : "upcoming");
  useEffect(() => {
    api("me")
      .then(user)
      .catch((e) => err(e.message));
    api("options")
      .then(opts)
      .catch((e) => err(e.message));
  }, [reload]);
  async function fetchShows(offset, seq) {
    wait(true);
    try {
      const res = await api(
        "shows?" +
          params({
            ...filters,
            period,
            saved: saved ? "1" : "",
            calendar: code,
            offset,
          }),
      );
      if (seq === version.current)
        show((old) =>
          offset ? { ...res, events: [...old.events, ...res.events] } : res,
        );
    } catch (e) {
      if (seq === version.current) err(e.message);
    } finally {
      if (seq === version.current) wait(false);
    }
  }
  useEffect(() => {
    const seq = ++version.current;
    err("");
    if (id) {
      api("shows/" + id)
        .then(detail)
        .catch((e) => err(e.message));
      return;
    }
    if (googlePreview || venues || !me || (saved && !me.user)) return;
    wait(true);
    const timer = setTimeout(() => fetchShows(0, seq), filters.q ? 180 : 0);
    return () => clearTimeout(timer);
  }, [filters, me]);
  useEffect(() => {
    if (!more.current || loading || error) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting)
        fetchShows(result.events.length, version.current);
    });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [loading, result, error]);
  async function save(e) {
    if (!me.user) return open("auth");
    try {
      await api("save/" + e.id, { save: !e.saved });
      if (id) detail({ ...e, saved: !e.saved });
      else if (saved || code) refresh();
      else
        show((r) => ({
          ...r,
          events: r.events.map((item) =>
            item.id === e.id ? { ...item, saved: !e.saved } : item,
          ),
        }));
    } catch (e) {
      err(e.message);
    }
  }
  if (!me) return <p className="shell">{error || "Loading…"}</p>;
  const edit = ["admin", "contributor"].includes(me.user?.role);
  const dates = (
    <Calendar
      key={filters.date || "base"}
      today={me.today}
      days={result?.days || []}
      date={filters.date}
      onPick={(date) => update({ date })}
    />
  );
  const selected = [...Object.keys(fields), "date", "free"].filter(
    (k) => filters[k],
  );
  const title = venues
    ? "Venues"
    : saved
      ? "My Calendar"
      : code
        ? (result?.name || "Shared") + "’s Calendar"
        : filters.date
          ? long(filters.date + "T12:00")
          : filters.q
            ? "Search results"
            : filters.venue ||
              {
                upcoming: "Upcoming Shows",
                all: "All Shows",
                past: "Past Shows",
              }[period];
  return (
    <>
      <Header me={me} open={open} />
      <main className="shell">
        {error && <p role="alert">{error}</p>}
        {googlePreview ? (
          me.user?.role === "admin" ? (
            <GoogleCalendar />
          ) : (
            <p>Administrator access required.</p>
          )
        ) : id ? (
          event && <Detail event={event} save={save} open={open} edit={edit} />
        ) : (
          <>
            <div className="heading">
              <h1>{title}</h1>
              <div className="controls row">
                <label className="search">
                  <Search />
                  <input
                    type="search"
                    aria-label="Search"
                    placeholder={venues ? "Search venues…" : "Search shows…"}
                    value={filters.q || ""}
                    onChange={(e) => update({ q: e.target.value })}
                  />
                </label>
                {!venues && (
                  <>
                    <button
                      className="border dateBtn"
                      onClick={() => open("dates")}
                      aria-label="Calendar"
                    >
                      <CalendarDays />
                    </button>
                    <button
                      aria-label="Filters"
                      className="border"
                      onClick={() => open("filters")}
                    >
                      <SlidersHorizontal />
                      Filters
                      {selected.length ? " (" + selected.length + ")" : ""}
                    </button>
                    <label className="border sort">
                      <ArrowUpDown />
                      Sort by {sorts[filters.sort] || "Date"}
                      <select
                        aria-label="Sort by"
                        value={filters.sort || "date"}
                        onChange={(e) => update({ sort: e.target.value })}
                      >
                        {Object.entries(sorts).map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </div>
            </div>
            {venues ? (
              <div className="venueGrid">
                {options.venues
                  ?.filter((v) =>
                    (v.venue + " " + v.city + " " + v.address)
                      .toLowerCase()
                      .includes((filters.q || "").toLowerCase()),
                  )
                  .map((v, i) => (
                    <article key={v.venue} className={"venue tone" + (i % 4)}>
                      <h2>{v.venue}</h2>
                      <p>
                        {v.address === v.venue ? v.city : v.address || v.city}
                      </p>
                      <a href={venueUrl(v.venue)} className="pink small">
                        See shows ({v.total}) <ArrowRight />
                      </a>
                    </article>
                  ))}
                <p className="none">No venues found.</p>
              </div>
            ) : saved && !me.user ? (
              <section className="empty">
                <Heart />
                <h2>Save your favorite shows</h2>
                <button className="pink" onClick={() => open("auth")}>
                  Sign in
                </button>
              </section>
            ) : (
              <>
                {(saved || code) && (
                  <Personal me={me} code={code} refresh={refresh} />
                )}
                {!!selected.length && (
                  <div className="chips row wrap">
                    {selected.map((k) => (
                      <button
                        className="chip"
                        key={k}
                        onClick={() => update({ [k]: "" })}
                      >
                        {k === "free" ? "Free" : filters[k]} <X />
                      </button>
                    ))}
                    <button onClick={() => change({})}>Clear all</button>
                  </div>
                )}
                <div className="layout">
                  <aside className="sidebar">
                    {dates}
                    <div className="periods">
                      {[
                        ["upcoming", "Upcoming"],
                        ["all", "All dates"],
                        ["past", "Past"],
                      ].map(([k, v]) => (
                        <button
                          key={k}
                          className={period === k && !filters.date ? "on" : ""}
                          onClick={() => update({ period: k, date: "" })}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </aside>
                  <section
                    className="listing"
                    aria-label="Shows"
                    aria-busy={loading}
                  >
                    {result?.events.map((event) => (
                      <ShowCard key={event.id} event={event} save={save} />
                    ))}
                    {result &&
                      result.events.length < result.total &&
                      !error && (
                        <button
                          ref={more}
                          onClick={() =>
                            fetchShows(result.events.length, version.current)
                          }
                          disabled={loading}
                        >
                          Load more
                        </button>
                      )}
                    {result && !result.total && !loading && (
                      <div className="empty">
                        <Music2 />
                        <h2>
                          {saved && !selected.length && !filters.q
                            ? "No saved shows yet"
                            : "No shows found"}
                        </h2>
                        {saved ? (
                          <a href="/" className="pink">
                            Browse shows
                          </a>
                        ) : (
                          <button
                            className="border"
                            onClick={() => change({ period: "all" })}
                          >
                            View all dates
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </main>
      <footer>
        <div className="shell row between">
          <span>Greenville Music Calendar</span>
          <span>All times Eastern</span>
        </div>
      </footer>
      {modal === "dates" && (
        <Modal title="Jump to date" close={close}>
          {dates}
        </Modal>
      )}
      {modal === "filters" && (
        <Filters {...{ options, filters, close }} apply={change} />
      )}
      {modal === "auth" && <Auth {...{ me, close }} />}
      {modal === "account" && <Account {...{ me, close, refresh }} />}
      {modal === "edit" && (
        <Edit event={event} admin={me.user.role === "admin"} close={close} />
      )}
      {modal === "upload" && <Importer {...{ close, refresh }} />}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
