/**
 * Browser-side job list click targeting for Indeed SERP split-pane results.
 * Scopes clicks to `#mosaic-provider-jobcards` and excludes the right-hand detail pane.
 *
 * Exposes `globalThis.__jobBotIndeedClickTargets`.
 */
(function initIndeedScrapeClickTargets(global) {
  const JOB_DETAIL_PANEL_SELECTORS = [
    '#jobsearch-ViewjobPaneWrapper',
    '.jobsearch-JobComponent',
    '#jobDescriptionText',
    '.fastviewjob',
  ];

  /**
   * Resolves the left-hand job results list root.
   */
  function getJobsListRoot(doc) {
    const document = doc || global.document;
    const primary = document.querySelector('#mosaic-provider-jobcards');
    if (primary) return primary;
    const fallback = document.querySelector('#mosaic-jobResults');
    if (fallback && fallback.querySelector('a.jcs-JobTitle[data-jk], a[data-jk]')) {
      return fallback;
    }
    return null;
  }

  /**
   * True when `node` sits under the right-hand job detail column.
   */
  function isInsideJobDetailPanel(node, doc) {
    if (!node) return false;
    const document = doc || global.document;
    for (const selector of JOB_DETAIL_PANEL_SELECTORS) {
      const panel = document.querySelector(selector);
      if (panel && panel.contains(node)) return true;
    }
    return Boolean(node.closest?.('#jobsearch-ViewjobPaneWrapper, .jobsearch-JobComponent'));
  }

  /**
   * True when this element must not be clicked (detail pane).
   */
  function isExcludedClickTarget(node, doc) {
    if (!node) return true;
    return isInsideJobDetailPanel(node, doc);
  }

  /**
   * Prefer the job title anchor with `data-jk` (loads the embedded detail pane).
   */
  function toClickableNode(node) {
    if (!node) return null;
    if (node.matches?.('a.jcs-JobTitle[data-jk], a[data-jk].jcs-JobTitle')) {
      return node;
    }
    const title = node.querySelector?.('a.jcs-JobTitle[data-jk], a[data-jk]');
    if (title) return title;
    if (node.matches?.('a[data-jk]')) return node;
    return null;
  }

  /**
   * Hex job key (`jk`) from `data-jk` on the title anchor or ancestors.
   */
  function jobIdFromNode(node) {
    if (!node) return '';
    let el = node;
    for (let i = 0; i < 8 && el; i += 1) {
      const jk = el.getAttribute?.('data-jk') || '';
      if (jk && /^[a-f0-9]{10,}$/i.test(jk)) return jk.toLowerCase();
      el = el.parentElement;
    }
    return '';
  }

  function targetDedupeKey(node, clickableNode) {
    const jk = jobIdFromNode(clickableNode) || jobIdFromNode(node);
    const href = clickableNode.getAttribute?.('href') || clickableNode.href || '';
    return jk + '::' + href;
  }

  /**
   * Ordered click targets for the current results list.
   */
  function getClickableTargets(doc) {
    const document = doc || global.document;
    const listRoot = getJobsListRoot(document);
    const seen = new Set();
    const targets = [];
    if (!listRoot) return targets;

    const nodes = Array.from(
      listRoot.querySelectorAll('a.jcs-JobTitle[data-jk], a[data-jk]')
    );
    for (const node of nodes) {
      const clickableNode = toClickableNode(node);
      if (!clickableNode || !listRoot.contains(clickableNode)) continue;
      if (isExcludedClickTarget(clickableNode, document)) continue;
      const key = targetDedupeKey(node, clickableNode);
      if (seen.has(key)) continue;
      seen.add(key);
      targets.push(clickableNode);
    }
    return targets;
  }

  /**
   * Scroll container for the job cards list (falls back to window scrolling when none).
   */
  function getScrollableResultsContainer(doc) {
    const document = doc || global.document;
    const listRoot = getJobsListRoot(document);
    const candidates = [
      listRoot,
      document.querySelector('#mosaic-jobResults'),
      document.querySelector('#jobsearch-Main'),
      document.querySelector('div.jobsearch-LeftPane'),
    ];
    for (const el of candidates) {
      if (el && el.scrollHeight > el.clientHeight + 80) return el;
    }
    return null;
  }

  /**
   * Pagination “Next Page” control on the SERP.
   */
  function getNextPageControl(doc) {
    const document = doc || global.document;
    const byTestId = document.querySelector('a[data-testid="pagination-page-next"]');
    if (byTestId) return byTestId;
    const byLabel = Array.from(document.querySelectorAll('a, button')).find((el) => {
      const label = (el.getAttribute('aria-label') || '').toLowerCase();
      return label === 'next page' || label.includes('next page');
    });
    return byLabel || null;
  }

  const api = {
    getJobsListRoot,
    isInsideJobDetailPanel,
    isExcludedClickTarget,
    toClickableNode,
    jobIdFromNode,
    getClickableTargets,
    getScrollableResultsContainer,
    getNextPageControl,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.__jobBotIndeedClickTargets = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : {});
