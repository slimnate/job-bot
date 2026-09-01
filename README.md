# Job Bot

Job Bot collects job postings from configured sources, stores and deduplicates them in [Convex](https://convex.dev), ranks them with LLM evaluators, and lets you browse, filter, archive, and interact with listings in a web dashboard.

For architecture, APIs, environment reference, and contributor notes, see [DEVELOPMENT.md](DEVELOPMENT.md).

## Prerequisites

- Node.js and npm (monorepo workspaces)
- A Convex project (`npx convex dev`)
- **LinkedIn scraping:** Chrome/Chromium and a signed-in session (visible browser recommended for first setup)
- **Indeed scraping:** same Chrome session; Cloudflare/login often needs a headed window (optional `INDEED_USER` / `INDEED_PASS`)
- **OpenAI scoring / Ask / Cover letter (HTTP path):** `OPENAI_API_KEY` on your Convex deployment
- **Cursor scoring / Ask / Cover letter (CLI path):** `cursor-agent` on the machine running the worker

## Quick start

1. **Install dependencies**

   ```bash
   npm run install:all
   ```

2. **Configure environment** — create `.env.local` at the repo root (minimum):

   | Variable | Purpose |
   |----------|---------|
   | `VITE_CONVEX_URL` | Web app (from Convex dashboard) |
   | `CONVEX_URL` | Worker and scripts (same deployment URL) |

   For OpenAI-based scoring from the Postings page, also set `OPENAI_API_KEY` in the Convex dashboard (Settings → Environment Variables).

   If `npx convex dev` reports duplicate `CONVEX_URL` values, you likely have it in both your shell and `.env.local` — unset the shell copy or remove the duplicate line.

3. **Start Convex** (separate terminal or use step 4):

   ```bash
   npx convex dev
   ```

4. **Run everything locally**

   ```bash
   npm run dev:all
   ```

   This builds shared packages, runs Convex, the web app, and the worker. The worker leg sets `WORKER_HTTP_TRIGGER_PORT=3999`, `WORKER_USE_CHROME=1`, and `WORKER_CHROME_HEADLESS=0` so LinkedIn/Indeed and local triggers work without extra env. Chrome still starts on the **first LinkedIn or Indeed scrape**, not at worker boot.

5. **Open the app** — [http://localhost:5173](http://localhost:5173)

   After first load, open **Settings → Overview** to seed defaults, then configure worker and ranking options (each field has hint text).

## Configuration

### Settings page (`/settings`)

Most behavior is tuned here (stored in Convex `app_settings`). Sections:

- **Overview** — `/settings/overview`
- **Scheduler & queue** — `/settings/scheduler`
- **LinkedIn scraping** — `/settings/linkedin`
- **Indeed scraping** — `/settings/indeed`
- **Remotive scraping** — `/settings/remotive`
- **Ranking defaults** — `/settings/ranking`
- **HTTP / OpenAI** — `/settings/http-openai`
- **Cursor CLI** — `/settings/cursor-cli`
- **Web ↔ worker** — `/settings/web` (includes worker trigger URL for the browser)
- **Advanced** — `/settings/advanced`

When a variable is set to a **non-empty** value in `.env.local` or your shell, it **overrides** the saved UI value on the **worker**. The Settings page shows **Env override** badges when the worker has reported matching keys (heartbeat ~every 30 seconds). Shell exports still beat `.env.local` for the same key.

### Infrastructure environment (not on Settings)

| Variable | Purpose |
|----------|---------|
| `OPENAI_API_KEY` | Convex HTTP Score / Ask / Cover letter |
| `LINKEDIN_USER` / `LINKEDIN_PASS` | Optional one-shot LinkedIn login on the worker host (never stored in Convex) |
| `INDEED_USER` / `INDEED_PASS` | Optional one-shot Indeed login on the worker host (never stored in Convex; helps with Cloudflare) |
| `CHROME_PATH` | Path to Chrome/Chromium |
| `WORKER_HTTP_TRIGGER_PORT` | Local worker HTTP port (3999 in `dev:all`) |
| `WORKER_ID` | Worker identity for scheduler status (default `default`) |

Full lists, debug flags, and defaults: [DEVELOPMENT.md](DEVELOPMENT.md#environment-variables).

### Worker trigger URL (browser)

**Trigger now**, Cursor **Score**, **Ask**, and **Cover letter** from the Postings page need the worker HTTP API reachable from your browser. Set **Settings → Web ↔ worker → Worker trigger URL** (default `http://127.0.0.1:3999/trigger`) or `VITE_WORKER_TRIGGER_URL` in `.env.local` / Vite env. It must match `WORKER_HTTP_TRIGGER_PORT`.

## Features

Navigation: **Postings**, **Sources**, **Workers**, **Evaluators**, **Settings**.

### Home (`/`)

Top-scored postings preview (up to 10) and links to the main sections.

### Evaluators (`/evaluators`)

Named profiles with optional **Resume (Markdown)** and **Evaluation prompt** for ranking. **Notes** are private (not sent to the LLM). **Active** profiles can be selected when queueing runs. The worker fallback evaluator is `WORKER_DEFAULT_EVALUATOR_ID` per machine (Settings or env), not the Active flag alone.

### Postings (`/postings`)

- Filter by source, rank status, archive visibility (**active** / **archived** / **good** / **bad**), application status (including **Want to apply** as bookmark/intent), posting type (**developer** / **support**), min score, and text search; sort by score, dates, type, or archive time
- Paginated list (10 / 20 / 50 / 100 rows per page; default 20, saved in `localStorage`)
- Per row: view, **Score**, application status dropdown, archive (good/bad), **Ask**, **Cover letter**, delete; bulk select and bulk actions
- **Score:** OpenAI (Convex) or Cursor CLI (local worker + live log stream)
- **Ask:** Q&A with markdown answers; OpenAI via Convex or Cursor via worker
- **Cover letter:** versioned terse outlines; revise prior versions; OpenAI or Cursor

### Run jobs (`/postings/:runId`)

Same Postings UI scoped to jobs linked to that scrape run (from **Workers → View Jobs**).

### Workers (`/workers`)

- **Scheduler** panel (live status from Convex; stale if no heartbeat for 90s)
- **Quick runs:** one-click chips that queue a saved run config; create via **Add run → Save as quick run**
- **Add run:** one-time (queued immediately, no saved schedule) or recurring (saved schedule + cron); choose **posting type** (developer or support) per run
- Queue/history: status colors, **View Jobs**, logs, stop, delete
- Legacy URLs `/history` redirect here

### Sources (`/sources`)

Enable/disable sources. **LinkedIn**, **Indeed**, and **Greenhouse** presets (create/edit/duplicate criteria). **Remotive** uses category checkboxes on the Workers queue (no presets).

### Supported scrape sources

| Source | How criteria work |
|--------|-------------------|
| **LinkedIn** | Optional search; optional location only with search; Chrome sign-in required |
| **Indeed** | Required search; optional location; **must sign in** for profile results (headed Chrome; optional `INDEED_USER` / `INDEED_PASS`) |
| **Remotive** | Public RSS; optional category slugs ([category list](https://remotive.com/remote-jobs/rss-feed)) — honor [RSS terms](https://remotive.com/remote-jobs/rss-feed) (link back, credit Remotive) |
| **Greenhouse** | Required board token per run; optional keyword/department/office filters |

## Common workflows

### First-time LinkedIn

1. Use `npm run dev:all` or set **Use Chrome** and **headless off** under Settings → LinkedIn.
2. Queue a LinkedIn run from **Workers**.
3. Sign in in the Chrome window (or set `LINKEDIN_USER` / `LINKEDIN_PASS` once in `.env.local`).
4. Complete CAPTCHA or security checks in the browser if prompted.
5. Later runs reuse the profile under `~/.config/job-bot/chrome-profile` (or `chrome-profile-<WORKER_ID>`).

### First-time Indeed

1. Use the same Chrome settings as LinkedIn (shared profile and CDP session; headless off).
2. Optionally set `INDEED_USER` / `INDEED_PASS` in `.env.local` for one-shot login.
3. Queue an Indeed run from **Workers** with a non-empty **search** (and optional location such as `remote`).
4. The worker opens Indeed auth if you are not signed in — complete Cloudflare / login in the Chrome window (required for profile-personalized results).
5. Tune pagination under Settings → Indeed (`WORKER_INDEED_PAGES`).
### Evaluator → scrape → review

1. Create an **Active** evaluator with resume and ranking prompt.
2. On **Workers**, add a one-time or recurring run (pick source, criteria, evaluator).
3. Open **Postings** or **View Jobs** on the run when it succeeds.
4. **Score** unranked rows or rely on post-scrape ranking (Settings → enable post-scrape LLM ranking).

### Manual scoring

- **OpenAI:** needs `OPENAI_API_KEY` on Convex; multi-select runs one HTTP request **per posting**.
- **Cursor:** needs worker running with HTTP port; multi-select sends one worker request; large sets are chunked (default **12** postings per CLI run — Settings → Cursor CLI).

### Greenhouse board token

| Where you see it | Example | Token |
|------------------|---------|-------|
| Hosted board | `https://boards.greenhouse.io/stripe/jobs/123` | `stripe` |
| Embed | `…/embed/job_board?for=figma` | `figma` |

Paste a full URL into **Board token**; it normalizes to the slug. One company per run (or save a preset on Sources).

### Browser extension ingest

The sibling [oc-job-capture](../oc-job-capture) extension can save the open LinkedIn or Indeed tab via the worker:

1. Run `npm run dev:all`.
2. Load the extension, open a job page, click **Save to job-bot**.

```bash
curl -s -X POST http://127.0.0.1:3999/ingest-posting \
  -H 'Content-Type: application/json' \
  -d '{"source":"linkedin","externalId":"123","url":"https://www.linkedin.com/jobs/view/123/","title":"Test","company":"Co"}'
```

Required: `url`, `title`, `company`; `source` and `externalId` can be derived from LinkedIn/Indeed URLs.

### Populate Score / Ask model lists

```bash
npm run populate:ranking-catalog
# or Cursor models only:
npx convex run rankingLlmCatalog:seedCursorCliModelsCatalog
```

## Useful commands

| Command | Purpose |
|---------|---------|
| `npm run dev:all` | Convex + web + worker for daily dev |
| `npm run trigger:linkedin` | Queue LinkedIn scrape (`--query`, `--location`, `--no-wait`, …) |
| `npm run trigger:greenhouse` | Queue Greenhouse scrape (`--board-token` required) |
| `npm run populate:ranking-catalog` | Refresh provider/model dropdowns |

Run `npm install` at the repo root after pulling dependency changes.

## Operational notes

- **Stop run:** queued → cancelled immediately; in-progress → graceful stop after current scrape/ranking phase.
- **Clear All** (Postings or Workers) runs in batches; very large DBs may need multiple passes.
- **Ranking saved to UI but error shown:** Cursor scored successfully but Convex save failed — keep `npx convex dev` running and check `CONVEX_URL`.
- **LinkedIn:** automation may violate LinkedIn’s terms; use credentials and tooling you are allowed to use.
- **Schema mismatch after pull:** see [DEVELOPMENT.md — Migrations](DEVELOPMENT.md#migrations--one-time-commands).

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for monorepo layout, data model, API list, migrations, and debug environment variables.
