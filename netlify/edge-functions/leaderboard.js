// Culture Leaderboard data.
//
// GET  /api/leaderboard  live Reddit data, when Reddit API keys are set (cheap, no Claude call).
// POST /api/leaderboard  "Refresh now": asks Claude to research this week's top content,
//                        creators and trends on the web, and returns a full new leaderboard.
//
// The POST answer is a text stream: a dot every few seconds while Claude researches
// (research takes one to three minutes, and Netlify needs response headers within 40s),
// then one line "[[DATA]]{json}" or "[[ERROR]]message".
//
// Netlify environment variables:
//   ANTHROPIC_API_KEY          required for refresh (the same key Culture Orbit uses)
//   ORBIT_PASSCODE             optional. When set, refresh needs the team passcode.
//   LEADERBOARD_MODEL          optional. Defaults to claude-opus-5-5.
//   REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET / REDDIT_USER_AGENT  optional, for the GET live Reddit column.

const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n));
const day = () => new Date().toISOString().slice(0, 10);

/* ---------- live Reddit (GET) ---------- */

async function reddit() {
  const id = Netlify.env.get("REDDIT_CLIENT_ID");
  const secret = Netlify.env.get("REDDIT_CLIENT_SECRET");
  if (!id || !secret) return null;
  const ua = Netlify.env.get("REDDIT_USER_AGENT") || "web:yh-culture-leaderboard:1.0";

  const tok = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { authorization: "Basic " + btoa(id + ":" + secret), "content-type": "application/x-www-form-urlencoded", "user-agent": ua },
    body: "grant_type=client_credentials",
  }).then((r) => (r.ok ? r.json() : null));
  if (!tok || !tok.access_token) return null;

  const get = (path) =>
    fetch("https://oauth.reddit.com" + path, { headers: { authorization: "Bearer " + tok.access_token, "user-agent": ua } })
      .then((r) => (r.ok ? r.json() : null));

  const [top, subs] = await Promise.all([
    get("/r/popular/top?t=day&limit=25&raw_json=1"),
    get("/subreddits/popular?limit=25&raw_json=1"),
  ]);
  if (!top || !top.data) return null;

  const posts = top.data.children.map((c) => c.data).filter((p) => !p.over_18 && !p.stickied).slice(0, 5);
  if (!posts.length) return null;
  const item = (p) => ({
    t: p.title.slice(0, 120),
    s: "r/" + p.subreddit + " · " + fmt(p.num_comments) + " comments",
    n: fmt(p.score) + " upvotes",
    i: Math.round((Date.now() / 1000 - p.created_utc) / 3600) + "h ago",
    link: "https://www.reddit.com" + p.permalink,
  });
  const [first, ...rest] = posts;

  const creators = ((subs && subs.data && subs.data.children) || [])
    .map((c) => c.data).filter((s) => !s.over18).slice(0, 5)
    .map((s) => ({
      t: "r/" + s.display_name,
      s: (s.public_description || s.title || "").slice(0, 90),
      n: fmt(s.subscribers || 0) + " members",
      i: s.active_user_count ? fmt(s.active_user_count) + " online" : "popular",
      link: "https://www.reddit.com/r/" + s.display_name + "/",
    }));

  return {
    asOf: day(),
    champ: { k: "No.1 content today", title: first.title.slice(0, 120), m: fmt(first.score) + " upvotes", p: "r/" + first.subreddit + " · " + fmt(first.num_comments) + " comments", link: "https://www.reddit.com" + first.permalink },
    content: rest.map(item),
    creators,
    credit: "Live from Reddit's API: top of r/popular in the last 24 hours, and Reddit's popular communities.",
  };
}

/* ---------- research refresh (POST) ---------- */

