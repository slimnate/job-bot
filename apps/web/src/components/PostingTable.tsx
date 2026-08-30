import { useEffect, useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';

import { api } from '../../../../convex/_generated/api.js';
import type { Id } from '../../../../convex/_generated/dataModel.js';
import { formatHumanizedTime } from '../lib/time';
import { MarkdownContent } from './MarkdownContent.js';
import { PostingAskPanel } from './PostingAskPanel.js';
import { PostingCoverLetterPanel } from './PostingCoverLetterPanel.js';
import { ArchiveLabelSplitButton } from './ArchiveLabelSplitButton.js';
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_VALUES,
  formatApplicationStatusLabel,
  formatPostingTypeLabel,
  type ApplicationStatus,
} from '@job-bot/shared';
import {
  DimensionScoresCompactTable,
  type DimensionScoresRecord,
} from '../lib/dimensionScoresTable.js';
import {
  parseReasoningScoreTable,
  scoreCellToPercent,
  toPillItems,
} from '../lib/parseReasoningScoreTable.js';

export type PostingTableRow = FunctionReturnType<typeof api.postings.listPage>['page'][number];

const formatDateTime = (timestamp?: number): string => {
  if (!timestamp) {
    return '-';
  }
  return new Date(timestamp).toLocaleString();
};

const formatOverallScore = (score?: number | null): string => {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return '-';
  }
  return `${score}/100`;
};

/** Suffix for the Cover letter expander when prior versions exist, e.g. " · 2 versions". */
function formatCoverLetterCountSuffix(count: number): string {
  if (count <= 0) {
    return '';
  }
  return count === 1 ? ' · 1 version' : ` · ${count} versions`;
}

/** Suffix for the Ask expander when prior questions exist, e.g. " · 2 questions". */
function formatAskQuestionCountSuffix(count: number): string {
  if (count <= 0) {
    return '';
  }
  return count === 1 ? ' · 1 question' : ` · ${count} questions`;
}

type PostingExpandToggleProps = {
  expanded: boolean;
  onToggle: () => void;
  expandLabel: string;
  collapseLabel: string;
  expandAriaLabel: string;
  collapseAriaLabel: string;
};

/** Compact expand/collapse control with chevron; verbose labels live in aria-label only. */
function PostingExpandToggle({
  expanded,
  onToggle,
  expandLabel,
  collapseLabel,
  expandAriaLabel,
  collapseAriaLabel,
}: PostingExpandToggleProps) {
  return (
    <button
      type='button'
      className={['posting-expand-toggle', expanded ? 'posting-expand-toggle--expanded' : '']
        .filter(Boolean)
        .join(' ')}
      onClick={onToggle}
      aria-expanded={expanded}
      aria-label={expanded ? collapseAriaLabel : expandAriaLabel}
    >
      <span className='posting-expand-toggle__label'>{expanded ? collapseLabel : expandLabel}</span>
      <span className='posting-expand-toggle__chevron' aria-hidden='true' />
    </button>
  );
}

const getScoreColorClass = (score?: number | null): string => {
  if (typeof score !== 'number' || Number.isNaN(score)) {
    return 'posting-item__score--neutral';
  }
  if (score >= 80) {
    return 'posting-item__score--green';
  }
  if (score >= 70) {
    return 'posting-item__score--blue';
  }
  if (score >= 60) {
    return 'posting-item__score--yellow';
  }
  return 'posting-item__score--red';
};

type PostingDescriptionProps = {
  postingId: Id<'job_postings'>;
  descriptionSnippet: string;
};

/**
 * LinkedIn descriptions scraped after the markdown change use **bold** and `-` lists.
 * Older plain-text rows keep pre-wrap rendering.
 */
function looksLikeStoredMarkdown(text: string): boolean {
  return /(\*\*.+\*\*|^-\s+.)/m.test(text);
}

/**
 * List description with lazy fetch when the server-truncated snippet is expanded.
 */
