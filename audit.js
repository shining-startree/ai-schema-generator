/* HTML paste audit.
 *
 * The quick-check tab scores what the user says about their page. This tab
 * scores what the page actually says: paste the source (Ctrl+U → select all →
 * copy), and the checks run against the real markup with DOMParser. No server,
 * no CORS, no browser extension — the page is parsed in the tab.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var STAR = window.STAR_SCHEMA || { googleRequired: {} };
  var last = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function textOf(el) {
    return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function meta(doc, selector) {
    var el = doc.querySelector(selector);
    return el ? String(el.getAttribute('content') || '').trim() : '';
  }

  function parseJsonLd(doc) {
    var blocks = Array.prototype.slice.call(doc.querySelectorAll('script[type="application/ld+json"]'));
    var found = [];
    var errors = [];
    blocks.forEach(function (block, i) {
      var raw = String(block.textContent || '').trim();
      if (!raw) return;
      try {
        var data = JSON.parse(raw);
        found.push({ index: i, data: data });
      } catch (err) {
        errors.push({ index: i, message: String(err.message || err).slice(0, 120) });
      }
    });
    return { blocks: blocks.length, found: found, errors: errors };
  }

  /** Flatten @graph and arrays into a list of {type, node}. */
  function nodesOf(found) {
    var out = [];
    found.forEach(function (entry) {
      var data = entry.data;
      var list = Array.isArray(data) ? data : [data];
      list.forEach(function (node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node['@graph'])) {
          node['@graph'].forEach(function (inner) {
            if (inner && inner['@type']) out.push({ type: String(inner['@type']).split('/').pop(), node: inner, hasContext: true });
          });
        }
        if (node['@type']) out.push({ type: String(node['@type']).split('/').pop(), node: node, hasContext: !!node['@context'] });
      });
    });
    return out;
  }

  function audit(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var checks = [];
    var title = doc.title.trim();
    var desc = meta(doc, 'meta[name="description"]');
    var canonical = (doc.querySelector('link[rel="canonical"]') || {}).href || '';
    var lang = doc.documentElement.getAttribute('lang') || '';
    var h1s = doc.querySelectorAll('h1');
    var h2s = doc.querySelectorAll('h2');
    var imgs = Array.prototype.slice.call(doc.querySelectorAll('img'));
    var imgsNoAlt = imgs.filter(function (img) { return !String(img.getAttribute('alt') || '').trim(); });
    var ogTitle = meta(doc, 'meta[property="og:title"]');
    var ogImage = meta(doc, 'meta[property="og:image"]');
    var robots = meta(doc, 'meta[name="robots"]').toLowerCase();
    var viewport = !!doc.querySelector('meta[name="viewport"]');
    var body = doc.body;
    var words = body ? String(body.textContent || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length : 0;
    var internalLinks = body ? Array.prototype.slice.call(body.querySelectorAll('a[href]')).filter(function (a) {
      var href = a.getAttribute('href') || '';
      return href.indexOf('/') === 0 || href.indexOf('#') === 0 || href.indexOf(location.host) !== -1 || href.indexOf('http') !== 0;
    }).length : 0;
    var jsonld = parseJsonLd(doc);
    var nodes = nodesOf(jsonld.found);
    var types = nodes.map(function (n) { return n.type; });
    var uniqueTypes = types.filter(function (t, i) { return types.indexOf(t) === i; });
    var faqNode = nodes.filter(function (n) { return n.type === 'FAQPage'; })[0];

    function add(id, label, weight, state, detail, fix) {
      checks.push({ id: id, label: label, weight: weight, state: state, detail: detail, fix: fix });
    }

    // title
    if (!title) {
      add('title', 'Page title', 10, 'fail', 'No <title> found.', 'Add a title that names the product and the shop.');
    } else if (title.length < 15) {
      add('title', 'Page title', 10, 'warn', title.length + ' characters: "' + title + '"', 'Aim for 30-60 characters: what it is, one fact, the brand.');
    } else if (title.length > 65) {
      add('title', 'Page title', 10, 'warn', title.length + ' characters — the end will be cut in a result.', 'Move the differentiator earlier and keep it under about 60 characters.');
    } else {
      add('title', 'Page title', 10, 'pass', title.length + ' characters: "' + title + '"', '');
    }

    // meta description
    if (!desc) {
      add('desc', 'Meta description', 8, 'fail', 'No meta description.', 'Write 70-160 characters with the price or the main fact early.');
    } else if (desc.length < 50 || desc.length > 165) {
      add('desc', 'Meta description', 8, 'warn', desc.length + ' characters.', 'Aim for 70-160 characters; this one is outside that range.');
    } else {
      add('desc', 'Meta description', 8, 'pass', desc.length + ' characters.', '');
    }

    // canonical
    add('canonical', 'Canonical URL', 6, canonical ? 'pass' : 'fail',
      canonical ? canonical : 'No <link rel="canonical">.',
      canonical ? '' : 'Add a canonical URL so filter and tracking variants point at one page.');

    // lang
    add('lang', 'Page language', 4, lang ? 'pass' : 'warn',
      lang ? 'lang="' + lang + '"' : 'No lang attribute on <html>.',
      lang ? '' : 'Set lang="en" (or your language) so readers and translators pick the right voice.');

    // h1
    if (h1s.length === 1) {
      add('h1', 'One H1', 8, 'pass', '"' + textOf(h1s[0]).slice(0, 80) + '"', '');
    } else if (h1s.length === 0) {
      add('h1', 'One H1', 8, 'fail', 'No H1 on the page.', 'Give the page one H1 that says what it sells.');
    } else {
      add('h1', 'One H1', 8, 'warn', h1s.length + ' H1 elements.', 'Keep one H1; make the rest H2.');
    }

    // headings structure
    add('h2', 'Subheadings', 4, h2s.length ? 'pass' : 'warn',
      h2s.length + ' H2 element(s).', h2s.length ? '' : 'Break the page into H2 sections; AI answers lift the section that matches the question.');

    // images and alt
    if (!imgs.length) {
      add('alt', 'Image alt text', 8, 'warn', 'No <img> on the page.', 'If the product has photos, add them with descriptive alt text.');
    } else if (!imgsNoAlt.length) {
      add('alt', 'Image alt text', 8, 'pass', imgs.length + ' images, all with alt text.', '');
    } else {
      add('alt', 'Image alt text', 8, imgsNoAlt.length > imgs.length / 2 ? 'fail' : 'warn',
        imgsNoAlt.length + ' of ' + imgs.length + ' images have no alt text.',
        'Describe the product in the alt text; a screen reader and an image index both read it.');
    }

    // JSON-LD
    if (jsonld.errors.length) {
      add('jsonld-parse', 'JSON-LD parses', 12, 'fail',
        jsonld.errors.length + ' block(s) do not parse: ' + jsonld.errors.map(function (e) { return 'block ' + (e.index + 1) + ': ' + e.message; }).join('; '),
        'A JSON syntax error makes the whole block invisible to a crawler. Validate and re-paste it.');
    } else if (!jsonld.blocks) {
      add('jsonld', 'Structured data present', 12, 'fail', 'No <script type="application/ld+json"> block.',
        'Add Product + Offer (tab 1) at the least; Organization and Breadcrumb are cheap bonuses.');
    } else {
      add('jsonld', 'Structured data present', 12, 'pass', jsonld.blocks + ' block(s) with ' + uniqueTypes.length + ' type(s): ' + uniqueTypes.join(', '), '');
    }

    // required fields on the types found
    nodes.forEach(function (n) {
      var required = STAR.googleRequired[n.type];
      if (!required) return;
      var missing = required.filter(function (key) { return n.node[key] == null || n.node[key] === '' || (Array.isArray(n.node[key]) && !n.node[key].length); });
      if (missing.length) {
        add('jsonld-' + n.type, n.type + ' required fields', 4, 'warn',
          'Missing: ' + missing.join(', '),
          'Google names these as required for ' + n.type + '; without them the block is read but not used for a result.');
      } else {
        add('jsonld-' + n.type, n.type + ' required fields', 4, 'pass', 'All required fields present.', '');
      }
    });

    // FAQ wording, stated correctly
    if (faqNode) {
      add('faq', 'FAQPage found', 2, 'info',
        'FAQPage markup is present. FAQ rich results were retired in May 2026, so the markup still helps an AI answer quote the page but will not produce a FAQ snippet in search.',
        'Keep it for readers and answer engines; do not promise a rich result to anyone.');
    }

    // robots
    if (robots.indexOf('noindex') !== -1) {
      add('robots', 'Indexable', 8, 'fail', 'meta robots says "' + robots + '".', 'Nothing else matters while the page says noindex.');
    } else {
      add('robots', 'Indexable', 8, 'pass', robots ? 'robots: ' + robots : 'No noindex directive.', '');
    }

    // open graph
    var ogMissing = [];
    if (!ogTitle) ogMissing.push('og:title');
    if (!ogImage) ogMissing.push('og:image');
    add('og', 'Social preview tags', 6, ogMissing.length ? (ogMissing.length === 2 ? 'warn' : 'pass') : 'pass',
      ogMissing.length ? 'Missing ' + ogMissing.join(', ') : 'og:title and og:image present.',
      ogMissing.length ? 'Without them a shared link shows a bare URL and no picture.' : '');

    // viewport
    add('viewport', 'Mobile viewport', 6, viewport ? 'pass' : 'fail',
      viewport ? 'viewport meta present.' : 'No viewport meta.',
      viewport ? '' : 'Without it a phone renders the desktop layout at phone width.');

    // words
    if (words >= 300) add('words', 'Page text', 6, 'pass', words + ' words.', '');
    else if (words >= 120) add('words', 'Page text', 6, 'warn', words + ' words.', 'Thin pages are hard to quote; the product facts belong in text, not only in images.');
    else add('words', 'Page text', 6, 'fail', words + ' words.', 'There is almost nothing for a reader or an AI answer to lift.');

    // internal links
    add('links', 'Internal links', 4, internalLinks >= 3 ? 'pass' : internalLinks ? 'warn' : 'fail',
      internalLinks + ' internal or relative links.', internalLinks >= 3 ? '' : 'Link to the category, the guide and the contact page so a crawler can walk the site.');

    var scored = checks.filter(function (c) { return c.state !== 'info'; });
    var got = scored.reduce(function (sum, c) {
      return sum + c.weight * (c.state === 'pass' ? 1 : c.state === 'warn' ? 0.5 : 0);
    }, 0);
    var possible = scored.reduce(function (sum, c) { return sum + c.weight; }, 0);
    var score = possible ? Math.round((got / possible) * 100) : 0;

    return {
      score: score,
      checks: checks,
      title: title,
      types: uniqueTypes,
      blocks: jsonld.blocks,
      words: words
    };
  }

  function verdict(score) {
    if (score >= 85) return { label: 'Strong', cls: 'is-good' };
    if (score >= 65) return { label: 'Workable, with gaps', cls: 'is-mid' };
    if (score >= 40) return { label: 'Weak', cls: 'is-bad' };
    return { label: 'Not readable', cls: 'is-bad' };
  }

  function render(result, htmlLength) {
    last = result;
    var v = verdict(result.score);
    $('aud-score').textContent = result.score + ' / 100';
    $('aud-score').className = 'aud-score ' + v.cls;
    $('aud-verdict').textContent = v.label;
    $('aud-meta').textContent =
      'Measured from ' + htmlLength.toLocaleString('en-US') + ' characters of HTML · ' +
      result.words.toLocaleString('en-US') + ' words · ' + result.blocks + ' JSON-LD block(s)' +
      (result.types.length ? ' (' + result.types.join(', ') + ')' : '') +
      ' · title: ' + (result.title ? '"' + result.title.slice(0, 70) + '"' : 'none');

    $('aud-results').innerHTML = result.checks.map(function (c) {
      var mark = c.state === 'pass' ? '✓' : c.state === 'warn' ? '!' : c.state === 'info' ? 'i' : '✕';
      return '<li class="aud-item is-' + c.state + '">' +
        '<div class="aud-line"><span class="mark" aria-hidden="true">' + mark + '</span>' +
        '<b>' + esc(c.label) + '</b><span class="aud-state">' + esc(c.state === 'info' ? 'note' : c.state) + '</span></div>' +
        '<p class="aud-detail">' + esc(c.detail) + '</p>' +
        (c.fix ? '<p class="aud-fix">' + esc(c.fix) + '</p>' : '') +
        '</li>';
    }).join('');

    var failing = result.checks.filter(function (c) { return c.state === 'fail'; });
    var warnings = result.checks.filter(function (c) { return c.state === 'warn'; });
    $('aud-summary').textContent = failing.length
      ? failing.length + ' item(s) fail outright and ' + warnings.length + ' need attention.'
      : warnings.length
        ? 'Nothing fails; ' + warnings.length + ' item(s) would sharpen the page.'
        : 'Every measured item passes.';
  }

  function run() {
    var html = $('aud-html').value;
    if (!html || html.trim().length < 60) {
      $('aud-status').textContent = 'Paste the page source first — Ctrl+U, then select all and copy.';
      return;
    }
    var result = audit(html);
    render(result, html.length);
    $('aud-status').textContent = 'Measured in this tab. Nothing was sent anywhere.';
  }

  function boot() {
    if (!$('aud-html')) return;
    $('aud-run').addEventListener('click', run);
    $('aud-clear').addEventListener('click', function () {
      $('aud-html').value = '';
      $('aud-score').textContent = '—';
      $('aud-score').className = 'aud-score';
      $('aud-verdict').textContent = '';
      $('aud-meta').textContent = '';
      $('aud-results').innerHTML = '';
      $('aud-summary').textContent = '';
      $('aud-status').textContent = '';
    });
    var timer = null;
    $('aud-html').addEventListener('input', function () {
      clearTimeout(timer);
      if ($('aud-html').value.trim().length > 400) timer = setTimeout(run, 700);
    });
    document.documentElement.dataset.auditReady = '1';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.AUDIT = { audit: audit, run: run, last: function () { return last; } };
})();
