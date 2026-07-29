/**
 * Regression tests for Indeed SERP field extraction against ex/indeed-jobs.html.
 * Run: npm run test --workspace=@job-bot/worker
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPAGE = readFileSync(join(__dirname, 'indeedScrapeInpage.js'), 'utf8');
const FIXTURE = readFileSync(join(__dirname, '../../../../ex/indeed-jobs.html'), 'utf8');

function loadIndeed(dom) {
  const { window } = dom;
  const script = window.document.createElement('script');
  script.textContent = INPAGE;
  window.document.documentElement.appendChild(script);
  return window.__jobBotIndeedScrape;
}

test('fixture: extracts detail pane fields for vjk job', () => {
  const dom = new JSDOM(FIXTURE, {
    url: 'https://www.indeed.com/jobs?q=technical+support&l=remote&vjk=2fcb70dfd2cc7fab',
    runScripts: 'dangerously',
  });
  const indeed = loadIndeed(dom);
  const details = indeed.getCurrentDetails(dom.window.document, dom.window);
  assert.strictEqual(details.externalId, '2fcb70dfd2cc7fab');
  assert.match(details.title, /Senior Technical Support Engineer/i);
  assert.match(details.company, /ServiceNow/i);
  assert.match(details.location, /Orlando|Remote/i);
  assert.match(details.salary, /\$81,000/);
  assert.ok(details.description && details.description !== indeed.na);
  assert.match(details.description, /Moveworks|ServiceNow|Agentic/i);
  assert.strictEqual(details.link, 'https://www.indeed.com/viewjob?jk=2fcb70dfd2cc7fab');
  assert.strictEqual(indeed.verifyCaptureIntegrity(details, dom.window).ok, true);
});

test('canonical link and jk parsing helpers', () => {
  const dom = new JSDOM('<html><body></body></html>', {
    url: 'https://www.indeed.com/viewjob?jk=abcdef0123456789',
    runScripts: 'dangerously',
  });
  const indeed = loadIndeed(dom);
  assert.strictEqual(indeed.getCurrentJobId(dom.window), 'abcdef0123456789');
  assert.strictEqual(
    indeed.extractJobIdFromHref('/viewjob?jk=2fcb70dfd2cc7fab'),
    '2fcb70dfd2cc7fab'
  );
  assert.strictEqual(
    indeed.buildCanonicalJobLink('/pagead/clk?jk=2fcb70dfd2cc7fab', ''),
    'https://www.indeed.com/viewjob?jk=2fcb70dfd2cc7fab'
  );
});

test('detailPanelReady requires header title for job id', () => {
  const dom = new JSDOM(FIXTURE, {
    url: 'https://www.indeed.com/jobs?q=technical+support&l=remote&vjk=2fcb70dfd2cc7fab',
    runScripts: 'dangerously',
  });
  const indeed = loadIndeed(dom);
  const root = indeed.findJobDetailRoot(dom.window.document);
  assert.ok(root);
  assert.strictEqual(
    indeed.detailPanelReady(dom.window.document, '2fcb70dfd2cc7fab', root, {
      requireDescription: true,
    }),
    true
  );
  assert.strictEqual(
    indeed.detailPanelReady(dom.window.document, 'deadbeefdeadbeef', root, {
      requireDescription: false,
    }),
    false
  );
});
