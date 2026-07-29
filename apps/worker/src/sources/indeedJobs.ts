import { JOB_BOT_POSTING_PUSH_BINDING, type ChromeDriver } from '@job-bot/agent-core';
import { parseAppSettingValue } from '@job-bot/shared';

import type { Id } from '../convexBridge/doc.js';
import { isScrapeDebug } from '../debugFlags.js';
import { workerLog } from '../log.js';
import type { ScrapeResult, ScrapedPostingInput } from '../scrapeTypes.js';

import {
  parseIndeedDebugStepsFromResolvedEnv,
  type IndeedDebugSteps,
} from './indeedDebugSteps.js';
import { resolveIndeedSearchCriteria } from './indeedSearchCriteria.js';
import { buildIndeedJobsListScrapeExpression } from './indeedScrapeBundle.js';
import { JOB_BOT_SCRAPE_ABORT_MESSAGE } from './linkedinJobs.js';
import {
  injectLinkedInScrapeOverlay,
  linkedInWaitStep,
  removeLinkedInDebugOverlay,
} from './linkedinScrapeControls.js';

const MAX_INDEED_PAGES_CAP = 10;

function requireResolved(env: Record<string, string | undefined>, key: string): string {
  const raw = env[key];
  if (raw === undefined) {
    throw new Error(`Missing '${key}' in worker settings (seed app_settings or set env)`);
  }
  return raw;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Parses `WORKER_INDEED_PAGES` from a settings-merged env record; capped for safety.
 */
function parseIndeedPagesFromEnv(env: Record<string, string | undefined>): number {
  const raw = requireResolved(env, 'WORKER_INDEED_PAGES');
  const n = parseAppSettingValue('WORKER_INDEED_PAGES', raw) as number;
  if (n > MAX_INDEED_PAGES_CAP) {
    workerLog.warn('indeed.pages', {
      message: `WORKER_INDEED_PAGES=${n} exceeds cap ${MAX_INDEED_PAGES_CAP}; using cap`,
    });
    return MAX_INDEED_PAGES_CAP;
  }
  return n;
}

/**
 * Parses `WORKER_INDEED_MAX_POSTINGS`: optional cap; undefined when blank.
 */
function parseIndeedMaxPostingsFromEnv(
  env: Record<string, string | undefined>
): number | undefined {
  const raw = env.WORKER_INDEED_MAX_POSTINGS;
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }
  return parseAppSettingValue('WORKER_INDEED_MAX_POSTINGS', raw) as number;
}

type IndeedAutoLoginCreds = { user: string; password: string };

/**
 * Reads `INDEED_USER` and `INDEED_PASS`. Both must be non-empty after trim, or returns null.
 * Password values are never logged.
 */
function parseIndeedAutoLoginFromEnv(env: NodeJS.ProcessEnv): IndeedAutoLoginCreds | null {
  const user = env.INDEED_USER?.trim() ?? '';
  const password = env.INDEED_PASS?.trim() ?? '';
  if (!user || !password) {
    return null;
  }
  return { user, password };
}

type IndeedShellPollDebug = {
  path: string;
  onLoginUrl: boolean;
  hasAccountMenu: boolean;
  hasSignOut: boolean;
  hasGuestSignIn: boolean;
  hasAccountKeyInPage: boolean;
};

type IndeedShellPoll = {
  onChallenge: boolean;
  onLogin: boolean;
  signedIn: boolean;
  hasSearchForm: boolean;
  hasJobCards: boolean;
  /** Signed in, not on challenge/login — safe to continue to search. */
  ready: boolean;
  href: string;
  waitReason: string;
  debug: IndeedShellPollDebug;
};

const INDEED_COOKIE_CHECK_URLS = [
  'https://www.indeed.com/',
  'https://secure.indeed.com/',
  'https://www.indeed.com/jobs',
] as const;

/**
 * True when Chrome has a non-empty Indeed `PPID` cookie (logged-in personal id).
 * It is often httpOnly, so in-page scripts cannot see it — but CDP can.
 */
