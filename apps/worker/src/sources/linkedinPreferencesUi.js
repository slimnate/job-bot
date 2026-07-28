/**
 * In-page helpers for the LinkedIn /jobs/ preferences hub (“Jobs based on your preferences” → “Show all”).
 * Loaded into CDP evaluate strings and exercised in jsdom tests (see ex/ex-li-home.html).
 *
 * LinkedIn SDUI wraps “Show all” as nested spans (often with `#arrow-right-small`) inside an `<a>`
 * whose href includes `JobSearchOrigin_PREFERENCES_LANDING` + `originToLandingJobPostings`.
 * Obfuscated class names are unstable; match on heading copy, control text, and href markers.
 */
(function initLinkedInPreferencesUi(global) {
  /**
   * Collapses whitespace so split text nodes (“Show\\n all”) still match.
   */
  function norm(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * True when the element’s visible text is the preferences module heading.
   */
  function isPreferencesHeading(el) {
    return /jobs based on your preferences/i.test(norm(el && el.textContent));
  }

  /**
   * True when normalized text is exactly “Show all” (or starts with that phrase).
   */
  function isShowAllText(t) {
    return t === 'Show all' || /^Show all\b/i.test(t);
  }

  /**
   * Preferences “Show all” search-results link (not individual job cards under the same origin).
   */
  function isPreferencesShowAllHref(href) {
    if (!href) return false;
    return (
      /JobSearchOrigin_PREFERENCES_LANDING/i.test(href) &&
      /originToLandingJobPostings=/i.test(href)
    );
  }

  /**
   * Finds the preferences module heading, if present.
   */
  function findPreferencesHeading(doc) {
    const headings = Array.from(doc.querySelectorAll('h1, h2, h3, h4'));
    return headings.find(isPreferencesHeading) || null;
  }

  /**
   * Resolves a clickable control for a Show-all candidate (anchor/button preferred).
   */
  function resolveClickable(el) {
    if (!el) return null;
    if (el instanceof HTMLAnchorElement || el instanceof HTMLButtonElement) {
      return el;
    }
    const closest = el.closest('a, button');
    if (closest instanceof HTMLElement) return closest;
    return el instanceof HTMLElement ? el : null;
  }

  /**
   * Within `scope`, find the preferences “Show all” control.
   * Order: href marker → interactive nodes with Show-all text → plain spans (SDUI wrapper).
   */
  function findShowAllInScope(scope) {
    if (!scope || !scope.querySelectorAll) return null;

    const hrefHit = Array.from(
      scope.querySelectorAll('a[href*="JobSearchOrigin_PREFERENCES_LANDING"]')
    ).find((a) => isPreferencesShowAllHref(a.getAttribute('href') || a.href || ''));
    if (hrefHit) return resolveClickable(hrefHit);

    const interactive = Array.from(
      scope.querySelectorAll('a, button, span[role="button"], [role="link"]')
    );
    const byText = interactive.find((el) => isShowAllText(norm(el.textContent)));
    if (byText) return resolveClickable(byText);

    // SDUI: outer span wraps svg#arrow-right-small + inner “Show all” label (may lack role=button).
    const spans = Array.from(scope.querySelectorAll('span'));
    const label = spans.find((el) => {
      const t = norm(el.textContent);
      if (!isShowAllText(t)) return false;
      // Prefer the innermost label span (no element children other than none / only text).
      const childEls = el.querySelectorAll('*');
      return childEls.length === 0;
    });
    if (label) return resolveClickable(label);

    const wrapper = spans.find((el) => {
      if (!isShowAllText(norm(el.textContent))) return false;
      return Boolean(el.querySelector('svg#arrow-right-small, svg[id="arrow-right-small"]'));
    });
    if (wrapper) return resolveClickable(wrapper);

    return null;
  }

  /**
   * Walks up from the preferences heading to find “Show all” in a shared ancestor.
   * The heading often sits in a narrow column; the link is a sibling under a wider parent.
   */
  function findPreferencesShowAll(doc) {
    const pref = findPreferencesHeading(doc);
    if (!pref) {
      return { ok: false, error: 'PREF_CARD_MISSING' };
    }
    let scope = pref.parentElement;
    for (let depth = 0; depth < 14 && scope; depth++) {
      const target = findShowAllInScope(scope);
      if (target) {
        return { ok: true, target, depth, via: 'ancestor_scope' };
      }
      scope = scope.parentElement;
    }
    return { ok: false, error: 'SHOW_ALL_MISSING' };
  }

  /**
   * Poll helper: preferences heading + Show all are in the DOM (jobs shell can be “ready” earlier).
   */
  function pollPreferencesShowAllReady(doc) {
    const found = findPreferencesShowAll(doc);
    if (found.ok) {
      return { ready: true, depth: found.depth, via: found.via };
    }
    return { ready: false, error: found.error };
  }

  /**
   * Clicks “Show all” on the preferences module. Returns `{ ok, via, depth }` or `{ error }`.
   */
  function clickPreferencesShowAll(doc) {
    const found = findPreferencesShowAll(doc);
    if (!found.ok) {
      return { error: found.error };
    }
    const target = found.target;
    if (typeof target.click === 'function') {
      target.click();
    }
    return { ok: true, via: found.via, depth: found.depth };
  }

  global.__jobBotLiPreferencesUi = {
    norm,
    isPreferencesHeading,
    isShowAllText,
    isPreferencesShowAllHref,
    findPreferencesHeading,
    findShowAllInScope,
    findPreferencesShowAll,
    pollPreferencesShowAllReady,
    clickPreferencesShowAll,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
