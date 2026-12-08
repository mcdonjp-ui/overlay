# overlay

Overlay 4.1.3: a private sports-picks site (NFL, college football, NBA, college basketball, NHL) that runs as one Cloudflare Worker.

- `worker.js` is the whole site, built and ready to go. Paste it into a Cloudflare Worker (or deploy it with wrangler).
- `overlay-4.1.3.zip` is the full source: `src/` (worker and page code, the sport models), `build.mjs` (run `node build.mjs` to rebuild `dist/worker.js`), the tests, and a longer README. Edit the source and rebuild rather than editing `worker.js` by hand.

## Setup

Add these as Secrets on the Worker (Settings, then Variables and Secrets), then deploy:

| Name | What it is |
| --- | --- |
| `SITE_PASSWORD` | The password you type to get in |
| `ODDS_API_KEY` | Your key from the-odds-api.com |
| `ANTHROPIC_API_KEY` | Optional. Your Claude API key; the written breakdowns stay off without it |

Optional bindings: a KV namespace bound as `CACHE` (saves Odds API credits) and a D1 database bound as `DB` (turns on the pick tracker).