async function indeedSessionCookiePresent(driver: ChromeDriver): Promise<boolean> {
  if (!driver.getCookiesForUrls) {
    return false;
  }
  const rows = await driver.getCookiesForUrls([...INDEED_COOKIE_CHECK_URLS]);
  return rows.some((c) => {
    const name = c.name.toUpperCase();
    return (name === 'PPID' || name === 'SHS') && c.value.trim().length > 0;
  });
}

/**
 * In-page poll for Cloudflare / login / signed-in / SERP readiness.
 * No credentials or page body text — only URL path and selector hits.
 */
const INDEED_SHELL_POLL_SCRIPT = `(() => {
  const href = String(location.href || '');
  const path = String(location.pathname || '').toLowerCase();
  const title = String(document.title || '').toLowerCase();
  const bodyText = String(document.body?.innerText || '').slice(0, 2000).toLowerCase();

  const onChallenge =
    /just a moment|attention required|cf-browser-verification|challenge-platform|checking your browser/i.test(
      title + ' ' + bodyText
    ) || Boolean(document.querySelector('#challenge-form, #cf-challenge-running, .cf-challenge'));

  const onLoginUrl = /secure\\.indeed\\.com\\/(auth|account\\/login)|\\/account\\/login|\\/auth\\b/i.test(
    href
  );
  const onLogin =
    onLoginUrl ||
    Boolean(
      document.querySelector(
        'input[type="password"][name*="password" i], input#password, form[action*="login" i]'
      )
    );

  const hasAccountMenu = Boolean(
    document.querySelector(
      '#AccountMenu, button[aria-label="Account"], [data-gnav-element-name="AccountMenu"]'
    )
  );
  const hasSignOut = Boolean(
    document.querySelector(
      '[data-gnav-element-name="SignOut"], a[href*="/account/logout"], [aria-label^="Sign out"]'
    )
  );
  const hasGuestSignIn = Boolean(
    document.querySelector(
      '[data-gnav-element-name="SignIn"], a[href*="secure.indeed.com/auth"][data-gnav-element-name], a.gnav-header-signin'
    )
  );
  let hasAccountKeyInPage = false;
  try {
    const initial = (window)._initialData;
    if (initial && typeof initial.accountKey === 'string' && initial.accountKey.trim().length > 0) {
      hasAccountKeyInPage = true;
    }
  } catch (e) {}

  const signedIn = Boolean(
    !onLogin && (hasAccountMenu || hasSignOut || hasAccountKeyInPage) && !hasGuestSignIn
  );

  const hasSearchForm = Boolean(
    document.querySelector('#text-input-what, input[name="q"], #jobsearch')
  );
  const hasJobCards = Boolean(
    document.querySelector(
      '#mosaic-provider-jobcards a.jcs-JobTitle[data-jk], #mosaic-provider-jobcards a[data-jk]'
    )
  );

  const ready = Boolean(signedIn && !onChallenge && !onLogin);
  let waitReason = 'ok';
  if (onChallenge) waitReason = 'cloudflare_or_challenge';
  else if (onLogin) waitReason = 'login_form';
  else if (!signedIn) waitReason = 'not_signed_in';
  else if (!hasJobCards && !hasSearchForm) waitReason = 'no_indeed_jobs_ui';

  return {
    onChallenge,
    onLogin,
    signedIn,
    hasSearchForm,
    hasJobCards,
    ready,
    href,
    waitReason,
    debug: {
      path,
      onLoginUrl,
      hasAccountMenu,
      hasSignOut,
      hasGuestSignIn,
      hasAccountKeyInPage,
    },
  };
})()`;

/**
 * In-page script: fill Indeed login fields and submit once. User/password are JSON-embedded by the caller.
 * Does not handle 2FA, CAPTCHA, or Cloudflare — those still require manual completion in the browser.
 */
