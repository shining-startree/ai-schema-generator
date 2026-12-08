/* ============================================================
   Google & AI Snippet Previewer — app.js
   Pure client-side. No network calls, no storage other than
   localStorage for the values you typed.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var LS_KEY = 'starsnippet:v1';
  var CUR_SYMBOL = { USD: '$', KRW: '₩', EUR: '€', GBP: '£' };

  /* Working limits. Google does not publish a number: these are the
     widths a result title and snippet can occupy before they are cut,
     with the ~character count that falls out of them in English. */
  var LIMIT = {
    desktop: {
      title: { px: 600, chars: 60, font: '20px Arial, Helvetica, sans-serif' },
      desc: { px: 1160, chars: 160, font: '14px Arial, Helvetica, sans-serif' }
    },
    mobile: {
      title: { px: 640, chars: 78, font: '16px Arial, Helvetica, sans-serif' },
      desc: { px: 900, chars: 120, font: '14px Arial, Helvetica, sans-serif' }
    }
  };

  var FILLER = [
    'premium', 'high-quality', 'high quality', 'luxurious', 'perfect', 'amazing',
    'best', 'revolutionary', 'ultimate', 'stunning', 'world-class', 'top-notch',
    'game-changer', 'must-have', 'unbeatable', 'elegant'
  ];

  /* ---------------------------------------------------------- text utils */

  function trim(v) { return String(v == null ? '' : v).trim(); }
  function charLen(s) { return Array.from(s).length; }
  function escText(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function escAttr(s) {
    return escText(s).replace(/"/g, '&quot;');
  }

  var canvas = null;
  var ctx = null;
  function widthOf(text, font) {
    if (!text) return 0;
    if (!ctx) {
      canvas = document.createElement('canvas');
      ctx = canvas.getContext('2d');
    }
    ctx.font = font;
    return ctx.measureText(text).width;
  }

  /* Largest prefix of `text` that fits in `maxPx`. */
  function fitText(text, maxPx, font) {
    var chars = Array.from(text);
    var total = chars.length;
    if (!total) return { cut: false, shown: '', rest: '', shownChars: 0, totalChars: 0, px: 0, midWord: false, word: '', prefixOfWord: '' };

    var full = widthOf(text, font);
    if (full <= maxPx) {
      return { cut: false, shown: text, rest: '', shownChars: total, totalChars: total, px: full, midWord: false, word: '', prefixOfWord: '' };
    }

    /* Reserve the width of the ellipsis, so the rendered "…" still fits. */
    var budget = Math.max(0, maxPx - widthOf('\u2026', font));
    var lo = 0;
    var hi = total;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (widthOf(chars.slice(0, mid).join(''), font) <= budget) lo = mid;
      else hi = mid - 1;
    }
    var shownChars = Math.max(0, lo);
    var shown = chars.slice(0, shownChars).join('');
    var rest = chars.slice(shownChars).join('');

    var prev = shown ? shown.charAt(shown.length - 1) : '';
    var next = rest ? rest.charAt(0) : '';
    var midWord = /[A-Za-z0-9'’-]/.test(prev) && /[A-Za-z0-9'’-]/.test(next);

    var word = '';
    var prefixOfWord = '';
    if (midWord) {
      var wordChars = Array.from(text);
      var start = shownChars - 1;
      var end = shownChars;
      while (start > 0 && /[A-Za-z0-9'’-]/.test(wordChars[start - 1])) start--;
      while (end < wordChars.length && /[A-Za-z0-9'’-]/.test(wordChars[end])) end++;
      word = wordChars.slice(start, end).join('');
      prefixOfWord = wordChars.slice(start, shownChars).join('');
    }

    return {
      cut: true, shown: shown, rest: rest,
      shownChars: shownChars, totalChars: total, px: maxPx,
      midWord: midWord, word: word, prefixOfWord: prefixOfWord
    };
  }

  function firstSentence(text) {
    var t = trim(text);
    if (!t) return '';
    var chars = Array.from(t);
    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (c === '.' || c === '!' || c === '?') {
        var prev = chars[i - 1] || '';
        if (/\d/.test(prev)) continue;            /* 29.00, 54-60.5 */
        var next = chars[i + 1] || '';
        if (next === '' || /\s/.test(next)) return chars.slice(0, i + 1).join('');
      }
    }
    return t;
  }

  function unitMatches(text) {
    var re = /\d+(?:[.,]\d+)?\s?(?:%|°c|°f|inches|inch|mm|cm|km|kg|ml|lbs|lb|oz|ml|ft|hrs|hr|hours|days|weeks|months|years|pieces|pcs|pack|count|ct|g|l|in|h)(?![a-z0-9])/gi;
    var m = text.match(re) || [];
    var seen = {};
    var count = 0;
    m.forEach(function (x) {
      var k = x.toLowerCase().replace(/\s/g, '');
      if (!seen[k]) { seen[k] = 1; count++; }
    });
    return count;
  }

  /* ---------------------------------------------------------- DOM refs */

  var el = {
    title: $('#m-title'),
    desc: $('#m-desc'),
    brand: $('#m-brand'),
    price: $('#m-price'),
    currency: $('#m-currency'),
    specs: $('#m-specs'),
    store: $('#m-store'),
    url: $('#m-url'),
    og: $('#m-og'),
    tCount: $('#t-count'),
    dCount: $('#d-count'),
    tBar: $('#t-bar'),
    dBar: $('#d-bar'),
    desktop: {
      title: $('#d-title'), desc: $('#d-desc'), name: $('#d-name'), url: $('#d-url'),
      fav: $('#d-fav'), badge: $('#d-badge'), measure: $('#d-measure'), cut: $('#d-cut')
    },
    mobile: {
      title: $('#mob-title'), desc: $('#mob-desc'), name: $('#mob-name'), url: $('#mob-url'),
      fav: $('#mob-fav'), badge: $('#mob-badge'), measure: $('#mob-measure'), cut: $('#mob-cut')
    },
    ring: $('#s-ring'), score: $('#s-score'), verdict: $('#s-verdict'),
    progress: $('#s-progress'), gaps: $('#s-gaps'),
    factText: $('#fact-text'), factCopy: $('#fact-copy'), factStatus: $('#fact-status'),
    codeOut: $('#code-out'), codeCopy: $('#code-copy'), codeStatus: $('#code-status')
  };

  var factBlock = '';

  /* ---------------------------------------------------------- helpers */

  function setCounter(node, value, limit, bar) {
    if (!node) return;
    var n = charLen(value);
    node.textContent = n + ' / ' + limit;
    node.classList.remove('is-good', 'is-warn');
    if (n === 0) {
      if (bar) { bar.style.width = '0%'; bar.className = ''; }
      return;
    }
    var state;
    if (n <= limit) state = n < limit * 0.35 ? 'is-warn' : 'is-good';
    else if (n <= limit * 1.2) state = 'is-warn';
    else state = 'is-warn';
    if (n > limit) node.classList.add('is-warn'); else node.classList.add(state);
    if (bar) {
      var pct = Math.min(100, (n / (limit * 1.35)) * 100);
      bar.style.width = pct.toFixed(1) + '%';
      bar.className = n > limit ? 'is-bad' : (n < limit * 0.35 ? 'is-warn' : 'is-good');
    }
  }

  function setBadge(node, text, state) {
    if (!node) return;
    node.textContent = text;
    node.className = 'badge' + (state ? ' ' + state : '');
  }

  function chip(label, node, state) {
    var span = document.createElement('span');
    span.className = 'chip-m' + (state ? ' ' + state : '');
    span.innerHTML = label;
    node.appendChild(span);
  }

  function cutState(node) {
    if (!node) return;
    node.classList.remove('is-good');
    node.classList.add('is-good');
  }

  /* ---------------------------------------------------------- preview */

  function siteLabel(store, url) {
    var s = trim(store);
    if (s) return s;
    if (url && /^https?:\/\//i.test(trim(url))) {
      try { return new URL(trim(url)).hostname.replace(/^www\./, ''); } catch (e) { /* ignore */ }
    }
    return 'Your store';
  }

  function breadcrumb(store, url) {
    var host = '';
    var path = '';
    var u = trim(url);
    if (u && /^https?:\/\//i.test(u)) {
      try {
        var parsed = new URL(u);
        host = parsed.hostname.replace(/^www\./, '');
        var segs = decodeURIComponent(parsed.pathname).split('/').filter(Boolean).slice(0, 3);
        path = segs.join(' › ');
      } catch (e) { /* ignore */ }
    }
    if (!host) {
      host = trim(store).replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[\/?#]/)[0] || 'yourstore.com';
    }
    return path ? host + ' › ' + path : host + ' › products';
  }

  function paintPreview(view, title, desc, store, url) {
    var limT = LIMIT[view].title;
    var limD = LIMIT[view].desc;
    var t = title ? fitText(title, limT.px, limT.font) : null;
    var d = desc ? fitText(desc, limD.px, limD.font) : null;

    var setTxt = function (node, text, empty) {
      if (!node) return;
      node.textContent = text;
      node.classList.toggle('is-empty-txt', !!empty);
    };

    setTxt(view === 'desktop' ? el.desktop.title : el.mobile.title,
      t ? (t.shown + (t.cut ? '…' : '')) : 'Your product title appears here.',
      !t);

    setTxt(view === 'desktop' ? el.desktop.desc : el.mobile.desc,
      d ? (d.shown + (d.cut ? '…' : '')) : 'Your meta description appears here.',
      !d);

    var name = siteLabel(store, url);
    (view === 'desktop' ? el.desktop : el.mobile).name.textContent = name;
    (view === 'desktop' ? el.desktop : el.mobile).url.textContent = breadcrumb(store, url);
    var favNode = (view === 'desktop' ? el.desktop : el.mobile).fav;
    if (favNode) favNode.textContent = (name.charAt(0) || 'S').toUpperCase();

    var measure = (view === 'desktop' ? el.desktop : el.mobile).measure;
    var cut = (view === 'desktop' ? el.desktop : el.mobile).cut;
    var badge = (view === 'desktop' ? el.desktop : el.mobile).badge;

    measure.textContent = '';

    if (!t && !d) {
      setBadge(badge, 'Waiting for text', '');
      cut.textContent = 'Paste a title and description to see the cut point.';
      cut.classList.add('is-good');
      return;
    }

    if (t) {
      chip('<b>' + charLen(t.cut ? t.shown + '…' : t.shown) + '</b> of ' + t.totalChars + ' title chars', measure,
        t.cut ? 'is-warn' : 'is-good');
      chip('<b>' + (t.cut ? limT.px : Math.round(t.px)) + '</b> / ' + limT.px + ' px', measure,
        t.cut ? 'is-warn' : 'is-good');
    }
    if (d) {
      chip('<b>' + charLen(d.cut ? d.shown + '…' : d.shown) + '</b> of ' + d.totalChars + ' desc chars', measure,
        d.cut ? 'is-warn' : 'is-good');
      chip('<b>' + (d.cut ? limD.px : Math.round(d.px)) + '</b> / ' + limD.px + ' px', measure,
        d.cut ? 'is-warn' : 'is-good');
    }

    var parts = [];
    var worst = 'is-good';
    var midWordAny = false;

    if (t) {
      if (t.cut) {
        worst = 'is-warn';
        if (t.midWord) { worst = 'is-bad'; midWordAny = true; }
        parts.push('Title is cut after ' + t.shownChars + ' of ' + t.totalChars + ' characters.');
        if (t.midWord) {
          parts.push('It splits the word “' + t.word + '” after “' + t.prefixOfWord + '”.');
        }
        var dropped = Array.from(t.rest).slice(0, 60).join('').trim();
        if (dropped) parts.push('Dropped: “' + dropped + (charLen(t.rest) > 60 ? '…' : '') + '”.');
      } else {
        parts.push('Title fits at ' + Math.round(t.px) + ' px (' + t.totalChars + ' characters).');
      }
    }

    if (d) {
      if (d.cut) {
        if (worst === 'is-good') worst = 'is-warn';
        if (d.midWord) { worst = 'is-bad'; midWordAny = true; }
        parts.push('Description is cut after ' + d.shownChars + ' of ' + d.totalChars + ' characters.');
        if (d.midWord) {
          parts.push('It splits the word “' + d.word + '” after “' + d.prefixOfWord + '”.');
        }
        var droppedD = Array.from(d.rest).slice(0, 70).join('').trim();
        if (droppedD) parts.push('Dropped: “' + droppedD + (charLen(d.rest) > 70 ? '…' : '') + '”.');
      } else {
        parts.push('Description fits at ' + Math.round(d.px) + ' px (' + d.totalChars + ' characters).');
      }
    }

    setBadge(badge,
      !t && !d ? 'Waiting for text' :
        midWordAny ? 'Cut mid-word' :
          worst === 'is-warn' ? 'Cut at a word' : 'Fits',
      !t && !d ? '' : worst);

    cut.textContent = parts.join(' ');
    cut.classList.toggle('is-good', worst === 'is-good');
  }

  /* ---------------------------------------------------------- score */

  function parseSpecs(raw) {
    return trim(raw).split(/\n+/).map(function (line) { return trim(line); })
      .filter(Boolean)
      .map(function (line) {
        var i = line.indexOf(':');
        if (i > 0) return { name: trim(line.slice(0, i)), value: trim(line.slice(i + 1)), raw: line };
        return { name: '', value: line, raw: line };
      });
  }

  function analyze(data) {
    var pts = 0;
    var gaps = [];
    var t = data.title, d = data.desc;
    var tChars = charLen(t), dChars = charLen(d);
    var specs = data.specs;

    function add(weight, ok, text, partial) {
      if (ok) pts += weight;
      else gaps.push({ w: weight, text: text, partial: partial || false });
    }

    /* 1. title length */
    if (!tChars) add(15, false, 'Write a title tag with the product name, one spec and the brand.');
    else if (tChars <= 60 && tChars >= 20) pts += 15;
    else if (tChars <= 78) { pts += 9; gaps.push({ w: 6, text: 'Trim the title to about 60 characters so the desktop result keeps the end of it.' }); }
    else { pts += 3; gaps.push({ w: 12, text: 'The title is long enough to be cut on desktop: move the brand and the spec into the first 60 characters.' }); }

    /* 2. description length */
    if (!dChars) add(15, false, 'Write a meta description of 70 to 160 characters around the main buying fact.');
    else if (dChars >= 70 && dChars <= 160) pts += 15;
    else if (dChars < 70) { pts += 7; gaps.push({ w: 8, text: 'The description is short: add the price, the size or the material so it has something to say.' }); }
    else if (dChars <= 190) { pts += 10; gaps.push({ w: 5, text: 'The description runs past 160 characters; the end of it will be cut in the result.' }); }
    else { pts += 4; gaps.push({ w: 11, text: 'The description is more than 190 characters: keep the first two sentences and move the rest to the page.' }); }

    /* 3. lead sentence */
    var lead = firstSentence(d);
    var leadWords = lead ? lead.split(/\s+/).filter(Boolean).length : 0;
    if (!dChars) add(10, false, 'Open with one short sentence: what the product is and who it is for.');
    else if (leadWords > 0 && leadWords <= 25) pts += 10;
    else if (leadWords <= 35) { pts += 5; gaps.push({ w: 5, text: 'The first sentence is ' + leadWords + ' words: cut it to under 25 so an AI answer can quote it whole.' }); }
    else { gaps.push({ w: 10, text: 'The first sentence is very long (' + leadWords + ' words); split it so the product and its use stand alone.' }); }

    /* 4. price in description */
    var price = trim(data.price);
    var hasSymbol = /[$€£₩]\s?\d/.test(d);
    var hasPrice = !!price && d.indexOf(price) !== -1;
    if (!dChars) add(10, false, 'Put the price in the description; shoppers and AI answers both look for it.');
    else if (hasSymbol || hasPrice) pts += 10;
    else gaps.push({ w: 10, text: 'The description has no price: add “$' + (price || '29') + '” or “from $' + (price || '29') + '” so the number is quotable.' });

    /* 5. numbers with units */
    var units = unitMatches(d);
    if (units >= 2) pts += 10;
    else if (units === 1) { pts += 5; gaps.push({ w: 5, text: 'Only one number with a unit: add the size, weight or material percentage as text.' }); }
    else gaps.push({ w: 10, text: 'No measured facts: write the size, weight or material with a unit (48 g, 54–60 cm, 100% wool).' });

    /* 6. specs */
    var goodSpecs = specs.filter(function (s) {
      return s.value && charLen(s.value) >= 2 && (/\d/.test(s.value) || s.value.split(/\s+/).length >= 2);
    });
    var specPts = Math.min(15, goodSpecs.length * 3);
    pts += specPts;
    if (goodSpecs.length < 5) {
      gaps.push({
        w: 15 - specPts,
        text: goodSpecs.length === 0
          ? 'Add 3 to 5 labelled specs, one per line (Material: 100% merino wool). They are the lines an AI answer copies.'
          : 'Add ' + (5 - goodSpecs.length) + ' more labelled spec' + (5 - goodSpecs.length === 1 ? '' : 's') + ' with a value, so a shopper can compare without leaving the result.'
      });
    }

    /* 7. brand */
    var brand = trim(data.brand);
    if (!brand) gaps.push({ w: 10, text: 'Add the brand and repeat it in the title or the description.' });
    else if ((t + ' ' + d).toLowerCase().indexOf(brand.toLowerCase()) !== -1) pts += 10;
    else gaps.push({ w: 10, text: 'The brand “' + brand + '” is not in the title or description: put it in one of them.' });

    /* 8. filler */
    var low = (t + ' ' + d).toLowerCase();
    var fillerHits = FILLER.filter(function (w) { return low.indexOf(w) !== -1; });
    if (fillerHits.length >= 3) {
      gaps.push({ w: 10, text: 'The copy leans on filler (“' + fillerHits.slice(0, 3).join('”, “') + '”): replace it with a measured fact.' });
    } else if (tChars || dChars) {
      pts += 10;
    }

    /* 9. title survives the desktop cut */
    var tFit = t ? fitText(t, LIMIT.desktop.title.px, LIMIT.desktop.title.font) : null;
    if (tFit && !tFit.cut) pts += 5;
    else if (tFit && tChars <= 60) gaps.push({ w: 5, text: 'The title is cut on desktop: the last ' + (tFit.totalChars - tFit.shownChars) + ' characters never appear in the result.' });

    pts = Math.max(0, Math.min(100, Math.round(pts)));
    gaps = gaps.filter(function (g) { return g.w > 0; }).sort(function (a, b) { return b.w - a.w; });

    return { score: pts, gaps: gaps, lead: lead, units: units, specs: goodSpecs };
  }

  function verdictFor(score) {
    if (score >= 85) return 'Ready to be quoted. The facts sit in front of the cut and each spec stands alone.';
    if (score >= 65) return 'Close. Fix the two items below and an AI answer can lift your specs as they are.';
    if (score >= 40) return 'Readable, but an answer engine has little concrete to quote yet.';
    return 'Mostly adjectives. Add units, a price and one short lead sentence before anything else.';
  }

  function buildFactBlock(data, analysis) {
    var lines = [];
    var cur = data.currency || 'USD';
    var price = trim(data.price);
    var head = trim(data.title) || 'Your product';
    if (trim(data.brand)) head += ' by ' + trim(data.brand);
    if (price) head += ' — ' + (CUR_SYMBOL[cur] || '') + price;
    lines.push(head + '.');

    if (analysis.specs.length) {
      lines.push('Specs: ' + analysis.specs.map(function (s) {
        return s.name ? s.name + ': ' + s.value : s.value;
      }).join('; ') + '.');
    }

    var lead = trim(analysis.lead);
    if (lead) {
      var leadChars = Array.from(lead);
      lines.push(leadChars.length > 180 ? leadChars.slice(0, 177).join('').trim() + '…' : lead);
    }

    return lines.join('\n');
  }

  /* ---------------------------------------------------------- render */

  function readForm() {
    return {
      title: trim(el.title && el.title.value),
      desc: trim(el.desc && el.desc.value),
      brand: trim(el.brand && el.brand.value),
      price: trim(el.price && el.price.value),
      currency: el.currency ? el.currency.value : 'USD',
      specs: parseSpecs(el.specs ? el.specs.value : ''),
      store: trim(el.store && el.store.value),
      url: trim(el.url && el.url.value),
      og: !!(el.og && el.og.checked)
    };
  }

  function render() {
    var data = readForm();

    setCounter(el.tCount, data.title, LIMIT.desktop.title.chars, el.tBar);
    setCounter(el.dCount, data.desc, LIMIT.desktop.desc.chars, el.dBar);

    paintPreview('desktop', data.title, data.desc, data.store, data.url);
    paintPreview('mobile', data.title, data.desc, data.store, data.url);

    var a = analyze(data);
    var empty = !data.title && !data.desc;
    var shown = empty ? 0 : a.score;
    if (el.score) el.score.textContent = shown;
    if (el.ring) el.ring.style.setProperty('--p', shown);
    if (el.progress) el.progress.style.width = shown + '%';
    if (el.verdict) {
      el.verdict.textContent = empty
        ? 'Add a title, a description and a few specs to see the score.'
        : verdictFor(a.score);
    }

    if (el.gaps) {
      el.gaps.textContent = '';
      if (!a.gaps.length) {
        var li = document.createElement('li');
        li.className = 'muted';
        li.textContent = 'Nothing to fix. This reads like a spec sheet an AI answer can quote.';
        el.gaps.appendChild(li);
      } else {
        a.gaps.slice(0, 5).forEach(function (g) {
          var li = document.createElement('li');
          li.textContent = g.text;
          el.gaps.appendChild(li);
        });
      }
    }

    factBlock = buildFactBlock(data, a);
    if (el.factText) el.factText.textContent = factBlock;

    renderCode(data);
    save(data);
  }

  function renderCode(data) {
    if (!el.codeOut) return;
    var title = data.title;
    var desc = data.desc;
    var out = '';
    out += '<title>' + escText(title || 'Your product title') + '</title>\n';
    out += '<meta name="description" content="' + escAttr(desc || 'Your meta description') + '">';
    if (data.og) {
      out += '\n\n<meta property="og:title" content="' + escAttr(title || 'Your product title') + '">';
      out += '\n<meta property="og:description" content="' + escAttr(desc || 'Your meta description') + '">';
    }
    el.codeOut.textContent = out;
  }

  /* ---------------------------------------------------------- storage */

  function save(data) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        title: data.title, desc: data.desc, brand: data.brand, price: data.price,
        currency: data.currency, specs: el.specs ? el.specs.value : '',
        store: data.store, url: data.url, og: data.og
      }));
    } catch (e) { /* private mode */ }
  }

  function load() {
    var raw;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) { return; }
    if (!raw) return;
    var v;
    try { v = JSON.parse(raw); } catch (e) { return; }
    if (!v) return;
    if (el.title && v.title) el.title.value = v.title;
    if (el.desc && v.desc) el.desc.value = v.desc;
    if (el.brand && v.brand) el.brand.value = v.brand;
    if (el.price && v.price) el.price.value = v.price;
    if (el.currency && v.currency) el.currency.value = v.currency;
    if (el.specs && v.specs) el.specs.value = v.specs;
    if (el.store && v.store) el.store.value = v.store;
    if (el.url && v.url) el.url.value = v.url;
    if (el.og && typeof v.og === 'boolean') el.og.checked = v.og;
  }

  /* ---------------------------------------------------------- clipboard */

  function copyText(text, done, fail) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done(); else fail();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function flash(node, message, isError) {
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('is-error', !!isError);
    if (node._t) clearTimeout(node._t);
    node._t = setTimeout(function () {
      node.textContent = '';
      node.classList.remove('is-error');
    }, 4000);
  }

  /* ---------------------------------------------------------- events */

  var inputs = [el.title, el.desc, el.brand, el.price, el.currency, el.specs, el.store, el.url];
  inputs.forEach(function (node) {
    if (!node) return;
    node.addEventListener('input', render);
    node.addEventListener('change', render);
  });
  if (el.og) el.og.addEventListener('change', render);

  if (el.codeCopy) {
    el.codeCopy.addEventListener('click', function () {
      copyText(el.codeOut ? el.codeOut.textContent : '', function () {
        flash(el.codeStatus, 'Tags copied. Paste them into the head, or into the SEO fields of the product.');
      }, function () {
        flash(el.codeStatus, 'Copy blocked by the browser. Select the code and press Ctrl or Cmd + C.', true);
      });
    });
  }

  if (el.factCopy) {
    el.factCopy.addEventListener('click', function () {
      copyText(factBlock, function () {
        flash(el.factStatus, 'Fact block copied.');
      }, function () {
        flash(el.factStatus, 'Copy blocked by the browser. Select the text and copy it manually.', true);
      });
    });
  }

  var EXAMPLE = {
    title: 'Ultra-Soft Merino Wool Beanie — Warm Winter Hat for Hiking, Skiing and Everyday Wear',
    desc: '100% merino wool beanie, 48 g, one size fits 54–60 cm heads. Warm at -10°C and packs into a coat pocket. $29 with free shipping over $50.',
    brand: 'North Trail Goods',
    price: '29.00',
    currency: 'USD',
    specs: 'Material: 100% merino wool\nWeight: 48 g\nSize: one size, fits 54–60 cm\nCare: machine wash cold\nMade in: Portugal',
    store: 'North Trail Goods',
    url: 'https://northtrailgoods.com/products/merino-beanie'
  };

  var loadBtn = $('#load-example');
  if (loadBtn) {
    loadBtn.addEventListener('click', function () {
      if (el.title) el.title.value = EXAMPLE.title;
      if (el.desc) el.desc.value = EXAMPLE.desc;
      if (el.brand) el.brand.value = EXAMPLE.brand;
      if (el.price) el.price.value = EXAMPLE.price;
      if (el.currency) el.currency.value = EXAMPLE.currency;
      if (el.specs) el.specs.value = EXAMPLE.specs;
      if (el.store) el.store.value = EXAMPLE.store;
      if (el.url) el.url.value = EXAMPLE.url;
      render();
    });
  }

  var clearBtn = $('#clear-form');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      inputs.forEach(function (node) { if (node && node.tagName !== 'SELECT') node.value = ''; });
      if (el.currency) el.currency.value = 'USD';
      try { localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
      render();
    });
  }

  load();
  render();
})();
