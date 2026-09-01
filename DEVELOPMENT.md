# Job Bot — development guide

Technical reference for contributors and agents. End-user setup and workflows live in [README.md](README.md).

When working on Convex code, read [`convex/_generated/ai/guidelines.md`](convex/_generated/ai/guidelines.md) first. Install Convex agent skills with `npx convex ai-files install`.

## Monorepo layout

| Path | Role |
|------|------|
| `apps/web` | React + Vite dashboard |
| `apps/worker` | Scheduler, in-memory queue, scrape orchestration, local HTTP trigger |
| `convex` | Schema and Convex API |
| `packages/shared` | Shared types, settings catalog, source helpers |
| `packages/agent-core` | Chrome/CDP helpers and extractors (used by worker; not a full scrape runtime) |

## Architecture

```mermaid
sequenceDiagram
  participant Web
  participant Convex
  participant Worker
  participant Sources

  Web->>Convex: Queue runs, browse postings
  Convex->>Worker: Queued scrape_runs
  Worker->>Sources: LinkedIn / Remotive / Greenhouse
  Sources->>Worker: Postings
  Worker->>Convex: postings.upsertBatch, runLogs
  Worker->>Convex: ranking.upsertResults
  Convex-->>Web: Reactive queries
```

1. User configures evaluators, sources, and schedules in the web app.
2. Runs enter `scrape_runs` via **Workers** (manual / one-time), **quick run presets** (`run_presets` via `runPresets.runNow`), or **recurring schedules** (`worker_schedules`, enqueued by Convex cron `schedules.tick` every minute).
3. Worker dequeues with bounded concurrency; **LinkedIn runs are serialized** (one Chrome session).
4. Worker scrapes (**linkedin**, **remotive**, **greenhouse** only — see `apps/worker/src/sourceAdapters.ts`).
5. Worker upserts `job_postings` and links rows in `scrape_run_postings`.
6. Post-scrape ranking (unless disabled) scores postings without `latestRankedAt` using the run’s evaluator, else source default, else `WORKER_DEFAULT_EVALUATOR_ID`.
7. Run status and JSON logs stream to Convex; the dashboard subscribes to queries.

**Evaluator resolution for ranking:** `scrape_runs.evaluatorId` → `job_sources.defaultEvaluatorId` → worker env `WORKER_DEFAULT_EVALUATOR_ID`.

## Data model

Schema: [`convex/schema.ts`](convex/schema.ts). Key tables:

| Table | Purpose |
|-------|---------|
| `job_evaluators` | Named profiles (`resumeMarkdown`, `rankingPrompt`, `isActive`, private `notes`) |
| `job_sources` | Per-source enablement and optional `defaultEvaluatorId` |
| `source_presets` | Reusable criteria per source |
| `run_presets` | Saved one-time run configs (source + criteria + evaluator + ranking + posting type) for one-click queueing |
| `worker_schedules` | Recurring runs (daily or interval hours); UI label derived from source + criteria + cadence |
| `scrape_runs` | Run lifecycle, `sourceCriteria`, optional `scheduleId`, `postingType`, ranking batch fields |
| `scrape_run_postings` | Join run ↔ posting (source of truth for `/postings/:runId`) |
| `job_postings` | Deduped by `source` + `externalId`; denormalized `latestScoreOverall` / `latestRankedAt`; optional `postingType`, archive, and application-status fields |
| `job_rankings` | Per-posting scores (`scoreOverall`, rubric fields; no `rank` column) |
| `posting_questions` | Ask-panel Q&A history |
| `posting_cover_letter_outlines` | Cover letter versions; optional `revisedFromId` |
| `ranking_llm_providers` / `ranking_llm_models` | Score / Ask / Cover letter provider catalog |
| `run_log_lines` | Worker JSON logs per run |
| `app_settings` | Global settings map (string values) |
| `worker_settings_env` | Allowlisted worker `.env.local` snapshot for Settings badges |
| `worker_scheduler_status` | Per-`workerId` scheduler heartbeat for Workers page |

`job_postings.scrapeRunId` is the **latest** run that upserted the row; historical run membership is in `scrape_run_postings`.

### Source criteria (code-defined)

See [`convex/sourceContract.ts`](convex/sourceContract.ts):