function PostingDescription({ postingId, descriptionSnippet }: PostingDescriptionProps) {
  const [expanded, setExpanded] = useState(false);
  const isTruncated = descriptionSnippet.endsWith('…');
  const fullDescription = useQuery(
    api.postings.getDescription,
    expanded && isTruncated ? { postingId } : 'skip'
  );

  const displayText = expanded
    ? (fullDescription?.descriptionSnippet ?? descriptionSnippet).trim() || '-'
    : descriptionSnippet.trim() || '-';

  if (!descriptionSnippet.trim() && !expanded) {
    return (
      <div className='posting-item__description'>
        <p className='posting-item__description-text'>-</p>
      </div>
    );
  }

  const wrapperClass = [
    'posting-item__description',
    isTruncated ? 'posting-item__description--expandable' : '',
    isTruncated && expanded ? 'posting-item__description--expanded' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={wrapperClass}>
      {looksLikeStoredMarkdown(displayText) ? (
        <MarkdownContent
          value={displayText === '-' ? null : displayText}
          className='posting-item__description-md'
          emptyFallback='-'
        />
      ) : (
        <p className='posting-item__description-text'>{displayText}</p>
      )}
      {isTruncated ? (
        <PostingExpandToggle
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
          expandLabel='More'
          collapseLabel='Less'
          expandAriaLabel='Show full job description'
          collapseAriaLabel='Show less of job description'
        />
      ) : null}
    </div>
  );
}

type ReasoningScoreTableProps = {
  reasoningSummary: string;
};

function ReasoningFallback({ content }: { content: string }) {
  return <MarkdownContent value={content} className='posting-item__reasoning' />;
}

