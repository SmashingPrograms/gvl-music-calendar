import React, { useState, useEffect } from "react";
import { UploadCloud, FileCheck, Trash2, Copy, Check } from "lucide-react";
import { api, Modal, Select, statuses } from "./common";

export function Auth({ me, close }) {
  const [register, set] = useState(me.setup);
  const [error, err] = useState("");
  async function submit(e) {
    e.preventDefault();
    try {
      await api(
        "auth/" + (register ? "register" : "login"),
        Object.fromEntries(new FormData(e.target)),
      );
      location.reload();
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <Modal
      title={
        me.setup
          ? "Set up administrator"
          : register
            ? "Create account"
            : "Sign in"
      }
      close={close}
    >
      <p>
        {me.setup
          ? "The first local account manages uploads and contributor access."
          : "Save shows to your calendar. Approved contributors can also import and edit shows."}
      </p>
      <form onSubmit={submit}>
        <label>
          Username
          <input name="name" autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            placeholder={register ? "At least 10 characters" : ""}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="pink">
          {register ? "Create account" : "Sign in"}
        </button>
        {me.google && (
          <a className="border" href="/auth/google">
            Continue with Google
          </a>
        )}
        {!me.setup && (
          <button
            type="button"
            onClick={() => {
              err("");
              set(!register);
            }}
          >
            {register ? "Already registered? Sign in" : "Create an account"}
          </button>
        )}
      </form>
    </Modal>
  );
}

export function Upload({ close, refresh }) {
  const [files, set] = useState([]),
    [results, report] = useState([]),
    [busy, wait] = useState(false);
  function add(list) {
    set((prev) => [...prev, ...list]);
    report([]);
  }
  async function send() {
    wait(true);
    const data = new FormData();
    files.forEach((f) => data.append("files", f));
    try {
      report(await api("import", data));
      set([]);
      refresh();
    } catch (e) {
      report([{ error: e.message }]);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title="Import shows" close={close}>
      <p>
        Select one or more ICS files. New shows go live immediately. Updated
        events with the same UID replace earlier versions.
      </p>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) add(e.dataTransfer.files);
        }}
      >
        <UploadCloud size={36} />
        Drop .ics files or choose files
        <small>Up to 50 files · 2 MB each · 16 MB total</small>
        <input
          disabled={busy}
          type="file"
          multiple
          accept=".ics"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {files.map((f, i) => (
        <p className="row between" key={i}>
          {f.name}
          <button
            disabled={busy}
            aria-label="Remove file"
            onClick={() => set(files.filter((_, j) => i !== j))}
          >
            <Trash2 />
          </button>
        </p>
      ))}
      <div aria-live="polite">
        {results.map((r, i) => (
          <p key={i}>
            <b>{r.file}</b>
            <br />
            {r.error ? (
              <span role="alert">{r.error}</span>
            ) : (
              <>
                <FileCheck /> {r.added} added · {r.updated} updated ·{" "}
                {r.skipped} skipped
              </>
            )}
          </p>
        ))}
      </div>
      <button
        className="pink full"
        disabled={!files.length || busy}
        onClick={send}
      >
        {busy ? "Importing…" : "Import files"}
      </button>
    </Modal>
  );
}