- **LinkedIn:** optional `search`; optional `location` only when `search` is set (empty search → preferences hub).
- **Remotive:** comma-separated `categories` slugs; empty → all-jobs RSS.
- **Greenhouse:** required `boardToken`; optional `keyword`, `department`, `office`, `includeProspects`.

## Public Convex API (`api.*`)

Regenerated from module exports (see [`convex/_generated/api.d.ts`](convex/_generated/api.d.ts)). Internal helpers use `internal.*` (e.g. `schedules.tick`, backfills).

### Evaluators

- `api.evaluators.get`, `getById`, `list`, `listActive`, `create`, `upsert`, `remove`, `migrateLegacyCriteriaById`
- Personas are Convex `job_evaluators` rows (e.g. **Frontend Dev**, **Support**), each with its own `rankingPrompt` and `resumeMarkdown`. Ranking still uses the shared seven dimension keys (`technicalFit`, `levelRealism`, …) from `packages/shared/src/ranking/rankingDimensions.ts`; prompts change the anchors, not the schema. Checked-in drafts: `ranking-prompt.md` (Frontend Dev), `ranking-prompt-support.md` (Support). Source defaults and `WORKER_DEFAULT_EVALUATOR_ID` stay Frontend Dev unless you select Support per run or manual Score.

### Sources & presets

- `api.sources.list`, `setEnabled`, `defaultEvaluatorForSource`, `setDefaultEvaluator`
- `api.sourcePresets.listBySource`, `create`, `update`, `remove`

### Schedules

- `api.schedules.list`, `get`, `create`, `update`, `setEnabled`, `remove`, `runNow`

### Quick runs

- `api.runPresets.list`, `create`, `update`, `remove`, `runNow`

### Runs & logs

- `api.runs.list`, `get`, `trigger`, `updateQueued`, `updateStatus`, `requestGracefulStop`, `deleteRunWithLogs`, `clearAllRunsAndLogs`
- `api.runs.cancelQueuedLinkedIn`, `bumpQueued` (queue maintenance)
- `api.runLogs.appendBatch`, `listByRun`

### Postings

- `api.postings.list` — legacy full scan; prefer `postingsListPage.listPage`
- `api.postings.listPage`, `listPageCount` — paginated UI list; optional `scrapeRunId` filter for run-scoped pages
- `api.postings.listByScrapeRun` — legacy; UI uses `listPage` + `scrapeRunId` instead
- `api.postings.getDescription`, `getDetail`, `getById`, `count`, `upsertBatch`, `deleteOne`, `clearAll`
- `upsertBatch` accepts optional `postingType` per row (`developer` | `support`); when omitted, type is copied from the linked scrape run

### Archive

- `api.postingArchive.archive`, `unarchive`, `updateArchiveLabel`, `countByCompanyActive`, `countActiveForCompanies`

### Application status

- `api.postingApplication.setStatus` — set or clear `applicationStatus` on a posting (`null` clears). Worker `upsertBatch` does not modify status fields.
- Labels and enum: [`packages/shared/src/postingApplication.ts`](packages/shared/src/postingApplication.ts) — `want_to_apply`, `applied`, `interview`, `offer`, `rejected`, `wont_apply` (`want_to_apply` doubles as bookmark/intent).

### Ranking

- `api.ranking.listForPosting`, `getLatestReasoning`, `recompute`, `upsertResults`
- `api.rankingScorePosting.scoreOnePosting`, `scorePostingsBatch` — OpenAI HTTP from web (one HTTP request **per posting** in batch action)
- `api.rankingLlmCatalog.listForUi`, `replaceCatalog`, `seedCursorCliModelsCatalog` (111 Cursor models)

### Q&A & cover letters

- `api.postingQuestions.listForPosting`, `countForPostings`, `getAskContext`, `askHttp`, `saveAnswer`
- `api.postingCoverLetters.listForPosting`, `countForPostings`, `getCoverLetterContext`, `generateHttp`, `saveTurn`

### Settings & worker status

- `api.appSettings.get`, `getForUi`, `upsert`, `seedMissingSettings`
- `api.workerSettingsEnv.getByWorkerId`, `upsertFromWorker`
- `api.workerScheduler.getStatus`, `upsertStatus`

## Postings list contract (`listPage`)

Constants: [`convex/postingsListHelpers.ts`](convex/postingsListHelpers.ts) — preview ~**140** chars; `paginationOpts.numItems` capped at **100**.

