/**
 * Regression tests for Indeed list-scoped click targeting + bundle expression.
 * Run: npm run test --workspace=@job-bot/worker
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';

import { buildIndeedJobsListScrapeExpression } from './indeedScrapeBundle.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLICK_TARGETS = readFileSync(join(__dirname, 'indeedScrapeClickTargets.js'), 'utf8');
const FIXTURE = readFileSync(join(__dirname, '../../../../ex/indeed-jobs.html'), 'utf8');

function loadClickTargets(dom) {
  const { window } = dom;
  const script = window.document.createElement('script');
  script.textContent = CLICK_TARGETS;
  window.document.documentElement.appendChild(script);
  return window.__jobBotIndeedClickTargets;
}

test('fixture: discovers jcs-JobTitle click targets with data-jk', () => {
  const dom = new JSDOM(FIXTURE, {
    url: 'https://www.indeed.com/jobs?q=technical+support&l=remote&vjk=2fcb70dfd2cc7fab',
    runScripts: 'dangerously',
  });
  const ct = loadClickTargets(dom);
  const listRoot = ct.getJobsListRoot(dom.window.document);
  assert.ok(listRoot);
  const targets = ct.getClickableTargets(dom.window.document);
  assert.ok(targets.length >= 5, `expected several cards, got ${targets.length}`);
  const ids = targets.map((t) => ct.jobIdFromNode(t)).filter(Boolean);
  assert.ok(ids.includes('2fcb70dfd2cc7fab'));
  assert.ok(targets.every((t) => t.matches('a[data-jk]')));
});

test('fixture: next page control uses pagination-page-next', () => {
  const dom = new JSDOM(FIXTURE, {
    url: 'https://www.indeed.com/jobs?q=technical+support&l=remote',
    runScripts: 'dangerously',
  });
  const ct = loadClickTargets(dom);
  const next = ct.getNextPageControl(dom.window.document);
  assert.ok(next);
  assert.strictEqual(next.getAttribute('data-testid'), 'pagination-page-next');
  assert.match(next.getAttribute('aria-label') || '', /next page/i);
});

test('excludes detail-pane anchors from click targets', () => {
  const html = `
    <html><body>
      <div id="mosaic-provider-jobcards">
        <a class="jcs-JobTitle" data-jk="aaaaaaaaaaaaaaaa" href="/viewjob?jk=aaaaaaaaaaaaaaaa">List Job</a>
      </div>
      <div id="jobsearch-ViewjobPaneWrapper">
        <a class="jcs-JobTitle" data-jk="bbbbbbbbbbbbbbbb" href="/viewjob?jk=bbbbbbbbbbbbbbbb">Detail Job</a>
        <div id="jobDescriptionText"><p>Body</p></div>
      </div>
    </body></html>`;
  const dom = new JSDOM(html, {
    url: 'https://www.indeed.com/jobs?q=x&vjk=aaaaaaaaaaaaaaaa',
    runScripts: 'dangerously',
  });
  const ct = loadClickTargets(dom);
  const targets = ct.getClickableTargets(dom.window.document);
  assert.strictEqual(targets.length, 1);
  assert.strictEqual(ct.jobIdFromNode(targets[0]), 'aaaaaaaaaaaaaaaa');
});

test('buildIndeedJobsListScrapeExpression embeds helpers and page caps', () => {
  const expr = buildIndeedJobsListScrapeExpression('none', 3, 10, 'https://www.indeed.com/jobs?q=x');
  assert.match(expr, /__jobBotIndeedScrape/);
  assert.match(expr, /__jobBotIndeedClickTargets/);
  assert.match(expr, /MAX_PAGES = 3/);
  assert.match(expr, /MAX_COLLECTED_JOBS = 10/);
  assert.match(expr, /pagination-page-next/);
});
