/** Stored `job_postings.postingType` and run/schedule/preset values (v1 fixed set). */
export const POSTING_TYPE_VALUES = ['developer', 'support'] as const;

export type PostingType = (typeof POSTING_TYPE_VALUES)[number];

/** Human-readable labels for list UI, filters, and run configuration. */
export const POSTING_TYPE_LABELS: Record<PostingType, string> = {
  developer: 'Developer',
  support: 'Support',
};

/**
 * Returns a display label for a posting type, or empty when unset.
 */
export function formatPostingTypeLabel(type: PostingType | undefined | null): string {
  if (!type) {
    return '';
  }
  return POSTING_TYPE_LABELS[type];
}
