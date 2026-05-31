/** Stored `job_postings.applicationStatus` values (v1 minimal set). */
export const APPLICATION_STATUS_VALUES = [
  'want_to_apply',
  'applied',
  'interview',
  'offer',
  'rejected',
  'wont_apply',
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUS_VALUES)[number];

/** Human-readable labels for list UI and filters. */
export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  want_to_apply: 'Want to apply',
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  wont_apply: "Won't apply",
};

/**
 * Returns a display label for a posting application status, or empty when unset.
 */
export function formatApplicationStatusLabel(
  status: ApplicationStatus | undefined | null
): string {
  if (!status) {
    return '';
  }
  return APPLICATION_STATUS_LABELS[status];
}
