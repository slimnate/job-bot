/**
 * LinkedIn and Indeed scrapes share one Chrome tab and one CDP connection. Running two Chrome-based
 * scrapes at the same time navigates the same target from parallel tasks and breaks CDP (e.g. "Promise was
 * collected", disconnected client). This lock ensures at most one Chrome collection runs at a time.
 */
import { isScrapeDebug } from './debugFlags.js';
import { workerLog } from './log.js';

let tail: Promise<void> = Promise.resolve();

/**
 * Serializes Chrome/CDP scrape collectors (LinkedIn, Indeed) so they never share one session concurrently.
 */
export async function withChromeScrapeExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const previous = tail;
  let release!: () => void;
  tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  if (isScrapeDebug()) {
    workerLog.debug('chrome.lock.acquired', {});
  }
  try {
    return await fn();
  } finally {
    if (isScrapeDebug()) {
      workerLog.debug('chrome.lock.released', {});
    }
    release();
  }
}

/** @deprecated Use {@link withChromeScrapeExclusive}. */
export const withLinkedInBrowserExclusive = withChromeScrapeExclusive;
