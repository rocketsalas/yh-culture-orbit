// Culture Leaderboard live data.
// The page (public/leaderboard.html) carries a researched snapshot and asks this
// function for live data. Any platform returned here replaces that platform's
// snapshot column; anything missing stays on the snapshot.
//
// Response shape:
//   { asOf, platforms: { reddit: { asOf, champ, content[], creators[], credit } } }
//   content/creators items: { t, s, n, i, link }   champ: { k, title, m, p, link }
//
// Netlify environment variables:
//   REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET  Reddit "script" or "web" app (reddit.com/prefs/apps).
//                                           Turns on the live Reddit column.
//   REDDIT_USER_AGENT                       optional, e.g. "web:yh-culture-leaderboard:1.0 (by /u/yourname)"
//   TikTok / Instagram: not wired yet. They need TikTok Research API access or a
//   data provider (for example an Apify token). Add a provider below that returns
//   the same shape and it will show up on the page automatically.

const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n));
const day = () => new Date().toISOString().slice(0, 10);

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

export default async () => {
  const platforms = {};
  const r = await reddit().catch(() => null);
  if (r) platforms.reddit = r;
  return new Response(JSON.stringify({ asOf: day(), platforms }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=900" },
  });
};

export const config = { path: "/api/leaderboard" };
