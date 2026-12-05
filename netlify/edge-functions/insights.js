// Culture Orbit insight engine.
// Receives the brief from the page, asks Claude through the Anthropic API,
// and streams the answer back as plain text. The API key never reaches the browser.
//
// Netlify environment variables:
//   ANTHROPIC_API_KEY  required
//   ORBIT_PASSCODE     optional. When set, the page asks the team for it.
//   ANTHROPIC_MODEL    optional. Defaults to claude-sonnet-5-5.

const clip = (v, n) => String(v == null ? "" : v).slice(0, n);

function buildPrompt(b) {
  const n = Math.max(1, Math.min(12, Number(b.n) || 12));
  const seen = (Array.isArray(b.seen) ? b.seen : []).slice(0, 60).map((x) => clip(x, 120));
  return [
    "You are the cultural strategist at Young Hero, an independent creative agency. A creative team is in a fast brainstorm and needs sub-culture insights grounded in human truths, developed the Young Hero way.",
    "",
    "PRODUCT: " + clip(b.product, 200),
    "WHAT MAKES IT DIFFERENT: " + (clip(b.features, 600) || "not given"),
    "BRIEF NOTES (audience, behavior, tension, territory): " + (clip(b.dig, 1200) || "not given, range widely"),
    "",
    "Every insight runs through Young Hero's Design Thinking DNA, four steps in order:",
    "1/ Find the cultural insight: the human truth and the sub-culture tension (truth, insight).",
    "2/ Identify the butterfly effect: do not land the idea on the product benefit or on the insight itself. Follow what it sets in motion to its aftermath, and build the idea around the aftermath. Example, Young Hero for Flashfood: with Flashfood people shop for less, so you can invite more friends to the party, so you run out of chairs. The idea: The Great Chair Shortage.",
    "3/ Exaggerate the visual: one concrete, stylized image that pushes the idea past realism so it stops the scroll. Describe what is in the frame, not a mood. Examples from Young Hero: for Gotham FC, a chopped cheese sitting on top of the ball Jaedyn Shaw was balancing in a campaign still; for Hero, strategically \"with 0 carbs comes 100% confidence\", people of all ages and sizes in super stylized fashion accessories.",
    "4/ Sum it up with a simple message: one line under 10 words a person would repeat, like \"With 0 carbs comes 100% confidence\".",
    "",
    "Return exactly " + n + " insights as a JSON array and nothing else. No markdown fence, no commentary. Spread them evenly across instagram, tiktok and reddit culture. Each item:",
    '{"title":"2 to 4 word name for the insight","subculture":"the specific community","platform":"instagram|tiktok|reddit","signal":"where and how it shows up: a real hashtag, subreddit, format or ritual","truth":"the human truth, one sentence","insight":"the tension a creative can write from, one or two sentences","angle":"one line on how this product could credibly play here","positionings":["positioning one","positioning two"],"butterfly":{"chain":["the product benefit in this sub-culture","so what happens next","so the unexpected aftermath"],"idea":"Idea Name: one line on the idea built on that aftermath"},"exaggeration":"the exaggerated visual, one or two sentences","message":"the simple message","heat":1-5,"source":{"publication":"","headline":"","year":"","exact":true|false}}',
    "",
    "Rules:",
    "- A sub-culture is a community with its own language, rituals and status codes. A demographic is not a sub-culture.",
    "- The human truth must be universal and true without the product in the room. No marketing language.",
    "- The insight is the gap between that truth and how this sub-culture actually behaves. Make it surprising and specific. No generic Gen Z platitudes.",
    "- signal: only name hashtags, subreddits, formats or creators' behaviors you are confident exist.",
    "- positionings: exactly two potential strategic positionings for the product that grow out of this insight and its butterfly effect. Each is one punchy line under 12 words that a strategist could put on a slide, and the two take different routes.",
    "- butterfly.chain: exactly three short steps, each starting from the one before (\"so...\"). The third step must be a surprising, concrete consequence, not a restated benefit. butterfly.idea names the idea after that aftermath, the way The Great Chair Shortage does.",
    "- exaggeration: specific props, people, scale and styling in the frame, tied to the butterfly idea. Bold and a little absurd, never a generic lifestyle shot.",
    "- message: plain words, no jargon, under 10 words.",
    "- heat: 5 means culturally loud right now, 1 means an early, small signal.",
    "- source: a real published article that documents this sub-culture or behavior, from press such as The New York Times, The Atlantic, The Guardian, The Cut, Vox, Wired, WSJ, Dazed, i-D, Highsnobiety, Business of Fashion, Vogue Business, The Face, GQ, Polygon, or a well-known newsletter or blog. Cite only pieces you are confident were published. Set exact to true only when you are confident of the headline wording; otherwise describe the piece as closely as you can and set exact to false. Never invent a source. Use a range of publications, none more than twice.",
    seen.length
      ? "- Do not repeat or lightly rework these, already found: " + seen.join("; ") + ". Go to different communities and different truths."
      : "- Cover a wide range of communities.",
  ].join("\n");
}

