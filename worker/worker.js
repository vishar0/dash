// Three endpoints, all checked against SHARED_SECRET (the x-dash-secret header):
//
//   POST /          Health Auto Export's REST API posts. Keeps the metrics and the
//                   workouts the dashboard uses and dispatches them (event: health-sync).
//   POST /checkin   Wind-down, about last night: {"screens": true, "journal": false}, or
//                   {"night": "2026-12-20", "action": "delete"} to clear a night. Posted by an
//                   assistant Vish texts. Without "night", the night before today in the sender's
//                   time zone is used. Dispatches event: checkin.
//   POST /log       Frequent entries with no automatic path: a workout Apple Health never saw,
//                   a finished book, weight, waist or body fat %, with an action (add, set,
//                   delete). Checked here so a bad entry fails at once; scripts/ingest_log.py
//                   applies it (and checks again). Bloodwork and scans are not taken here.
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
    if (path !== "/") return new Response("not found\n", { status: 404 });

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
  if (body.action === "delete") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.night ?? "")) return new Response("delete needs night: YYYY-MM-DD\n", { status: 400 });
    const res = await dispatch(env, "checkin", { night: body.night, action: "delete" });
    return res.ok ? new Response(`cleared the night of ${body.night}\n`) : res;
  }
  const screens = yesNo(body.screens), journal = yesNo(body.journal);
  if (screens == null && journal == null) return new Response("expected screens and journal\n", { status: 400 });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());  // YYYY-MM-DD
  const night = /^\d{4}-\d{2}-\d{2}$/.test(body.night ?? "") ? body.night
    : new Date(Date.parse(today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  console.log("checkin:", night, zone, { screens, journal });
  const res = await dispatch(env, "checkin", { night, screens, journal });
  return res.ok ? new Response(`saved for the night of ${night}\n`) : res;
}

// Same rules as scripts/ingest_log.py (see its docstring for every payload shape), checked
// here so the sender hears about a mistake right away instead of a failed workflow later.
const ACTIONS = { training: ["add", "set", "delete"], reading: ["set", "delete"], body: ["set", "delete"] };
const DEFAULT_ACTION = { training: "add", reading: "set", body: "set" };
const WORKOUT_KINDS = ["strength", "cardio", "mobility", "other"];
const BODY_LIMITS = { weight_kg: 300, waist_cm: 200, body_fat_pct: 70, weight_lb: 700, waist_in: 80 };

function checkLog(p) {
  const kind = p.kind;
  if (!ACTIONS[kind]) return `kind must be one of ${Object.keys(ACTIONS).join(", ")}`;
  const action = p.action || DEFAULT_ACTION[kind];
  if (!ACTIONS[kind].includes(action)) return `action must be one of ${ACTIONS[kind].join(", ")}`;
  const e = kind === "reading" ? p.book : p.entry;
  if (!e || typeof e !== "object") return `${kind === "reading" ? "book" : "entry"} must be an object`;
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const badDate = d => !/^\d{4}-\d{2}-\d{2}$/.test(d ?? "") || d < "2020-01-01" || d > tomorrow;
  const num = (v, most) => typeof v === "number" && v > 0 && v <= most;

  if (kind === "training") {
    if (badDate(e.date)) return "date must be YYYY-MM-DD, not in the future";
    if (!WORKOUT_KINDS.includes(e.kind)) return `entry.kind must be one of ${WORKOUT_KINDS.join(", ")}`;
    if (action !== "delete") {
      if (!String(e.type ?? "").trim()) return "type required";
      if (!num(e.min, 600)) return "min must be a number above 0 and at most 600";
      if (e.start != null && !/^\d{2}:\d{2}$/.test(e.start)) return "start must be HH:MM";
    }
  } else if (kind === "reading") {
    if (!String(e.title ?? "").trim()) return "title required";
    if (action === "set") {
      if (!String(e.author ?? "").trim()) return "author required";
      if (badDate(e.read)) return "read must be YYYY-MM-DD, not in the future";
      if (e.rating != null && ![1, 2, 3, 4, 5].includes(e.rating)) return "rating must be 1 to 5";
    }
  } else {
    if (badDate(e.date)) return "date must be YYYY-MM-DD, not in the future";
    if (action === "set") {
      const given = Object.keys(BODY_LIMITS).filter(k => k in e);
      if (!given.length) return `one of ${Object.keys(BODY_LIMITS).join(", ")} required`;
      for (const k of given) if (!num(e[k], BODY_LIMITS[k])) return `${k} must be a number above 0 and at most ${BODY_LIMITS[k]}`;
    } else if (e.fields != null && !(Array.isArray(e.fields) && e.fields.every(f => f in BODY_LIMITS))) {
      return `fields must be a list of ${Object.keys(BODY_LIMITS).join(", ")}`;
    }
  }
  return null;
}

async function manualLog(body, env) {
  const problem = checkLog(body);
  if (problem) return new Response(problem + "\n", { status: 400 });
  const action = body.action || DEFAULT_ACTION[body.kind];
  const key = body.kind === "reading" ? "book" : "entry";
  const res = await dispatch(env, "log", { kind: body.kind, action, [key]: body[key] });
  return res.ok ? new Response(`accepted: ${body.kind} ${action}\n`) : res;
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