function buildIndeedAutoLoginExpression(user: string, password: string): string {
  const u = JSON.stringify(user);
  const p = JSON.stringify(password);
  return `(() => {
    function visible(el) {
      if (!el || !(el instanceof HTMLElement)) return false;
      return el.offsetParent !== null;
    }
    const pwdCandidates = [
      document.querySelector('input[type="password"][autocomplete="current-password"]'),
      document.querySelector('input#password'),
      document.querySelector('input[name="password"]'),
      document.querySelector('input[type="password"]'),
    ].filter(Boolean);
    const pwd = pwdCandidates.find((el) => visible(el)) ?? pwdCandidates[0];
    const userCandidates = [
      document.querySelector('input[type="email"]'),
      document.querySelector('input[name="email"]'),
      document.querySelector('input#login-email-input'),
      document.querySelector('input[autocomplete="username"]'),
      document.querySelector('input[type="text"]'),
    ].filter(Boolean);
    const userEl = userCandidates.find((el) => visible(el)) ?? userCandidates[0];
    if (!(pwd instanceof HTMLInputElement) || !(userEl instanceof HTMLInputElement)) {
      return { ok: false, reason: 'fields_missing' };
    }
    userEl.focus();
    userEl.value = ${u};
    userEl.dispatchEvent(new Event('input', { bubbles: true }));
    userEl.dispatchEvent(new Event('change', { bubbles: true }));
    pwd.focus();
    pwd.value = ${p};
    pwd.dispatchEvent(new Event('input', { bubbles: true }));
    pwd.dispatchEvent(new Event('change', { bubbles: true }));
    const form = pwd.closest('form');
    let submitBtn =
      (form && form.querySelector('button[type="submit"]')) ||
      document.querySelector('button[type="submit"]') ||
      document.querySelector('input[type="submit"]') ||
      Array.from(document.querySelectorAll('button')).find((b) => {
        const t = (b.textContent || '').trim();
        return /^sign\\s*in$/i.test(t) || /^log\\s*in$/i.test(t) || /^continue$/i.test(t);
      }) ||
      null;
    if (submitBtn instanceof HTMLElement) {
      submitBtn.click();
      return { ok: true, via: 'button' };
    }
    if (form && typeof form.requestSubmit === 'function') {
      form.requestSubmit();
      return { ok: true, via: 'requestSubmit' };
    }
    return { ok: false, reason: 'no_submit' };
  })()`;
}

/**
 * Waits until an authenticated Indeed session is usable (signed in, not on Cloudflare/login).
 * Always opens the auth page when not signed in so profile-personalized results are available.
 * If `autoLogin` is set, performs **one** automatic submit when a login form is detected.
 */
