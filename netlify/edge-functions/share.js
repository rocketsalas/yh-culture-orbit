// Culture Orbit share links.
// POST /api/share         saves a finished orbit (brief + insights) and returns its id.
//                         Needs the team passcode when ORBIT_PASSCODE is set.
// GET  /api/share?id=...  returns that saved orbit. No passcode, so anyone with the
//                         link can view it, but viewing never calls the Anthropic API.
// Orbits are kept in the site's Netlify Blobs store "orbit-shares".

import { getStore } from "@netlify/blobs";

const ID = /^[A-Za-z0-9]{10}$/;
const MAX_BYTES = 400000;
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function newId() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

const str = (v, n) => String(v == null ? "" : v).slice(0, n);
const strs = (a, k, n) => (Array.isArray(a) ? a : []).slice(0, k).map((x) => str(x, n));

// Keep only the fields the page draws, so a share can't carry anything else.
function clean(body) {
  const b = body && body.brief;
  if (!b || !str(b.product, 200).trim()) return null;
  const list = Array.isArray(body.insights) ? body.insights.slice(0, 60) : [];
  if (!list.length) return null;
  return {
    v: 1,
    created: new Date().toISOString(),
    brief: { product: str(b.product, 200), features: str(b.features, 600), dig: str(b.dig, 1200) },
    insights: list.map((o) => {
      const s = (o && o.source) || {};
      const bf = (o && o.butterfly) || {};
      return {
        title: str(o.title, 60), subculture: str(o.subculture, 200), platform: str(o.platform, 20),
        signal: str(o.signal, 600), truth: str(o.truth, 600), insight: str(o.insight, 1200), angle: str(o.angle, 600),
        positionings: strs(o.positionings, 3, 300),
        butterfly: { chain: strs(bf.chain, 4, 300), idea: str(bf.idea, 400) },
        exaggeration: str(o.exaggeration, 800), message: str(o.message, 200),
        heat: Math.max(1, Math.min(5, Math.round(Number(o.heat) || 3))),
        kept: o.kept === true,
        source: { publication: str(s.publication, 120), headline: str(s.headline, 300), year: str(s.year, 10), exact: s.exact === true },
      };
    }),
  };
}

export default async (req) => {
  const store = getStore("orbit-shares");

  if (req.method === "GET") {
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!ID.test(id)) return json({ error: "Bad link" }, 400);
    const orbit = await store.get(id, { type: "json" });
    if (!orbit) return json({ error: "This shared orbit was not found" }, 404);
    return json(orbit);
  }

  if (req.method !== "POST") return new Response("GET or POST only", { status: 405 });

  const pass = Netlify.env.get("ORBIT_PASSCODE");
  if (pass && req.headers.get("x-orbit-pass") !== pass) return json({ error: "Passcode required" }, 401);

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return json({ error: "Orbit too large to share" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch (e) { return json({ error: "Bad request" }, 400); }
  const orbit = clean(body);
  if (!orbit) return json({ error: "Nothing to share yet" }, 400);

  const id = newId();
  await store.setJSON(id, orbit);
  return json({ id });
};

export const config = { path: "/api/share" };