Each row includes posting metadata, truncated `descriptionSnippet`, and latest ranking preview (`scoreOverall`, `criteriaMatchJson`, `dimensionScoresJson`, `redFlags`) when ranked. Omitted from list payload: full description, `reasoningSummary`, `rawPayload`, `model`.

| UI action | Query |
|-----------|--------|
| Description More / Less | `postings.getDescription` |
| Full scores / Summary | `ranking.getLatestReasoning` |
| View modal | `postings.getDetail` |

Filters: `archiveVisibility` (`active` \| `archived` \| `good` \| `bad`), `applicationStatusFilter` (`any` \| `unset` \| status literal), `source`, `company`, `rankStatus`, `minScore`, text `query`, `sort`, optional `discoveredAfter` (Unix ms lower bound on `discoveredAt`; UI presets: all / today / last 7d / last 30d), optional `scrapeRunId`.

## Settings system

- Catalog: [`packages/shared/src/settings/appSettingDefinitions.ts`](packages/shared/src/settings/appSettingDefinitions.ts)
- Factory defaults (seed only): [`packages/shared/src/settings/systemSettingDefaults.ts`](packages/shared/src/settings/systemSettingDefaults.ts)
- Runtime: non-empty **env** overrides Convex `app_settings` on the **worker**; web reads `getForUi` and may use `import.meta.env.VITE_*` for browser-only overrides (e.g. `VITE_WORKER_TRIGGER_URL`).
- `seedMissingSettings` patches **missing keys only** (never overwrites existing values).
- Worker reports allowlisted env keys to `worker_settings_env` on ~30s heartbeat.

## Environment variables

### Infrastructure (not on Settings page)

| Variable | Used by |
|----------|---------|
| `VITE_CONVEX_URL` | Web (`import.meta.env`) |
| `CONVEX_URL` | Worker, scripts |
| `OPENAI_API_KEY` | Convex actions (HTTP Score / Ask / Cover letter) and worker HTTP ranking |
| `LINKEDIN_USER` / `LINKEDIN_PASS` | Worker LinkedIn auto-login (optional) |
| `INDEED_USER` / `INDEED_PASS` | Worker Indeed auto-login (optional; helps with Cloudflare) |
| `CHROME_PATH` | Worker Chrome binary |
| `WORKER_HTTP_TRIGGER_PORT` | Worker local HTTP (e.g. `3999` in `dev:all`) |
| `WORKER_ID` | `worker_scheduler_status` identity (default `default`) |
| `WORKER_MANAGE_CHROME` | `0` = attach to existing Chrome on `WORKER_CHROME_PORT` |
| `WORKER_TRIGGER_URL` | Scripts (full trigger URL override) |
| `TRIGGER_LINKEDIN_RUN_TIMEOUT_MS` | `trigger:linkedin` poll timeout (default 45 min) |
| `TRIGGER_GREENHOUSE_RUN_TIMEOUT_MS` | `trigger:greenhouse` poll timeout (default 10 min) |
| `SCHEDULER_DEBUG`, `ORCHESTRATOR_DEBUG`, `SCRAPE_DEBUG`, `RANK_DEBUG` | Verbose worker debug logs |
| `CURSOR_CLI_ARGS` | Advanced Cursor CLI argv template |

Duplicate `CONVEX_URL` in shell **and** `.env.local` can confuse `npx convex dev` — unset the shell copy or remove the duplicate line.

### Settings-backed keys

All keys in `SYSTEM_SETTING_DEFAULTS` are editable under `/settings` with in-app hints. Notable defaults:

| Key | Default |
|-----|---------|
| `LLM_RANKING_PROVIDER` | `cursor` |
| `LLM_RANKING_CURSOR_CHUNK_SIZE` | `12` (max postings per Cursor CLI invocation; `0` = no chunking) |
| `WORKER_CRON_INTERVAL_MINUTES` | `15` |
| `WORKER_QUEUE_CONCURRENCY` | `2` |
| `WORKER_LINKEDIN_PAGES` | `3` |
| `WORKER_INDEED_PAGES` | `3` |
| `VITE_WORKER_TRIGGER_URL` | `http://127.0.0.1:3999/trigger` |

`LLM_QA_PROVIDER` / `LLM_QA_MODEL` default from ranking settings when empty.

