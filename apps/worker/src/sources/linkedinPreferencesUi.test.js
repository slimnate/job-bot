/**
 * Regression tests for LinkedIn preferences hub “Show all” (ex/ex-li-home.html shape).
 * Run: npm run test --workspace=@job-bot/worker
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PREFERENCES_UI = readFileSync(join(__dirname, 'linkedinPreferencesUi.js'), 'utf8');

/**
 * Minimal DOM matching ex/ex-li-home.html: heading + edit button + job cards + Show all link
 * with nested spans and svg#arrow-right-small (obfuscated class names omitted where irrelevant).
 */
const PREFERENCES_HUB_HTML = `
  <div componentkey="JobsHomeATFModule_prefs">
    <div>
      <div>
        <h2>Jobs based on your preferences</h2>
        <p><span>Software Engineer in Kansas City, MO</span></p>
      </div>
      <button type="button" aria-label="Edit jobs based on your preferences">Edit</button>
    </div>
    <div>
      <a href="https://www.linkedin.com/jobs/search-results/?keywords=Software+Engineer&amp;origin=JobSearchOrigin_PREFERENCES_LANDING&amp;currentJobId=111&amp;geoId=1">
        Full Stack Software Engineer
      </a>
      <a href="https://www.linkedin.com/jobs/search-results/?keywords=Software+Engineer&amp;origin=JobSearchOrigin_PREFERENCES_LANDING&amp;currentJobId=222&amp;geoId=1">
        Product Engineer
      </a>
    </div>
    <div>
      <a
        href="https://www.linkedin.com/jobs/search-results/?keywords=Software+Engineer&amp;origin=JobSearchOrigin_PREFERENCES_LANDING&amp;originToLandingJobPostings=111%2C222&amp;geoId=1"
      >
        <span>
          <svg xmlns="http://www.w3.org/2000/svg" id="arrow-right-small" viewBox="0 0 16 16" width="16" height="16">
            <path d="M11.45 3 15 8l-3.55 5H9l2.84-4H2V7h9.84L9 3z"></path>
          </svg>
          <span>Show
            all</span>
        </span>
      </a>
    </div>
  </div>
`;

/** Same control without wrapping `<a>` — only the SDUI span wrapper (click target may be the span). */
const PREFERENCES_HUB_SPAN_ONLY_HTML = `
  <div>
    <h2>Jobs based on your preferences</h2>
    <span class="show-all-wrap">
      <svg xmlns="http://www.w3.org/2000/svg" id="arrow-right-small" viewBox="0 0 16 16"></svg>
      <span>Show all</span>
    </span>
  </div>
`;

function loadPreferencesUi(dom) {
  const { window } = dom;
  const script = window.document.createElement('script');
  script.textContent = PREFERENCES_UI;
  window.document.documentElement.appendChild(script);
  return window.__jobBotLiPreferencesUi;
}

test('clickPreferencesShowAll finds Show all under preferences heading (ex-li-home shape)', () => {
  const dom = new JSDOM(`<html><body>${PREFERENCES_HUB_HTML}</body></html>`, {
    url: 'https://www.linkedin.com/jobs/',
    runScripts: 'dangerously',
  });
  const ui = loadPreferencesUi(dom);
  let clickedHref = null;
  const showAllLink = dom.window.document.querySelector('a[href*="originToLandingJobPostings"]');
  assert.ok(showAllLink);
  showAllLink.addEventListener('click', (e) => {
    e.preventDefault();
    clickedHref = showAllLink.getAttribute('href');
  });

  const result = ui.clickPreferencesShowAll(dom.window.document);
  assert.strictEqual(result.ok, true);
  assert.ok(clickedHref && /originToLandingJobPostings/.test(clickedHref));
  assert.ok(typeof result.depth === 'number');
});

test('findPreferencesShowAll prefers originToLandingJobPostings href over job cards', () => {
  const dom = new JSDOM(`<html><body>${PREFERENCES_HUB_HTML}</body></html>`, {
    url: 'https://www.linkedin.com/jobs/',
    runScripts: 'dangerously',
  });
  const ui = loadPreferencesUi(dom);
  const found = ui.findPreferencesShowAll(dom.window.document);
  assert.strictEqual(found.ok, true);
  assert.match(found.target.getAttribute('href') || '', /originToLandingJobPostings/);
});

test('clickPreferencesShowAll resolves span+arrow-right-small without wrapping anchor', () => {
  const dom = new JSDOM(`<html><body>${PREFERENCES_HUB_SPAN_ONLY_HTML}</body></html>`, {
    url: 'https://www.linkedin.com/jobs/',
    runScripts: 'dangerously',
  });
  const ui = loadPreferencesUi(dom);
  let clicked = false;
  const wrap = dom.window.document.querySelector('.show-all-wrap');
  assert.ok(wrap);
  wrap.addEventListener('click', () => {
    clicked = true;
  });

  const result = ui.clickPreferencesShowAll(dom.window.document);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(clicked, true);
});

test('pollPreferencesShowAllReady is false until preferences module mounts', () => {
  const dom = new JSDOM('<html><body><title>Jobs | LinkedIn</title><main>Jobs</main></body></html>', {
    url: 'https://www.linkedin.com/jobs/',
    runScripts: 'dangerously',
  });
  const ui = loadPreferencesUi(dom);
  const before = ui.pollPreferencesShowAllReady(dom.window.document);
  assert.strictEqual(before.ready, false);
  assert.strictEqual(before.error, 'PREF_CARD_MISSING');

  dom.window.document.body.innerHTML = PREFERENCES_HUB_HTML;
  const after = ui.pollPreferencesShowAllReady(dom.window.document);
  assert.strictEqual(after.ready, true);
});

test('clickPreferencesShowAll returns PREF_CARD_MISSING when heading absent', () => {
  const dom = new JSDOM('<html><body><h2>Jobs that match your profile</h2></body></html>', {
    url: 'https://www.linkedin.com/jobs/',
    runScripts: 'dangerously',
  });
  const ui = loadPreferencesUi(dom);
  const result = ui.clickPreferencesShowAll(dom.window.document);
  assert.strictEqual(result.error, 'PREF_CARD_MISSING');
});
