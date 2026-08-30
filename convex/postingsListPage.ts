import { paginationOptsValidator } from 'convex/server';
import { v } from 'convex/values';
import { query } from './_generated/server.js';
import type { Doc, Id } from './_generated/dataModel.js';
import type { QueryCtx } from './_generated/server.js';
import {
  capListPageNumItems,
  decodeSearchListCursor,
  encodeSearchListCursor,
  getLatestRankingForPosting,
  toPostingListRow,
  type PostingListRow,
} from './postingsListHelpers.js';
import { postingTypeFilterValidator, postingTypeSortValidator } from './postingTypeValidators.js';

const listSortValidator = v.union(
  v.literal('discoveredAtDesc'),
  v.literal('rankedAtDesc'),
  v.literal('postedAtDesc'),
  v.literal('scoreDesc'),
  v.literal('archivedAtDesc'),
  postingTypeSortValidator
);

const archiveVisibilityValidator = v.union(
  v.literal('active'),
  v.literal('archived'),
  v.literal('good'),
  v.literal('bad')
);

const applicationStatusLiteralValidator = v.union(
  v.literal('want_to_apply'),
  v.literal('applied'),
  v.literal('interview'),
  v.literal('offer'),
  v.literal('rejected'),
  v.literal('wont_apply')
);

const applicationStatusFilterValidator = v.union(
  v.literal('any'),
  v.literal('unset'),
  applicationStatusLiteralValidator
);

type ListSort =
  | 'discoveredAtDesc'
  | 'rankedAtDesc'
  | 'postedAtDesc'
  | 'scoreDesc'
  | 'archivedAtDesc'
  | 'typeAsc'
  | 'typeDesc';

type ArchiveVisibility = 'active' | 'archived' | 'good' | 'bad';

type ApplicationStatus =
  | 'want_to_apply'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'wont_apply';

type ApplicationStatusFilter = 'any' | 'unset' | ApplicationStatus;

type PostingType = 'developer' | 'support';

type PostingTypeFilter = 'any' | 'unset' | PostingType;

type ListFilterArgs = {
  query?: string;
  source?: string;
  company?: string;
  minScore?: number;
  sort?: ListSort;
  rankStatus?: 'ranked' | 'unranked';
  archiveVisibility?: ArchiveVisibility;
  applicationStatusFilter?: ApplicationStatusFilter;
  postingTypeFilter?: PostingTypeFilter;
  /** Inclusive lower bound on `job_postings.discoveredAt` (Unix ms). */
  discoveredAfter?: number;
  scrapeRunId?: Id<'scrape_runs'>;
};

type ListPageArgs = ListFilterArgs & {
  paginationOpts: { numItems: number; cursor: string | null };
};

function normalizeArchiveVisibility(value: ArchiveVisibility | undefined): ArchiveVisibility {
  return value ?? 'active';
}

function normalizeApplicationStatusFilter(
  value: ApplicationStatusFilter | undefined
): ApplicationStatusFilter {
  return value ?? 'any';
}

function normalizePostingTypeFilter(value: PostingTypeFilter | undefined): PostingTypeFilter {
  return value ?? 'any';
}

function postingMatchesApplicationStatusFilter(
  posting: Doc<'job_postings'>,
  filter: ApplicationStatusFilter
): boolean {
  if (filter === 'any') {
    return true;
  }
  if (filter === 'unset') {
    return posting.applicationStatus === undefined;
  }
  return posting.applicationStatus === filter;
}

function postingMatchesPostingTypeFilter(
  posting: Doc<'job_postings'>,
  filter: PostingTypeFilter
): boolean {
  if (filter === 'any') {
    return true;
  }
  if (filter === 'unset') {
    return posting.postingType === undefined;
  }
  return posting.postingType === filter;
}

function postingTypeSortRank(type: PostingType | undefined, ascending: boolean): number {
  if (type === 'developer') {
    return ascending ? 0 : 1;
  }
  if (type === 'support') {
    return ascending ? 1 : 0;
  }
  return 2;
}

