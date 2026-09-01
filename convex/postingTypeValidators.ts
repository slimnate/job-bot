import { v } from 'convex/values';

/** Canonical posting type literals stored on runs and postings. */
export const postingTypeValidator = v.union(v.literal('developer'), v.literal('support'));

export const postingTypeFilterValidator = v.union(
  v.literal('any'),
  v.literal('unset'),
  v.literal('developer'),
  v.literal('support')
);

export const postingTypeSortValidator = v.union(v.literal('typeAsc'), v.literal('typeDesc'));