function researchPrompt() {
  const today = day();
  return [
    "You are the cultural strategist at Young Hero, an independent creative agency. Today is " + today + ".",
    "Build this week's Culture Leaderboard: what is winning attention right now on TikTok, Instagram and Reddit (US focus).",
    "",
    "Research it with web search. Good places to look: virlo.ai/trends (TikTok trends with video counts, updated hourly), newengen.com/insights/tiktok-trends and /instagram-trends (weekly), socialpruf.com/rising/tiktok and /rising/instagram (fastest-growing creators, 30-day like growth), TikTok Creative Center hashtag snapshots quoted by agency blogs, and news coverage of things that went viral on Reddit in the last 7 days (name the subreddit and upvotes when reported). Prefer sources from the last 7 days; never use anything older than 30 days for content or trends.",
    "",
    "Rules:",
    "- Every name, handle, number and link must come from what you found. Never invent a handle, a count or a URL. If a number isn't reported, say so in plain words (for example \"Top 10 this week\") instead of making one up.",
    "- link: a URL from your search results, or a profile URL built from a handle you found (https://www.tiktok.com/@handle, https://www.instagram.com/handle/, https://www.reddit.com/r/name/).",
    "- Reddit has no creator chart, so its creators list holds communities (subreddits) instead.",
    "- Keep it safe for work. Skip tragedies and graphic news; this is for creative brainstorming.",
    "- Short copy: t under 70 characters, s under 110, n and i under 28.",
    "- trends: the ten biggest cross-platform trends right now, ranked by reach, biggest first. r is a one-sentence Young Hero read on the human truth under the trend, with the key phrase wrapped in <b></b> (no other markup). st is one of rising, peaking, fading, seasonal. p lists platforms from tt, ig, rd.",
    "- sources: every page you used, as [title, url, date published or read].",
    "",
    "Your final message must be only this JSON object, no markdown fence and no commentary:",
    JSON.stringify({
      updated: today,
      label: "Refreshed " + today,
      platforms: [
        { id: "tiktok", name: "TikTok", window: "e.g. Last 7 days",
          champ: { k: "No.1 content", title: "", m: "headline number", p: "one or two sentences", link: "", src: "source name, date" },
          content: [{ t: "", s: "", n: "metric", i: "second metric or note", link: "" }],
          creators: [{ t: "@handle", s: "who they are or why they are rising", n: "metric", i: "growth", link: "" }],
          credit: "one sentence on where these numbers come from and their time window" },
        { id: "instagram", name: "Instagram", "...": "same shape" },
        { id: "reddit", name: "Reddit", creatorsLabel: "Top communities", creatorsMetric: "signal", "...": "same shape" },
      ],
      trends: [{ t: "", s: "", m: "reach figures", p: ["tt", "ig"], st: "rising", r: "" }],
      sources: [["title", "https://...", "date"]],
    }),
    "content has exactly 4 items and creators exactly 5 for each platform; trends has exactly 10.",
  ].join("\n");
}

async function research(key, beat) {
  const model = Netlify.env.get("LEADERBOARD_MODEL") || "claude-opus-5-5";
  const tools = [{ type: "web_search_20260318", name: "web_search", max_uses: 14, user_location: { type: "approximate", country: "US" } }];
  const messages = [{ role: "user", content: researchPrompt() }];
  let container, res;

  for (let turn = 0; turn < 6; turn++) {
    const body = {
      model, max_tokens: 16000, tools, messages,
      output_config: { effort: "medium" },
      fallbacks: "default",
    };
    if (container) body.container = container;
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01",
        "anthropic-beta": "server-side-fallback-2026-07-01",
      },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    if (!r.ok) {
      let msg = "error " + r.status;
      try { msg = JSON.parse(text).error.message || msg; } catch (e) { /* keep the status */ }
      throw new Error("Anthropic API said: " + msg);
    }
    res = JSON.parse(text);
    if (res.container && res.container.id) container = res.container.id;
    if (res.stop_reason !== "pause_turn") break;
    // Long research pauses server-side; send the turn back unchanged to resume it.
    messages.push({ role: "assistant", content: res.content });
    beat();
  }

  if (res.stop_reason === "pause_turn") throw new Error("Research ran too long. Try again.");
  if (res.stop_reason === "refusal") throw new Error("Claude declined this research. Try again later.");
  if (res.stop_reason === "max_tokens") throw new Error("The answer was cut off. Try again.");

  const out = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const a = out.indexOf("{"), b = out.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("Claude answered without leaderboard data. Try again.");
  const data = JSON.parse(out.slice(a, b + 1));
  if (!data || !Array.isArray(data.platforms) || data.platforms.length !== 3 || !Array.isArray(data.trends) || data.trends.length < 10) {
    throw new Error("The research came back incomplete. Try again.");
  }
  data.refreshedAt = new Date().toISOString();
  return data;
}

/* ---------- handler ---------- */

export default async (req) => {
  if (req.method === "GET") {
    const platforms = {};
    const r = await reddit().catch(() => null);
    if (r) platforms.reddit = r;
    return new Response(JSON.stringify({ asOf: day(), platforms }), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=900" },
    });
  }
  if (req.method !== "POST") return new Response("GET or POST only", { status: 405 });

  const key = (Netlify.env.get("ANTHROPIC_API_KEY") || "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!key) return new Response("ANTHROPIC_API_KEY is not set", { status: 503 });
  const pass = Netlify.env.get("ORBIT_PASSCODE");
  if (pass && req.headers.get("x-orbit-pass") !== pass) return new Response("Passcode required", { status: 401 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const beat = () => { try { ctl.enqueue(enc.encode(".")); } catch (e) { /* closed */ } };
      const timer = setInterval(beat, 5000);
      beat();
      try {
        const data = await research(key, beat);
        ctl.enqueue(enc.encode("\n[[DATA]]" + JSON.stringify(data) + "\n"));
      } catch (e) {
        console.log("Leaderboard refresh failed", e && e.message);
        ctl.enqueue(enc.encode("\n[[ERROR]]" + ((e && e.message) || "Refresh failed") + "\n"));
      } finally {
        clearInterval(timer);
        ctl.close();
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
};

export const config = { path: "/api/leaderboard" };
