// Receives Health Auto Export's REST API posts and forwards the metrics the
// dashboard uses to GitHub as a repository_dispatch (event: health-sync).
// Secrets: SHARED_SECRET (sent by the app as the x-dash-secret header) and
// GITHUB_TOKEN (fine-grained, vishar0/dash only, Contents: read and write).

const METRICS = ["mindful_minutes", "dietary_energy", "protein", "carbohydrates", "total_fat",
  "fiber", "saturated_fat"];

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("dash health sync\n");
    if (request.headers.get("x-dash-secret") !== env.SHARED_SECRET) {
      return new Response("forbidden\n", { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const received = body?.data?.metrics ?? [];
    const metrics = received
      .filter(m => METRICS.includes(m.name))
      .map(m => ({
        name: m.name,
        units: m.units,
        data: (m.data ?? []).map(d => ({ date: d.date, qty: d.qty })),
      }));
    console.log("sections:", Object.keys(body?.data ?? body ?? {}).map(k => {
      const v = (body.data ?? body)[k];
      return `${k}(${Array.isArray(v) ? v.length : typeof v})`;
    }).join(", "));
    console.log("received:", received.map(m => `${m.name}(${m.data?.length ?? 0})`).join(", ") || "nothing");
    if (!metrics.length) return new Response("no dashboard metrics in payload\n");

    const res = await fetch(`https://api.github.com/repos/${env.REPO}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "dash-health-sync",
      },
      body: JSON.stringify({ event_type: "health-sync", client_payload: { metrics } }),
    });
    if (!res.ok) {
      const err = await res.text();
      console.log("github error:", res.status, err);
      return new Response(`github ${res.status}\n`, { status: 502 });
    }
    return new Response("ok\n");
  },
};
