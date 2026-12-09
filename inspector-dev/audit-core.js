/*
 * Starlight AI & SEO Inspector — audit core
 * Pure logic only: no chrome.* APIs, no network. Runs in the page (isolated world)
 * and in plain JS engines for tests.
 *
 *   SASL.collectFacts(document, opts)  -> facts object (DOM extraction)
 *   SASL.scoreModel(facts)             -> report object (0-100 + categories + fixes)
 *   SASL.parseRobots(text)             -> robots groups
 *   SASL.botAccess(groups, bot, path)  -> {allowed:boolean, matched:rule}
 *   SASL.reportText(report, facts)     -> plain-text report for the clipboard
 *
 * No optional chaining / nullish coalescing: the file must stay parseable by
 * older JS parsers used in CI.
 */
(function (root) {
  'use strict';

  var SASL = root.SASL = root.SASL || {};

  SASL.VERSION = '1.0.0';

  /* ------------------------------------------------------------------ *
   * AI crawlers
   * ------------------------------------------------------------------ */

  /* The eight scored crawlers: they decide whether a page can be read by
   * ChatGPT search, Claude, Perplexity, Gemini and Apple Intelligence, plus
   * the training/common-crawl feeds models are built from. */
  SASL.CORE_BOTS = [
    { id: 'GPTBot',            owner: 'OpenAI',      role: 'Model training' },
    { id: 'OAI-SearchBot',     owner: 'OpenAI',      role: 'ChatGPT search index' },
    { id: 'ChatGPT-User',      owner: 'OpenAI',      role: 'User-triggered browsing' },
    { id: 'ClaudeBot',         owner: 'Anthropic',   role: 'Model training / crawl' },
    { id: 'PerplexityBot',     owner: 'Perplexity',  role: 'Answer engine index' },
    { id: 'Google-Extended',   owner: 'Google',      role: 'Gemini grounding' },
    { id: 'Applebot-Extended', owner: 'Apple',       role: 'Apple Intelligence' },
    { id: 'CCBot',             owner: 'Common Crawl',role: 'Open corpus' }
  ];

  /* Shown in the panel, not scored. */
  SASL.EXTRA_BOTS = [
    { id: 'Claude-SearchBot',   owner: 'Anthropic', role: 'Claude search index' },
    { id: 'meta-externalagent', owner: 'Meta',      role: 'Meta AI' },
    { id: 'Bytespider',         owner: 'ByteDance', role: 'Doubao / TikTok AI' },
    { id: 'Amazonbot',          owner: 'Amazon',    role: 'Alexa / Rufus answers' }
  ];

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function round(n) { return Math.round(n); }
  function lc(s) { return (s == null ? '' : String(s)).toLowerCase(); }
  function trim(s) { return (s == null ? '' : String(s)).replace(/\s+/g, ' ').trim(); }
  function uniq(list) {
    var out = [], seen = {};
    for (var i = 0; i < list.length; i++) {
      var k = String(list[i]);
      if (!seen[k]) { seen[k] = 1; out.push(list[i]); }
    }
    return out;
  }

  /* A character-width fallback for environments without canvas. */
  function fallbackPx(text, fontPx) {
    return round(String(text || '').length * fontPx * 0.52);
  }

  function makeMeasurer(doc) {
    try {
      var canvas = doc.createElement('canvas');
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (ctx && typeof ctx.measureText === 'function') {
        return function (text, font) {
          try {
            ctx.font = font;
            var w = ctx.measureText(String(text || '')).width;
            if (w > 0) return round(w);
            return fallbackPx(text, parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)[1]));
          } catch (e) {
            return fallbackPx(text, 20);
          }
        };
      }
    } catch (e) { /* fall through */ }
    return function (text, font) {
      var m = /(\d+(?:\.\d+)?)px/.exec(font);
      return fallbackPx(text, m ? parseFloat(m[1]) : 20);
    };
  }

  /* ------------------------------------------------------------------ *
   * robots.txt
   * ------------------------------------------------------------------ */

  /* Returns [{agents:[lowercase bot tokens], rules:[{type,path}], crawlDelay}]
   * plus the sitemap list. Unknown/blank lines are ignored, which is what
   * crawlers do. */
  SASL.parseRobots = function (text) {
    var groups = [], sitemaps = [], current = null, lastWasAgent = false;
    var lines = String(text || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/#.*$/, '').trim();
      if (!line) continue;
      var idx = line.indexOf(':');
      if (idx < 0) continue;
      var field = lc(line.slice(0, idx).trim());
      var value = line.slice(idx + 1).trim();

      if (field === 'user-agent') {
        if (!current || !lastWasAgent) {
          current = { agents: [], rules: [], crawlDelay: null };
          groups.push(current);
        }
        current.agents.push(lc(value));
        lastWasAgent = true;
        continue;
      }
      lastWasAgent = false;
      if (field === 'sitemap') { sitemaps.push(value); continue; }
      if (!current) continue;
      if (field === 'disallow' || field === 'allow') {
        current.rules.push({ type: field, path: value });
      } else if (field === 'crawl-delay') {
        current.crawlDelay = parseFloat(value) || null;
      }
    }
    return { groups: groups, sitemaps: uniq(sitemaps) };
  };

  function ruleMatches(rulePath, pagePath) {
    if (rulePath === '') return false;              /* "Disallow:" allows all */
    var rp = rulePath, pp = pagePath;
    var endAnchor = rp.charAt(rp.length - 1) === '$';
    if (endAnchor) rp = rp.slice(0, -1);
    var regex = '^' + rp.split('*').map(function (part) {
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }).join('.*') + (endAnchor ? '$' : '');
    try { return new RegExp(regex).test(pp); } catch (e) { return false; }
  }

  /* Longest matching rule wins; a tie goes to Allow (crawler convention). */
  SASL.botAccess = function (parsed, botId, pagePath) {
    var bot = lc(botId), path = pagePath || '/';
    var specific = null, wildcard = null;
    for (var i = 0; i < parsed.groups.length; i++) {
      var g = parsed.groups[i];
      var hasBot = false, hasStar = false;
      for (var j = 0; j < g.agents.length; j++) {
        var a = g.agents[j];
        if (a === '*') hasStar = true;
        else if (a === bot) hasBot = true;
      }
      if (hasBot && !specific) specific = g;
      else if (hasStar && !wildcard) wildcard = g;
    }
    var group = specific || wildcard;
    if (!group) return { allowed: true, matched: null, source: 'none' };

    var best = null, bestLen = -1;
    for (var k = 0; k < group.rules.length; k++) {
      var r = group.rules[k];
      if (!ruleMatches(r.path, path)) continue;
      var len = r.path.replace(/\$$/, '').length;
      if (len > bestLen || (len === bestLen && r.type === 'allow')) {
        best = r; bestLen = len;
      }
    }
    if (!best) return { allowed: true, matched: null, source: specific ? 'specific' : 'wildcard' };
    return {
      allowed: best.type === 'allow',
      matched: best.type + ': ' + best.path,
      source: specific ? 'specific' : 'wildcard'
    };
  };

  /* ------------------------------------------------------------------ *
   * DOM extraction
   * ------------------------------------------------------------------ */

  function metaMap(doc) {
    var map = { name: {}, prop: {}, http: {} };
    var metas = doc.querySelectorAll('meta');
    for (var i = 0; i < metas.length; i++) {
      var el = metas[i];
      var content = el.getAttribute('content');
      if (content == null) continue;
      var n = el.getAttribute('name');
      var p = el.getAttribute('property');
      var h = el.getAttribute('http-equiv');
      if (n) map.name[lc(n)] = content;
      if (p) map.prop[lc(p)] = content;
      if (h) map.http[lc(h)] = content;
    }
    return map;
  }

  function jsonLdBlocks(doc) {
    var out = [], scripts = doc.querySelectorAll('script');
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      if (lc(s.getAttribute('type')) !== 'application/ld+json') continue;
      var raw = s.textContent || '';
      var parsed = null, error = null;
      try { parsed = JSON.parse(raw); }
      catch (e) { error = String(e && e.message ? e.message : e); }
      out.push({ rawLength: raw.length, raw: raw, parsed: parsed, error: error });
    }
    return out;
  }

  function typeList(node) {
    if (!node || typeof node !== 'object') return [];
    var t = node['@type'];
    if (Array.isArray(t)) return t.map(String);
    if (t) return [String(t)];
    return [];
  }

  function walkJsonLd(data, visitor, depth) {
    var d = depth || 0;
    if (d > 12 || data == null) return;
    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) walkJsonLd(data[i], visitor, d + 1);
      return;
    }
    if (typeof data !== 'object') return;
    visitor(data);
    var keys = ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement',
                'hasPart', 'isPartOf', 'offers', 'itemOffered', 'about',
                'author', 'publisher', 'review', 'aggregateRating', 'brand'];
    for (var k = 0; k < keys.length; k++) {
      if (data[keys[k]] != null) walkJsonLd(data[keys[k]], visitor, d + 1);
    }
  }

  function firstString(v) {
    if (v == null) return null;
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return String(v);
    if (Array.isArray(v)) return firstString(v[0]);
    if (typeof v === 'object') {
      if (v.name != null) return firstString(v.name);
      if (v.url != null) return firstString(v.url);
      if (v['@id'] != null) return firstString(v['@id']);
    }
    return null;
  }

  function offersOf(product) {
    var o = product && product.offers;
    if (Array.isArray(o)) return o.filter(function (x) { return x && typeof x === 'object'; });
    if (o && typeof o === 'object') return [o];
    return [];
  }

  SASL.analyzeSchema = function (blocks) {
    var nodes = [], types = [], parseErrors = 0, duplicates = 0;
    var products = [], faq = null, org = null, website = null, breadcrumb = null;
    var otherEntities = [];

    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].error) { parseErrors++; continue; }
      if (blocks[i].parsed == null) continue;
      walkJsonLd(blocks[i].parsed, function (node) {
        nodes.push(node);
        var ts = typeList(node);
        for (var t = 0; t < ts.length; t++) {
          types.push(ts[t]);
          var tl = ts[t];
          if (tl === 'Product') products.push(node);
          else if (tl === 'FAQPage') { if (!faq) faq = node; }
          else if (tl === 'Organization' || tl === 'LocalBusiness' || tl === 'OnlineStore') { if (!org) org = node; }
          else if (tl === 'WebSite') { if (!website) website = node; }
          else if (tl === 'BreadcrumbList') { if (!breadcrumb) breadcrumb = node; }
          else if (tl === 'Article' || tl === 'BlogPosting' || tl === 'NewsArticle' ||
                   tl === 'ItemList' || tl === 'CollectionPage' || tl === 'WebPage' ||
                   tl === 'Store' || tl === 'Service' || tl === 'SoftwareApplication' ||
                   tl === 'WebApplication' || tl === 'MobileApplication' ||
                   tl === 'AboutPage' || tl === 'ContactPage') { otherEntities.push(node); }
        }
      });
    }

    /* duplicate = more than one Product entity that is not just an
     * @graph-of-one wrapped twice; a genuine conflict is two different prices. */
    if (products.length > 1) duplicates = products.length - 1;

    var prices = [], nameConflict = false, firstName = null;
    var completeness = {
      name: false, image: false, description: false, identifier: false,
      brand: false, price: false, currency: false, availability: false, rating: false
    };
    for (var p = 0; p < products.length; p++) {
      var prod = products[p];
      if (firstString(prod.name)) completeness.name = true;
      if (firstString(prod.image)) completeness.image = true;
      if (firstString(prod.description)) completeness.description = true;
      if (firstString(prod.sku) || firstString(prod.gtin13) || firstString(prod.gtin) ||
          firstString(prod.gtin12) || firstString(prod.gtin14) || firstString(prod.mpn)) {
        completeness.identifier = true;
      }
      if (firstString(prod.brand)) completeness.brand = true;
      var offers = offersOf(prod);
      for (var oi = 0; oi < offers.length; oi++) {
        var off = offers[oi];
        if (off.price != null || off.lowPrice != null) completeness.price = true;
        if (off.priceCurrency) completeness.currency = true;
        if (off.availability) completeness.availability = true;
        if (off.price != null) prices.push(String(off.price));
      }
      if (prod.aggregateRating && typeof prod.aggregateRating === 'object' &&
          prod.aggregateRating.ratingValue != null) {
        completeness.rating = true;
      }
      if (firstName == null) firstName = firstString(prod.name);
      else if (firstString(prod.name) !== firstName) nameConflict = true;
    }

    var faqQuestions = 0;
    if (faq && Array.isArray(faq.mainEntity)) faqQuestions = faq.mainEntity.length;
    else if (faq && faq.mainEntity) faqQuestions = 1;

    var orgFacts = {
      name: !!(org && firstString(org.name)),
      logoOrImage: !!(org && (firstString(org.logo) || firstString(org.image))),
      url: !!(org && firstString(org.url)),
      sameAs: !!(org && org.sameAs),
      description: !!(org && firstString(org.description))
    };
    var websiteFacts = {
      name: !!(website && firstString(website.name)),
      url: !!(website && firstString(website.url)),
      potentialAction: !!(website && website.potentialAction)
    };

    return {
      blocks: blocks.length,
      parsedBlocks: blocks.length - parseErrors,
      parseErrors: parseErrors,
      nodeCount: nodes.length,
      types: uniq(types).sort(),
      productCount: products.length,
      products: products.map(function (prod) {
        var offers = offersOf(prod);
        return {
          name: firstString(prod.name),
          price: offers.length ? (offers[0].price != null ? String(offers[0].price) : null) : null,
          currency: offers.length ? (offers[0].priceCurrency || null) : null,
          availability: offers.length ? (offers[0].availability || null) : null
        };
      }),
      completeness: completeness,
      completenessScore: (function () {
        var keys = Object.keys(completeness), got = 0;
        for (var i = 0; i < keys.length; i++) if (completeness[keys[i]]) got++;
        return keys.length ? got / keys.length : 0;
      })(),
      priceValues: uniq(prices),
      priceConflict: uniq(prices).length > 1,
      nameConflict: nameConflict,
      duplicateProducts: duplicates,
      faq: !!faq,
      faqQuestions: faqQuestions,
      organization: !!org,
      orgFacts: orgFacts,
      website: !!website,
      websiteFacts: websiteFacts,
      breadcrumb: !!breadcrumb,
      breadcrumbItems: !!(breadcrumb && breadcrumb.itemListElement),
      contentEntities: otherEntities.length
    };
  };

  function detectPageType(pathname, schema, ogType) {
    var p = lc(pathname);
    if (/\/products?\//.test(p) || /\/item\//.test(p) || /\/dp\//.test(p)) return 'product';
    if (/\/collections?\//.test(p) || /\/category\//.test(p) || /\/shop\//.test(p) ||
        /\/store\//.test(p) || /\/c\//.test(p)) return 'collection';
    if (schema && schema.productCount > 0) return 'product';
    if (lc(ogType) === 'product') return 'product';
    if (p === '' || p === '/' || /^\/[^\/]+\/?$/.test(p)) return 'home';
    return 'other';
  }

  /* opts.measure  - optional function(text, font) -> px
   * opts.robots   - optional parsed robots ({groups,sitemaps}) or null
   * opts.robotsStatus - number|null
   * opts.llms     - {exists:boolean, bytes:number, status:number}|null  */
  SASL.collectFacts = function (doc, opts) {
    var o = opts || {};
    var win = doc.defaultView || {};
    var url = (doc.location && doc.location.href) || (win.location && win.location.href) || '';
    var u = null;
    try { u = new URL(url); } catch (e) { u = null; }
    var measure = o.measure || makeMeasurer(doc);
    var metas = metaMap(doc);

    /* title */
    var titleEl = doc.querySelector('title');
    var titleText = trim(titleEl ? titleEl.textContent : '');
    var titlePx = titleText ? measure(titleText, '600 20px Arial') : 0;

    /* meta description */
    var descText = trim(metas.name['description'] || '');
    var descPx = descText ? measure(descText, '400 14px Arial') : 0;

    /* canonical */
    var canonical = { href: null, isSelf: false, count: 0 };
    var links = doc.querySelectorAll('link[rel]');
    for (var i = 0; i < links.length; i++) {
      var rel = lc(links[i].getAttribute('rel'));
      if (rel.split(/\s+/).indexOf('canonical') >= 0) {
        canonical.count++;
        if (!canonical.href) canonical.href = links[i].getAttribute('href');
      }
    }
    if (canonical.href) {
      try {
        var cu = new URL(canonical.href, url);
        var normal = function (s) { return s.replace(/\/$/, '').replace(/^https?:\/\//, '').toLowerCase(); };
        canonical.isSelf = normal(cu.href) === normal(url.split('#')[0].split('?')[0]);
      } catch (e) { canonical.isSelf = false; }
    }

    /* robots meta */
    var robotsMeta = lc(metas.name['robots'] || metas.http['x-robots-tag'] || '');
    var xRobots = lc(metas.http['x-robots-tag'] || '');

    /* headings */
    var h1s = doc.querySelectorAll('h1');
    var h1Texts = [];
    for (var h = 0; h < h1s.length; h++) h1Texts.push(trim(h1s[h].textContent).slice(0, 160));

    /* body text */
    var bodyText = '';
    try {
      bodyText = (doc.body && (doc.body.innerText || doc.body.textContent)) || '';
    } catch (e) { bodyText = ''; }
    bodyText = bodyText.replace(/\s+/g, ' ').trim();
    var wordCount = bodyText ? bodyText.split(/\s+/).length : 0;

    /* images */
    var imgs = doc.querySelectorAll('img');
    var imgTotal = 0, missingAlt = 0, emptyAlt = 0, lazy = 0;
    for (var im = 0; im < imgs.length; im++) {
      var el = imgs[im];
      var w = parseInt(el.getAttribute('width') || el.style.width || '0', 10) || 0;
      var hgt = parseInt(el.getAttribute('height') || el.style.height || '0', 10) || 0;
      if ((w > 0 && w <= 2) || (hgt > 0 && hgt <= 2)) continue;   /* tracking pixel */
      imgTotal++;
      if (!el.hasAttribute('alt')) missingAlt++;
      else if (!trim(el.getAttribute('alt'))) emptyAlt++;
      if (lc(el.getAttribute('loading')) === 'lazy' || el.getAttribute('data-src')) lazy++;
    }

    /* schema */
    var blocks = jsonLdBlocks(doc);
    var schema = SASL.analyzeSchema(blocks);

    /* microdata fallback */
    var microdata = {
      product: doc.querySelectorAll('[itemtype$="/Product"], [itemtype$="/product"]').length,
      offer: doc.querySelectorAll('[itemtype$="/Offer"]').length,
      faq: doc.querySelectorAll('[itemtype$="/Question"]').length
    };

    /* open graph */
    var og = {
      title: metas.prop['og:title'] || null,
      description: metas.prop['og:description'] || null,
      image: metas.prop['og:image'] || metas.prop['og:image:url'] || null,
      type: metas.prop['og:type'] || null,
      siteName: metas.prop['og:site_name'] || null,
      twitterCard: metas.name['twitter:card'] || null,
      twitterImage: metas.name['twitter:image'] || metas.prop['twitter:image'] || null
    };

    var pageType = detectPageType(u ? u.pathname : '', schema, og.type);

    return {
      url: url,
      host: u ? u.host : '',
      path: u ? (u.pathname + u.search) : '/',
      pageType: pageType,
      lang: doc.documentElement ? doc.documentElement.getAttribute('lang') : null,
      title: { text: titleText, length: titleText.length, px: titlePx },
      description: { text: descText, length: descText.length, px: descPx },
      canonical: canonical,
      metaRobots: {
        raw: robotsMeta,
        noindex: /\bnoindex\b|\bnone\b/.test(robotsMeta) || /\bnoindex\b|\bnone\b/.test(xRobots),
        nofollow: /\bnofollow\b|\bnone\b/.test(robotsMeta),
        noarchive: /\bnoarchive\b/.test(robotsMeta)
      },
      headings: {
        h1: h1s.length,
        h2: doc.querySelectorAll('h2').length,
        h3: doc.querySelectorAll('h3').length,
        h1Texts: h1Texts
      },
      wordCount: wordCount,
      images: {
        total: imgTotal,
        missingAlt: missingAlt,
        emptyAlt: emptyAlt,
        lazy: lazy,
        missingRatio: imgTotal ? missingAlt / imgTotal : 0
      },
      og: og,
      jsonld: (function () {
        var copy = {};
        for (var key in schema) if (Object.prototype.hasOwnProperty.call(schema, key)) copy[key] = schema[key];
        copy.blockSources = blocks.slice(0, 20).map(function (b) { return b.raw; });
        return copy;
      })(),
      microdata: microdata,
      viewport: !!metas.name['viewport'],
      robots: o.robots ? {
        fetched: true,
        status: o.robotsStatus == null ? 200 : o.robotsStatus,
        groupCount: o.robots.groups.length,
        sitemaps: o.robots.sitemaps,
        access: (function () {
          var path = u ? (u.pathname + u.search) : '/';
          var out = {};
          var all = SASL.CORE_BOTS.concat(SASL.EXTRA_BOTS);
          for (var i = 0; i < all.length; i++) {
            out[all[i].id] = SASL.botAccess(o.robots, all[i].id, path);
          }
          return out;
        })()
      } : null,
      llms: o.llms || null
    };
  };

  /* ------------------------------------------------------------------ *
   * Scoring
   * ------------------------------------------------------------------ */

  var CATEGORIES = [
    { key: 'access',   label: 'AI crawler access',   max: 20 },
    { key: 'metadata', label: 'Title & description', max: 18 },
    { key: 'content',  label: 'Content structure',   max: 18 },
    { key: 'images',   label: 'Image alt text',      max: 8  },
    { key: 'schema',   label: 'Structured data',     max: 36 }
  ];

  function gradeOf(score) {
    if (score >= 85) return { letter: 'A', label: 'AI-ready', tone: 'good' };
    if (score >= 70) return { letter: 'B', label: 'Solid base', tone: 'ok' };
    if (score >= 50) return { letter: 'C', label: 'Needs work', tone: 'warn' };
    return { letter: 'D', label: 'At risk', tone: 'bad' };
  }

  /* each check: {id, points, ratio(0..1), fix:{title, why, code}} */
  function check(id, points, ratio, fix) {
    return { id: id, points: points, ratio: clamp(ratio, 0, 1), fix: fix || null };
  }

  function lengthRatio(len, lo, hi, softLo, softHi) {
    if (!len) return 0;
    if (len >= lo && len <= hi) return 1;
    if (len >= softLo && len < lo) return 0.5;
    if (len > hi && len <= softHi) return 0.5;
    return len > softHi ? 0 : 0;
  }

  function pxRatio(px, limit, hardLimit) {
    if (!px) return 0;
    if (px <= limit) return 1;
    if (px <= hardLimit) return 0.5;
    return 0;
  }

  SASL.checklist = function (facts) {
    var out = {};
    var t = facts.title || { length: 0, px: 0, text: '' };
    var d = facts.description || { length: 0, px: 0, text: '' };
    var s = facts.jsonld || {};
    var robots = facts.robots;
    var isProduct = facts.pageType === 'product';

    /* ---- access ---- */
    out.access = [
      check('noindex', 8, facts.metaRobots && facts.metaRobots.noindex ? 0 : 1, {
        title: 'Remove the noindex robots tag',
        why: 'With "noindex" in the page or header, search and AI crawlers may drop this URL entirely — nothing else on the page can fix that.',
        code: '<meta name="robots" content="index, follow">'
      })
    ];
    if (robots && robots.fetched) {
      var core = SASL.CORE_BOTS;
      var allowed = 0, blockedBots = [];
      for (var i = 0; i < core.length; i++) {
        var a = robots.access && robots.access[core[i].id];
        if (a && a.allowed) allowed++;
        else blockedBots.push(core[i].id);
      }
      out.access.push(check('robots-ai', 8, allowed / core.length, blockedBots.length ? {
        title: 'Unblock ' + blockedBots.slice(0, 3).join(', ') + (blockedBots.length > 3 ? ' +' + (blockedBots.length - 3) + ' more' : '') + ' in robots.txt',
        why: 'robots.txt currently keeps ' + blockedBots.length + ' of the 8 major AI crawlers out. ChatGPT search, Claude, Perplexity, Gemini or Apple Intelligence cannot cite a page they are not allowed to read.',
        code: blockedBots.map(function (b) { return 'User-agent: ' + b + '\nAllow: /'; }).join('\n\n')
      } : null));
      out.access.push(check('llms-txt', 2, facts.llms && facts.llms.exists ? 1 : 0, {
        title: 'Publish /llms.txt',
        why: 'llms.txt is the emerging convention that gives answer engines a short, clean map of your products and policies instead of making them guess from HTML.',
        code: '# /llms.txt\n# ' + (facts.host || 'yourstore.com') + '\n\n> One line on what this store sells.\n\n## Products\n- [Product name](https://' + (facts.host || 'yourstore.com') + '/products/handle): one-line spec'
      }));
      out.access.push(check('sitemap', 2, (robots.sitemaps && robots.sitemaps.length) ? 1 : 0, {
        title: 'Declare your sitemap in robots.txt',
        why: 'A Sitemap: line in robots.txt is how a crawler finds every product URL, including ones no page links to.',
        code: 'Sitemap: https://' + (facts.host || 'yourstore.com') + '/sitemap.xml'
      }));
      out.access.push(check('robots-status', 2, robots.status === 200 ? 1 : 1, null)); /* never punishes a site for its own status */
      out.access.pop();
    }

    /* ---- metadata ---- */
    out.metadata = [
      check('title-present', 3, t.length ? 1 : 0, {
        title: 'Add a unique <title>',
        why: 'The title is the first line an AI answer or a search result quotes; with none, the crawler invents one from the page and often gets it wrong.',
        code: '<title>' + (isProduct ? 'Product name | Brand' : 'What you sell | Brand') + '</title>'
      }),
      check('title-length', 2, lengthRatio(t.length, 15, 60, 8, 70), {
        title: 'Keep the title between 15 and 60 characters',
        why: 'Titles shorter than 15 characters carry too little context; beyond 60 they are cut in results and the brand or spec disappears. Yours is ' + t.length + '.',
        code: null
      }),
      check('title-px', 2, pxRatio(t.px, 600, 690), {
        title: 'Shorten the title so it fits 600px',
        why: 'Google truncates titles at roughly 600px on desktop (about 60 characters in Arial 20px). Yours renders about ' + t.px + 'px.',
        code: null
      }),
      check('desc-present', 3, d.length ? 1 : 0, {
        title: 'Write a meta description',
        why: 'Without one, the snippet is assembled from whatever text the crawler finds first, which is usually navigation or a shipping notice.',
        code: '<meta name="description" content="' + (isProduct ? 'What it is, what it is made of, who it is for, and what makes it different — in one or two sentences.' : 'What you sell, who it is for and what makes it different — in one or two sentences.') + '">'
      }),
      check('desc-length', 2, lengthRatio(d.length, 70, 160, 50, 200), {
        title: 'Keep the description between 70 and 160 characters',
        why: 'Under 70 characters the sentence has no room for a distinguishing fact; over 160 it is cut mid-thought. Yours is ' + d.length + '.',
        code: null
      }),
      check('desc-px', 2, pxRatio(d.px, 920, 1000), {
        title: 'Shorten the description so it fits 920px',
        why: 'Descriptions are truncated near 920px on desktop (about 160 characters at 14px). Yours renders about ' + d.px + 'px.',
        code: null
      }),
      check('canonical', 4, facts.canonical && facts.canonical.href ? (facts.canonical.isSelf ? 1 : 0.5) : 0, {
        title: facts.canonical && facts.canonical.href ? 'Point the canonical at this exact URL' : 'Add a self-referencing canonical',
        why: facts.canonical && facts.canonical.href
          ? 'The canonical tag points somewhere else (' + facts.canonical.href + '), so rankings and AI citations are credited to that URL instead of this one.'
          : 'Without a canonical, filtered or tracked copies of the URL compete with each other and the signal is split.',
        code: '<link rel="canonical" href="' + (facts.url || 'https://yourstore.com/products/handle').split('?')[0] + '">'
      })
    ];

    /* ---- content ---- */
    out.content = [
      check('h1-single', 6, facts.headings.h1 === 1 ? 1 : (facts.headings.h1 > 1 ? 0.5 : 0), {
        title: facts.headings.h1 === 0 ? 'Add one H1' : 'Use exactly one H1 on the page',
        why: facts.headings.h1 === 0
          ? 'The page has no H1, so an extractor has no single statement of what the page is about.'
          : 'The page has ' + facts.headings.h1 + ' H1s; pick the one that names the product and demote the rest to H2.',
        code: '<h1>' + (isProduct ? 'Product name — the exact phrase a buyer would use' : 'What this page is about, in one phrase') + '</h1>'
      }),
      check('h2-structure', 3, facts.headings.h2 >= 2 ? 1 : (facts.headings.h2 === 1 ? 0.5 : 0), {
        title: 'Break the copy into H2 sections',
        why: 'Answer engines quote self-contained passages; sections with clear H2 headings (materials, sizing, shipping, care) are far more quotable than one wall of text.',
        code: null
      }),
      check('words', 5, Math.min(1, facts.wordCount / 300), {
        title: 'Add substance: aim for 300+ words',
        why: 'The page carries about ' + facts.wordCount + ' words of visible text. Pages with concrete, specific copy give an answer engine something to quote; thin pages get skipped.',
        code: null
      }),
      check('lang', 2, facts.lang ? 1 : 0, {
        title: 'Set the page language',
        why: 'A missing lang attribute leaves the language to guesswork, which hurts matching for non-English queries and hurts screen readers.',
        code: '<html lang="en">'
      }),
      check('viewport', 2, facts.viewport ? 1 : 0, {
        title: 'Add the viewport meta tag',
        why: 'Without it mobile rendering is scaled down, and mobile-first indexing sees a different, worse page.',
        code: '<meta name="viewport" content="width=device-width, initial-scale=1">'
      })
    ];

    /* ---- images ---- */
    out.images = [
      check('alt', 8, facts.images.total ? (1 - facts.images.missingRatio) : 1, {
        title: 'Give every product image alt text',
        why: facts.images.missingAlt + ' of ' + facts.images.total + ' images have no alt attribute. AI shopping answers describe products from image alt text; missing alt means the image is invisible to that layer.',
        code: '<img src="/cdn/shop/products/handle-1200.jpg" alt="Product name — colour, material, size" width="1200" height="1200">'
      })
    ];

    /* ---- schema ---- */
    out.schema = [];
    var parsedAny = s.parsedBlocks > 0;
    var jsonldRatio = s.blocks === 0 ? 0 : (parsedAny ? (s.parsedBlocks / s.blocks) : 0.25);
    out.schema.push(check('jsonld-valid', 6, jsonldRatio, {
      title: s.blocks > 0 ? 'Fix the JSON-LD that fails to parse' : 'Add JSON-LD structured data',
      why: s.blocks > 0
        ? 'The page has ' + s.blocks + ' JSON-LD block(s) but ' + s.parseErrors + ' do not parse. A broken block is ignored entirely — trailing commas and unescaped quotes are the usual cause.'
        : 'No JSON-LD is present, so machines get no explicit statement of product, price, availability or FAQs. This is the single biggest lever for AI shopping answers.',
      code: '{\n  "@context": "https://schema.org",\n  "@type": "Product",\n  "name": "Product name",\n  "image": ["https://yourstore.com/cdn/shop/products/handle-1200.jpg"],\n  "description": "What it is and what makes it different.",\n  "brand": { "@type": "Brand", "name": "Brand" },\n  "sku": "SKU-001",\n  "offers": {\n    "@type": "Offer",\n    "url": "https://yourstore.com/products/handle",\n    "price": "39.00",\n    "priceCurrency": "USD",\n    "availability": "https://schema.org/InStock",\n    "itemCondition": "https://schema.org/NewCondition"\n  }\n}'
    }));

    if (isProduct) {
      out.schema.push(check('product-entity', 6, s.productCount === 1 ? 1 : (s.productCount > 1 ? 0.5 : 0), {
        title: s.productCount ? 'Keep exactly one Product entity' : 'Mark the product up as schema.org/Product',
        why: s.productCount > 1
          ? 'The page declares ' + s.productCount + ' Product entities. Two blocks describing the same product is the most common cause of rich results being dropped.'
          : 'This is a product URL but no Product entity is declared, so price, availability and reviews are not machine-readable.',
        code: null
      }));
      var c = s.completeness || {};
      var fields = ['name', 'image', 'description', 'identifier', 'brand', 'price', 'currency', 'availability', 'rating'];
      var presentFields = fields.filter(function (f) { return c[f]; });
      out.schema.push(check('product-fields', 10, presentFields.length / fields.length, {
        title: 'Fill the missing Product fields (' + fields.filter(function (f) { return !c[f]; }).slice(0, 4).join(', ') + ')',
        why: 'Every field present is a fact an answer engine can quote with confidence. Missing ones (especially sku/gtin, brand, availability and price) are why a product gets described vaguely or left out of a comparison.',
        code: null
      }));
      out.schema.push(check('offer-fields', 4, ((c.price ? 1 : 0) + (c.currency ? 1 : 0) + (c.availability ? 1 : 0)) / 3, {
        title: 'Complete the Offer: price, priceCurrency, availability',
        why: 'An Offer without priceCurrency or availability cannot be shown in a price comparison or a "in stock" answer.',
        code: '"offers": {\n  "@type": "Offer",\n  "price": "39.00",\n  "priceCurrency": "USD",\n  "availability": "https://schema.org/InStock"\n}'
      }));
    } else {
      var entityOk = (s.organization || s.website || s.contentEntities > 0) ? 1 : 0;
      out.schema.push(check('primary-entity', 6, entityOk, {
        title: 'Declare what this page is (Organization, WebSite or CollectionPage)',
        why: 'Home and collection pages need an entity that tells a machine whose site this is and what the page lists.',
        code: '"@type": "CollectionPage"'
      }));
      var of = s.orgFacts || {};
      var eFields = [of.name, of.logoOrImage, of.url, of.sameAs, of.description];
      var eGot = eFields.filter(Boolean).length;
      out.schema.push(check('entity-fields', 10, s.organization || s.website ? eGot / eFields.length : 0, {
        title: 'Complete the Organization details (name, logo, url, sameAs, description)',
        why: 'sameAs and logo are what tie a brand name to a real business in an answer; without them the brand is just a string.',
        code: '"@type": "Organization",\n"name": "Brand",\n"url": "https://yourstore.com",\n"logo": "https://yourstore.com/logo.png",\n"sameAs": ["https://www.instagram.com/brand"]'
      }));
    }

    out.schema.push(check('faq', 4, s.faq ? 1 : 0, {
      title: 'Add FAQPage markup for the questions buyers ask',
      why: 'FAQ blocks are the most directly quotable format for AI answers (shipping, sizing, returns, materials).',
      code: '"@type": "FAQPage",\n"mainEntity": [{ "@type": "Question", "name": "How long does shipping take?", "acceptedAnswer": { "@type": "Answer", "text": "..." } }]'
    }));
    out.schema.push(check('org-website', 4, ((s.organization ? 1 : 0) + (s.website ? 1 : 0)) / 2, {
      title: 'Add Organization and WebSite entities',
      why: 'These two entities carry the brand name, logo and site search action — the facts an answer engine uses to attribute a quote to your store.',
      code: null
    }));
    out.schema.push(check('duplicates', 2, (s.productCount > 1 || s.duplicateProducts > 0) ? 0.4 : 1, {
      title: 'Remove the duplicate JSON-LD block',
      why: 'The same entity is declared more than once' + (s.priceConflict ? ' with different prices (' + (s.priceValues || []).join(' vs ') + ')' : '') + '. Conflicting blocks are the usual reason rich results silently disappear.',
      code: null
    }));

    /* entity coverage / breadcrumb for non-product pages keeps the category at 36 */
    if (!isProduct && facts.pageType !== 'home') {
      out.schema.push(check('breadcrumb', 4, s.breadcrumb ? 1 : 0, {
        title: 'Add BreadcrumbList markup',
        why: 'Breadcrumbs tell an answer engine where this page sits in the store, which is how a collection gets cited for "brand + category" questions.',
        code: '"@type": "BreadcrumbList", "itemListElement": [ ... ]'
      }));
    }

    return out;
  };

  SASL.scoreModel = function (facts) {
    var checklist = SASL.checklist(facts);
    var categories = [], total = 0, fixPool = [];

    for (var i = 0; i < CATEGORIES.length; i++) {
      var cat = CATEGORIES[i];
      var checks = checklist[cat.key] || [];
      var avail = 0, earned = 0;
      for (var j = 0; j < checks.length; j++) { avail += checks[j].points; }
      if (!avail) continue;
      for (var k = 0; k < checks.length; k++) {
        var ck = checks[k];
        var got = ck.points * ck.ratio;
        earned += got;
        if (ck.ratio < 1 && ck.fix) {
          var impact = (1 - ck.ratio) * ck.points * (cat.max / avail);
          fixPool.push({
            id: ck.id,
            category: cat.key,
            categoryLabel: cat.label,
            points: Math.max(1, round(impact)),
            severity: impact >= 5 ? 'high' : (impact >= 2 ? 'medium' : 'low'),
            title: ck.fix.title,
            why: ck.fix.why,
            code: ck.fix.code || null
          });
        }
      }
      var scaled = (earned / avail) * cat.max;
      var catScore = Math.round(scaled);
      total += catScore;
      categories.push({
        key: cat.key,
        label: cat.label,
        max: cat.max,
        score: catScore,
        pct: Math.round((earned / avail) * 100)
      });
    }

    var score = clamp(Math.round(total), 0, 100);
    fixPool.sort(function (a, b) { return b.points - a.points; });

    var findings = [];
    var s = facts.jsonld || {};
    if (s.types && s.types.length) findings.push('Entities found: ' + s.types.join(', '));
    else findings.push('No structured entities found');
    if (facts.images.total) {
      findings.push(facts.images.missingAlt + '/' + facts.images.total + ' images without alt (' +
        Math.round(facts.images.missingRatio * 100) + '%)');
    }
    if (facts.robots && facts.robots.fetched) {
      var blocked = 0;
      for (var b = 0; b < SASL.CORE_BOTS.length; b++) {
        var acc = facts.robots.access && facts.robots.access[SASL.CORE_BOTS[b].id];
        if (!acc || !acc.allowed) blocked++;
      }
      findings.push(blocked ? blocked + '/8 AI crawlers blocked by robots.txt' : 'All 8 AI crawlers allowed');
    }
    if (facts.llms) findings.push(facts.llms.exists ? '/llms.txt found' : 'No /llms.txt');

    return {
      version: SASL.VERSION,
      score: score,
      grade: gradeOf(score),
      categories: categories,
      fixes: fixPool,
      findings: findings,
      generatedAt: new Date().toISOString()
    };
  };

  /* ------------------------------------------------------------------ *
   * Plain-text report
   * ------------------------------------------------------------------ */

  SASL.reportText = function (report, facts) {
    var lines = [];
    var url = facts.url || '';
    lines.push('AI & SEO INSPECTION — ' + url);
    lines.push('Score: ' + report.score + '/100 (' + report.grade.letter + ' — ' + report.grade.label + ')');
    lines.push('Checked: ' + (report.generatedAt || '').slice(0, 19).replace('T', ' ') + ' UTC');
    lines.push('');
    lines.push('CATEGORY SCORES');
    for (var i = 0; i < report.categories.length; i++) {
      var c = report.categories[i];
      lines.push('  ' + c.label + ': ' + c.score + '/' + c.max);
    }
    lines.push('');
    lines.push('PAGE FACTS');
    lines.push('  Title: "' + (facts.title.text || '') + '" (' + facts.title.length + ' chars, ~' + facts.title.px + 'px)');
    lines.push('  Meta description: ' + (facts.description.length ? facts.description.length + ' chars, ~' + facts.description.px + 'px' : 'missing'));
    lines.push('  H1: ' + facts.headings.h1 + ' | words: ' + facts.wordCount + ' | images without alt: ' + facts.images.missingAlt + '/' + facts.images.total);
    lines.push('  Canonical: ' + (facts.canonical.href || 'missing') + (facts.canonical.isSelf ? ' (self)' : ''));
    if (facts.jsonld && facts.jsonld.types && facts.jsonld.types.length) {
      lines.push('  JSON-LD entities: ' + facts.jsonld.types.join(', '));
    }
    if (facts.robots && facts.robots.fetched) {
      lines.push('  robots.txt: ' + (facts.robots.sitemaps.length ? 'sitemap declared' : 'no sitemap line'));
      for (var b = 0; b < SASL.CORE_BOTS.length; b++) {
        var bot = SASL.CORE_BOTS[b];
        var a = facts.robots.access && facts.robots.access[bot.id];
        lines.push('    ' + (a && a.allowed ? 'ALLOW' : 'BLOCK') + '  ' + bot.id + ' (' + bot.owner + ')');
      }
    }
    if (facts.llms) lines.push('  /llms.txt: ' + (facts.llms.exists ? 'present (' + facts.llms.bytes + ' bytes)' : 'missing'));
    lines.push('');
    lines.push('PRIORITY FIXES (highest impact first)');
    var top = report.fixes.slice(0, 8);
    for (var f = 0; f < top.length; f++) {
      var fix = top[f];
      lines.push('  ' + (f + 1) + '. [' + fix.points + ' pts] ' + fix.title);
      lines.push('     ' + fix.why);
      if (fix.code) {
        lines.push('     ' + fix.code.split('\n').join('\n     '));
      }
    }
    lines.push('');
    lines.push('Fixed by Starlight AI & SEO Inspector — free tools: https://shining-startree.github.io/ai-schema-generator/');
    return lines.join('\n');
  };

  /* Node/quickjs export for tests */
  if (typeof module !== 'undefined' && module.exports) module.exports = SASL;
})(typeof globalThis !== 'undefined' ? globalThis : this);