function postingMatchesTextQuery(posting: Doc<'job_postings'>, normalizedQuery: string): boolean {
  return [posting.title, posting.company, posting.location ?? '', posting.descriptionSnippet ?? '']
    .join(' ')
    .toLowerCase()
    .includes(normalizedQuery);
}

function postingMatchesCompanyFilter(posting: Doc<'job_postings'>, company: string | undefined): boolean {
  if (!company) {
    return true;
  }
  return posting.company.trim() === company;
}

function postingMatchesArchiveVisibility(
  posting: Doc<'job_postings'>,
  visibility: ArchiveVisibility
): boolean {
  if (visibility === 'active') {
    return posting.archivedAt === undefined;
  }
  if (visibility === 'archived') {
    return posting.archivedAt !== undefined;
  }
  if (visibility === 'good') {
    return posting.archiveLabel === 'good';
  }
  return posting.archiveLabel === 'bad';
}

function postingMatchesRankFilters(
  posting: Doc<'job_postings'>,
  args: Pick<ListPageArgs, 'minScore' | 'rankStatus'>
): boolean {
  const score = posting.latestScoreOverall;
  const ranked = posting.latestRankedAt !== undefined;
  if (args.minScore !== undefined && (score ?? -1) < args.minScore) {
    return false;
  }
  if (args.rankStatus === 'ranked' && !ranked) {
    return false;
  }
  if (args.rankStatus === 'unranked' && ranked) {
    return false;
  }
  return true;
}

function postingMatchesDiscoveredAfter(
  posting: Doc<'job_postings'>,
  discoveredAfter: number | undefined
): boolean {
  if (discoveredAfter === undefined) {
    return true;
  }
  return posting.discoveredAt >= discoveredAfter;
}

function postingMatchesListFilters(posting: Doc<'job_postings'>, args: ListFilterArgs): boolean {
  const visibility = normalizeArchiveVisibility(args.archiveVisibility);
  if (!postingMatchesArchiveVisibility(posting, visibility)) {
    return false;
  }
  const statusFilter = normalizeApplicationStatusFilter(args.applicationStatusFilter);
  if (!postingMatchesApplicationStatusFilter(posting, statusFilter)) {
    return false;
  }
  const typeFilter = normalizePostingTypeFilter(args.postingTypeFilter);
  if (!postingMatchesPostingTypeFilter(posting, typeFilter)) {
    return false;
  }
  if (!postingMatchesCompanyFilter(posting, args.company)) {
    return false;
  }
  if (!postingMatchesDiscoveredAfter(posting, args.discoveredAfter)) {
    return false;
  }
  return postingMatchesRankFilters(posting, args);
}

function comparePostingsForSort(
  a: Doc<'job_postings'>,
  b: Doc<'job_postings'>,
  sortBy: ListSort
): number {
  if (sortBy === 'typeAsc' || sortBy === 'typeDesc') {
    const ascending = sortBy === 'typeAsc';
    const byType = postingTypeSortRank(a.postingType, ascending) - postingTypeSortRank(b.postingType, ascending);
    if (byType !== 0) {
      return byType;
    }
    return b.discoveredAt - a.discoveredAt;
  }
  if (sortBy === 'archivedAtDesc') {
    return (b.archivedAt ?? -1) - (a.archivedAt ?? -1);
  }
  if (sortBy === 'scoreDesc') {
    return (b.latestScoreOverall ?? -1) - (a.latestScoreOverall ?? -1);
  }
  if (sortBy === 'rankedAtDesc') {
    return (b.latestRankedAt ?? -1) - (a.latestRankedAt ?? -1);
  }
  if (sortBy === 'postedAtDesc') {
    return (b.postedAt ?? -1) - (a.postedAt ?? -1);
  }
  return b.discoveredAt - a.discoveredAt;
}

/**
 * Applies rank-status and min-score filters using denormalized posting fields.
 */