async function waitForIndeedSignedInSession(
  driver: ChromeDriver,
  timeoutMs: number,
  autoLogin: IndeedAutoLoginCreds | null
): Promise<void> {
  const start = Date.now();
  let autoLoginAttempted = false;
  let loginPageNavigationAttempted = false;

  while (Date.now() - start < timeoutMs) {
    const state = await driver.evaluate<IndeedShellPoll>(INDEED_SHELL_POLL_SCRIPT);
    const ppidPresent = await indeedSessionCookiePresent(driver);
    const signedInEffective = state.signedIn || ppidPresent;

    if (signedInEffective && !state.onChallenge && !state.onLogin) {
      workerLog.info('indeed.session', {
        phase: 'signed_in_ready',
        href: state.href,
        signedInDom: state.signedIn,
        sessionCookiePresent: ppidPresent,
        dbg: state.debug,
      });
      return;
    }

    if (
      autoLogin &&
      !autoLoginAttempted &&
      state.onLogin &&
      !state.onChallenge
    ) {
      autoLoginAttempted = true;
      workerLog.info('indeed.auto_login', { phase: 'submit_login_form', href: state.href });
      const result = await driver.evaluate<{ ok: boolean; reason?: string; via?: string }>(
        buildIndeedAutoLoginExpression(autoLogin.user, autoLogin.password)
      );
      workerLog.info('indeed.auto_login', {
        phase: 'submit_result',
        ok: result.ok,
        via: result.via ?? null,
        reason: result.reason ?? null,
      });
      await sleep(3000);
      continue;
    }

    // Always steer to auth when not signed in (with or without env creds) so the user can complete login.
    if (
      !signedInEffective &&
      !state.onLogin &&
      !state.onChallenge &&
      !loginPageNavigationAttempted &&
      Date.now() - start > 2500
    ) {
      loginPageNavigationAttempted = true;
      workerLog.info('indeed.auto_login', {
        phase: 'navigate_login_page',
        href: state.href,
        hasCreds: Boolean(autoLogin),
      });
      await driver.navigate(
        'https://secure.indeed.com/auth?hl=en_US&co=US&continue=https%3A%2F%2Fwww.indeed.com%2F',
        { timeoutMs: 60_000 }
      );
      await sleep(2000);
      continue;
    }

    workerLog.info('indeed.shell_wait', {
      href: state.href,
      waitReason: !signedInEffective ? 'not_signed_in' : state.waitReason,
      onChallenge: state.onChallenge,
      onLogin: state.onLogin,
      signedIn: signedInEffective,
      signedInDom: state.signedIn,
      sessionCookiePresent: ppidPresent,
      hasSearchForm: state.hasSearchForm,
      hasJobCards: state.hasJobCards,
      dbg: state.debug,
    });
    await sleep(2500);
  }

  throw new Error(
    'Timed out waiting for an Indeed signed-in session. Sign in in the Chrome window (WORKER_CHROME_HEADLESS=0), optionally set INDEED_USER/INDEED_PASS, complete Cloudflare if shown, and retry.'
  );
}

/**
 * Waits until job cards appear on the SERP (after navigating the constructed search URL).
 * Re-checks that the session is still signed in (Cloudflare can bounce guests).
 */
async function waitForIndeedJobCards(driver: ChromeDriver, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const state = await driver.evaluate<IndeedShellPoll>(INDEED_SHELL_POLL_SCRIPT);
    const ppidPresent = await indeedSessionCookiePresent(driver);
    const signedInEffective = state.signedIn || ppidPresent;

    if (state.onChallenge) {
      workerLog.info('indeed.shell_wait', {
        phase: 'serp_challenge',
        href: state.href,
        waitReason: state.waitReason,
      });
    } else if (state.onLogin || !signedInEffective) {
      workerLog.info('indeed.shell_wait', {
        phase: 'serp_lost_session',
        href: state.href,
        signedIn: signedInEffective,
      });
    } else if (state.hasJobCards) {
      return;
    }
    await sleep(1500);
  }
  throw new Error(
    'Timed out waiting for Indeed job cards on the search results page. Stay signed in, check the search criteria, or solve any challenge in Chrome.'
  );
}

type BundleJob = {
  externalId: string;
  url: string;
  title: string;
  company: string;
  location?: string;
  salaryText?: string;
  descriptionSnippet?: string;
  rawPayload: Record<string, unknown>;
};

function bundleJobToScrapedPosting(job: BundleJob, runId: Id<'scrape_runs'>): ScrapedPostingInput {
  return {
    source: 'indeed',
    externalId: job.externalId,
    url: job.url,
    title: job.title,
    company: job.company,
    location: job.location,
    salaryText: job.salaryText,
    descriptionSnippet: job.descriptionSnippet,
    discoveredAt: Date.now(),
    scrapeRunId: runId,
    rawPayload: {
      ...job.rawPayload,
      provider: 'indeed-cdp',
    },
  };
}

type BundleOutcome =
  | { jobs: BundleJob[]; aborted?: boolean; finishEarly?: boolean; listNavRecoveryCount?: number }
  | { error: string }
  | { aborted: true; jobs: BundleJob[] };

export { resolveIndeedSearchCriteria } from './indeedSearchCriteria.js';

/**
 * Collects Indeed postings via Chrome/CDP: require signed-in session (profile results),
 * navigate constructed `/jobs?q=&l=` URL, then run the in-page list/detail scrape bundle.
 */
