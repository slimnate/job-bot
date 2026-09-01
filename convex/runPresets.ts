import { v } from "convex/values";
import { internal } from "./_generated/api.js";
import { mutation, query } from "./_generated/server.js";
import {
    normalizeSourceCriteria,
    sourceDefinitions,
    sourceKeyValidator,
} from "./sourceContract.js";
import { ensureEvaluatorIsActive } from "./runConfig.js";
import { postingTypeValidator } from "./postingTypeValidators.js";

import type { Id } from "./_generated/dataModel.js";

/**
 * CRUD + runNow for quick run presets — saved one-time run configurations that
 * can be triggered with a single click from the Workers page.
 */

export const list = query({
    args: {},
    handler: async (ctx) => {
        return await ctx.db
            .query("run_presets")
            .withIndex("by_updated_at")
            .order("desc")
            .take(100);
    },
});

export const create = mutation({
    args: {
        name: v.string(),
        source: sourceKeyValidator,
        sourceCriteria: v.optional(
            v.record(v.string(), v.union(v.string(), v.null())),
        ),
        evaluatorId: v.optional(v.id("job_evaluators")),
        enableRanking: v.boolean(),
        postingType: postingTypeValidator,
    },
    handler: async (ctx, args) => {
        if (!sourceDefinitions[args.source as keyof typeof sourceDefinitions]) {
            throw new Error(`Unsupported source '${args.source}'.`);
        }
        await ensureEvaluatorIsActive(ctx, args.evaluatorId);
        const normalized = normalizeSourceCriteria(
            args.source,
            args.sourceCriteria,
        );
        const now = Date.now();
        return await ctx.db.insert("run_presets", {
            name: args.name.trim() || "Untitled quick run",
            source: args.source,
            sourceCriteria:
                Object.keys(normalized).length > 0 ? normalized : undefined,
            evaluatorId: args.evaluatorId,
            enableRanking: args.enableRanking,
            postingType: args.postingType,
            createdAt: now,
            updatedAt: now,
        });
    },
});

export const update = mutation({
    args: {
        id: v.id("run_presets"),
        name: v.string(),
        source: sourceKeyValidator,
        sourceCriteria: v.optional(
            v.record(v.string(), v.union(v.string(), v.null())),
        ),
        evaluatorId: v.optional(v.union(v.id("job_evaluators"), v.null())),
        enableRanking: v.boolean(),
        postingType: postingTypeValidator,
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db.get(args.id);
        if (!existing) {
            throw new Error("Quick run preset not found.");
        }
        if (!sourceDefinitions[args.source as keyof typeof sourceDefinitions]) {
            throw new Error(`Unsupported source '${args.source}'.`);
        }
        const evaluatorId = args.evaluatorId ?? undefined;
        await ensureEvaluatorIsActive(ctx, evaluatorId);
        const normalized = normalizeSourceCriteria(
            args.source,
            args.sourceCriteria,
        );
        await ctx.db.patch(args.id, {
            name: args.name.trim() || "Untitled quick run",
            source: args.source,
            sourceCriteria:
                Object.keys(normalized).length > 0 ? normalized : undefined,
            evaluatorId,
            enableRanking: args.enableRanking,
            postingType: args.postingType,
            updatedAt: Date.now(),
        });
        return args.id;
    },
});

export const remove = mutation({
    args: {
        id: v.id("run_presets"),
    },
    handler: async (ctx, args) => {
        const existing = await ctx.db.get(args.id);
        if (!existing) {
            return { deleted: false };
        }
        await ctx.db.delete(args.id);
        return { deleted: true };
    },
});

/**
 * Enqueues a one-time run from the saved preset config and wakes the worker.
 * Validates source enablement and evaluator active state at run time (via
 * `internal.runs.enqueueOneTime` → `insertQueuedRun`).
 */
export const runNow = mutation({
    args: {
        id: v.id("run_presets"),
    },
    handler: async (
        ctx,
        args,
    ): Promise<{ runId: Id<"scrape_runs">; source: string }> => {
        const preset = await ctx.db.get(args.id);
        if (!preset) {
            throw new Error("Quick run preset not found.");
        }
        const enqueue: { runId: Id<"scrape_runs">; source: string } =
            await ctx.runMutation(internal.runs.enqueueOneTime, {
                source: preset.source,
                sourceCriteria: preset.sourceCriteria,
                evaluatorId: preset.evaluatorId,
                enableRanking: preset.enableRanking,
                postingType: preset.postingType ?? "developer",
            });
        const now = Date.now();
        await ctx.db.patch(args.id, {
            lastRunAt: now,
            lastRunId: enqueue.runId,
            updatedAt: now,
        });
        await ctx.scheduler.runAfter(0, internal.schedules.wakeWorker, {});
        return enqueue;
    },
});