Additional worker-only env vars documented in Settings hints include `WORKER_LINKEDIN_DEBUG_STEPS` / `WORKER_INDEED_DEBUG_STEPS` (`none` \| `coarse` \| `fine`), `LLM_RANKING_CURSOR_*`, and legacy `LLM_RANKING_CURSOR_FILE_EXTRA_TIMEOUT_MS` (mapped to `LLM_RANKING_CURSOR_EXTRA_TIMEOUT_MS` on seed).

## Worker local HTTP (dev)

Bound to `127.0.0.1` when `WORKER_HTTP_TRIGGER_PORT` is set. Unauthenticated; CORS `*`.

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/scheduler` | JSON scheduler status (`curl` debugging; UI uses Convex `workerScheduler.getStatus`) |
| POST | `/trigger` | Run one scheduler tick |
| POST | `/rank-posting` | Cursor score one posting |
| POST | `/rank-postings` | Cursor score many postings (worker may chunk per `LLM_RANKING_CURSOR_CHUNK_SIZE`) |
| GET | `/rank-logs?rankingRunId=` | SSE scoring logs |
| POST | `/ask-posting` | Cursor Q&A |
| GET | `/ask-logs?askRunId=` | SSE Ask logs |
| POST | `/cover-letter-outline` | Cursor cover letter |
| POST | `/ingest-posting` | Extension / manual ingest |

## Ranking behavior

- **Post-scrape (worker):** Cursor CLI and/or HTTP per settings; skips postings that already have `latestRankedAt`.
- **Manual Score (web):**
  - **OpenAI:** `scoreOnePosting` or `scorePostingsBatch` (sequential one HTTP request per posting).
  - **Cursor:** `POST /rank-posting` or `/rank-postings` with optional SSE via `/rank-logs`.
- **`job_rankings`:** `criteriaMatchJson` (`matched` / `unmet` strings), `dimensionScoresJson` (canonical rubric keys), `reasoningSummary` (markdown).
- If logs show `llm.rank.success` then `rank_posting.save_failed`, the CLI succeeded but Convex was unreachable — check `CONVEX_URL` and `npx convex dev`.

## LinkedIn scraping (implementation)

- Implementation: `apps/worker/src/sources/linkedinJobs.ts` (CDP), not `packages/agent-core` alone.
- Profile: `~/.config/job-bot/chrome-profile` or `chrome-profile-<WORKER_ID>` unless `WORKER_CHROME_USER_DATA_DIR` is set.
- Search: UI typeahead `"search in location"` when both set; preferences hub when search empty.
  - Preferences path waits for the “Jobs based on your preferences” module and its “Show all” control
    (`linkedinPreferencesUi.js`) — the jobs shell can look ready from the page title before that card mounts.
  - “Show all” is matched by preferences heading ancestry, `JobSearchOrigin_PREFERENCES_LANDING` +
    `originToLandingJobPostings` href, or SDUI span + `#arrow-right-small` label (not obfuscated classes).
- Descriptions stored as GitHub-flavored markdown in `descriptionSnippet`.
- After each list-card click, the worker polls up to ~4s for the detail pane to match the job id
  (`detailPanelReady`), expands **Show more**, retries extraction once if still empty, and records
  `descriptionCaptureAttempts` / `descriptionMissing` in `rawPayload.extractionDiagnostics`.
- `verifyCaptureIntegrity` rejects stale detail-pane captures when `detailLikelyForJob` is false
  (split-pane search only; standalone `/jobs/view/` pages are exempt).
- Field extraction scopes to active job card + detail pane; diagnostics in `rawPayload.extractionDiagnostics`.
- The **job-capture** extension vendors the same `linkedinScrapeInpage.js` and
  `linkedinScrapeClickTargets.js` modules — keep them in sync when scraping logic changes.
- List click targets: SDUI `SearchResultsMainContent` cards with UUID or `job-card-component-ref-{id}` keys
  (plus dismiss button); legacy `job-card-container` still supported.
- Regression tests: `npm run test:worker` (worker package uses `jsdom`).

## Indeed scraping (implementation)

- Implementation: `apps/worker/src/sources/indeedJobs.ts` (CDP), mirrors the LinkedIn layered module layout.
- Shares the same Chrome/CDP session and exclusive lock as LinkedIn (`withChromeScrapeExclusive`).
- Criteria: **required** `search` (`q`), optional `location` (`l`). Navigates to a constructed
  `https://www.indeed.com/jobs?q=...&l=...` URL after session ready (no preferences-hub path).
