# Young Hero Culture Orbit on Netlify

## What is in this folder

- `public/index.html` is the whole page (logo, fonts and Hyperion included).
- `netlify/edge-functions/insights.js` is the insight engine. It takes the brief, asks Claude through the Anthropic API and streams the insights back.
- `netlify.toml` tells Netlify to publish the `public` folder.

## Before you deploy

Outside claude.ai the page needs its own Anthropic API key to generate insights. Create one at https://console.anthropic.com. Usage is billed to that key.

## Deploy

There are two ways to run it. Pick one.

### Quick way: drag and drop

1. Unzip, then drag only the `public` folder onto Netlify (not the whole `culture-orbit` folder).
2. Open the site and run a search. The page asks for an Anthropic API key and saves it in that browser only.

Each teammate pastes the key once on their own computer. The key is never stored on the site, but anyone you give it to can use it elsewhere, so share it with care.

### Team way: with the built-in engine

The key lives in Netlify and the team never sees it. Netlify does not run functions on drag-and-drop uploads, so this needs GitHub or the Netlify CLI.

**From GitHub**

1. Put this folder in a GitHub repository.
2. In Netlify choose Add new project, then Import an existing project, and pick the repository.
3. Leave the build command empty. The publish folder is read from `netlify.toml`.

**From your computer with the Netlify CLI**

```
npm install -g netlify-cli
cd culture-orbit
netlify deploy --prod
```

Then add the settings below.

## Settings to add in Netlify (team way only)

Project configuration, then Environment variables:

| Name | Needed | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | The key the engine uses. |
| `ORBIT_PASSCODE` | Recommended | A passcode the team types once. Without it, anyone with the link can spend your API credit. |
| `ANTHROPIC_MODEL` | No | Defaults to `claude-sonnet-5-5`. |

Redeploy after adding or changing a variable.

## Not yet tested

The engine was checked against a simulated API response, not against a live Netlify deploy or the live Anthropic API. Run one scan after deploying. If it fails, the red message in the form says why, including any message from the Anthropic API.

## Press sources

Sources are recalled by Claude, not looked up live. Each insight links to a search for the article so it can be confirmed before it goes in a deck.

## Share an orbit with the team

**Share orbit** (bottom bar) saves the current brief and every insight in orbit, kept ones included, and copies a link like `https://yh-culture-orbit.netlify.app/?o=AbC123xyz9`. Whoever opens it sees the same three inputs and the same planets. Opening a link does not run a new search, needs no passcode and spends no API credit. Creating a link needs the team passcode (if `ORBIT_PASSCODE` is set). Each press makes a new link, a snapshot of that moment.

Orbits are stored in the site's Netlify Blobs store `orbit-shares` by `netlify/edge-functions/share.js` (`/api/share`). Blobs is built into Netlify and needs no setup; `package.json` pulls in `@netlify/blobs` for it.

## Culture Leaderboard (`/leaderboard.html`)

A separate page ranking top content and creators on TikTok, Instagram and Reddit, plus a Trends Top 10. It ships with a researched snapshot inside the page.

**Refresh now** (POST `/api/leaderboard`) asks Claude, with web search, to research the current board and rebuild it in one to three minutes. It uses `ANTHROPIC_API_KEY` and the `ORBIT_PASSCODE` (if set), so each refresh spends a little API credit. The newest refresh is saved in that browser. Optional `LEADERBOARD_MODEL` (default `claude-opus-5-5`).

GET `/api/leaderboard` swaps in live Reddit data when the Reddit keys below are set.

| Name | Needed | What it does |
|---|---|---|
| `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET` | For live Reddit | A Reddit API app from reddit.com/prefs/apps. |
| `REDDIT_USER_AGENT` | No | Reddit asks for a descriptive user agent. |



## Creator Finder (`/creators.html`)

Type a niche, such as "flower arrangement creators based in New York", and get a grid of up to 12 creators: name, handle with a link to the profile, main platform, an approximate follower count with where and when it was read, location, a specialty summary and a Young Hero angle. Filter by platform and sort by fit or follower count.

POST `/api/creators` with `{"q": "..."}` asks Claude, with web search, to find them. It streams a dot every few seconds, then `[[DATA]]json` or `[[ERROR]]message`, like the leaderboard refresh. It uses `ANTHROPIC_API_KEY` and the `ORBIT_PASSCODE` (if set), so each search spends a little API credit. The last 12 searches are kept in that browser and reopen for free. `creators.html?q=...` fills in the search box without running it. Optional `CREATORS_MODEL` (default `claude-opus-5-5`).
