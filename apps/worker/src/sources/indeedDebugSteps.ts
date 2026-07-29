import { parseAppSettingValue } from '@job-bot/shared';

import { workerLog } from '../log.js';

/**
 * `WORKER_INDEED_DEBUG_STEPS`: controls manual Continue stepping in the in-page scrape driver
 * (`waitMajor` / `waitFine`) and Node-side overlay wait steps — not the overlay UI (always full bar).
 */
export type IndeedDebugSteps = 'none' | 'coarse' | 'fine';

const allowed = new Set<string>(['none', 'coarse', 'fine']);

function requireResolved(env: Record<string, string | undefined>, key: string): string {
  const raw = env[key];
  if (raw === undefined) {
    throw new Error(`Missing '${key}' in worker settings (seed app_settings or set env)`);
  }
  return raw;
}

/** Parses debug stepping from a settings-merged env record (post seed / cache refresh). */
export function parseIndeedDebugStepsFromResolvedEnv(
  env: Record<string, string | undefined>
): IndeedDebugSteps {
  const raw = requireResolved(env, 'WORKER_INDEED_DEBUG_STEPS');
  const parsed = parseAppSettingValue('WORKER_INDEED_DEBUG_STEPS', raw);
  const key = String(parsed).trim().toLowerCase();
  if (allowed.has(key)) {
    return key as IndeedDebugSteps;
  }
  workerLog.warn('indeed.debug_steps', {
    message: `Unknown WORKER_INDEED_DEBUG_STEPS=${JSON.stringify(raw)}`,
  });
  throw new Error(`Invalid WORKER_INDEED_DEBUG_STEPS: ${JSON.stringify(raw)}`);
}
