import type { Id } from './_generated/dataModel.js';
import type { MutationCtx } from './_generated/server.js';

/**
 * Validates that the given evaluator exists and is marked active.
 * No-op when evaluatorId is undefined (caller intends source/worker default).
 */
export async function ensureEvaluatorIsActive(
  ctx: MutationCtx,
  evaluatorId: Id<'job_evaluators'> | undefined
): Promise<void> {
  if (!evaluatorId) {
    return;
  }
  const evaluator = await ctx.db.get(evaluatorId);
  if (!evaluator) {
    throw new Error('Evaluator not found.');
  }
  if (!evaluator.isActive) {
    throw new Error('That evaluator is not available for worker runs (turn on Active on the Evaluators page).');
  }
}
