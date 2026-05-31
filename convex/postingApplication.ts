import { v } from 'convex/values';
import { mutation } from './_generated/server.js';

const applicationStatusValidator = v.union(
  v.literal('want_to_apply'),
  v.literal('applied'),
  v.literal('interview'),
  v.literal('offer'),
  v.literal('rejected'),
  v.literal('wont_apply')
);

/**
 * Sets or clears the user application pipeline status on a posting.
 * Pass `null` for `status` to clear (unset). Worker upserts do not modify these fields.
 */
export const setStatus = mutation({
  args: {
    postingId: v.id('job_postings'),
    status: v.union(applicationStatusValidator, v.null()),
  },
  handler: async (ctx, args) => {
    const posting = await ctx.db.get(args.postingId);
    if (!posting) {
      throw new Error('Posting not found.');
    }

    const now = Date.now();
    if (args.status === null) {
      await ctx.db.patch(args.postingId, {
        applicationStatus: undefined,
        applicationStatusUpdatedAt: undefined,
        updatedAt: now,
      });
      return { updated: true, applicationStatus: undefined };
    }

    await ctx.db.patch(args.postingId, {
      applicationStatus: args.status,
      applicationStatusUpdatedAt: now,
      updatedAt: now,
    });
    return { updated: true, applicationStatus: args.status };
  },
});