export function Account({ me, refresh, close }) {
  const [users, list] = useState([]),
    [error, err] = useState("");
  const admin = me.user.role === "admin";
  async function load() {
    if (admin)
      try {
        list(await api("users"));
      } catch (e) {
        err(e.message);
      }
  }
  useEffect(() => {
    load();
  }, []);
  async function act(route, body) {
    try {
      await api(route, body);
      if (route === "auth/logout") location.href = "/";
      else await load();
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <Modal title={me.user.name} close={close}>
      <p>Role · {me.user.role}</p>
      {admin ? (
        <>
          <a
            className="border"
            style={{ marginBottom: 24 }}
            href="/admin/google-calendar"
          >
            Add Google Calendar · Preview
          </a>
          <h3>Contributor access</h3>
          <p>Contributors can upload files and edit all shows.</p>
          {users
            .filter((x) => x.role !== "admin")
            .map((u) => (
              <label key={u.id} className="row between">
                {u.email}
                <input
                  type="checkbox"
                  checked={u.role === "contributor"}
                  onChange={(e) =>
                    act("role/" + u.id, { allow: e.target.checked })
                  }
                />
              </label>
            ))}
          {users.length === 1 && <p>No other accounts yet.</p>}
        </>
      ) : (
        me.user.role === "listener" && (
          <p>
            Ask the administrator to enable contributor access for your username
            to import shows.
          </p>
        )
      )}
      <p role="alert">{error}</p>
      <button className="border full" onClick={() => act("auth/logout", {})}>
        Sign out
      </button>
    </Modal>
  );
}

export function Edit({ event, close, admin }) {
  const [data, set] = useState(event),
    [error, err] = useState("");
  const fields = {
    title: "Title",
    artist: "Band or artist",
    genre: "Genre",
    venue: "Venue",
    city: "City",
    address: "Address",
    organizer: "Organizer",
    start: "Starts (Eastern)",
    end: "Ends (Eastern)",
    age: "Age restriction",
    price: "Price ($, 0 for free)",
    tickets: "Ticket URL",
    source: "Event URL",
    image: "Poster URL",
  };
  async function submit(method) {
    try {
      await api("shows/" + data.id, data, method);
      if (method === "DELETE") location.href = "/";
      else location.reload();
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <Modal title="Edit show" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit("PUT");
        }}
      >
        <div className="formgrid">
          {Object.entries(fields).map(([key, name]) => (
            <label key={key}>
              {name}
              <input
                type={
                  ["start", "end"].includes(key)
                    ? "datetime-local"
                    : name.includes("URL")
                      ? "url"
                      : "text"
                }
                step="1"
                value={data[key]}
                required={["title", "start", "end"].includes(key)}
                onChange={(e) => set({ ...data, [key]: e.target.value })}
              />
            </label>
          ))}
          <Select
            title="Status"
            value={data.status}
            options={statuses}
            onChange={(status) => set({ ...data, status })}
          />
        </div>
        <label className="row">
          <input
            type="checkbox"
            checked={data.allDay}
            onChange={(e) => set({ ...data, allDay: e.target.checked })}
          />
          All day
        </label>
        <label>
          Description
          <textarea
            rows="6"
            value={data.description}
            onChange={(e) => set({ ...data, description: e.target.value })}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="pink">Save changes</button>
        {admin && (
          <button
            type="button"
            onClick={() =>
              confirm("Delete this show from all calendars?") &&
              submit("DELETE")
            }
          >
            Delete show
          </button>
        )}
      </form>
    </Modal>
  );
}

export function Personal({ me, code, refresh }) {
  const [following, set] = useState([]),
    [error, err] = useState(""),
    [copied, done] = useState(false);
  function load() {
    api("follow")
      .then(set)
      .catch((e) => err(e.message));
  }
  useEffect(() => {
    if (me.user) load();
  }, [me.user]);
  if (!me.user) return null;
  const share = me.user.share,
    follows = following.some((r) => r.share === code);
  async function change(path, body) {
    try {
      await api(path, body);
      refresh();
      load();
    } catch (e) {
      err(e.message);
    }
  }
  return (
    <section className="sharing">
      {code ? (
        code !== share && (
          <button
            className="border"
            onClick={() => change("follow", { code, follow: !follows })}
          >
            {follows ? "Unfollow" : "Follow calendar"}
          </button>
        )
      ) : (
        <>
          <div className="row wrap">
            <button
              className="border"
              onClick={() => change("share", { share: !share })}
            >
              {share ? "Stop sharing" : "Share my calendar"}
            </button>
            {share && (
              <button
                className="border"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      location.origin + "/calendar/" + share,
                    );
                    done(true);
                  } catch {
                    prompt(
                      "Copy calendar link",
                      location.origin + "/calendar/" + share,
                    );
                  }
                }}
              >
                {copied ? <Check /> : <Copy />} Copy link
              </button>
            )}
          </div>
          <p>
            {share
              ? "Anyone with your link can see your name and saved shows."
              : "Your saved shows are private until you share a link."}
          </p>
          {following.length > 0 && (
            <div className="row wrap">
              Following{" "}
              {following.map((r) => (
                <a className="chip" key={r.share} href={"/calendar/" + r.share}>
                  {r.name}
                </a>
              ))}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
