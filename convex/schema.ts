import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { dimensionScoresPartialValidator } from './rankingValidators.js';
import { postingTypeValidator } from './postingTypeValidators.js';

export const schemaVersion = 'posting_type_v1';

export default defineSchema({
  job_evaluators: defineTable({
    name: v.string(),
    /** When true, the profile can be selected on queued runs. Worker default evaluator is `WORKER_DEFAULT_EVALUATOR_ID`, not this flag. */
    isActive: v.boolean(),
    /** Private to the user; never sent to the ranking LLM. */
    notes: v.optional(v.string()),
    resumeMarkdown: v.optional(v.string()),
    rankingPrompt: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_is_active', ['isActive'])
    .index('by_updated_at', ['updatedAt']),

  /**
   * Streamed JSON log lines from the worker for a single scrape run (stdout-style `workerLog` output).
   * `seq` is per-run monotonic so the UI can sort even if writes batch at different times.
   */
  run_log_lines: defineTable({
    runId: v.id('scrape_runs'),
    seq: v.number(),
    line: v.string(),
  }).index('by_run_and_seq', ['runId', 'seq']),

  scrape_runs: defineTable({
    evaluatorId: v.optional(v.id('job_evaluators')),
    scheduleId: v.optional(v.id('worker_schedules')),
    triggeredBy: v.optional(v.union(v.literal('manual'), v.literal('schedule'))),
    /** Per-run ranking override. When absent, ranking remains enabled. */
    enableRanking: v.optional(v.boolean()),
    source: v.string(),
    /**
     * Source-specific run criteria (validated by backend source contract).
     * Example for LinkedIn: { search?, location? } — combined in the UI keyword box as "search in location".
     */
    sourceCriteria: v.optional(v.record(v.string(), v.string())),
    /** Job category stamped onto postings discovered during this run. */
    postingType: v.optional(postingTypeValidator),
    linkedinSearchStrategy: v.optional(
      v.union(
        v.literal('ui'),
        v.literal('url_fallback'),
        v.literal('search_url'),
        v.literal('preferences_hub')
      )
    ),
    usedLinkedinUrlFallback: v.optional(v.boolean()),
    linkedinFallbackReason: v.optional(v.string()),
    status: v.union(
      v.literal('queued'),
      /** Legacy in-flight status; new runs use `scraping` / `ranking`. */
      v.literal('running'),
      v.literal('scraping'),
      v.literal('ranking'),
      v.literal('succeeded'),
      v.literal('failed'),
      v.literal('cancelled')
    ),
    /** Set while `status` is `ranking` (Cursor batch index, 1-based). */
    rankingBatchIndex: v.optional(v.number()),
    /** Total Cursor ranking batches for the current ranking phase. */
    rankingBatchTotal: v.optional(v.number()),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    logsSummary: v.optional(v.string()),
    stats: v.optional(
      v.object({
        discoveredCount: v.number(),
        dedupedCount: v.number(),
        insertedCount: v.number(),
        rankedCount: v.number(),
        errorCount: v.number(),
      })
    ),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_status', ['status'])
    .index('by_schedule_and_status', ['scheduleId', 'status'])
    .index('by_source_started_at', ['source', 'startedAt'])
    .index('by_started_at', ['startedAt']),

  job_postings: defineTable({
    source: v.string(),
    externalId: v.string(),
    url: v.string(),
    title: v.string(),
    company: v.string(),
    location: v.optional(v.string()),
    salaryText: v.optional(v.string()),
    /** Full job description (multiline, line breaks preserved). Name kept for worker/API compatibility. */
    descriptionSnippet: v.optional(v.string()),
    postedAt: v.optional(v.number()),
    discoveredAt: v.number(),
    scrapeRunId: v.optional(v.id('scrape_runs')),
    rawPayload: v.optional(v.any()),
    /** Denormalized from latest `job_rankings` row for list sort/filter without N+1 scans. */
    latestScoreOverall: v.optional(v.number()),
    latestRankedAt: v.optional(v.number()),
    /** When set, posting is hidden from the default active list. */
    archivedAt: v.optional(v.number()),
    /** User fit label when archived; required whenever `archivedAt` is set. */
    archiveLabel: v.optional(v.union(v.literal('good'), v.literal('bad'))),
    /** Optional notes captured when archiving (not shown in list v1). */
    archiveNotes: v.optional(v.string()),
    /** User hiring-pipeline status; `want_to_apply` doubles as bookmark/intent. */
    applicationStatus: v.optional(
      v.union(
        v.literal('want_to_apply'),
        v.literal('applied'),
        v.literal('interview'),
        v.literal('offer'),
        v.literal('rejected'),
        v.literal('wont_apply')
      )
    ),
    /** Set whenever `applicationStatus` is assigned or cleared. */
    applicationStatusUpdatedAt: v.optional(v.number()),
    /** Developer vs support (or future types); stamped from the discovering scrape run. */
    postingType: v.optional(postingTypeValidator),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_source_external_id', ['source', 'externalId'])
    .index('by_discovered_at', ['discoveredAt'])
    .index('by_company', ['company'])
    .index('by_latest_score', ['latestScoreOverall'])
    .index('by_latest_ranked_at', ['latestRankedAt'])
    .index('by_source_discovered_at', ['source', 'discoveredAt'])
    .index('by_posted_at', ['postedAt'])
    .index('by_archived_at', ['archivedAt'])
    .index('by_archive_label_archived_at', ['archiveLabel', 'archivedAt'])
    .index('by_company_archived_at', ['company', 'archivedAt'])
    .index('by_application_status', ['applicationStatus'])
    .index('by_application_status_updated_at', ['applicationStatusUpdatedAt']),

  /**
   * Links scrape runs to postings discovered or updated during that run.
   * Source of truth for `/postings/:runId`; `job_postings.scrapeRunId` remains the latest-run pointer only.
   */
  scrape_run_postings: defineTable({
    scrapeRunId: v.id('scrape_runs'),
    postingId: v.id('job_postings'),
    /** When the worker saw this posting during this run (from upsert `discoveredAt`). */
    discoveredAt: v.number(),
    createdAt: v.number(),
  })
    .index('by_scrape_run_id', ['scrapeRunId'])
    .index('by_scrape_run_and_posting', ['scrapeRunId', 'postingId'])
    .index('by_posting_id', ['postingId']),

  job_rankings: defineTable({
    postingId: v.id('job_postings'),
    evaluatorId: v.optional(v.id('job_evaluators')),
    scrapeRunId: v.optional(v.id('scrape_runs')),
    scoreOverall: v.number(),
    model: v.string(),
    reasoningSummary: v.string(),
    /**
     * Green/yellow badge bullets (`matched` / `unmet` string arrays).
     * Stored as `v.any()` so legacy rows with numeric rubric keys can deploy until backfill runs.
     * New writes are normalized to `criteriaMatchValidator` in `ranking.upsertResults`.
     */
    criteriaMatchJson: v.any(),
    /** Canonical rubric dimension scores (see `rankingValidators.ts`). */
    dimensionScoresJson: v.optional(dimensionScoresPartialValidator),
    redFlags: v.optional(v.array(v.string())),
    rankedAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_posting', ['postingId'])
    .index('by_posting_ranked_at', ['postingId', 'rankedAt'])
    .index('by_score', ['scoreOverall']),

  /**
   * Per-posting Q&A history from the Postings page “Ask about this job” panel.
   */
  posting_questions: defineTable({
    postingId: v.id('job_postings'),
    question: v.string(),
    answer: v.string(),
    /** Catalog provider key, e.g. `openai`, `cursor`. */
    providerKey: v.string(),
    /** API / CLI model id passed to the provider. */
    model: v.string(),
    status: v.union(v.literal('completed'), v.literal('failed')),
    errorMessage: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_posting_created_at', ['postingId', 'createdAt']),

  /**
   * Per-posting cover letter outline versions from the Postings page Cover letter panel.
   */
  posting_cover_letter_outlines: defineTable({
    postingId: v.id('job_postings'),
    /** User prompt for this version — initial instructions or a revision request. */
    userMessage: v.string(),
    /** Generated or revised outline markdown. */
    outline: v.string(),
    /** Catalog provider key, e.g. `openai`, `cursor`. */
    providerKey: v.string(),
    /** API / CLI model id passed to the provider. */
    model: v.string(),
    status: v.union(v.literal('completed'), v.literal('failed')),
    errorMessage: v.optional(v.string()),
    /** When set, this version revises the linked parent outline. */
    revisedFromId: v.optional(v.id('posting_cover_letter_outlines')),
    createdAt: v.number(),
  }).index('by_posting_created_at', ['postingId', 'createdAt']),

  /**
   * User-managed source enablement state; accepted criteria fields remain code-defined.
   */
  job_sources: defineTable({
    source: v.string(),
    displayName: v.string(),
    isEnabled: v.boolean(),
    /** Default ranking evaluator for runs of this source when `scrape_runs.evaluatorId` is unset. */
    defaultEvaluatorId: v.optional(v.id('job_evaluators')),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_source', ['source'])
    .index('by_enabled_and_source', ['isEnabled', 'source']),

  /**
   * User-managed reusable criteria combinations for a source.
   * For LinkedIn: optional `search`; optional `location` (only used when search is set).
   */
  source_presets: defineTable({
    source: v.string(),
    name: v.string(),
    sourceCriteria: v.record(v.string(), v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_source_and_updated_at', ['source', 'updatedAt'])
    .index('by_source_and_name', ['source', 'name']),

  /**
   * A saved one-time run configuration that can be queued with one click from
   * the Workers page. Criteria are stored already normalized (no
   * `source_presets` reference) so quick runs survive preset deletion.
   */
  run_presets: defineTable({
    name: v.string(),
    source: v.string(),
    sourceCriteria: v.optional(v.record(v.string(), v.string())),
    evaluatorId: v.optional(v.id('job_evaluators')),
    enableRanking: v.boolean(),
    /** Job category copied onto runs queued from this preset. */
    postingType: v.optional(postingTypeValidator),
    lastRunAt: v.optional(v.number()),
    lastRunId: v.optional(v.id('scrape_runs')),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_updated_at', ['updatedAt']),

  /**
   * User-defined recurring schedules that enqueue scrape runs in Convex.
   */
  worker_schedules: defineTable({
    /**
     * Legacy display name. No longer set on new rows; the UI derives a label
     * from source + criteria + cadence. Kept optional for back-compat with
     * existing rows.
     */
    name: v.optional(v.string()),
    isEnabled: v.boolean(),
    source: v.string(),
    sourcePresetId: v.optional(v.id('source_presets')),
    sourceCriteria: v.optional(v.record(v.string(), v.string())),
    evaluatorId: v.optional(v.id('job_evaluators')),
    /** Per-schedule ranking toggle; copied onto each queued run. */
    enableRanking: v.boolean(),
    /** Job category copied onto runs enqueued from this schedule. */
    postingType: v.optional(postingTypeValidator),
    schedule: v.union(
      v.object({
        kind: v.literal('daily'),
        /** Local 24h time in `HH:mm` format. */
        timeOfDay: v.string(),
        timezone: v.string(),
      }),
      v.object({
        kind: v.literal('interval'),
        intervalHours: v.number(),
      })
    ),
    nextRunAt: v.number(),
    lastTriggeredAt: v.optional(v.number()),
    lastRunId: v.optional(v.id('scrape_runs')),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_enabled_and_next_run', ['isEnabled', 'nextRunAt'])
    .index('by_updated_at', ['updatedAt']),

  /**
   * LLM vendors for manual posting score (UI + scripts). `surface` tells the web app where execution runs.
   */
  ranking_llm_providers: defineTable({
    /** Stable id, e.g. `openai`, `cursor`. */
    key: v.string(),
    displayName: v.string(),
    /** `convex_http`: OpenAI-compatible API from a Convex action. `worker_cursor`: Cursor CLI on the local worker. */
    surface: v.union(v.literal('convex_http'), v.literal('worker_cursor')),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_key', ['key']),

  /** Models offered per provider (`providerKey` matches `ranking_llm_providers.key`). */
  ranking_llm_models: defineTable({
    providerKey: v.string(),
    /** Value passed to the provider API / CLI (e.g. `gpt-4.1-mini`, `auto`). */
    apiModelId: v.string(),
    displayName: v.string(),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_provider_key', ['providerKey']),

  /**
   * Persisted scheduler status for a worker process. Singleton row per `workerId`
   * (default `'default'`); the worker writes on start/stop/tick boundaries plus a
   * 30s heartbeat interval so the dashboard can render a reactive view and detect
   * stale/dead workers via `now - heartbeatAt`.
   *
   * Field shape mirrors `WorkerSchedulerStatus` in `apps/worker/src/scheduler.ts`
   * so the worker can serialize directly. Nullable runtime fields use
   * `v.union(..., v.null())` instead of optionals to keep the JSON one-to-one
   * across wire/storage.
   */
  worker_scheduler_status: defineTable({
    workerId: v.string(),
    intervalMs: v.number(),
    intervalMinutes: v.number(),
    runOnStart: v.boolean(),
    schedulerStartedAt: v.union(v.number(), v.null()),
    lastIntervalRingAt: v.union(v.number(), v.null()),
    lastTickCompletedAt: v.union(v.number(), v.null()),
    lastTickTrigger: v.union(v.string(), v.null()),
    lastTickDurationMs: v.union(v.number(), v.null()),
    lastTickQueueSnapshot: v.union(
      v.object({ queued: v.number(), running: v.number() }),
      v.null()
    ),
    nextIntervalTickAt: v.union(v.number(), v.null()),
    timerActive: v.boolean(),
    tickInFlight: v.boolean(),
    lastTickFailedAt: v.union(v.number(), v.null()),
    lastTickError: v.union(v.string(), v.null()),
    /** Wall-clock time of the last heartbeat write; used client-side to detect a dead worker. */
    heartbeatAt: v.number(),
    updatedAt: v.number(),
  }).index('by_worker_id', ['workerId']),

  /**
   * Global app configuration (Settings page). Values are strings; parsers live in @job-bot/shared.
   * Env vars override stored values at runtime when non-empty.
   */
  app_settings: defineTable({
    scope: v.literal('global'),
    values: v.record(v.string(), v.string()),
    updatedAt: v.number(),
  }).index('by_scope', ['scope']),

  /**
   * Allowlisted env vars present on a worker host (from `.env.local`), reported on heartbeat.
   * Used by the Settings UI for Env override badges; worker values win over Convex runtime env.
   */
  worker_settings_env: defineTable({
    workerId: v.string(),
    envOverrides: v.record(v.string(), v.string()),
    /** Wall-clock time the worker last reported (for staleness hints). */
    reportedAt: v.number(),
    updatedAt: v.number(),
  }).index('by_worker_id', ['workerId']),
});
