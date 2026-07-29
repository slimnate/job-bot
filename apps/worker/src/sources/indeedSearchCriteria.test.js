import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildIndeedJobsUrl,
  resolveIndeedSearchCriteria,
} from './indeedSearchCriteria.ts';

describe('buildIndeedJobsUrl', () => {
  it('encodes search and location', () => {
    const url = buildIndeedJobsUrl('technical support', 'remote');
    assert.equal(
      url,
      'https://www.indeed.com/jobs?q=technical+support&l=remote'
    );
  });

  it('omits l when location is empty', () => {
    const url = buildIndeedJobsUrl('engineer', '');
    assert.equal(url, 'https://www.indeed.com/jobs?q=engineer');
  });

  it('throws when search is empty', () => {
    assert.throws(() => buildIndeedJobsUrl('  ', 'remote'), /non-empty search/);
  });
});

describe('resolveIndeedSearchCriteria', () => {
  it('requires search', () => {
    assert.throws(() => resolveIndeedSearchCriteria({}), /non-empty search/);
    assert.throws(() => resolveIndeedSearchCriteria({ location: 'remote' }), /non-empty search/);
  });

  it('resolves search and optional location', () => {
    const resolved = resolveIndeedSearchCriteria({
      search: ' technical support ',
      location: ' remote ',
    });
    assert.equal(resolved.search, 'technical support');
    assert.equal(resolved.location, 'remote');
    assert.match(resolved.jobsUrl, /q=technical\+support/);
    assert.match(resolved.jobsUrl, /l=remote/);
  });
});