- Auth: **requires a signed-in session** before search (Account menu / Sign out / `PPID` cookie).
  Optional `INDEED_USER` / `INDEED_PASS` one-shot form submit; otherwise opens
  `secure.indeed.com/auth` and waits for manual login. Cloudflare often needs headed Chrome
  (`WORKER_CHROME_HEADLESS=0`) and a persistent profile.
- Selectors (see `ex/indeed-jobs.html`): list `#mosaic-provider-jobcards a.jcs-JobTitle[data-jk]`;
  detail `#jobsearch-ViewjobPaneWrapper` / `#jobDescriptionText`; pagination
  `a[data-testid="pagination-page-next"]`.
- Canonical id/url: `jk` hex → `https://www.indeed.com/viewjob?jk={jk}`.
- Modules: `indeedScrapeInpage.js`, `indeedScrapeClickTargets.js`, `indeedScrapeBundle.ts`,
  `indeedSearchCriteria.ts`, `indeedDebugSteps.ts`.
- Settings section `/settings/indeed`: `WORKER_INDEED_PAGES`, `WORKER_INDEED_MAX_POSTINGS`,
  `WORKER_INDEED_DEBUG_STEPS` (Chrome toggles remain under LinkedIn settings).
- The **job-capture** extension also vendors `indeedScrapeInpage.js` /
  `indeedScrapeClickTargets.js` and needs `https://www.indeed.com/*` host permission.
- Regression tests: `indeedScrapeInpage.test.js`, `indeedScrapeBundle.test.js`,
  `indeedSearchCriteria.test.js` (fixture `ex/indeed-jobs.html`).

## Migrations & one-time commands

```bash
# Denormalized latest scores on job_postings (after schema deploy)
npm run backfill:postings-denorm

# Legacy criteriaMatchJson → dimensionScoresJson shape
npm run backfill:ranking-dimensions

# Link existing postings to latest run in scrape_run_postings (history before table not recoverable)
npx convex run internal.postings.backfillScrapeRunPostings

# Stamp postingType on existing job_postings from linked scrape runs (optional defaultType)
npm run backfill:posting-type

# LLM catalog
npm run populate:ranking-catalog
npx convex run rankingLlmCatalog:seedCursorCliModelsCatalog
```

**Evaluator/source cutover:** tables `job_evaluators`, `job_sources`, `source_presets`; uses `evaluatorId`. Stale local data after pulls may need clearing and recreating from the UI.

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run install:all` | Install all workspaces |
| `npm run build` / `typecheck` / `clean` | All workspaces |
| `npm run dev:all` | Convex + web + worker (`WORKER_HTTP_TRIGGER_PORT=3999`, `WORKER_USE_CHROME=1`, `WORKER_CHROME_HEADLESS=0` on worker leg) |
| `npm run trigger:linkedin` | Queue LinkedIn run; optional embedded worker (`--query`, `--location`, `--no-start-worker`, `--skip-worker-build`, `--no-wait`) |
| `npm run trigger:greenhouse` | Queue Greenhouse run (`--board-token` required; `--keyword`, `--department`, `--office`, `--include-prospects`, same worker flags) |
| `npm run populate:ranking-catalog` | OpenAI models + full Cursor catalog → Convex |
| `npm run test:worker` | Worker unit tests |

Per workspace: `npm run dev --workspace @job-bot/web`, `npm run build --workspace @job-bot/worker`, etc.

## Known limitations

- Worker queue is **in-memory** only (not durable across process restarts for in-flight work).
- `packages/agent-core` provides Chrome/CDP utilities and a RemoteOK extractor; **RemoteOK is not** a wired scrape source.
- Local HTTP trigger and Chrome scraping are **dev-oriented** (no production auth hardening).
- LinkedIn automation may conflict with LinkedIn’s terms — use only what you are permitted to use.

## Documentation audit notes (2025)

Corrections applied when splitting from the old README:

- Bulk Score default chunk size is **12** (`LLM_RANKING_CURSOR_CHUNK_SIZE`), not 3; HTTP batch scoring is one API call per posting.
- `packages/agent-core` is not an empty stub; LinkedIn scraping lives in the worker.
- Home dashboard at `/` was added to user docs.
- API list regenerated to include `workerScheduler`, `rankingScorePosting.scorePostingsBatch`, `postingCoverLetters.*`, `evaluators.remove`.