function applyDenormFilters<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  args: Pick<ListPageArgs, 'minScore' | 'rankStatus'>
): T {
  let next = baseQuery;
  if (args.rankStatus === 'ranked') {
    next = next.filter((q) => q.neq(q.field('latestRankedAt'), undefined));
  }
  if (args.rankStatus === 'unranked') {
    next = next.filter((q) => q.eq(q.field('latestRankedAt'), undefined));
  }
  if (args.minScore !== undefined) {
    const minScore = args.minScore;
    next = next.filter((q) => q.gte(q.field('latestScoreOverall'), minScore));
  }
  return next;
}

function applySourceFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  source: string | undefined
): T {
  if (!source) {
    return baseQuery;
  }
  return baseQuery.filter((q) => q.eq(q.field('source'), source));
}

function applyCompanyFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  company: string | undefined
): T {
  if (!company) {
    return baseQuery;
  }
  return baseQuery.filter((q) => q.eq(q.field('company'), company));
}

function applyApplicationStatusFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  filter: ApplicationStatusFilter
): T {
  if (filter === 'any') {
    return baseQuery;
  }
  if (filter === 'unset') {
    return baseQuery.filter((q) => q.eq(q.field('applicationStatus'), undefined));
  }
  return baseQuery.filter((q) => q.eq(q.field('applicationStatus'), filter));
}

function applyPostingTypeFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  filter: PostingTypeFilter
): T {
  if (filter === 'any') {
    return baseQuery;
  }
  if (filter === 'unset') {
    return baseQuery.filter((q) => q.eq(q.field('postingType'), undefined));
  }
  return baseQuery.filter((q) => q.eq(q.field('postingType'), filter));
}

function applyArchiveVisibilityFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  visibility: ArchiveVisibility
): T {
  if (visibility === 'active') {
    return baseQuery.filter((q) => q.eq(q.field('archivedAt'), undefined));
  }
  if (visibility === 'archived') {
    return baseQuery.filter((q) => q.neq(q.field('archivedAt'), undefined));
  }
  if (visibility === 'good') {
    return baseQuery.filter((q) => q.eq(q.field('archiveLabel'), 'good'));
  }
  return baseQuery.filter((q) => q.eq(q.field('archiveLabel'), 'bad'));
}

/**
 * Restricts indexed queries to postings discovered at or after the given timestamp.
 */
