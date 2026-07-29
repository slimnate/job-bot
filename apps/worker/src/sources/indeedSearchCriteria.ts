export type IndeedSearchCriteria = {
  search: string;
  location: string;
  /** Encoded Indeed jobs SERP URL (`q` + optional `l`). */
  jobsUrl: string;
};

/**
 * Builds `https://www.indeed.com/jobs?q=...&l=...` from search criteria.
 * Requires a non-empty search term; location may be empty (omits `l` when blank).
 */
export function buildIndeedJobsUrl(search: string, location: string): string {
  const trimmedSearch = search.trim();
  if (!trimmedSearch) {
    throw new Error('Indeed scrape requires a non-empty search criteria field.');
  }
  const params = new URLSearchParams();
  params.set('q', trimmedSearch);
  const trimmedLocation = location.trim();
  if (trimmedLocation) {
    params.set('l', trimmedLocation);
  }
  return `https://www.indeed.com/jobs?${params.toString()}`;
}

/**
 * Resolves Indeed run criteria. Search is required; location is optional.
 */
export function resolveIndeedSearchCriteria(
  sourceCriteria?: Record<string, string>
): IndeedSearchCriteria {
  const search = sourceCriteria?.search?.trim() ?? '';
  if (!search) {
    throw new Error('Indeed scrape requires a non-empty search criteria field.');
  }
  const location = sourceCriteria?.location?.trim() ?? '';
  return {
    search,
    location,
    jobsUrl: buildIndeedJobsUrl(search, location),
  };
}
