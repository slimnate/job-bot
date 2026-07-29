/**
 * Indeed jobs list/detail scrape helpers — runs in the browser via CDP `evaluate`.
 * Scoped extraction prefers the embedded View Job pane over list-card bleed.
 *
 * Exposes `globalThis.__jobBotIndeedScrape` for the async driver in `indeedScrapeBundle.ts`.
 */
(function initJobBotIndeedScrape(globalRef) {
  const na = 'N/A';

  function normalizeInline(value) {
    if (!value) return '';
    return String(value).replace(/\s+/g, ' ').trim();
  }

  function normalizeMultiline(value) {
    if (!value) return '';
    return String(value)
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => normalizeInline(line))
      .filter(Boolean)
      .join('\n');
  }

  /** Trims markdown description output without collapsing intentional blank lines. */
  function normalizeDescriptionMarkdown(value) {
    if (!value) return '';
    return String(value)
      .replace(/\r/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function isBoldElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'strong' || tag === 'b') return true;
    try {
      const view = el.ownerDocument?.defaultView;
      if (!view) return false;
      const fw = view.getComputedStyle(el).fontWeight;
      if (!fw) return false;
      const weight = parseInt(fw, 10);
      return fw === 'bold' || (!Number.isNaN(weight) && weight >= 600);
    } catch {
      return false;
    }
  }

  function inlineChildrenToMarkdown(node) {
    if (!node) return '';
    const parts = [];
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        const text = String(child.textContent || '').replace(/\u00a0/g, ' ');
        if (text) parts.push(text);
        return;
      }
      if (child.nodeType !== 1) return;
      const tag = child.tagName.toLowerCase();
      if (tag === 'br') {
        parts.push('\n');
        return;
      }
      if (tag === 'strong' || tag === 'b' || isBoldElement(child)) {
        const inner = normalizeInline(inlineChildrenToMarkdown(child));
        if (inner) parts.push('**' + inner + '**');
        return;
      }
      if (tag === 'em' || tag === 'i') {
        const inner = normalizeInline(inlineChildrenToMarkdown(child));
        if (inner) parts.push('*' + inner + '*');
        return;
      }
      parts.push(inlineChildrenToMarkdown(child));
    });
    return parts.join('');
  }

  function blockElementToMarkdown(el) {
    if (!el || el.nodeType !== 1) return '';
    const tag = el.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter(
        (child) => child.nodeType === 1 && child.tagName.toLowerCase() === 'li'
      );
      if (items.length > 0) {
        return items
          .map((item) => {
            const text = normalizeInline(inlineChildrenToMarkdown(item));
            return text ? '- ' + text : '';
          })
          .filter(Boolean)
          .join('\n');
      }
    }
    if (tag === 'li') {
      const text = normalizeInline(inlineChildrenToMarkdown(el));
      return text ? '- ' + text : '';
    }
    if (/^h[1-6]$/.test(tag)) {
      const text = normalizeInline(inlineChildrenToMarkdown(el));
      return text ? '**' + text + '**' : '';
    }
    if (tag === 'p') {
      return normalizeInline(inlineChildrenToMarkdown(el));
    }
    return normalizeInline(inlineChildrenToMarkdown(el));
  }

  /**
   * Converts Indeed `#jobDescriptionText` (or similar) DOM to markdown.
   */
  function descriptionElementToMarkdown(rootEl) {
    if (!rootEl) return '';
    const blockElements = Array.from(rootEl.children).filter((child) =>
      normalizeInline(child.textContent || '')
    );
    if (blockElements.length === 0) {
      const fallback = blockElementToMarkdown(rootEl);
      return fallback ? normalizeDescriptionMarkdown(fallback) : '';
    }
    const lines = [];
    for (const el of blockElements) {
      const markdown = blockElementToMarkdown(el);
      const trimmed = (markdown || '').trim();
      if (trimmed) lines.push(trimmed);
    }
    if (lines.length === 0) {
      const text = normalizeMultiline(rootEl.innerText || rootEl.textContent || '');
      return text ? normalizeDescriptionMarkdown(text) : '';
    }
    return normalizeDescriptionMarkdown(lines.join('\n\n'));
  }

  function normalizeJk(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (/^[a-f0-9]{10,}$/i.test(raw)) return raw;
    return '';
  }

  /**
   * Job key from URL (`jk` / `vjk`) or selected title `data-jk`.
   */
  function getCurrentJobId(win) {
    try {
      const searchParams = new URLSearchParams(win.location.search);
      const fromJk = normalizeJk(searchParams.get('jk') || searchParams.get('vjk') || '');
      if (fromJk) return fromJk;
    } catch {
      // ignore
    }
    const selected = win.document?.querySelector?.(
      '#mosaic-provider-jobcards a.jcs-JobTitle[data-jk][aria-pressed="true"], #mosaic-provider-jobcards a.jcs-JobTitle[data-jk].vjs-highlight'
    );
    if (selected) {
      const fromSelected = normalizeJk(selected.getAttribute('data-jk'));
      if (fromSelected) return fromSelected;
    }
    return '';
  }

  function extractJobIdFromHref(href) {
    if (!href) return '';
    try {
      const url = new URL(href, 'https://www.indeed.com');
      const fromQuery = normalizeJk(url.searchParams.get('jk') || url.searchParams.get('vjk') || '');
      if (fromQuery) return fromQuery;
    } catch {
      // ignore
    }
    const match = String(href).match(/[?&](?:jk|vjk)=([a-f0-9]+)/i);
    return match ? normalizeJk(match[1]) : '';
  }

  function buildCanonicalJobLink(href, knownJobId) {
    const id = knownJobId || extractJobIdFromHref(href);
    if (id) return 'https://www.indeed.com/viewjob?jk=' + id;
    return href || '';
  }

  function findJobListCardRoot(doc, jobId) {
    if (!jobId) return null;
    const title =
      doc.querySelector('#mosaic-provider-jobcards a.jcs-JobTitle[data-jk="' + jobId + '"]') ||
      doc.querySelector('a.jcs-JobTitle[data-jk="' + jobId + '"]') ||
      doc.querySelector('a[data-jk="' + jobId + '"]');
    if (!title) return null;
    return (
      title.closest('.job_seen_beacon') ||
      title.closest('div[class*="card"]') ||
      title.closest('li') ||
      title.parentElement
    );
  }

  /**
   * Resolves the embedded View Job pane (right column) or standalone job component.
   */
  function findJobDetailRoot(doc) {
    const selectors = [
      '#jobsearch-ViewjobPaneWrapper',
      '.jobsearch-JobComponent',
      '#jobDescriptionText',
    ];
    for (const sel of selectors) {
      const el = doc.querySelector(sel);
      if (!el) continue;
      if (sel === '#jobDescriptionText') {
        return el.closest('.jobsearch-JobComponent') || el.closest('#jobsearch-ViewjobPaneWrapper') || el;
      }
      const probe = (el.innerText || el.textContent || '').trim();
      if (probe.length > 40) return el;
    }
    return null;
  }

  /**
   * True when the detail subtree plausibly belongs to `jobId`.
   */
  function detailPanelLikelyForJob(detailRoot, jobId) {
    if (!detailRoot || !jobId) return false;
    const html = detailRoot.innerHTML || '';
    if (html.includes('jk=' + jobId) || html.includes('fromjk=' + jobId)) return true;
    if (detailRoot.querySelector('[href*="jk=' + jobId + '"]')) return true;
    try {
      const searchParams = new URLSearchParams(globalRef.location?.search || '');
      const urlJk = normalizeJk(searchParams.get('jk') || searchParams.get('vjk') || '');
      if (urlJk === jobId) return true;
    } catch {
      // ignore
    }
    return false;
  }

  function stripJobPostSuffix(title) {
    return normalizeInline(String(title || '').replace(/\s*-\s*job post\s*$/i, ''));
  }

  function getTitleAndLink(doc, win, cardRoot, jobId) {
    const currentJobId = jobId || getCurrentJobId(win);
    const detailRoot = findJobDetailRoot(doc);
    let title = '';
    const headerTitle = detailRoot?.querySelector?.(
      '[data-testid="jobsearch-JobInfoHeader-title"], h2.jobsearch-JobInfoHeader-title'
    );
    if (headerTitle) {
      const clone = headerTitle.cloneNode(true);
      clone.querySelectorAll('.css-8u2krs, [class*="job post"]').forEach((n) => n.remove());
      title = stripJobPostSuffix(clone.textContent || headerTitle.textContent || '');
    }
    if (!title && cardRoot) {
      const span = currentJobId
        ? cardRoot.querySelector('#jobTitle-' + currentJobId)
        : cardRoot.querySelector('[id^="jobTitle-"]');
      title = normalizeInline(span?.getAttribute('title') || span?.textContent || '');
      if (!title) {
        const a = cardRoot.querySelector('a.jcs-JobTitle');
        title = normalizeInline(a?.getAttribute('aria-label') || a?.textContent || '').replace(
          /^full details of\s+/i,
          ''
        );
      }
    }
    const link = buildCanonicalJobLink(win.location.href, currentJobId) || win.location.href;
    return {
      title: title || na,
      link,
    };
  }

  function getCompany(doc, detailRoot, cardRoot) {
    const detailCompany = detailRoot?.querySelector?.(
      '[data-testid="inlineHeader-companyName"], [data-company-name="true"]'
    );
    if (detailCompany) {
      const text = normalizeInline(detailCompany.textContent || '');
      if (text) return text;
    }
    const cardCompany = cardRoot?.querySelector?.('[data-testid="company-name"]');
    if (cardCompany) {
      const text = normalizeInline(cardCompany.textContent || '');
      if (text) return text;
    }
    return na;
  }

  function getLocation(detailRoot, cardRoot) {
    const detailLoc = detailRoot?.querySelector?.('[data-testid="inlineHeader-companyLocation"]');
    if (detailLoc) {
      const text = normalizeInline(detailLoc.textContent || '');
      if (text) return text;
    }
    const cardLoc = cardRoot?.querySelector?.('[data-testid="text-location"]');
    if (cardLoc) {
      const text = normalizeInline(cardLoc.textContent || '');
      if (text) return text;
    }
    return na;
  }

  function getSalary(detailRoot, cardRoot) {
    const salaryBlock = detailRoot?.querySelector?.('#salaryInfoAndJobType');
    if (salaryBlock) {
      const firstSpan = salaryBlock.querySelector('span');
      const text = normalizeInline(firstSpan?.textContent || salaryBlock.textContent || '');
      // Prefer the pay span; strip job-type suffix after " - ".
      if (text) {
        const payOnly = text.split(/\s+-\s+/)[0];
        if (/\$/.test(payOnly)) return normalizeInline(payOnly);
        if (/\$/.test(text)) return text;
      }
    }
    const cardSalary = cardRoot?.querySelector?.(
      '.salary-snippet-container, [data-testid*="salary-snippet"]'
    );
    if (cardSalary) {
      const text = normalizeInline(cardSalary.textContent || '');
      if (text && /\$/.test(text)) return text;
    }
    return na;
  }

  function getDescription(doc, detailRoot) {
    const searchRoots = detailRoot ? [detailRoot, doc] : [doc];
    for (const root of searchRoots) {
      const node =
        root.querySelector?.('#jobDescriptionText') ||
        root.querySelector?.('.jobsearch-JobComponent-description');
      if (!node) continue;
      const markdown = descriptionElementToMarkdown(node);
      if (markdown) return markdown;
      const text = normalizeMultiline(node.innerText || node.textContent || '');
      if (text) return text;
    }
    return na;
  }

  /**
   * True when the right-hand detail pane appears loaded for `jobId`.
   */
  function detailPanelReady(doc, jobId, detailRoot, options) {
    const opts = options || {};
    const requireDescription = Boolean(opts.requireDescription);
    if (!jobId || !normalizeJk(jobId)) return false;

    const root = detailRoot || findJobDetailRoot(doc);
    if (!root) return false;

    const titleEl = root.querySelector(
      '[data-testid="jobsearch-JobInfoHeader-title"], h2.jobsearch-JobInfoHeader-title'
    );
    if (!titleEl || !normalizeInline(titleEl.textContent || '')) return false;

    // URL vjk/jk match is the strongest signal on SERP pages.
    try {
      const searchParams = new URLSearchParams(doc.defaultView?.location?.search || globalRef.location?.search || '');
      const urlJk = normalizeJk(searchParams.get('jk') || searchParams.get('vjk') || '');
      if (urlJk && urlJk !== jobId) return false;
    } catch {
      // ignore
    }

    if (!requireDescription) return true;
    const desc =
      root.querySelector('#jobDescriptionText') ||
      root.querySelector('.jobsearch-JobComponent-description');
    return Boolean(desc && normalizeInline(desc.textContent || ''));
  }

  /** Standalone `/viewjob` page (no SERP split pane). */
  function isStandaloneJobViewPage(win) {
    const path = win?.location?.pathname || '';
    return /\/viewjob/i.test(path);
  }

  function expandAboutSection(doc, detailRoot) {
    const scope = detailRoot || doc.body;
    if (!scope) return false;
    const desc =
      scope.querySelector('#jobDescriptionText') ||
      scope.querySelector('.jobsearch-JobComponent-description');
    if (desc) {
      desc.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    const buttons = Array.from(scope.querySelectorAll('button, a[role="button"]'));
    const moreBtn = buttons.find((b) => {
      const t = normalizeInline(b.textContent || '').toLowerCase();
      return t.includes('show more') || t.includes('see more') || t.includes('read more');
    });
    if (moreBtn && moreBtn instanceof HTMLElement && moreBtn.offsetParent !== null) {
      moreBtn.click();
      return true;
    }
    return false;
  }

  /**
   * @returns {object} details + extractionDiagnostics
   */
  function getCurrentDetails(doc, win) {
    const currentJobId = getCurrentJobId(win);
    const cardRoot = findJobListCardRoot(doc, currentJobId);
    const detailRoot = findJobDetailRoot(doc);

    const titleLink = getTitleAndLink(doc, win, cardRoot, currentJobId);
    const company = getCompany(doc, detailRoot, cardRoot);
    const description = getDescription(doc, detailRoot);
    const location = getLocation(detailRoot, cardRoot);
    const salary = getSalary(detailRoot, cardRoot);

    const idFromLink = extractJobIdFromHref(titleLink.link);
    const externalId = idFromLink || currentJobId || '';

    const detailLikely = detailRoot ? detailPanelLikelyForJob(detailRoot, externalId) : false;

    return {
      title: titleLink.title || na,
      company: company || na,
      link: titleLink.link || na,
      salary: salary || na,
      location: location || na,
      description: description || na,
      externalId,
      extractionDiagnostics: {
        hasListCard: Boolean(cardRoot),
        hasDetailRoot: Boolean(detailRoot),
        detailLikelyForJob: detailLikely,
        currentJobIdFromUrl: currentJobId || null,
      },
    };
  }

  function verifyCaptureIntegrity(details, win) {
    const id = normalizeJk(details.externalId || '');
    if (!id) return { ok: false, reason: 'bad_id' };
    const d = details.extractionDiagnostics || {};
    if (d.currentJobIdFromUrl && d.currentJobIdFromUrl !== id) {
      return { ok: false, reason: 'url_job_mismatch' };
    }
    if (!d.hasListCard && !d.hasDetailRoot) return { ok: false, reason: 'no_scope' };
    const standalone = win ? isStandaloneJobViewPage(win) : false;
    if (d.hasDetailRoot && !standalone && d.detailLikelyForJob === false && !d.currentJobIdFromUrl) {
      // On SERP without vjk yet, still accept if we have title+company from the pane.
      if (!details.title || details.title === na || !details.company || details.company === na) {
        return { ok: false, reason: 'stale_detail_pane' };
      }
    }
    return { ok: true, reason: null };
  }

  globalRef.__jobBotIndeedScrape = {
    na,
    normalizeInline,
    normalizeMultiline,
    normalizeDescriptionMarkdown,
    descriptionElementToMarkdown,
    getCurrentJobId,
    extractJobIdFromHref,
    buildCanonicalJobLink,
    findJobListCardRoot,
    findJobDetailRoot,
    detailPanelLikelyForJob,
    detailPanelReady,
    isStandaloneJobViewPage,
    getTitleAndLink,
    getCompany,
    getDescription,
    getLocation,
    getSalary,
    expandAboutSection,
    getCurrentDetails,
    verifyCaptureIntegrity,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
