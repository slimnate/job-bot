import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { IndeedDebugSteps } from './indeedDebugSteps.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Browser-side helper bundle (injected before the async scrape driver).
 * Kept as a `.js` file so the same source runs in Node tests (jsdom) and in CDP `evaluate`.
 */
function loadIndeedScrapeInpageSource(): string {
  return readFileSync(join(__dirname, 'indeedScrapeInpage.js'), 'utf8');
}

function loadIndeedScrapeClickTargetsSource(): string {
  return readFileSync(join(__dirname, 'indeedScrapeClickTargets.js'), 'utf8');
}

/**
 * Browser-side async scrape for Indeed jobs search results (split-pane list/detail).
 *
 * @param maxPages How many results pages to walk (clamped by the caller, typically from `WORKER_INDEED_PAGES`).
 * @param maxCollectedJobs Optional cap for collected postings; when undefined, collection is unbounded.
 * @param listResultsUrl URL to return to after accidental full-page /viewjob navigation.
 */
export function buildIndeedJobsListScrapeExpression(
  debugMode: IndeedDebugSteps,
  maxPages: number,
  maxCollectedJobs: number | undefined,
  listResultsUrl?: string
): string {
  const DEBUG = JSON.stringify(debugMode);
  const pages = Math.max(1, Math.floor(maxPages));
  const maxCollectedJobsLiteral =
    maxCollectedJobs === undefined ? 'null' : String(Math.max(1, Math.floor(maxCollectedJobs)));
  const listResultsUrlLiteral =
    listResultsUrl && listResultsUrl.trim().length > 0
      ? JSON.stringify(listResultsUrl.trim())
      : 'null';
  const INPAGE = loadIndeedScrapeInpageSource();
  const CLICK_TARGETS = loadIndeedScrapeClickTargetsSource();
  return `(async () => {
    ${INPAGE}
    ${CLICK_TARGETS}
    const indeed = globalThis.__jobBotIndeedScrape;
    const ct = globalThis.__jobBotIndeedClickTargets;
    const DEBUG = ${DEBUG};
    const MAX_PAGES = ${pages};
    const MAX_COLLECTED_JOBS = ${maxCollectedJobsLiteral};
    const na = indeed.na;
    /** Avoid pathological DOM dumps; full text is still very large vs. a short snippet. */
    const DESCRIPTION_MAX_STORE_CHARS = 200000;

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    const aborted = () => Boolean(window.__jobBotScrape && window.__jobBotScrape.abortRequested);
    const finishEarly = () =>
      Boolean(window.__jobBotScrape && window.__jobBotScrape.finishEarlyRequested);

    const collected = [];
    const seenJobIds = new Set();

    const scrapeStopped = () => {
      if (aborted()) return { aborted: true, jobs: collected };
      if (finishEarly()) return { jobs: collected, finishEarly: true };
      return null;
    };

    /** Pushes scrape counters into the injected overlay badges (no-op if overlay lacks updateScrapeStats). */
    function syncScrapeStats(onPageCount, pageIdx) {
      try {
        if (
          !window.__jobBotScrape ||
          typeof window.__jobBotScrape.updateScrapeStats !== 'function'
        ) {
          return;
        }
        window.__jobBotScrape.updateScrapeStats({
          scraped: collected.length,
          onPage: onPageCount,
          pageIndex: pageIdx,
          maxPages: MAX_PAGES,
          maxCollectedJobs: MAX_COLLECTED_JOBS,
        });
      } catch (e) {}
    }

    /** Blocks until user resumes or scrape stops (abort / finish early). */
    async function waitIfPaused() {
      const tickMs = 200;
      for (;;) {
        const st = scrapeStopped();
        if (st) return;
        var bot = window.__jobBotScrape;
        if (!bot || !bot.paused) return;
        await sleep(tickMs);
      }
    }

    async function waitMajor(stepLabel) {
      if (DEBUG === 'none') return;
      if (!window.__jobBotScrape || typeof window.__jobBotScrape.waitStep !== 'function') return;
      try {
        await window.__jobBotScrape.waitStep({ stepLabel: stepLabel });
      } catch (e) {
        throw e;
      }
    }

    async function waitFine(jobTitle, descriptionPreview) {
      if (DEBUG !== 'fine') return;
      try {
        const marker = document.createElement('div');
        marker.setAttribute('data-job-bot-fine-log', '1');
        marker.textContent = JSON.stringify({
          jobTitle: jobTitle,
          descriptionPreview: descriptionPreview,
        });
        marker.style.display = 'none';
        const mount = document.body || document.documentElement;
        if (mount) mount.appendChild(marker);
      } catch (e) {}
      if (!window.__jobBotScrape || typeof window.__jobBotScrape.waitStep !== 'function') return;
      await window.__jobBotScrape.waitStep({
        stepLabel: 'After job capture',
        jobTitle: jobTitle,
        descriptionPreview: descriptionPreview,
      });
    }

    function descriptionPreviewFromFull(text) {
      const oneLine = indeed.normalizeInline(text || '');
      if (!oneLine) return 'N/A';
      if (oneLine.length <= 100) return oneLine;
      return oneLine.slice(0, 100) + '…';
    }

    function clipDescriptionForStorage(multiline) {
      const t = (multiline || '').trim();
      if (!t) return '';
      if (t.length <= DESCRIPTION_MAX_STORE_CHARS) return t;
      return (
        t.slice(0, DESCRIPTION_MAX_STORE_CHARS).replace(/\\s+$/, '') +
        '\\n\\n[Description truncated by job-bot storage limit]'
      );
    }

    const LIST_RESULTS_URL = ${listResultsUrlLiteral};
    let listNavRecoveryCount = 0;

    const getScrollableResultsContainer = () => ct.getScrollableResultsContainer(document);
    const getClickableTargets = () => ct.getClickableTargets(document);

    const isFullJobViewPathname = () => {
      const path = window.location.pathname || '';
      return /\\/viewjob/i.test(path);
    };

    /** Returns to split-pane search URL when a click navigated to a standalone viewjob page. */
    async function recoverListResultsIfNeeded(jobIdForUrl) {
      if (!LIST_RESULTS_URL || !isFullJobViewPathname()) return false;
      try {
        const url = new URL(LIST_RESULTS_URL, window.location.origin);
        if (jobIdForUrl) {
          url.searchParams.set('vjk', String(jobIdForUrl));
        }
        window.location.assign(url.toString());
        listNavRecoveryCount += 1;
        await sleep(2400);
        return true;
      } catch (e) {
        return false;
      }
    }

    const clickJobsNextPage = () => {
      const nextBtn = ct.getNextPageControl(document);
      if (!nextBtn) return false;
      if (nextBtn.getAttribute('aria-disabled') === 'true') return false;
      nextBtn.click();
      return true;
    };

    try {
      if (LIST_RESULTS_URL && isFullJobViewPathname()) {
        await recoverListResultsIfNeeded(null);
      }

      for (let pageIndex = 1; pageIndex <= MAX_PAGES; pageIndex += 1) {
        {
          const st = scrapeStopped();
          if (st) return st;
        }

        await waitIfPaused();

        if (pageIndex > 1) {
          await waitMajor('Before Next page (' + (pageIndex - 1) + '→' + pageIndex + ')');
          {
            const st = scrapeStopped();
            if (st) return st;
          }
          const clickedNext = clickJobsNextPage();
          if (!clickedNext) break;
          await sleep(2600);
        }

        const clickedKeys = new Set();
        const maxRounds = 14;
        const listContainer = getScrollableResultsContainer();

        for (let round = 0; round < maxRounds; round += 1) {
          {
            const st = scrapeStopped();
            if (st) return st;
          }

          const targets = getClickableTargets();
          syncScrapeStats(targets.length, pageIndex);
          await waitIfPaused();

          for (const target of targets) {
            {
              const st = scrapeStopped();
              if (st) return st;
            }

            const href = target.getAttribute('href') || target.href || '';
            const jk = ct.jobIdFromNode(target) || indeed.extractJobIdFromHref(href);
            const key = jk + '::' + href;
            if (clickedKeys.has(key)) continue;
            clickedKeys.add(key);

            await waitIfPaused();

            target.scrollIntoView({ block: 'center', behavior: 'instant' });
            target.click();

            await sleep(2200);
            {
              const st = scrapeStopped();
              if (st) return st;
            }

            const preDetailsJobId = indeed.getCurrentJobId(window) || jk;
            if (await recoverListResultsIfNeeded(preDetailsJobId)) {
              {
                const st = scrapeStopped();
                if (st) return st;
              }
              continue;
            }

            const expectedJobId =
              indeed.getCurrentJobId(window) ||
              ct.jobIdFromNode(target) ||
              indeed.extractJobIdFromHref(href);

            let detailRoot = indeed.findJobDetailRoot(document);
            const pollMs = 200;
            const pollMaxMs = 4000;
            for (let waited = 0; waited < pollMaxMs; waited += pollMs) {
              detailRoot = indeed.findJobDetailRoot(document);
              if (
                expectedJobId &&
                indeed.detailPanelReady(document, expectedJobId, detailRoot, {
                  requireDescription: false,
                })
              ) {
                break;
              }
              {
                const st = scrapeStopped();
                if (st) return st;
              }
              await sleep(pollMs);
            }

            const descEl =
              (detailRoot && detailRoot.querySelector('#jobDescriptionText')) ||
              document.querySelector('#jobDescriptionText');
            if (descEl) {
              descEl.scrollIntoView({ block: 'center', behavior: 'instant' });
            }
            await sleep(400);

            let descriptionCaptureAttempts = 0;
            let details = null;
            for (let attempt = 0; attempt < 2; attempt += 1) {
              descriptionCaptureAttempts += 1;
              detailRoot = indeed.findJobDetailRoot(document);
              const expanded = indeed.expandAboutSection(document, detailRoot);
              if (expanded) {
                await sleep(450);
              }
              details = indeed.getCurrentDetails(document, window);
              if (details.description !== na) break;
            }

            const integrity = indeed.verifyCaptureIntegrity(details, window);
            if (!integrity.ok) {
              continue;
            }

            const jobId = details.externalId || indeed.extractJobIdFromHref(details.link);
            if (!jobId || !/^[a-f0-9]{10,}$/i.test(String(jobId))) {
              continue;
            }

            const jobIdKey = String(jobId).toLowerCase();
            if (seenJobIds.has(jobIdKey)) {
              continue;
            }
            seenJobIds.add(jobIdKey);
            const canonicalUrl = 'https://www.indeed.com/viewjob?jk=' + jobIdKey;
            const rawDescription = details.description !== na ? details.description : '';
            const descriptionStored = rawDescription.trim()
              ? clipDescriptionForStorage(indeed.normalizeDescriptionMarkdown(rawDescription))
              : '';

            const salaryTextOut = details.salary !== na ? details.salary : undefined;
            const extractionDiagnostics = {
              ...(details.extractionDiagnostics || {}),
              descriptionCaptureAttempts,
              descriptionMissing: !descriptionStored,
            };

            const jobRecord = {
              externalId: jobIdKey,
              url: canonicalUrl,
              title: details.title,
              company: details.company,
              location: details.location !== na ? details.location : undefined,
              salaryText: salaryTextOut,
              descriptionSnippet: descriptionStored || undefined,
              rawPayload: {
                link: details.link,
                pageIndex: pageIndex,
                round: round,
                extractionDiagnostics,
                listNavRecoveryCount: listNavRecoveryCount,
              },
            };
            collected.push(jobRecord);
            syncScrapeStats(targets.length, pageIndex);

            try {
              if (typeof __jobBotPostingPush === 'function') {
                __jobBotPostingPush(JSON.stringify(jobRecord));
              }
            } catch (streamErr) {}

            const preview = descriptionPreviewFromFull(
              details.description !== na ? details.description : ''
            );
            await waitFine(details.title, preview);
            {
              const st = scrapeStopped();
              if (st) return st;
            }
            if (MAX_COLLECTED_JOBS !== null && collected.length >= MAX_COLLECTED_JOBS) {
              return { jobs: collected, aborted: aborted(), finishEarly: false };
            }
          }

          if (!listContainer) {
            window.scrollBy(0, Math.floor(window.innerHeight * 0.8));
            await sleep(400);
            continue;
          }
          const previousTop = listContainer.scrollTop;
          listContainer.scrollTop = Math.min(
            listContainer.scrollTop + Math.max(360, Math.floor(listContainer.clientHeight * 0.85)),
            listContainer.scrollHeight
          );
          await sleep(400);
          if (listContainer.scrollTop === previousTop) break;
        }
      }

      {
        const st = scrapeStopped();
        if (st) return st;
      }
      if (collected.length === 0) {
        return { error: 'No job posting details were found on this page.' };
      }
      return {
        jobs: collected,
        aborted: aborted(),
        finishEarly: false,
        listNavRecoveryCount: listNavRecoveryCount,
      };
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      if (msg.includes('JOB_BOT_SCRAPE_ABORT')) {
        return { aborted: true, jobs: collected };
      }
      return { error: msg || 'Indeed scrape failed' };
    }
  })()`;
}