export async function collectIndeedPostings(params: {
  runId: Id<'scrape_runs'>;
  sourceCriteria?: Record<string, string>;
  driver: ChromeDriver;
  env: NodeJS.ProcessEnv;
  /** When set (worker orchestrator), each scraped job is pushed over CDP and upserted immediately. */
  streamPosting?: (posting: ScrapedPostingInput) => Promise<void>;
}): Promise<ScrapeResult> {
  const debugMode: IndeedDebugSteps = parseIndeedDebugStepsFromResolvedEnv(params.env);
  const steppingEnabled = debugMode === 'coarse' || debugMode === 'fine';
  const indeedMaxPages = parseIndeedPagesFromEnv(params.env);
  const indeedMaxPostings = parseIndeedMaxPostingsFromEnv(params.env);
  const headless = parseAppSettingValue(
    'WORKER_CHROME_HEADLESS',
    requireResolved(params.env, 'WORKER_CHROME_HEADLESS')
  ) as boolean;
  if (headless) {
    workerLog.warn('indeed.chrome', {
      message:
        'WORKER_CHROME_HEADLESS is true: Indeed Cloudflare/login and scraping are often unreliable headless. Prefer WORKER_CHROME_HEADLESS=0.',
    });
  }

  const { search, location, jobsUrl } = resolveIndeedSearchCriteria(params.sourceCriteria);

  const autoLogin = parseIndeedAutoLoginFromEnv(params.env);
  if (autoLogin) {
    workerLog.info('indeed.auto_login', {
      enabled: true,
      note: 'INDEED_USER and INDEED_PASS set; will submit login form once if shown',
    });
  } else {
    workerLog.info('indeed.auto_login', {
      enabled: false,
      note: 'No INDEED_USER/INDEED_PASS; will open auth and wait for manual sign-in before scraping',
    });
  }

  const injectOverlayIfNeeded = async (): Promise<void> => {
    if (isScrapeDebug()) {
      workerLog.debug('indeed.overlay.inject', { phase: 'before_evaluate' });
    }
    await injectLinkedInScrapeOverlay(params.driver);
  };

  let uninstallPostingStream: (() => Promise<void>) | undefined;

  try {
    const streamedExternalIds = new Set<string>();
    if (params.streamPosting && params.driver.installJobPostingStreamBinding) {
      let chain = Promise.resolve();
      uninstallPostingStream = await params.driver.installJobPostingStreamBinding(
        JOB_BOT_POSTING_PUSH_BINDING,
        (jsonPayload) => {
          const work = chain.then(async () => {
            const job = JSON.parse(jsonPayload) as BundleJob;
            const id = String(job.externalId ?? '').trim();
            if (!id) {
              return;
            }
            if (streamedExternalIds.has(id)) {
              if (isScrapeDebug()) {
                workerLog.debug('indeed.stream_posting.skip_dedupe', { externalId: id });
              }
              return;
            }
            if (indeedMaxPostings !== undefined && streamedExternalIds.size >= indeedMaxPostings) {
              return;
            }
            streamedExternalIds.add(id);
            await params.streamPosting!(bundleJobToScrapedPosting(job, params.runId));
          });
          chain = work.catch((err: unknown) => {
            workerLog.warn('indeed.stream_posting', {
              message: err instanceof Error ? err.message : String(err),
            });
          });
          return work;
        }
      );
      workerLog.info('indeed.stream_posting', { phase: 'binding_installed' });
    }

    workerLog.info('indeed.navigate', { path: 'home', url: 'https://www.indeed.com/' });
    await params.driver.navigate('https://www.indeed.com/', { timeoutMs: 60_000 });
    await waitForIndeedSignedInSession(params.driver, 15 * 60 * 1000, autoLogin);

    workerLog.info('indeed.navigate', { path: 'jobs_search', url: jobsUrl, search, location });
    await params.driver.navigate(jobsUrl, { timeoutMs: 60_000 });
    await waitForIndeedJobCards(params.driver, 180_000);

    await injectOverlayIfNeeded();
    if (steppingEnabled) {
      await linkedInWaitStep(params.driver, {
        stepLabel: 'Indeed SERP loaded — confirm before scraping cards',
      });
    }

    const listResultsUrl = await params.driver.evaluate<string>('window.location.href');

    workerLog.info('indeed.scrape', {
      event: 'indeed_search_ready',
      search,
      location: location || null,
      listResultsUrl,
      maxPages: indeedMaxPages,
      maxPostings: indeedMaxPostings ?? null,
      WORKER_INDEED_PAGES: params.env.WORKER_INDEED_PAGES ?? null,
      WORKER_INDEED_MAX_POSTINGS: params.env.WORKER_INDEED_MAX_POSTINGS ?? null,
    });

    const expr = buildIndeedJobsListScrapeExpression(
      debugMode,
      indeedMaxPages,
      indeedMaxPostings,
      listResultsUrl
    );
    const outcome = (await params.driver.evaluate<BundleOutcome>(expr)) as BundleOutcome;

    const fineLogs = await params.driver.evaluate<
      Array<{ jobTitle?: string; descriptionPreview?: string }>
    >(`(() => {
      try {
        return Array.from(document.querySelectorAll('[data-job-bot-fine-log]')).map((el) =>
          JSON.parse(el.textContent || '{}')
        );
      } catch (e) {
        return [];
      }
    })()`);

    for (const row of fineLogs) {
      workerLog.info('indeed.job_step', {
        jobTitle: row.jobTitle,
        descriptionPreview: row.descriptionPreview,
      });
    }

    if ('error' in outcome && outcome.error) {
      throw new Error(outcome.error);
    }

    if ('aborted' in outcome && outcome.aborted) {
      const err = new Error(JOB_BOT_SCRAPE_ABORT_MESSAGE);
      err.name = 'JobBotScrapeAbort';
      throw err;
    }

    if ('finishEarly' in outcome && outcome.finishEarly) {
      workerLog.info('indeed.scrape', {
        phase: 'finish_early',
        jobsCount: Array.isArray(outcome.jobs) ? outcome.jobs.length : 0,
      });
    }

    if ('listNavRecoveryCount' in outcome && (outcome.listNavRecoveryCount ?? 0) > 0) {
      workerLog.info('indeed.scrape', {
        event: 'indeed_list_nav_recovery',
        count: outcome.listNavRecoveryCount,
      });
    }

    const jobs = 'jobs' in outcome ? (outcome.jobs ?? []) : [];
    const discoveredAt = Date.now();
    const seen = new Map<string, BundleJob>();

    for (const job of jobs) {
      if (!seen.has(job.externalId)) {
        seen.set(job.externalId, job);
      }
    }

    const uniqueJobs = Array.from(seen.values());
    const cappedJobs =
      indeedMaxPostings !== undefined ? uniqueJobs.slice(0, indeedMaxPostings) : uniqueJobs;
    const postings = cappedJobs.map((job) => ({
      source: 'indeed' as const,
      externalId: job.externalId,
      url: job.url,
      title: job.title,
      company: job.company,
      location: job.location,
      salaryText: job.salaryText,
      descriptionSnippet: job.descriptionSnippet,
      discoveredAt,
      scrapeRunId: params.runId,
      rawPayload: {
        ...job.rawPayload,
        provider: 'indeed-cdp',
      },
    }));

    return {
      postings,
      stats: {
        discoveredCount: postings.length,
        dedupedCount: jobs.length - postings.length,
      },
      searchTelemetry: {
        strategyUsed: 'ui',
        usedLinkedinUrlFallback: false,
      },
    };
  } finally {
    if (uninstallPostingStream) {
      await uninstallPostingStream().catch(() => {});
      uninstallPostingStream = undefined;
    }
    await params.driver.evaluate<void>(
      `(() => {
        try {
          document.querySelectorAll('[data-job-bot-fine-log]').forEach((el) => el.remove());
        } catch (e) {}
      })()`
    );
    await removeLinkedInDebugOverlay(params.driver);
  }
}
