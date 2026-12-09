/*
 * Starlight AI & SEO Inspector — panel UI (content script)
 * Injected by background.js on toolbar click, inside the page's isolated world.
 * Everything is client-side: the only network calls are same-origin GETs of
 * /robots.txt and /llms.txt.
 */
(function () {
  'use strict';

  var SASL = window.SASL;
  if (!SASL) { console.error('[Starlight] audit-core.js not loaded'); return; }

  /* Re-injection toggles the existing panel instead of stacking a second one. */
  if (window.__STARLIGHT_INSPECTOR__) {
    window.__STARLIGHT_INSPECTOR__.toggle();
    return;
  }

  var HOST_ID = 'starlight-ai-seo-inspector';
  var LINKS = {
    freeTool: 'https://shining-startree.github.io/ai-schema-generator/',
    audit: 'https://www.fiverr.com/starlightseolab/audit-your-store-seo-and-ai-search-visibility-with-copy-rewrites',
    copy: 'https://www.fiverr.com/starlightseolab/write-shopify-product-descriptions-that-sell-and-get-quoted-by-ai-search',
    apify: 'https://apify.com/starlight-seo-lab',
    privacy: 'https://shining-startree.github.io/ai-schema-generator/privacy.html'
  };

  var state = {
    facts: null,
    report: null,
    net: { status: 'loading', robots: null, robotsStatus: null, llms: null },
    tab: 'overview',
    license: null
  };

  var host = document.getElementById(HOST_ID);
  if (host) host.remove();
  host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('data-starlight', 'inspector');
  host.style.cssText = 'all:initial;position:fixed;top:0;right:0;z-index:2147483647;';
  var shadow = host.attachShadow({ mode: 'open' });
  var styleEl = document.createElement('style');
  var mount = document.createElement('div');
  mount.className = 'sasl-mount';
  shadow.appendChild(styleEl);
  shadow.appendChild(mount);
  (document.body || document.documentElement).appendChild(host);

  var CSS_TEXT = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function starSvg(size, cls) {
    return '<svg class="' + (cls || '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<path d="M12 2.6l1.9 5.3 5.3 1.9-5.3 1.9L12 17l-1.9-5.3L4.8 9.8l5.3-1.9L12 2.6z" fill="url(#sasl-g)"/>' +
      '<circle cx="18.4" cy="18.4" r="3.1" stroke="#7dd3fc" stroke-width="1.6"/>' +
      '<path d="M20.8 20.8L23 23" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round"/>' +
      '<defs><linearGradient id="sasl-g" x1="4" y1="4" x2="18" y2="16" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#ffffff"/><stop offset="1" stop-color="#5eead4"/></linearGradient></defs></svg>';
  }

  function ring(score) {
    var r = 34, c = 2 * Math.PI * r;
    var off = c * (1 - score / 100);
    var hue = score >= 85 ? '#34d399' : score >= 70 ? '#5eead4' : score >= 50 ? '#fbbf24' : '#f87171';
    return '<div class="ring"><svg width="86" height="86" viewBox="0 0 86 86">' +
      '<circle cx="43" cy="43" r="' + r + '" stroke="rgba(255,255,255,.09)" stroke-width="7" fill="none"/>' +
      '<circle cx="43" cy="43" r="' + r + '" stroke="' + hue + '" stroke-width="7" fill="none" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 43 43)"/>' +
      '</svg><div class="ring-num" style="color:' + hue + '">' + score + '<span>/100</span></div></div>';
  }

  function chip(label, ok, tone) {
    var cls = tone || (ok ? 'ok' : 'bad');
    return '<span class="chip ' + cls + '"><i></i>' + esc(label) + '</span>';
  }

  function factsRows(f) {
    var rows = [
      ['Page type', esc(f.pageType)],
      ['Title', f.title.length ? f.title.length + ' chars · ~' + f.title.px + 'px' : '<span class="muted">missing</span>'],
      ['Description', f.description.length ? f.description.length + ' chars · ~' + f.description.px + 'px' : '<span class="muted">missing</span>'],
      ['H1 / H2', f.headings.h1 + ' / ' + f.headings.h2],
      ['Words', String(f.wordCount)],
      ['Images w/o alt', f.images.total ? f.images.missingAlt + ' / ' + f.images.total : '<span class="muted">none</span>'],
      ['Canonical', f.canonical.href ? (f.canonical.isSelf ? 'self-referencing' : 'points elsewhere') : '<span class="muted">missing</span>'],
      ['lang', f.lang ? esc(f.lang) : '<span class="muted">missing</span>']
    ];
    var out = '';
    for (var i = 0; i < rows.length; i++) {
      out += '<div class="kv"><span>' + rows[i][0] + '</span><b>' + rows[i][1] + '</b></div>';
    }
    return '<div class="kv-grid">' + out + '</div>';
  }

  function crawlerBlock() {
    var net = state.net;
    if (net.status === 'loading' || net.status === 'dom-only') {
      return '<div class="note">Reading /robots.txt and /llms.txt…</div>';
    }
    if (!net.robots || !net.robots.fetched) {
      return '<div class="note warn">robots.txt could not be read from this page (blocked or unavailable). AI-crawler access is not scored.</div>';
    }
    var all = SASL.CORE_BOTS.concat(SASL.EXTRA_BOTS);
    var rows = '';
    for (var i = 0; i < all.length; i++) {
      var bot = all[i];
      var a = net.robots.access ? net.robots.access[bot.id] : null;
      var ok = a && a.allowed;
      var core = i < SASL.CORE_BOTS.length;
      rows += '<div class="bot' + (core ? '' : ' minor') + '">' +
        '<span class="dot ' + (ok ? 'ok' : 'bad') + '"></span>' +
        '<span class="bot-id">' + esc(bot.id) + '</span>' +
        '<span class="bot-role">' + esc(bot.owner + ' · ' + bot.role) + '</span>' +
        '<span class="bot-state ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'ALLOW' : 'BLOCK') + '</span>' +
        '</div>';
    }
    var llms = net.llms;
    var llmsLine = llms && llms.exists
      ? chip('/llms.txt found · ' + llms.bytes + ' bytes', true)
      : chip('/llms.txt missing', false);
    var sm = net.robots.sitemaps && net.robots.sitemaps.length
      ? chip('sitemap declared', true) : chip('no sitemap line', false);
    var none = net.robots.groupCount === 0
      ? '<div class="note">This host answers ' + (net.robotsStatus || 404) + ' for /robots.txt, so no crawler is restricted. Publishing one with a <b>Sitemap:</b> line is still worth 2 points.</div>'
      : '';
    return '<div class="bots">' + rows + '</div>' +
      '<div class="chips">' + llmsLine + sm + '</div>' + none;
  }

  function fixesBlock(report) {
    if (!report.fixes.length) {
      return '<div class="empty-good">Nothing critical found on this page. Keep the schema fresh as products change.</div>';
    }
    var html = '';
    for (var i = 0; i < report.fixes.length && i < 8; i++) {
      var fx = report.fixes[i];
      html += '<details class="fix' + (i === 0 ? ' first' : '') + '"' + (i === 0 ? ' open' : '') + '>' +
        '<summary><span class="pts ' + fx.severity + '">+' + fx.points + '</span>' +
        '<span class="fix-title">' + esc(fx.title) + '</span></summary>' +
        '<div class="fix-body"><p>' + esc(fx.why) + '</p>' +
        (fx.code ? '<div class="code"><button class="copy-code" data-code="' + i + '">Copy</button><pre>' + esc(fx.code) + '</pre></div>' : '') +
        '</div></details>';
    }
    return html;
  }

  function schemaBlock(f) {
    var s = f.jsonld || {};
    var types = (s.types && s.types.length)
      ? s.types.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('')
      : '<span class="muted">no JSON-LD entities</span>';
    var comp = s.completeness || {};
    var names = { name: 'name', image: 'image', description: 'description', identifier: 'sku/gtin', brand: 'brand',
      price: 'price', currency: 'currency', availability: 'availability', rating: 'rating' };
    var chips = '';
    Object.keys(names).forEach(function (k) {
      chips += '<span class="tag ' + (comp[k] ? 'on' : 'off') + '">' + (comp[k] ? '✓ ' : '✗ ') + names[k] + '</span>';
    });
    return '<div class="tags">' + types + '</div>' +
      (s.productCount ? '<div class="sub">Product fields</div><div class="tags">' + chips + '</div>' : '') +
      '<div class="kv-grid">' +
      '<div class="kv"><span>JSON-LD blocks</span><b>' + s.blocks + ' (' + s.parsedBlocks + ' parsed)</b></div>' +
      '<div class="kv"><span>FAQ questions</span><b>' + (s.faq ? String(s.faqQuestions) : '—') + '</b></div>' +
      '<div class="kv"><span>Organization / WebSite</span><b>' + (s.organization ? 'yes' : 'no') + ' / ' + (s.website ? 'yes' : 'no') + '</b></div>' +
      '<div class="kv"><span>Duplicate products</span><b>' + (s.duplicateProducts || 0) + '</b></div>' +
      '</div>' +
      '<button class="btn ghost wide" data-act="copy-schema">Copy JSON-LD</button>';
  }

  function ctaBlock() {
    return '<div class="cta">' +
      '<div class="cta-title">Want this fixed for you?</div>' +
      '<a class="cta-row" href="' + LINKS.audit + '" target="_blank" rel="noopener">' +
      '<b>AI visibility audit + copy rewrites</b><span>from $45 · 48h</span></a>' +
      '<a class="cta-row" href="' + LINKS.copy + '" target="_blank" rel="noopener">' +
      '<b>Product description rewrite</b><span>from $30</span></a>' +
      '<a class="cta-row" href="' + LINKS.apify + '" target="_blank" rel="noopener">' +
      '<b>Crawl your whole catalog</b><span>$0.02 / product</span></a>' +
      '<a class="cta-row free" href="' + LINKS.freeTool + '" target="_blank" rel="noopener">' +
      '<b>Free JSON-LD generator &amp; snippet previewer</b><span>no signup</span></a>' +
      '</div>';
  }

  function licenseBlock() {
    var key = state.license;
    var badge = key ? '<span class="chip ok"><i></i>Pro</span>' : '';
    return '<details class="license"><summary>Pro license ' + badge + '</summary>' +
      '<p class="muted">Team reporting, white-label PDF and bulk crawl ship in 1.1. Existing keys work from day one.</p>' +
      '<div class="lic-row"><input id="sasl-key" placeholder="SL-XXXX-XXXX-XXXX" value="' + esc(key || '') + '">' +
      '<button class="btn" data-act="save-key">Save</button></div>' +
      '<div class="lic-msg" id="sasl-lic-msg"></div></details>';
  }

  function render() {
    var f = state.facts, report = state.report;
    if (!f || !report) return;
    var g = report.grade;
    var tabs = [
      ['overview', 'Overview'],
      ['fixes', 'Fixes (' + report.fixes.length + ')'],
      ['schema', 'JSON-LD'],
      ['crawl', 'AI access']
    ];
    var tabHtml = '';
    for (var i = 0; i < tabs.length; i++) {
      tabHtml += '<button class="tab' + (state.tab === tabs[i][0] ? ' on' : '') + '" data-tab="' + tabs[i][0] + '">' + tabs[i][1] + '</button>';
    }

    var body = '';
    if (state.tab === 'overview') {
      var cats = '';
      for (var c = 0; c < report.categories.length; c++) {
        var cat = report.categories[c];
        var pct = Math.round((cat.score / cat.max) * 100);
        cats += '<div class="bar-row"><span class="bar-label">' + esc(cat.label) + '</span>' +
          '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
          '<span class="bar-val">' + cat.score + '/' + cat.max + '</span></div>';
      }
      body = '<div class="hero">' + ring(report.score) +
        '<div class="hero-txt"><div class="grade ' + g.tone + '">' + g.letter + ' · ' + esc(g.label) + '</div>' +
        '<div class="findings">' + report.findings.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div></div></div>' +
        '<div class="bars">' + cats + '</div>' +
        '<div class="section-title">Page facts</div>' + factsRows(f) +
        '<div class="section-title">Top fixes</div>' + fixesBlock(report) +
        '<button class="btn primary wide" data-act="copy-report">Copy full report</button>' +
        ctaBlock();
    } else if (state.tab === 'fixes') {
      body = fixesBlock(report) +
        '<button class="btn primary wide" data-act="copy-report">Copy full report</button>';
    } else if (state.tab === 'schema') {
      body = schemaBlock(f);
    } else {
      body = crawlerBlock() + '<div class="section-title">What robots.txt says</div>' +
        '<div class="note">AI crawlers read the same robots.txt as Google. A blocked bot cannot quote you, so an answer engine will cite a competitor instead.</div>';
    }

    mount.innerHTML =
      '<div class="panel">' +
      '<header><div class="brand">' + starSvg(20) + '<div><div class="b-name">AI &amp; SEO Inspector</div>' +
      '<div class="b-host">' + esc(f.host) + '</div></div></div>' +
      '<div class="head-actions"><button class="icon" data-act="rescan" title="Rescan">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/></svg>' +
      '</button><button class="icon" data-act="close" title="Close">' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div></header>' +
      '<nav class="tabs">' + tabHtml + '</nav>' +
      '<div class="body">' + body + '</div>' +
      '<footer>' + licenseBlock() +
      '<div class="foot"><span>v' + SASL.VERSION + ' · runs entirely in your browser</span>' +
      '<a href="' + LINKS.privacy + '" target="_blank" rel="noopener">Privacy</a></div></footer>' +
      '</div>';
  }

  /* ---------------- copy helpers ---------------- */

  function copy(text, btn) {
    function done(ok) {
      if (btn) {
        var old = btn.textContent;
        btn.textContent = ok ? 'Copied' : 'Press Ctrl+C';
        setTimeout(function () { btn.textContent = old; }, 1400);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { legacy(); });
    } else legacy();

    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        shadow.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        done(ok);
      } catch (e) { done(false); }
    }
  }

  function schemaJson(f) {
    var out = [];
    var blocks = (f.jsonld && f.jsonld.blockSources) || [];
    for (var i = 0; i < blocks.length; i++) {
      try {
        var parsed = JSON.parse(blocks[i]);
        if (Array.isArray(parsed)) out = out.concat(parsed);
        else out.push(parsed);
      } catch (e) { /* skip broken block */ }
    }
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': out }, null, 2);
  }

  /* ---------------- network checks ---------------- */

  function getText(url) {
    return new Promise(function (resolve) {
      var ctl = null;
      var timer = null;
      try { ctl = new AbortController(); } catch (e) { ctl = null; }
      if (ctl) timer = setTimeout(function () { ctl.abort(); }, 7000);
      var opts = { credentials: 'omit', cache: 'no-store', redirect: 'follow' };
      if (ctl) opts.signal = ctl.signal;
      fetch(url, opts).then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) { resolve({ status: r.status, ok: false, text: '' }); return; }
        return r.text().then(function (t) { resolve({ status: r.status, ok: true, text: t }); });
      }, function (e) {
        if (timer) clearTimeout(timer);
        resolve({ status: null, ok: false, text: '', error: String(e && e.message || e) });
      });
    });
  }

  function origin() {
    try { return location.origin; } catch (e) { return ''; }
  }

  function loadNetwork() {
    var base = origin();
    if (!base) { state.net.status = 'dom-only'; render(); return; }
    Promise.all([getText(base + '/robots.txt'), getText(base + '/llms.txt')]).then(function (res) {
      var rb = res[0], ll = res[1];
      /* A 404/410 robots.txt is not "unknown": by the robots.txt standard it means
       * no restrictions, so every crawler is allowed. Only a network failure leaves
       * the answer unknown, and then the check is skipped rather than scored. */
      var parsed = null;
      if (rb.ok) parsed = SASL.parseRobots(rb.text);
      else if (rb.status === 404 || rb.status === 410) parsed = { groups: [], sitemaps: [] };
      var access = null;
      if (parsed) {
        access = {};
        var allBots = SASL.CORE_BOTS.concat(SASL.EXTRA_BOTS);
        var pagePath = location.pathname + location.search;
        for (var bi = 0; bi < allBots.length; bi++) {
          access[allBots[bi].id] = SASL.botAccess(parsed, allBots[bi].id, pagePath);
        }
      }
      state.net = {
        status: 'done',
        robots: parsed ? { fetched: true, groups: parsed.groups, sitemaps: parsed.sitemaps, access: access }
                       : { fetched: false },
        robotsStatus: rb.status,
        llms: { exists: !!(ll.ok && ll.text.trim()), bytes: ll.ok ? ll.text.length : 0, status: ll.status }
      };
      rescore();
    });
  }

  function rescore() {
    var f = state.facts;
    if (!f) return;
    var merged = JSON.parse(JSON.stringify(f));
    if (state.net.robots && state.net.robots.fetched) {
      merged.robots = {
        fetched: true,
        status: state.net.robotsStatus == null ? 200 : state.net.robotsStatus,
        groupCount: state.net.robots.groups.length,
        sitemaps: state.net.robots.sitemaps,
        access: state.net.robots.access
      };
    } else {
      merged.robots = null;
    }
    merged.llms = state.net.llms;
    state.facts = merged;
    state.report = SASL.scoreModel(merged);
    render();
  }

  function scan() {
    state.net.status = 'loading';
    var facts = SASL.collectFacts(document, {});
    state.facts = facts;
    state.report = SASL.scoreModel(facts);
    render();
    loadNetwork();
  }

  /* ---------------- events ---------------- */

  shadow.addEventListener('click', function (ev) {
    var t = ev.target;
    var tabBtn = t.closest && t.closest('[data-tab]');
    if (tabBtn) { state.tab = tabBtn.getAttribute('data-tab'); render(); return; }
    var actBtn = t.closest && t.closest('[data-act]');
    if (actBtn) {
      var act = actBtn.getAttribute('data-act');
      if (act === 'close') { hide(); }
      else if (act === 'rescan') { scan(); }
      else if (act === 'copy-report') {
        copy(SASL.reportText(state.report, state.facts), actBtn);
      } else if (act === 'copy-schema') { copy(schemaJson(state.facts), actBtn); }
      else if (act === 'save-key') {
        var input = shadow.getElementById('sasl-key');
        var msg = shadow.getElementById('sasl-lic-msg');
        var key = (input && input.value || '').trim().toUpperCase();
        var ok = /^SL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key);
        state.license = ok ? key : null;
        try {
          if (hasChromeStorage()) chrome.storage.local.set({ licenseKey: ok ? key : '' });
        } catch (e) { /* ignore */ }
        if (msg) msg.textContent = ok ? 'Key saved — Pro enabled.' : 'That key format is not recognised (SL-XXXX-XXXX-XXXX).';
        render();
        return;
      }
      return;
    }
    var codeBtn = t.closest && t.closest('[data-code]');
    if (codeBtn) {
      var idx = parseInt(codeBtn.getAttribute('data-code'), 10);
      var fx = state.report.fixes[idx];
      if (fx && fx.code) copy(fx.code, codeBtn);
    }
  });

  /* ---------------- lifecycle ---------------- */

  function hasChromeStorage() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  }

  function hide() { host.style.display = 'none'; }

  window.__STARLIGHT_INSPECTOR__ = {
    toggle: function () {
      host.style.display = host.style.display === 'none' ? '' : 'none';
    },
    scan: scan
  };

  function boot() {
    renderLoading();
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      fetch(chrome.runtime.getURL('content/inspector.css')).then(function (r) { return r.text(); }).then(function (css) {
        CSS_TEXT = css;
        styleEl.textContent = css;
        scan();
      }, function () { scan(); });
    } else {
      scan();
    }
    if (hasChromeStorage()) {
      try {
        chrome.storage.local.get(['licenseKey'], function (res) {
          if (res && res.licenseKey) { state.license = res.licenseKey; render(); }
        });
      } catch (e) { /* ignore */ }
    }
  }

  function renderLoading() {
    mount.innerHTML = '<div class="panel"><header><div class="brand">' + starSvg(20) +
      '<div><div class="b-name">AI &amp; SEO Inspector</div><div class="b-host">scanning…</div></div></div></header>' +
      '<div class="body"><div class="skeleton"></div><div class="skeleton short"></div><div class="skeleton"></div></div></div>';
  }

  boot();
})();