export default async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });

  // Tolerate a key pasted with stray spaces, line breaks or quotes.
  const key = (Netlify.env.get("ANTHROPIC_API_KEY") || "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!key) return new Response("ANTHROPIC_API_KEY is not set", { status: 503 });

  const pass = Netlify.env.get("ORBIT_PASSCODE");
  if (pass && req.headers.get("x-orbit-pass") !== pass) return new Response("Passcode required", { status: 401 });

  let brief;
  try { brief = await req.json(); } catch (e) { return new Response("Bad request", { status: 400 }); }
  if (!brief || !clip(brief.product, 200).trim()) return new Response("Product is required", { status: 400 });

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: Netlify.env.get("ANTHROPIC_MODEL") || "claude-sonnet-5-5",
      max_tokens: 16000,
      // Sonnet 5.5 thinks silently by default, which looked like a frozen scan.
      // between_tools turns that off so insights start streaming right away.
      thinking: { type: "between_tools" },
      stream: true,
      messages: [{ role: "user", content: buildPrompt(brief) }],
    }),
  });
  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    console.log("Anthropic API error", upstream.status, detail);
    let msg = "error " + upstream.status;
    try { msg = JSON.parse(detail).error.message || msg; } catch (e) { /* keep the status */ }
    // On a rejected key, describe the saved value without revealing it.
    if (upstream.status === 401) {
      msg += ". The ANTHROPIC_API_KEY saved in Netlify is " + key.length + " characters and " +
        (key.startsWith("sk-ant-api") ? "starts with sk-ant-api, so it looks like a key that was deleted, disabled or copied incompletely"
          : key.startsWith("sk-ant-") ? "starts with sk-ant- but not sk-ant-api, so it is a different kind of token, not an API key"
          : "does not start with sk-ant-, so it is not an Anthropic API key") +
        (key.includes("...") || key.includes("\u2026") ? ". It contains dots, which means the shortened preview was copied instead of the full key" : "") + ".";
    }
    return new Response("Anthropic API said: " + msg, { status: 502 });
  }

  // Turn Anthropic's event stream into plain text as it arrives.
  // Problems that happen mid-stream are passed on after an ORBIT_ERROR marker,
  // so the page can show them instead of waiting forever.
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = "";
  const fail = (ctl, msg) => { console.log("Stream problem:", msg); ctl.enqueue(enc.encode("\n[[ORBIT_ERROR]] " + msg + "\n")); };
  const handle = (line, ctl) => {
    if (!line.startsWith("data:")) return;
    let ev;
    try { ev = JSON.parse(line.slice(5)); } catch (e) { return; }
    if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") ctl.enqueue(enc.encode(ev.delta.text));
    else if (ev.type === "error") fail(ctl, "Anthropic API said: " + ((ev.error && ev.error.message) || "stream error"));
    else if (ev.type === "message_delta" && ev.delta && ev.delta.stop_reason === "refusal") fail(ctl, "Claude declined this brief. Try rewording it.");
  };
  const toText = new TransformStream({
    transform(chunk, ctl) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines) handle(line, ctl);
    },
    flush(ctl) { if (buf) handle(buf, ctl); },
  });
  return new Response(upstream.body.pipeThrough(toText), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
};

export const config = { path: "/api/insights" };
