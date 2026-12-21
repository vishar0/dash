// Three endpoints, all checked against SHARED_SECRET (the x-dash-secret header):
//
//   POST /          Health Auto Export's REST API posts. Keeps the metrics and the
//                   workouts the dashboard uses and dispatches them (event: health-sync).
//   POST /checkin   Wind-down, about last night: {"screens": true, "journal": false}.
//                   Posted by the iPhone Shortcut, or by Muse when Vish texts the
//                   answers instead. Dispatches event: checkin.
//   POST /log       Manual entries with no automation: Vish texts Muse (a finished
//                   book, a lab report, a workout Apple Health never saw), Muse
//                   formats per CLAUDE.md and posts {"kind": ..., ...} here.
//                   Dispatches event: log; scripts/ingest_log.py validates.
//
// GITHUB_TOKEN: fine-grained, vishar0/dash only, Contents: read and write.

const METRICS = ["mindful_minutes", "dietary_energy", "protein", "carbohydrates", "total_fat",
  "fiber", "saturated_fat", "sleep_analysis"];

// Sleep arrives as whole nights (sleepStart, sleepEnd, awake...) or, with "Summarize
// Data" off, as one record per stage (startDate, endDate, value). Keep both shapes.
const SLEEP_FIELDS = ["date", "sleepStart", "sleepEnd", "inBedStart", "inBedEnd", "totalSleep", "asleep",
  "core", "deep", "rem", "awake", "inBed", "startDate", "endDate", "value", "qty", "source"];

const ZONE = "America/New_York";  // fallback when Cloudflare can't tell where the phone is

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (request.method !== "POST") return new Response("dash health sync\n");
    if (request.headers.get("x-dash-secret") !== env.SHARED_SECRET) {
      return new Response("forbidden\n", { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    if (path === "/checkin") return checkin(body, env, request.cf?.timezone || ZONE);
    if (path === "/log") return manualLog(body, env);

    const received = body?.data?.metrics ?? [];
    const metrics = received
      .filter(m => METRICS.includes(m.name))
      .map(m => ({
        name: m.name,
        units: m.units,
        data: (m.data ?? []).map(d => m.name === "sleep_analysis"
          ? Object.fromEntries(SLEEP_FIELDS.filter(k => d[k] != null).map(k => [k, d[k]]))
          : { date: d.date, qty: d.qty }),
      }));
    // Workouts: only what the training card needs (no heart-rate or route samples).
    const workouts = (body?.data?.workouts ?? []).map(w => ({
      id: w.id, name: w.name, start: w.start, end: w.end,
      duration: typeof w.duration === "object" ? w.duration?.qty : w.duration,
    })).filter(w => w.name && w.start);
    console.log("received:", received.map(m => `${m.name}(${m.data?.length ?? 0})`).join(", ") || "no metrics",
      `· workouts(${workouts.length})`);
    if (!metrics.length && !workouts.length) return new Response("no dashboard data in payload\n");
    return dispatch(env, "health-sync", { metrics, workouts });
  },
};

// Answers are about last night: the evening before today's date where the phone is
// (Cloudflare's timezone for the request's location), so travel doesn't shift nights.
async function checkin(body, env, zone) {
  const yesNo = v => typeof v === "boolean" ? v : /^(yes|true)$/i.test(String(v ?? "")) ? true
    : /^(no|false)$/i.test(String(v ?? "")) ? false : null;
  const screens = yesNo(body.screens), journal = yesNo(body.journal);
  if (screens == null && journal == null) return new Response("expected screens and journal\n", { status: 400 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());  // YYYY-MM-DD
  const night = /^\d{4}-\d{2}-\d{2}$/.test(body.night ?? "") ? body.night
    : new Date(Date.parse(today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  console.log("checkin:", night, zone, { screens, journal });
  const res = await dispatch(env, "checkin", { night, screens, journal });
  return res.ok ? new Response(`saved for the night of ${night}\n`) : res;
}

// Shape-check only, same split as /checkin: ingest_log.py does the real
// validation (allowlist fields, never-publish rules) before anything is stored.
//   {"kind": "reading",  "book":  {...}}
//   {"kind": "body",     "entry": {"date": "2027-01-10", "waist_cm": 84}}
//   {"kind": "blood",    "entry": {"date": "2027-03-28", "fasting": true, "results": [...]}}
//   {"kind": "training", "entry": {"date": "2026-12-21", "type": "Mobility",
//                                  "kind": "mobility", "min": 20}}
async function manualLog(body, env) {
  if (!["reading", "body", "blood", "training"].includes(body.kind)) {
    return new Response("expected kind: reading, body, blood, or training\n", { status: 400 });
  }
  const payload = body.kind === "reading"
    ? { kind: body.kind, book: body.book }
    : { kind: body.kind, entry: body.entry };
  if (!payload.book && !payload.entry) {
    return new Response("missing book/entry\n", { status: 400 });
  }
  console.log("log:", body.kind);
  const res = await dispatch(env, "log", payload);
  return res.ok ? new Response(`logged ${body.kind}\n`) : res;
}

async function dispatch(env, event_type, client_payload) {
  const res = await fetch(`https://api.github.com/repos/${env.REPO}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "dash-health-sync",
    },
    body: JSON.stringify({ event_type, client_payload }),
  });
  if (!res.ok) {
    console.log("github error:", res.status, await res.text());
    return new Response(`github ${res.status}\n`, { status: 502 });
  }
  return new Response("ok\n");
}