function ReasoningScoreTable({ reasoningSummary }: ReasoningScoreTableProps) {
  const parsed = useMemo(() => parseReasoningScoreTable(reasoningSummary), [reasoningSummary]);

  if (!parsed) {
    return <ReasoningFallback content={reasoningSummary.trim()} />;
  }

  const { rows, remainderMarkdown } = parsed;

  return (
    <div className='posting-item__score-table-wrap'>
      <table className='posting-score-table posting-score-table--expanded' aria-label='Scoring breakdown'>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.name}-${index}`}>
              <td className='posting-score-table__criteria'>{row.name}</td>
              <td
                className={`posting-score-table__score ${getScoreColorClass(scoreCellToPercent(row.score))}`}
              >
                {row.score}
              </td>
              <td>{row.details ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {remainderMarkdown ? (
        <MarkdownContent
          value={remainderMarkdown}
          className='posting-item__reasoning posting-item__reasoning--remainder'
        />
      ) : null}
    </div>
  );
}

/** Max flag pills shown before the “N more” expand control. */
const FLAG_ROW_VISIBLE_COUNT = 3;

type CollapsibleBadgeRowProps = {
  /** Screen-reader label only (green / yellow / red flags). */
  ariaLabel: string;
  items: string[];
  badgeClass: string;
};

function CollapsibleBadgeRow({ ariaLabel, items, badgeClass }: CollapsibleBadgeRowProps) {
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) {
    return null;
  }

  const hiddenCount = expanded ? 0 : Math.max(0, items.length - FLAG_ROW_VISIBLE_COUNT);
  const visibleItems = expanded ? items : items.slice(0, FLAG_ROW_VISIBLE_COUNT);

  return (
    <div
      className={`posting-flag-row ${expanded ? 'posting-flag-row--expanded' : 'posting-flag-row--collapsed'}`}
      aria-label={ariaLabel}
    >
      <span className='posting-flag-row__badges'>
        {visibleItems.map((item, index) => (
          <span
            key={`${item}-${index}`}
            className={`posting-item__criteria-badge posting-item__criteria-badge--${badgeClass}`}
            title={item}
          >
            {item}
          </span>
        ))}
        {hiddenCount > 0 ? (
          <button
            type='button'
            className='posting-flag-row__more posting-item__criteria-badge'
            onClick={() => setExpanded(true)}
            aria-expanded={false}
          >
            {hiddenCount} more
          </button>
        ) : null}
        {expanded && items.length > FLAG_ROW_VISIBLE_COUNT ? (
          <button
            type='button'
            className='posting-flag-row__more posting-item__criteria-badge'
            onClick={() => setExpanded(false)}
            aria-expanded={true}
          >
            Show less
          </button>
        ) : null}
      </span>
    </div>
  );
}

type RankingPreview = NonNullable<PostingTableRow['latestRanking']>;

type RankingDetailsProps = {
  postingId: Id<'job_postings'>;
  ranking: RankingPreview | null;
};

/**
 * Ranking section: compact dimension strip from list payload; full table via lazy query on expand.
 */
function RankingDetails({ postingId, ranking }: RankingDetailsProps) {
  const [scoringExpanded, setScoringExpanded] = useState(false);
  const reasoningPayload = useQuery(
    api.ranking.getLatestReasoning,
    scoringExpanded ? { postingId } : 'skip'
  );

  if (!ranking) {
    return (
      <div className='posting-item__ranking'>
        <p className='posting-item__ranking-empty'>Not ranked yet</p>
      </div>
    );
  }

  const criteriaMatch =
    ranking.criteriaMatchJson &&
    typeof ranking.criteriaMatchJson === 'object' &&
    !Array.isArray(ranking.criteriaMatchJson)
      ? (ranking.criteriaMatchJson as Record<string, unknown>)
      : null;

  const matchedItems = criteriaMatch ? toPillItems(criteriaMatch.matched) : [];
  const unmetItems = criteriaMatch ? toPillItems(criteriaMatch.unmet) : [];
  const redFlagItems = ranking.redFlags ?? [];
  const dimensionScores = (ranking.dimensionScoresJson ?? undefined) as DimensionScoresRecord | undefined;
  const hasCompactScores = Boolean(dimensionScores && Object.keys(dimensionScores).length > 0);

  return (
    <div className='posting-item__ranking'>
      {scoringExpanded ? (
        reasoningPayload === undefined ? (
          <p className='posting-item__ranking-empty'>Loading scoring details…</p>
        ) : reasoningPayload?.reasoningSummary ? (
          <ReasoningScoreTable reasoningSummary={reasoningPayload.reasoningSummary} />
        ) : (
          <p className='posting-item__ranking-empty'>No reasoning available.</p>
        )
      ) : hasCompactScores ? (
        <DimensionScoresCompactTable scores={dimensionScores!} getScoreColorClass={getScoreColorClass} />
      ) : null}
      <PostingExpandToggle
        expanded={scoringExpanded}
        onToggle={() => setScoringExpanded((v) => !v)}
        expandLabel='Full scores'
        collapseLabel='Summary'
        expandAriaLabel='Show full scoring breakdown'
        collapseAriaLabel='Show compact scoring summary'
      />
      <CollapsibleBadgeRow ariaLabel='Green flags' items={matchedItems} badgeClass='matched' />
      <CollapsibleBadgeRow ariaLabel='Yellow flags' items={unmetItems} badgeClass='unmet' />
      <CollapsibleBadgeRow ariaLabel='Red flags' items={redFlagItems} badgeClass='red' />
    </div>
  );
}

type ViewPostingModalProps = {
  postingId: Id<'job_postings'>;
  title: string;
  onClose: () => void;
};

function ViewPostingModal({ postingId, title, onClose }: ViewPostingModalProps) {
  const detail = useQuery(api.postings.getDetail, { postingId });
  const [rawJsonCopyStatus, setRawJsonCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const rawPostingJson = useMemo(
    () => (detail ? JSON.stringify(detail, null, 2) : ''),
    [detail]
  );

  useEffect(() => {
    setRawJsonCopyStatus('idle');
  }, [postingId]);

  const copyRawPostingJson = async () => {
    if (!rawPostingJson) {
      return;
    }
    try {
      await navigator.clipboard.writeText(rawPostingJson);
      setRawJsonCopyStatus('copied');
      window.setTimeout(() => setRawJsonCopyStatus('idle'), 2000);
    } catch {
      setRawJsonCopyStatus('error');
      window.setTimeout(() => setRawJsonCopyStatus('idle'), 3000);
    }
  };

  const posting = detail?.posting;
  const latestRanking = detail?.latestRanking;

  return (
    <div className='modal-overlay' onClick={onClose} role='presentation'>
      <div className='modal-card' onClick={(event) => event.stopPropagation()} role='dialog' aria-modal='true'>
        <div className='modal-header'>
          <h3>{title}</h3>
          <button type='button' onClick={onClose}>
            Close
          </button>
        </div>
        <div className='modal-body'>
          {detail === undefined ? (
            <p className='posting-list-empty'>Loading…</p>
          ) : !posting ? (
            <p className='posting-list-empty'>Posting not found.</p>
          ) : (
            <>
              <dl className='details-grid'>
                <dt>Company</dt>
                <dd>{posting.company}</dd>
                <dt>Location</dt>
                <dd>{posting.location ?? '-'}</dd>
                <dt>Source</dt>
                <dd>{posting.source}</dd>
                <dt>External ID</dt>
                <dd>{posting.externalId}</dd>
                <dt>Posted</dt>
                <dd>{formatDateTime(posting.postedAt)}</dd>
                <dt>Discovered</dt>
                <dd>{formatDateTime(posting.discoveredAt)}</dd>
                <dt>Latest score</dt>
                <dd>{latestRanking?.scoreOverall ?? '-'}</dd>
                <dt>Latest reasoning</dt>
                <dd>
                  <MarkdownContent
                    value={latestRanking?.reasoningSummary}
                    className='details-grid__markdown'
                  />
                </dd>
                <dt>Created</dt>
                <dd>{formatDateTime(posting.createdAt)}</dd>
                <dt>Updated</dt>
                <dd>{formatDateTime(posting.updatedAt)}</dd>
                <dt>Run ID</dt>
                <dd>{posting.scrapeRunId ?? '-'}</dd>
                <dt>URL</dt>
                <dd>
                  <a className='posting-external-link' href={posting.url} target='_blank' rel='noreferrer'>
                    {posting.url}
                  </a>
                </dd>
                <dt>Salary</dt>
                <dd>{posting.salaryText ?? '-'}</dd>
                <dt>Description</dt>
                <dd className='details-grid__description-full'>
                  <MarkdownContent
                    value={posting.descriptionSnippet}
                    className='details-grid__markdown'
                  />
                </dd>
              </dl>
              <details>
                <summary>Raw JSON</summary>
                <div className='raw-json-toolbar'>
                  <button type='button' onClick={() => void copyRawPostingJson()}>
                    {rawJsonCopyStatus === 'copied'
                      ? 'Copied'
                      : rawJsonCopyStatus === 'error'
                        ? 'Copy failed — try again'
                        : 'Copy to clipboard'}
                  </button>
                </div>
                <pre className='run-log-dump'>{rawPostingJson}</pre>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type PostingTableProps = {
  postings: PostingTableRow[] | undefined;
  emptyMessage?: string;
  viewingArchived?: boolean;
  deletingPostingId?: string | null;
  archiveBusyPostingId?: string | null;
  onDeletePosting?: (posting: PostingTableRow) => Promise<void>;
  onArchivePosting?: (posting: PostingTableRow, label: 'good' | 'bad') => Promise<void>;
  onUnarchivePosting?: (posting: PostingTableRow) => Promise<void>;
  onChangeArchiveLabel?: (posting: PostingTableRow, label: 'good' | 'bad') => Promise<void>;
  onViewActiveForCompany?: (company: string) => void;
  activeCompanyCounts?: Record<string, number>;
  onOpenScoreDialog?: (posting: PostingTableRow) => void;
  selectedPostingIds?: Set<string>;
  onTogglePostingSelection?: (postingId: string, checked: boolean) => void;
  /** Per-posting question counts for Ask button labels. */
  questionCounts?: Record<string, number>;
  /** Per-posting cover letter version counts for Cover letter button labels. */
  coverLetterCounts?: Record<string, number>;
  /** Worker base URL (no `/trigger`) for Cursor Ask path. */
  workerTriggerBaseUrl?: string | null;
  applicationBusyPostingId?: string | null;
  onSetApplicationStatus?: (
    posting: PostingTableRow,
    status: ApplicationStatus | null
  ) => Promise<void>;
};

function applicationStatusBadgeClass(status: ApplicationStatus | undefined): string {
  if (!status) {
    return 'posting-application-badge';
  }
  return `posting-application-badge posting-application-badge--${status}`;
}

function archiveLabelBadgeClass(label: 'good' | 'bad' | undefined): string {
  if (label === 'good') {
    return 'posting-archive-badge posting-archive-badge--good';
  }
  if (label === 'bad') {
    return 'posting-archive-badge posting-archive-badge--bad';
  }
  return 'posting-archive-badge';
}

export function PostingTable({
  postings,
  emptyMessage = 'No postings match these filters.',
  viewingArchived = false,
  deletingPostingId,
  archiveBusyPostingId,
  onDeletePosting,
  onArchivePosting,
  onUnarchivePosting,
  onChangeArchiveLabel,
  onViewActiveForCompany,
  activeCompanyCounts,
  onOpenScoreDialog,
  selectedPostingIds,
  onTogglePostingSelection,
  questionCounts,
  coverLetterCounts,
  workerTriggerBaseUrl = null,
  applicationBusyPostingId,
  onSetApplicationStatus,
}: PostingTableProps) {
  const showActions = Boolean(
    onDeletePosting ||
      onOpenScoreDialog ||
      onArchivePosting ||
      onUnarchivePosting ||
      onChangeArchiveLabel
  );
  const showStatusControl = Boolean(onSetApplicationStatus);
  const showSelection = Boolean(onTogglePostingSelection);
  const showControlsBar = showSelection || showStatusControl || showActions;
  const showAsk = Boolean(onDeletePosting || onOpenScoreDialog);
  const showCoverLetter = Boolean(onDeletePosting || onOpenScoreDialog);
  const [selectedPostingId, setSelectedPostingId] = useState<Id<'job_postings'> | null>(null);
  const [selectedPostingTitle, setSelectedPostingTitle] = useState('');
  const [expandedAskIds, setExpandedAskIds] = useState<Set<string>>(new Set());
  const [expandedCoverLetterIds, setExpandedCoverLetterIds] = useState<Set<string>>(new Set());

  const closeModal = () => {
    setSelectedPostingId(null);
    setSelectedPostingTitle('');
  };

  const openModal = (posting: PostingTableRow) => {
    setSelectedPostingId(posting._id);
    setSelectedPostingTitle(posting.title);
  };

  const toggleAskPanel = (postingId: string) => {
    setExpandedAskIds((prev) => {
      const next = new Set(prev);
      if (next.has(postingId)) {
        next.delete(postingId);
      } else {
        next.add(postingId);
      }
      return next;
    });
  };

  const toggleCoverLetterPanel = (postingId: string) => {
    setExpandedCoverLetterIds((prev) => {
      const next = new Set(prev);
      if (next.has(postingId)) {
        next.delete(postingId);
      } else {
        next.add(postingId);
      }
      return next;
    });
  };

  const onDelete = async (posting: PostingTableRow) => {
    const confirmed = window.confirm(`Delete '${posting.title}' from postings?`);
    if (!confirmed) {
      return;
    }
    if (!onDeletePosting) {
      return;
    }
    await onDeletePosting(posting);
    if (selectedPostingId === posting._id) {
      closeModal();
    }
  };

  const onArchive = async (posting: PostingTableRow, label: 'good' | 'bad') => {
    if (!onArchivePosting) {
      return;
    }
    await onArchivePosting(posting, label);
    if (selectedPostingId === posting._id) {
      closeModal();
    }
  };

  const onUnarchive = async (posting: PostingTableRow) => {
    if (!onUnarchivePosting) {
      return;
    }
    await onUnarchivePosting(posting);
    if (selectedPostingId === posting._id) {
      closeModal();
    }
  };

  const onToggleArchiveLabel = async (posting: PostingTableRow, label: 'good' | 'bad') => {
    if (!onChangeArchiveLabel || posting.archiveLabel === label) {
      return;
    }
    await onChangeArchiveLabel(posting, label);
  };

  const onApplicationStatusChange = async (
    posting: PostingTableRow,
    value: string
  ) => {
    if (!onSetApplicationStatus) {
      return;
    }
    const nextStatus: ApplicationStatus | null =
      value === '' ? null : (value as ApplicationStatus);
    if (nextStatus === posting.applicationStatus) {
      return;
    }
    await onSetApplicationStatus(posting, nextStatus);
  };

  const onBookmarkToggle = async (posting: PostingTableRow) => {
    if (!onSetApplicationStatus) {
      return;
    }
    const bookmarked = posting.applicationStatus === 'want_to_apply';
    await onSetApplicationStatus(posting, bookmarked ? null : 'want_to_apply');
  };

  const rowBusy = (postingId: string) =>
    deletingPostingId === postingId ||
    archiveBusyPostingId === postingId ||
    applicationBusyPostingId === postingId;

  const hasRows = Boolean(postings?.length);

  return (
    <>
      <div className='table-wrapper'>
        {hasRows ? (
          <ul className='posting-list'>
            {postings!.map((posting) => {
              const scoreOverall = posting.latestRanking?.scoreOverall;
              const scoreColorClass = getScoreColorClass(scoreOverall);
              const askCount =
                questionCounts !== undefined ? (questionCounts[posting._id] ?? 0) : undefined;
              const askCountSuffix =
                askCount !== undefined ? formatAskQuestionCountSuffix(askCount) : '';
              const askExpanded = expandedAskIds.has(posting._id);
              const askToggleBase = askExpanded ? 'Hide questions' : 'Ask about this job';
              const askToggleAriaLabel =
                askCount !== undefined && askCount > 0
                  ? `${askToggleBase}, ${askCount} previous ${askCount === 1 ? 'question' : 'questions'}`
                  : askToggleBase;
              const coverLetterCount =
                coverLetterCounts !== undefined ? (coverLetterCounts[posting._id] ?? 0) : undefined;
              const coverLetterCountSuffix =
                coverLetterCount !== undefined
                  ? formatCoverLetterCountSuffix(coverLetterCount)
                  : '';
              const coverLetterExpanded = expandedCoverLetterIds.has(posting._id);
              const coverLetterToggleBase = coverLetterExpanded ? 'Hide cover letter' : 'Cover letter';
              const coverLetterToggleAriaLabel =
                coverLetterCount !== undefined && coverLetterCount > 0
                  ? `${coverLetterToggleBase}, ${coverLetterCount} ${coverLetterCount === 1 ? 'version' : 'versions'}`
                  : coverLetterToggleBase;
              const activeCountForCompany = activeCompanyCounts?.[posting.company];
              return (
                <li key={posting._id}>
                  <article className='posting-item' aria-label={`Posting: ${posting.title}`}>
                    {showControlsBar ? (
                      <div className='posting-item__controls'>
                        {showSelection || showStatusControl ? (
                          <span className='posting-item__controls-leading'>
                            {showSelection ? (
                              <span className='posting-item__controls-selection'>
                                <input
                                  type='checkbox'
                                  aria-label={`Select ${posting.title}`}
                                  checked={Boolean(selectedPostingIds?.has(posting._id))}
                                  onChange={(event) =>
                                    onTogglePostingSelection?.(posting._id, event.target.checked)
                                  }
                                />
                              </span>
                            ) : null}
                            {showStatusControl ? (
                              <select
                                className='posting-application-status-select'
                                aria-label={`Application status for ${posting.title}`}
                                value={posting.applicationStatus ?? ''}
                                disabled={rowBusy(posting._id)}
                                onChange={(event) =>
                                  void onApplicationStatusChange(posting, event.target.value)
                                }
                              >
                                <option value=''>No status</option>
                                {APPLICATION_STATUS_VALUES.map((status) => (
                                  <option key={status} value={status}>
                                    {APPLICATION_STATUS_LABELS[status]}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                            {showStatusControl ? (
                              <button
                                type='button'
                                className={`posting-bookmark-btn${
                                  posting.applicationStatus === 'want_to_apply'
                                    ? ' posting-bookmark-btn--active'
                                    : ''
                                }`}
                                aria-label={
                                  posting.applicationStatus === 'want_to_apply'
                                    ? `Remove bookmark for ${posting.title}`
                                    : `Bookmark ${posting.title} (want to apply)`
                                }
                                aria-pressed={posting.applicationStatus === 'want_to_apply'}
                                disabled={rowBusy(posting._id)}
                                onClick={() => void onBookmarkToggle(posting)}
                              >
                                <span className='posting-bookmark-btn__icon' aria-hidden='true'>
                                  {posting.applicationStatus === 'want_to_apply' ? '★' : '☆'}
                                </span>
                              </button>
                            ) : null}
                          </span>
                        ) : null}
                        {showActions ? (
                          <span className='posting-item__controls-actions'>
                            <button type='button' onClick={() => openModal(posting)}>
                              View
                            </button>
                            {onOpenScoreDialog ? (
                              <button
                                type='button'
                                className='btn-success'
                                onClick={() => onOpenScoreDialog(posting)}
                              >
                                Score
                              </button>
                            ) : null}
                            {onArchivePosting ? (
                              <ArchiveLabelSplitButton
                                disabled={rowBusy(posting._id)}
                                busy={archiveBusyPostingId === posting._id}
                                onSelect={(archiveLabel) => void onArchive(posting, archiveLabel)}
                              />
                            ) : null}
                            {onUnarchivePosting ? (
                              <button
                                type='button'
                                onClick={() => void onUnarchive(posting)}
                                disabled={rowBusy(posting._id)}
                              >
                                {archiveBusyPostingId === posting._id ? 'Working…' : 'Unarchive'}
                              </button>
                            ) : null}
                            {onChangeArchiveLabel ? (
                              <ArchiveLabelSplitButton
                                label='Label'
                                disabled={rowBusy(posting._id)}
                                busy={archiveBusyPostingId === posting._id}
                                disableGoodOption={posting.archiveLabel === 'good'}
                                disableBadOption={posting.archiveLabel === 'bad'}
                                onSelect={(archiveLabel) =>
                                  void onToggleArchiveLabel(posting, archiveLabel)
                                }
                              />
                            ) : null}
                            {onDeletePosting ? (
                              <button
                                type='button'
                                className='btn-danger'
                                onClick={() => void onDelete(posting)}
                                disabled={rowBusy(posting._id)}
                              >
                                {deletingPostingId === posting._id ? 'Deleting…' : 'Delete'}
                              </button>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className='posting-item__meta'>
                      {viewingArchived && posting.archiveLabel ? (
                        <span
                          className={`posting-item__meta-field ${archiveLabelBadgeClass(posting.archiveLabel)}`}
                        >
                          {posting.archiveLabel === 'good' ? 'Good fit' : 'Bad fit'}
                        </span>
                      ) : null}
                      {posting.applicationStatus ? (
                        <span
                          className={`posting-item__meta-field ${applicationStatusBadgeClass(posting.applicationStatus)}`}
                        >
                          {formatApplicationStatusLabel(posting.applicationStatus)}
                        </span>
                      ) : null}
                      {posting.postingType ? (
                        <span className='posting-item__meta-field posting-item__meta-type'>
                          {formatPostingTypeLabel(posting.postingType)}
                        </span>
                      ) : null}
                      <span className={`posting-item__meta-field posting-item__meta-score ${scoreColorClass}`}>
                        {formatOverallScore(scoreOverall)}
                      </span>
                      <span className='posting-item__meta-field posting-item__meta-role-company'>
                        <a
                          className='posting-external-link'
                          href={posting.url}
                          target='_blank'
                          rel='noreferrer'
                        >
                          {posting.title}
                        </a>
                        {` - ${posting.company}`}
                      </span>
                      <span className='posting-item__meta-field'>
                        <span className='posting-item__meta-label'>Salary</span> {posting.salaryText ?? '-'}
                      </span>
                      <span className='posting-item__meta-field'>
                        <span className='posting-item__meta-label'>Source</span> {posting.source}
                      </span>
                      <span className='posting-item__meta-field'>
                        <span className='posting-item__meta-label'>Location</span>{' '}
                        {posting.location ?? '-'}
                      </span>
                      <span className='posting-item__meta-field posting-item__meta-time'>
                        <span className='posting-item__meta-label'>Ranked</span>{' '}
                        {formatHumanizedTime(posting.latestRanking?.rankedAt)}
                      </span>
                      <span className='posting-item__meta-field posting-item__meta-time'>
                        <span className='posting-item__meta-label'>Discovered</span>{' '}
                        {formatHumanizedTime(posting.discoveredAt)}
                      </span>
                      {viewingArchived && posting.archivedAt ? (
                        <span className='posting-item__meta-field posting-item__meta-time'>
                          <span className='posting-item__meta-label'>Archived</span>{' '}
                          {formatHumanizedTime(posting.archivedAt)}
                        </span>
                      ) : null}
                      {viewingArchived &&
                      onViewActiveForCompany &&
                      activeCountForCompany !== undefined &&
                      activeCountForCompany > 0 ? (
                        <span className='posting-item__meta-field posting-item__meta-employer-active'>
                          <button
                            type='button'
                            className='posting-employer-active-link'
                            onClick={() => onViewActiveForCompany(posting.company)}
                          >
                            {activeCountForCompany} active from this employer
                          </button>
                        </span>
                      ) : null}
                    </div>
                    <PostingDescription
                      postingId={posting._id}
                      descriptionSnippet={posting.descriptionSnippet}
                    />
                    <RankingDetails postingId={posting._id} ranking={posting.latestRanking} />
                    {showCoverLetter ? (
                      <div
                        className={[
                          'posting-item__cover-letter-wrap',
                          coverLetterExpanded ? 'posting-item__cover-letter-wrap--open' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {coverLetterExpanded ? (
                          <PostingCoverLetterPanel
                            postingId={posting._id}
                            workerTriggerBaseUrl={workerTriggerBaseUrl}
                          />
                        ) : null}
                        <button
                          type='button'
                          className='posting-item__cover-letter-toggle'
                          onClick={() => toggleCoverLetterPanel(posting._id)}
                          aria-expanded={coverLetterExpanded}
                          aria-controls={`posting-cover-letter-panel-${posting._id}`}
                          aria-label={coverLetterToggleAriaLabel}
                        >
                          <span className='posting-item__cover-letter-toggle-text'>
                            {coverLetterToggleBase}
                            {coverLetterCountSuffix ? (
                              <span className='posting-item__cover-letter-count'>
                                {coverLetterCountSuffix}
                              </span>
                            ) : null}
                          </span>
                          {coverLetterCount !== undefined && coverLetterCount > 0 ? (
                            <span className='posting-item__cover-letter-badge' aria-hidden='true'>
                              {coverLetterCount}
                            </span>
                          ) : null}
                          <span className='posting-item__cover-letter-chevron' aria-hidden='true' />
                        </button>
                      </div>
                    ) : null}
                    {showAsk ? (
                      <div
                        className={[
                          'posting-item__ask-wrap',
                          askExpanded ? 'posting-item__ask-wrap--open' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {askExpanded ? (
                          <PostingAskPanel
                            postingId={posting._id}
                            workerTriggerBaseUrl={workerTriggerBaseUrl}
                          />
                        ) : null}
                        <button
                          type='button'
                          className='posting-item__ask-toggle'
                          onClick={() => toggleAskPanel(posting._id)}
                          aria-expanded={askExpanded}
                          aria-controls={`posting-ask-panel-${posting._id}`}
                          aria-label={askToggleAriaLabel}
                        >
                          <span className='posting-item__ask-toggle-text'>
                            {askToggleBase}
                            {askCountSuffix ? (
                              <span className='posting-item__ask-count'>{askCountSuffix}</span>
                            ) : null}
                          </span>
                          {askCount !== undefined && askCount > 0 ? (
                            <span className='posting-item__ask-badge' aria-hidden='true'>
                              {askCount}
                            </span>
                          ) : null}
                          <span className='posting-item__ask-chevron' aria-hidden='true' />
                        </button>
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className='posting-list-empty'>{emptyMessage}</p>
        )}
      </div>
      {selectedPostingId ? (
        <ViewPostingModal postingId={selectedPostingId} title={selectedPostingTitle} onClose={closeModal} />
      ) : null}
    </>
  );
}