function applyDiscoveredAfterFilter<T extends { filter: (fn: (q: FilterApi) => FilterApi) => T }>(
  baseQuery: T,
  discoveredAfter: number | undefined
): T {
  if (discoveredAfter === undefined) {
    return baseQuery;
  }
  return baseQuery.filter((q) => q.gte(q.field('discoveredAt'), discoveredAfter));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FilterApi = any;

async function attachRankingPreviews(
  ctx: QueryCtx,
  postings: Doc<'job_postings'>[]
): Promise<PostingListRow[]> {
  const rows: PostingListRow[] = [];
  for (const posting of postings) {
    const latestRanking = await getLatestRankingForPosting(ctx, posting._id);
    rows.push(toPostingListRow(posting, latestRanking));
  }
  return rows;
}

/**
 * Returns postings matching list filters when a free-text query is set (full scan).
 */
async function collectTextSearchMatches(ctx: QueryCtx, args: ListFilterArgs & { query: string }) {
  const normalizedQuery = args.query.trim().toLowerCase();
  const sourceFiltered = args.source
    ? await ctx.db
        .query('job_postings')
        .withIndex('by_source_external_id', (q) => q.eq('source', args.source!))
        .collect()
    : await ctx.db.query('job_postings').collect();

  const sortBy = args.sort ?? 'discoveredAtDesc';
  return sourceFiltered
    .filter((posting) => postingMatchesTextQuery(posting, normalizedQuery))
    .filter((posting) => postingMatchesListFilters(posting, args))
    .sort((a, b) => comparePostingsForSort(a, b, sortBy));
}

function buildIndexedFilteredQuery(ctx: QueryCtx, args: ListFilterArgs) {
  const sortBy = args.sort ?? 'discoveredAtDesc';
  const visibility = normalizeArchiveVisibility(args.archiveVisibility);
  const statusFilter = normalizeApplicationStatusFilter(args.applicationStatusFilter);
  const typeFilter = normalizePostingTypeFilter(args.postingTypeFilter);
  const company = args.company;
  const source = args.source;

  let baseQuery;
  let companyInIndex = false;
  let sourceInIndex = false;

  if (sortBy === 'archivedAtDesc') {
    if (visibility === 'good') {
      baseQuery = ctx.db
        .query('job_postings')
        .withIndex('by_archive_label_archived_at', (q) => q.eq('archiveLabel', 'good'))
        .order('desc');
    } else if (visibility === 'bad') {
      baseQuery = ctx.db
        .query('job_postings')
        .withIndex('by_archive_label_archived_at', (q) => q.eq('archiveLabel', 'bad'))
        .order('desc');
    } else if (company) {
      baseQuery = ctx.db
        .query('job_postings')
        .withIndex('by_company_archived_at', (q) => q.eq('company', company))
        .order('desc');
      companyInIndex = true;
      baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
    } else {
      baseQuery = ctx.db.query('job_postings').withIndex('by_archived_at').order('desc');
      baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
    }
  } else if (company) {
    if (visibility === 'active') {
      baseQuery = ctx.db
        .query('job_postings')
        .withIndex('by_company', (q) => q.eq('company', company));
      companyInIndex = true;
      baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
    } else {
      baseQuery = ctx.db
        .query('job_postings')
        .withIndex('by_company_archived_at', (q) => q.eq('company', company))
        .order('desc');
      companyInIndex = true;
      baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
    }
  } else if (sortBy === 'scoreDesc') {
    baseQuery = ctx.db.query('job_postings').withIndex('by_latest_score').order('desc');
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  } else if (sortBy === 'rankedAtDesc') {
    baseQuery = ctx.db.query('job_postings').withIndex('by_latest_ranked_at').order('desc');
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  } else if (sortBy === 'postedAtDesc') {
    baseQuery = ctx.db.query('job_postings').withIndex('by_posted_at').order('desc');
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  } else if (sortBy === 'typeAsc' || sortBy === 'typeDesc') {
    baseQuery = ctx.db.query('job_postings').withIndex('by_discovered_at').order('desc');
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  } else if (source) {
    baseQuery = ctx.db
      .query('job_postings')
      .withIndex('by_source_discovered_at', (q) => q.eq('source', source))
      .order('desc');
    sourceInIndex = true;
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  } else {
    baseQuery = ctx.db.query('job_postings').withIndex('by_discovered_at').order('desc');
    baseQuery = applyArchiveVisibilityFilter(baseQuery, visibility);
  }

  let filtered = applyDenormFilters(baseQuery, args);
  filtered = applyApplicationStatusFilter(filtered, statusFilter);
  filtered = applyPostingTypeFilter(filtered, typeFilter);
  filtered = applyDiscoveredAfterFilter(filtered, args.discoveredAfter);
  if (source && !sourceInIndex) {
    filtered = applySourceFilter(filtered, source);
  }
  if (company && !companyInIndex) {
    filtered = applyCompanyFilter(filtered, company);
  }
  return filtered;
}

/**
 * Loads postings linked to a scrape run, applies list filters, sorts (run `discoveredAt` uses join row time).
 */
async function collectScrapeRunMatches(
  ctx: QueryCtx,
  args: ListFilterArgs & { scrapeRunId: Id<'scrape_runs'> }
) {
  const links = await ctx.db
    .query('scrape_run_postings')
    .withIndex('by_scrape_run_id', (q) => q.eq('scrapeRunId', args.scrapeRunId))
    .take(5_000);

  const sortBy = args.sort ?? 'discoveredAtDesc';
  const normalizedQuery = args.query?.trim().toLowerCase();
  const linkDiscoveredAt = new Map<string, number>();
  const postings: Doc<'job_postings'>[] = [];

  for (const link of links) {
    const posting = await ctx.db.get(link.postingId);
    if (!posting) {
      continue;
    }
    if (normalizedQuery && !postingMatchesTextQuery(posting, normalizedQuery)) {
      continue;
    }
    if (!postingMatchesListFilters(posting, args)) {
      continue;
    }
    linkDiscoveredAt.set(posting._id, link.discoveredAt);
    postings.push(posting);
  }

  postings.sort((a, b) => {
    if (sortBy === 'discoveredAtDesc') {
      return (
        (linkDiscoveredAt.get(b._id) ?? b.discoveredAt) - (linkDiscoveredAt.get(a._id) ?? a.discoveredAt)
      );
    }
    return comparePostingsForSort(a, b, sortBy);
  });

  return postings;
}

/**
 * Run-scoped list: filter/sort in memory, paginate with offset cursor (same as text search).
 */
async function listPageForScrapeRun(ctx: QueryCtx, args: ListPageArgs & { scrapeRunId: Id<'scrape_runs'> }) {
  const numItems = capListPageNumItems(args.paginationOpts.numItems);
  const offset = decodeSearchListCursor(args.paginationOpts.cursor);

  const matched = await collectScrapeRunMatches(ctx, args);
  const pagePostings = matched.slice(offset, offset + numItems);
  const page = await attachRankingPreviews(ctx, pagePostings);
  const nextOffset = offset + pagePostings.length;
  const isDone = nextOffset >= matched.length;

  return {
    page,
    isDone,
    continueCursor: isDone ? '' : encodeSearchListCursor(nextOffset),
  };
}

/**
 * Filter path that sorts in memory (type sort has no dedicated index order).
 */
async function listPageWithMemorySort(ctx: QueryCtx, args: ListPageArgs) {
  const numItems = capListPageNumItems(args.paginationOpts.numItems);
  const offset = decodeSearchListCursor(args.paginationOpts.cursor);
  const sortBy = args.sort ?? 'discoveredAtDesc';

  const filtered = buildIndexedFilteredQuery(ctx, args);
  const matched = await filtered.collect();
  matched.sort((a, b) => comparePostingsForSort(a, b, sortBy));

  const pagePostings = matched.slice(offset, offset + numItems);
  const page = await attachRankingPreviews(ctx, pagePostings);
  const nextOffset = offset + pagePostings.length;
  const isDone = nextOffset >= matched.length;

  return {
    page,
    isDone,
    continueCursor: isDone ? '' : encodeSearchListCursor(nextOffset),
  };
}

/**
 * Text search path: scan matching postings, sort in memory, return a manual page slice.
 */
async function listPageWithTextSearch(ctx: QueryCtx, args: ListPageArgs) {
  const numItems = capListPageNumItems(args.paginationOpts.numItems);
  const offset = decodeSearchListCursor(args.paginationOpts.cursor);

  const matched = await collectTextSearchMatches(ctx, { ...args, query: args.query! });
  const pagePostings = matched.slice(offset, offset + numItems);
  const page = await attachRankingPreviews(ctx, pagePostings);
  const nextOffset = offset + pagePostings.length;
  const isDone = nextOffset >= matched.length;

  return {
    page,
    isDone,
    continueCursor: isDone ? '' : encodeSearchListCursor(nextOffset),
  };
}

/**
 * Index-backed paginated list when no free-text query is set.
 */
async function listPageIndexed(ctx: QueryCtx, args: ListPageArgs) {
  const numItems = capListPageNumItems(args.paginationOpts.numItems);
  const filtered = buildIndexedFilteredQuery(ctx, args);

  const result = await filtered.paginate({
    numItems,
    cursor: args.paginationOpts.cursor,
  });

  const page = await attachRankingPreviews(ctx, result.page);
  return {
    page,
    isDone: result.isDone,
    continueCursor: result.continueCursor,
  };
}

const listFilterArgsValidator = {
  pageSize: v.optional(v.number()),
  query: v.optional(v.string()),
  source: v.optional(v.string()),
  company: v.optional(v.string()),
  minScore: v.optional(v.number()),
  sort: v.optional(listSortValidator),
  rankStatus: v.optional(v.union(v.literal('ranked'), v.literal('unranked'))),
  archiveVisibility: v.optional(archiveVisibilityValidator),
  applicationStatusFilter: v.optional(applicationStatusFilterValidator),
  postingTypeFilter: v.optional(postingTypeFilterValidator),
  discoveredAfter: v.optional(v.number()),
  scrapeRunId: v.optional(v.id('scrape_runs')),
};

function normalizeListFilterArgs(args: {
  query?: string;
  source?: string;
  company?: string;
  minScore?: number;
  sort?: ListSort;
  rankStatus?: 'ranked' | 'unranked';
  archiveVisibility?: ArchiveVisibility;
  applicationStatusFilter?: ApplicationStatusFilter;
  postingTypeFilter?: PostingTypeFilter;
  discoveredAfter?: number;
  scrapeRunId?: Id<'scrape_runs'>;
}): ListFilterArgs {
  return {
    query: args.query?.trim() || undefined,
    source: args.source?.trim() || undefined,
    company: args.company?.trim() || undefined,
    minScore: args.minScore,
    sort: args.sort,
    rankStatus: args.rankStatus,
    archiveVisibility: args.archiveVisibility,
    applicationStatusFilter: args.applicationStatusFilter,
    postingTypeFilter: args.postingTypeFilter,
    discoveredAfter: args.discoveredAfter,
    scrapeRunId: args.scrapeRunId,
  };
}

/**
 * Paginated postings list with preview fields only (see DEVELOPMENT.md list contract).
 */
export const listPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    ...listFilterArgsValidator,
  },
  handler: async (ctx, args) => {
    const filterArgs = normalizeListFilterArgs(args);
    const listArgs: ListPageArgs = {
      paginationOpts: {
        numItems: capListPageNumItems(args.paginationOpts.numItems),
        cursor: args.paginationOpts.cursor,
      },
      ...filterArgs,
    };

    if (filterArgs.scrapeRunId) {
      const run = await ctx.db.get(filterArgs.scrapeRunId);
      if (!run) {
        return { page: [], isDone: true, continueCursor: '' };
      }
      return await listPageForScrapeRun(ctx, {
        ...listArgs,
        scrapeRunId: filterArgs.scrapeRunId,
      });
    }

    if (filterArgs.query) {
      return await listPageWithTextSearch(ctx, { ...listArgs, query: filterArgs.query });
    }
    if (filterArgs.sort === 'typeAsc' || filterArgs.sort === 'typeDesc') {
      return await listPageWithMemorySort(ctx, listArgs);
    }
    return await listPageIndexed(ctx, listArgs);
  },
});

/**
 * Count of postings matching the same filters as `listPage` (for page X of Y).
 */
export const listPageCount = query({
  args: listFilterArgsValidator,
  handler: async (ctx, args) => {
    const filterArgs = normalizeListFilterArgs(args);

    if (filterArgs.scrapeRunId) {
      const run = await ctx.db.get(filterArgs.scrapeRunId);
      if (!run) {
        return 0;
      }
      return (await collectScrapeRunMatches(ctx, { ...filterArgs, scrapeRunId: filterArgs.scrapeRunId }))
        .length;
    }

    if (filterArgs.query) {
      const matched = await collectTextSearchMatches(ctx, { ...filterArgs, query: filterArgs.query });
      return matched.length;
    }

    const filtered = buildIndexedFilteredQuery(ctx, filterArgs);
    const rows = await filtered.collect();
    return rows.length;
  },
});
