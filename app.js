/* ============================================================
   AI Search & JSON-LD Schema Generator — app.js
   Pure client-side. No network calls, no storage other than
   localStorage for the values you typed.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var LS_KEY = 'starschema:v1';
  var AVAILABILITY_LABEL = {
    InStock: 'In stock',
    OutOfStock: 'Out of stock',
    PreOrder: 'Pre-order',
    BackOrder: 'Back order',
    LimitedAvailability: 'Limited availability',
    SoldOut: 'Sold out',
    InStoreOnly: 'In store only',
    OnlineOnly: 'Online only'
  };

  /* ---------------------------------------------------------- utilities */

  function parseNumeric(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return { state: 'empty', value: null };
    var cleaned = s.replace(/[\s,_₩$€]/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { state: 'invalid', value: null };
    var n = Number(cleaned);
    if (!isFinite(n)) return { state: 'invalid', value: null };
    return { state: 'ok', value: n };
  }

  function formatPrice(n, currency) {
    if (currency === 'KRW') return String(Math.round(n));
    return n.toFixed(2);
  }

  function isHttpUrl(value) {
    try {
      var u = new URL(String(value).trim());
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch (err) {
      return false;
    }
  }

  function trim(v) { return String(v == null ? '' : v).trim(); }

  function setStatus(el, message, isError) {
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-error', !!isError);
    if (el._t) clearTimeout(el._t);
    if (message) {
      el._t = setTimeout(function () {
        el.textContent = '';
        el.classList.remove('is-error');
      }, 4200);
    }
  }

  function renderCode(el, text, placeholder) {
    if (!el) return;
    el.textContent = text || placeholder || '';
  }

  function copyText(text, done) {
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
      if (!ok) throw new Error('copy-failed');
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, function () {
        try { fallback(); done(); } catch (e) { done(e); }
      });
    } else {
      setTimeout(function () {
        try { fallback(); done(); } catch (e) { done(e); }
      }, 0);
    }
  }

  function flashButton(btn) {
    if (!btn) return;
    var original = btn.dataset.label || btn.textContent;
    btn.dataset.label = original;
    btn.classList.add('copied');
    btn.textContent = 'Copied';
    setTimeout(function () {
      btn.classList.remove('copied');
      btn.textContent = original;
    }, 1500);
  }

  /* ---------------------------------------------------------- tabs */

  var tabs = $$('.tab');

  function activateTab(name, focusTab) {
    tabs.forEach(function (tab) {
      var on = tab.dataset.tab === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      var panel = document.getElementById('panel-' + tab.dataset.tab);
      if (panel) panel.hidden = !on;
      if (on && focusTab) tab.focus();
    });
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () { activateTab(tab.dataset.tab, false); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) {
        e.preventDefault();
        activateTab(next.dataset.tab, true);
      }
    });
  });

  /* ==========================================================
     TAB 1 — Product + Offer
     ========================================================== */

  var P = {
    name: $('#p-name'),
    brand: $('#p-brand'),
    desc: $('#p-desc'),
    price: $('#p-price'),
    currency: $('#p-currency'),
    availability: $('#p-availability'),
    sku: $('#p-sku'),
    url: $('#p-url'),
    image: $('#p-image'),
    rating: $('#p-rating'),
    reviews: $('#p-reviews')
  };

  var P_OUT = $('#p-out');
  var P_STATUS = $('#p-status');
  var P_CHECKS = $('#p-checks');
  var productOutput = { json: '', script: '' };

  function checkItem(state, text) { return { state: state, text: text }; }

  function buildProduct() {
    var currency = P.currency.value;
    var priceParsed = parseNumeric(P.price.value);
    var ratingParsed = parseNumeric(P.rating.value);
    var reviewsParsed = parseNumeric(P.reviews.value);

    var checks = [];
    var hasError = false;
    var hasContent = [
      P.name.value, P.brand.value, P.desc.value, P.price.value,
      P.url.value, P.image.value, P.sku.value, P.rating.value, P.reviews.value
    ].some(function (v) { return trim(v) !== ''; });

    /* first visit: one neutral line instead of a wall of required-field errors */
    if (!hasContent) {
      productOutput.json = '';
      productOutput.script = '';
      renderCode(P_OUT, '', 'Your Product JSON-LD appears here as you type.');
      renderChecks(P_CHECKS, [checkItem('info', 'Nothing entered yet. Required: product name, description, price and currency. Brand, image and URL are strongly recommended.')]);
      return;
    }

    /* product name */
    P.name.classList.remove('is-invalid');
    if (!trim(P.name.value)) {
      checks.push(checkItem('err', 'Product name is required.'));
      P.name.classList.add('is-invalid');
      hasError = true;
    } else {
      checks.push(checkItem('ok', 'Product name set.'));
    }

    /* brand */
    if (!trim(P.brand.value)) {
      checks.push(checkItem('warn', 'No brand. Brand is a strong signal in answers about who makes the product.'));
    } else {
      checks.push(checkItem('ok', 'Brand: ' + trim(P.brand.value) + '.'));
    }

    /* description */
    P.desc.classList.remove('is-invalid');
    var descLen = trim(P.desc.value).length;
    if (!descLen) {
      checks.push(checkItem('err', 'Description is required. It is the text an answer engine can quote.'));
      P.desc.classList.add('is-invalid');
      hasError = true;
    } else if (descLen < 50) {
      checks.push(checkItem('warn', 'Description is ' + descLen + ' characters. Aim for 80+ with material, size, weight or use case.'));
    } else {
      checks.push(checkItem('ok', 'Description: ' + descLen + ' characters of text.'));
    }

    /* price */
    P.price.classList.remove('is-invalid');
    if (priceParsed.state === 'empty') {
      checks.push(checkItem('err', 'Price is required for the Offer.'));
      P.price.classList.add('is-invalid');
      hasError = true;
    } else if (priceParsed.state === 'invalid') {
      checks.push(checkItem('err', 'Price must be a plain number, for example 29.00 or 129000.'));
      P.price.classList.add('is-invalid');
      hasError = true;
    } else if (priceParsed.value <= 0) {
      checks.push(checkItem('err', 'Price must be greater than 0.'));
      P.price.classList.add('is-invalid');
      hasError = true;
    } else {
      checks.push(checkItem('ok', 'Price: ' + formatPrice(priceParsed.value, currency) + ' ' + currency + '.'));
      if (currency === 'KRW' && !Number.isInteger(priceParsed.value)) {
        checks.push(checkItem('warn', 'Won has no minor unit. The price will be written as ' + formatPrice(priceParsed.value, currency) + '.'));
      }
    }

    /* currency */
    if (!currency) {
      checks.push(checkItem('err', 'Currency is required for the Offer.'));
      hasError = true;
    } else {
      checks.push(checkItem('ok', 'Currency: ' + currency + '.'));
    }

    /* availability */
    checks.push(checkItem('ok', 'Availability: ' + (AVAILABILITY_LABEL[P.availability.value] || P.availability.value) + '.'));

    /* product url */
    P.url.classList.remove('is-invalid');
    if (!trim(P.url.value)) {
      checks.push(checkItem('warn', 'No product URL. The Offer will not carry a link back to the page.'));
    } else if (!isHttpUrl(P.url.value)) {
      checks.push(checkItem('err', 'Product URL must start with http:// or https:// and be complete.'));
      P.url.classList.add('is-invalid');
      hasError = true;
    } else {
      checks.push(checkItem('ok', 'Product URL points at an absolute address.'));
    }

    /* image */
    P.image.classList.remove('is-invalid');
    if (!trim(P.image.value)) {
      checks.push(checkItem('warn', 'No image URL. Google asks for at least one product image.'));
    } else if (!isHttpUrl(P.image.value)) {
      checks.push(checkItem('err', 'Image URL must start with http:// or https:// and be complete.'));
      P.image.classList.add('is-invalid');
      hasError = true;
    } else {
      checks.push(checkItem('ok', 'Image URL points at an absolute address.'));
    }

    /* rating and reviews */
    P.rating.classList.remove('is-invalid');
    P.reviews.classList.remove('is-invalid');
    var ratingOk = false;
    if (ratingParsed.state === 'ok' && (ratingParsed.value < 0 || ratingParsed.value > 5)) {
      checks.push(checkItem('err', 'Rating must be between 0 and 5.'));
      P.rating.classList.add('is-invalid');
      hasError = true;
    } else if (ratingParsed.state === 'invalid') {
      checks.push(checkItem('err', 'Rating must be a number such as 4.7.'));
      P.rating.classList.add('is-invalid');
      hasError = true;
    } else if (ratingParsed.state === 'ok') {
      if (reviewsParsed.state === 'empty') {
        checks.push(checkItem('err', 'A rating needs a review count. Add how many reviews the average covers.'));
        P.reviews.classList.add('is-invalid');
        hasError = true;
      } else if (reviewsParsed.state === 'invalid') {
        checks.push(checkItem('err', 'Review count must be a whole number.'));
        P.reviews.classList.add('is-invalid');
        hasError = true;
      } else if (reviewsParsed.value <= 0) {
        checks.push(checkItem('err', 'Review count must be at least 1.'));
        P.reviews.classList.add('is-invalid');
        hasError = true;
      } else {
        ratingOk = true;
        checks.push(checkItem('ok', 'Rating ' + String(+ratingParsed.value.toFixed(1)) + ' from ' + Math.round(reviewsParsed.value) + ' reviews.'));
      }
    } else {
      if (reviewsParsed.state === 'ok' || reviewsParsed.state === 'invalid') {
        checks.push(checkItem('warn', 'Review count without a rating value is ignored. Add the average rating too.'));
      } else {
        checks.push(checkItem('info', 'No rating added. Only include one if the page really shows it.'));
      }
    }

    if (!hasError) {
      checks.push(checkItem('ok', 'No blocking errors. The JSON below is ready to paste.'));
    }

    /* build the object */
    var obj = { '@context': 'https://schema.org', '@type': 'Product' };
    var usable = hasContent && trim(P.name.value) && priceParsed.state === 'ok' && descLen > 0;

    if (trim(P.name.value)) obj.name = trim(P.name.value);
    if (trim(P.brand.value)) obj.brand = { '@type': 'Brand', name: trim(P.brand.value) };
    if (trim(P.desc.value)) obj.description = trim(P.desc.value);
    if (trim(P.sku.value)) obj.sku = trim(P.sku.value);
    if (trim(P.image.value) && isHttpUrl(P.image.value)) obj.image = trim(P.image.value);
    if (trim(P.url.value) && isHttpUrl(P.url.value)) obj.url = trim(P.url.value);

    if (priceParsed.state === 'ok') {
      obj.offers = {
        '@type': 'Offer',
        price: formatPrice(priceParsed.value, currency),
        priceCurrency: currency,
        availability: 'https://schema.org/' + P.availability.value
      };
      if (trim(P.url.value) && isHttpUrl(P.url.value)) obj.offers.url = trim(P.url.value);
    }

    if (ratingOk) {
      obj.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: String(+ratingParsed.value.toFixed(1)),
        reviewCount: String(Math.round(reviewsParsed.value))
      };
    }

    var json = usable ? JSON.stringify(obj, null, 2) : '';
    productOutput.json = json;
    productOutput.script = json
      ? '<script type="application/ld+json">\n' + json + '\n<\/script>'
      : '';

    renderCode(P_OUT, json, 'Your Product JSON-LD appears here as you type.');
    renderChecks(P_CHECKS, checks);
  }

  function renderChecks(list, items) {
    if (!list) return;
    list.innerHTML = '';
    items.forEach(function (item) {
      var li = document.createElement('li');
      li.className = item.state;
      var ico = document.createElement('span');
      ico.className = 'ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = item.state === 'ok' ? '✓' : item.state === 'warn' ? '!' : item.state === 'err' ? '✕' : 'i';
      var span = document.createElement('span');
      span.textContent = item.text;
      li.appendChild(ico);
      li.appendChild(span);
      list.appendChild(li);
    });
  }

  P.name.addEventListener('input', function () { buildProduct(); save(); });

  var PRODUCT_EXAMPLE = {
    name: 'Merino Wool Beanie',
    brand: 'North Trail Goods',
    desc: 'A 100% merino beanie weighing 48 g, one size that fits 54-60 cm heads. Warm at -10°C, packs into a coat pocket, and free shipping applies over $50.',
    price: '29.00',
    currency: 'USD',
    availability: 'InStock',
    sku: 'NTG-BN-01',
    url: 'https://northtrailgoods.example/products/merino-beanie',
    image: 'https://northtrailgoods.example/img/merino-beanie.jpg',
    rating: '4.7',
    reviews: '38'
  };

  $('#p-example').addEventListener('click', function () {
    Object.keys(PRODUCT_EXAMPLE).forEach(function (k) {
      if (P[k]) P[k].value = PRODUCT_EXAMPLE[k];
    });
    buildProduct();
    save();
    setStatus(P_STATUS, 'Example loaded. Replace it with your own product.', false);
  });

  $('#p-reset').addEventListener('click', function () {
    Object.keys(P).forEach(function (k) { if (P[k]) P[k].value = ''; });
    P.currency.value = 'USD';
    P.availability.value = 'InStock';
    buildProduct();
    save();
    setStatus(P_STATUS, 'Cleared.', false);
  });

  /* ==========================================================
     TAB 2 — FAQPage
     ========================================================== */

  var FAQ_ROWS = $('#faq-rows');
  var FAQ_OUT = $('#faq-out');
  var FAQ_STATUS = $('#faq-status');
  var FAQ_CHECKS = $('#faq-checks');
  var faqItems = [{ q: '', a: '' }];
  var faqOutput = { json: '', script: '' };

  function renderFaqRows() {
    FAQ_ROWS.innerHTML = '';
    faqItems.forEach(function (item, i) {
      var row = document.createElement('div');
      row.className = 'faq-row';

      var head = document.createElement('div');
      head.className = 'faq-row-head';
      var label = document.createElement('span');
      label.textContent = 'Question ' + (i + 1);
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'faq-del';
      del.textContent = 'Remove';
      del.disabled = faqItems.length === 1;
      if (del.disabled) del.title = 'Keep at least one question.';
      del.addEventListener('click', function () {
        faqItems.splice(i, 1);
        if (!faqItems.length) faqItems = [{ q: '', a: '' }];
        renderFaqRows();
        buildFaq();
        save();
      });
      head.appendChild(label);
      head.appendChild(del);

      var qLabel = document.createElement('label');
      qLabel.htmlFor = 'faq-q-' + i;
      qLabel.textContent = 'Question';
      var qInput = document.createElement('input');
      qInput.type = 'text';
      qInput.id = 'faq-q-' + i;
      qInput.value = item.q;
      qInput.placeholder = 'Does the beanie fit over a helmet?';
      qInput.addEventListener('input', function () {
        item.q = qInput.value;
        buildFaq();
        save();
      });

      var aLabel = document.createElement('label');
      aLabel.htmlFor = 'faq-a-' + i;
      aLabel.textContent = 'Answer';
      var aInput = document.createElement('textarea');
      aInput.id = 'faq-a-' + i;
      aInput.rows = 2;
      aInput.value = item.a;
      aInput.placeholder = 'Yes. It stretches to about 62 cm, so it sits over a thin cycling cap and a helmet liner, but not over a full shell.';
      aInput.addEventListener('input', function () {
        item.a = aInput.value;
        buildFaq();
        save();
      });

      row.appendChild(head);
      row.appendChild(qLabel);
      row.appendChild(qInput);
      row.appendChild(aLabel);
      row.appendChild(aInput);
      FAQ_ROWS.appendChild(row);
    });
  }

  function buildFaq() {
    var checks = [];
    var pairs = [];
    var hasError = false;
    var seen = {};

    var anyInput = faqItems.some(function (item) { return trim(item.q) || trim(item.a); });
    if (!anyInput) {
      faqOutput.json = '';
      faqOutput.script = '';
      renderCode(FAQ_OUT, '', 'Your FAQPage JSON-LD appears here as you type.');
      renderChecks(FAQ_CHECKS, [
        checkItem('info', 'Nothing entered yet. Start with the question your customers ask most.'),
        checkItem('info', 'Google requires this markup to match FAQ content visible on the page. Do not mark up questions you do not show.')
      ]);
      return;
    }

    faqItems.forEach(function (item, i) {
      var q = trim(item.q);
      var a = trim(item.a);
      var n = i + 1;

      if (q && !a) {
        checks.push(checkItem('err', 'Question ' + n + ' has no answer yet.'));
        hasError = true;
      } else if (!q && a) {
        checks.push(checkItem('err', 'Answer ' + n + ' has no question yet.'));
        hasError = true;
      } else if (q && a) {
        pairs.push({ q: q, a: a });
        var key = q.toLowerCase();
        if (seen[key]) {
          checks.push(checkItem('warn', 'Question ' + n + ' repeats an earlier question.'));
        }
        seen[key] = true;
        if (a.length < 40) {
          checks.push(checkItem('warn', 'Answer ' + n + ' is only ' + a.length + ' characters. One specific sentence beats a fragment.'));
        }
        if (!/\?$/.test(q)) {
          checks.push(checkItem('info', 'Question ' + n + ' does not end with a question mark. Write it the way a buyer asks it.'));
        }
      }
    });

    if (!pairs.length) {
      checks.push(checkItem('err', 'Add at least one complete question and answer pair.'));
      hasError = true;
    }
    if (pairs.length > 8) {
      checks.push(checkItem('info', pairs.length + ' pairs. Keep the ones a buyer really asks; long lists rarely earn extra visibility.'));
    }
    if (!hasError) {
      checks.push(checkItem('ok', pairs.length + (pairs.length === 1 ? ' ready pair.' : ' ready pairs.')));
    }
    checks.push(checkItem('info', 'Google requires this markup to match FAQ content visible on the page. Do not mark up questions you do not show.'));
    checks.push(checkItem('info', 'FAQ rich results were retired on 2026-05-07: this markup no longer produces a FAQ snippet in search. It still helps an AI answer engine read and quote the page, which is what this tab is for now.'));

    var json = pairs.length
      ? JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: pairs.map(function (p) {
            return {
              '@type': 'Question',
              name: p.q,
              acceptedAnswer: { '@type': 'Answer', text: p.a }
            };
          })
        }, null, 2)
      : '';

    faqOutput.json = json;
    faqOutput.script = json ? '<script type="application/ld+json">\n' + json + '\n<\/script>' : '';
    renderCode(FAQ_OUT, json, 'Your FAQPage JSON-LD appears here as you type.');
    renderChecks(FAQ_CHECKS, checks);
  }

  $('#faq-add').addEventListener('click', function () {
    faqItems.push({ q: '', a: '' });
    renderFaqRows();
    buildFaq();
    save();
    var inputs = $$('#faq-rows input[type="text"]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  });

  var FAQ_EXAMPLE = [
    {
      q: 'What is the beanie made of?',
      a: 'It is 100% merino wool, 19.5 micron, knitted in a single layer with no polyester lining.'
    },
    {
      q: 'What head size does it fit?',
      a: 'One size fits heads from 54 to 60 cm. The ribbing stretches to about 62 cm, so most adults get a snug fit without a pressure line.'
    },
    {
      q: 'How should I wash it?',
      a: 'Hand wash in cool water with wool detergent, press the water out in a towel, and dry flat. It should not go in a tumble dryer.'
    }
  ];

  $('#faq-example').addEventListener('click', function () {
    faqItems = FAQ_EXAMPLE.map(function (p) { return { q: p.q, a: p.a }; });
    renderFaqRows();
    buildFaq();
    save();
    setStatus(FAQ_STATUS, 'Example loaded. Replace it with your own questions.', false);
  });

  $('#faq-reset').addEventListener('click', function () {
    faqItems = [{ q: '', a: '' }];
    renderFaqRows();
    buildFaq();
    save();
    setStatus(FAQ_STATUS, 'Cleared.', false);
  });

  /* ==========================================================
     TAB 3 — AI search readiness check
     ========================================================== */

  var C = {
    title: $('#c-title'),
    desc: $('#c-desc'),
    schema: $('#c-schema')
  };
  var C_SCORE = $('#c-score');
  var C_RING = $('#c-ring');
  var C_VERDICT = $('#c-verdict');
  var C_PROGRESS = $('#c-progress');
  var C_GAPS = $('#c-gaps');
  var C_STATUS = $('#c-status');
  var TITLE_COUNT = $('#c-title-count');
  var TITLE_BAR = $('#c-title-bar');
  var TITLE_HELP = $('#c-title-help');
  var DESC_COUNT = $('#c-desc-count');
  var DESC_BAR = $('#c-desc-bar');
  var DESC_HELP = $('#c-desc-help');

  var CHECK_FIXES = {
    facts: 'Move price, size and material out of images and into the page text.',
    h1: 'Use one H1 that names the product and what it is for.',
    faq: 'Add 3 to 5 real buying questions with FAQPage schema (tab 2 writes it).',
    canonical: 'Set a canonical URL so tracking and filter variants stop competing.',
    robots: 'Check robots.txt and meta robots: blocked product pages cannot be quoted.',
    alt: 'Write alt text for each product image that describes the product, not "image1".',
    first100: 'Rewrite the first 100 words to answer what it is, who it is for and what it costs.',
    reviews: 'Show reviews as text with a rating value, not only inside a widget image.',
    mobile: 'Cut image weight and lazy-load below-the-fold media to get under 3 seconds.',
    consistent: 'Make the product name, brand and price identical on the page, in the schema and in the feed.'
  };

  var checkboxes = $$('[data-check]');
  var lastReport = '';

  function meterState(len, min, max, hardMax) {
    if (!len) return { points: 0, cls: 'is-bad', bar: 0 };
    var bar = Math.min(100, (len / (hardMax || max)) * 100);
    if (len >= min && len <= max) return { points: 1, cls: 'is-good', bar: bar };
    if ((len >= min - 15 && len < min) || (len > max && len <= max + 20)) return { points: 0.5, cls: 'is-warn', bar: bar };
    return { points: 0, cls: 'is-bad', bar: bar };
  }

  function buildCheck() {
    var titleLen = trim(C.title.value).length;
    var descLen = trim(C.desc.value).length;

    var t = meterState(titleLen, 30, 60, 70);
    var d = meterState(descLen, 70, 160, 180);

    TITLE_COUNT.textContent = titleLen + ' / 60';
    TITLE_COUNT.className = 'counter ' + (titleLen >= 30 && titleLen <= 60 ? 'is-good' : titleLen ? 'is-warn' : '');
    TITLE_BAR.style.width = t.bar + '%';
    TITLE_BAR.className = t.cls;

    DESC_COUNT.textContent = descLen + ' / 160';
    DESC_COUNT.className = 'counter ' + (descLen >= 70 && descLen <= 160 ? 'is-good' : descLen ? 'is-warn' : '');
    DESC_BAR.style.width = d.bar + '%';
    DESC_BAR.className = d.cls;

    if (!titleLen) TITLE_HELP.textContent = 'Aim for 30 to 60 characters so the full title shows in a search result.';
    else if (titleLen < 30) TITLE_HELP.textContent = titleLen + ' characters leaves room unused. Add the material, size or use case.';
    else if (titleLen > 60) TITLE_HELP.textContent = titleLen + ' characters: a search result will cut this. Move the key fact to the front.';
    else TITLE_HELP.textContent = 'Good length. Put the product name first, then the brand.';

    if (!descLen) DESC_HELP.textContent = 'Aim for 70 to 160 characters. Put the price or the main fact early.';
    else if (descLen < 70) DESC_HELP.textContent = descLen + ' characters is short. Say what it is, who it is for and one hard fact.';
    else if (descLen > 160) DESC_HELP.textContent = descLen + ' characters: the end will be cut. Trim to the selling fact.';
    else DESC_HELP.textContent = 'Good length. Keep the facts in the description identical to the page.';

    var schemaPoints = C.schema.value === 'product' ? 1 : C.schema.value === 'other' ? 0.5 : 0;
    var checked = checkboxes.filter(function (cb) { return cb.checked; }).length;
    var checkPoints = checked / checkboxes.length;

    /* title 15 · description 15 · schema 20 · checklist 50 */
    var score = Math.round(t.points * 15 + d.points * 15 + schemaPoints * 20 + checkPoints * 50);

    C_SCORE.textContent = String(score);
    C_RING.style.setProperty('--p', String(score));
    C_PROGRESS.style.width = score + '%';

    var verdict;
    var isBlank = !titleLen && !descLen && !checked && !C.schema.value;
    if (isBlank) {
      verdict = 'Fill the title, the description and the checklist to see your score.';
    } else if (score >= 85) {
      verdict = 'Strong. Most of what an AI answer needs is already in text and in markup.';
    } else if (score >= 60) {
      verdict = 'Getting there. The gaps below are the cheapest points you can win.';
    } else if (score >= 30) {
      verdict = 'Thin. An answer engine has to guess too much from this page.';
    } else {
      verdict = 'Risky. Right now a crawler has very little to quote from this page.';
    }
    C_VERDICT.textContent = verdict;

    /* site.js animates the number and the ring; it falls back to the plain
       value when the visitor asked for reduced motion. */
    if (window.StarlightFX && window.StarlightFX.score) {
      window.StarlightFX.score(score, isBlank);
    }

    /* gaps */
    var gaps = [];
    if (!titleLen) gaps.push('Write a title that names the product and the brand (30 to 60 characters).');    else if (titleLen < 30) gaps.push('Your title is ' + titleLen + ' characters. Add the material, size or use case.');
    else if (titleLen > 60) gaps.push('Your title is ' + titleLen + ' characters and will be cut. Move the key fact to the front.');

    if (!descLen) gaps.push('Write a meta description of 70 to 160 characters with one hard fact in it.');
    else if (descLen < 70) gaps.push('Your meta description is ' + descLen + ' characters. Say what it is, who it is for and what it costs.');
    else if (descLen > 160) gaps.push('Your meta description is ' + descLen + ' characters and will be cut. Trim it.');

    if (C.schema.value === 'none') gaps.push('No structured data. Add Product + Offer schema (tab 1 writes it).');
    else if (C.schema.value === 'other') gaps.push('You have some schema. Add Product + Offer on top of it for product pages.');

    checkboxes.forEach(function (cb) {
      if (!cb.checked) {
        var fix = CHECK_FIXES[cb.dataset.check];
        if (fix) gaps.push(fix);
      }
    });

    C_GAPS.innerHTML = '';
    if (isBlank) gaps = [];
    if (!gaps.length) {
      var li = document.createElement('li');
      li.className = 'muted';
      li.textContent = isBlank
        ? 'Nothing to fix yet. Fill the title, the description and the checklist above.'
        : 'Nothing obvious left. Re-check after your next price or copy change.';
      C_GAPS.appendChild(li);
    } else {
      gaps.slice(0, 6).forEach(function (text) {
        var li = document.createElement('li');
        li.textContent = text;
        C_GAPS.appendChild(li);
      });
      if (gaps.length > 6) {
        var more = document.createElement('li');
        more.className = 'muted';
        more.textContent = '+ ' + (gaps.length - 6) + ' more below the fold';
        C_GAPS.appendChild(more);
      }
    }

    lastReport = [
      'AI Search Readiness (self-check, half of it your own ticks): ' + score + ' / 100',
      '',
      'Page title (' + titleLen + ' chars): ' + (trim(C.title.value) || '(empty)'),
      'Meta description (' + descLen + ' chars): ' + (trim(C.desc.value) || '(empty)'),
      'Structured data: ' + (C.schema.value === 'product' ? 'Product or Offer schema' : C.schema.value === 'other' ? 'Other schema only' : 'None'),
      'Checklist: ' + checked + ' / ' + checkboxes.length + ' true',
      '',
      'Open items:',
      gaps.length ? gaps.map(function (g) { return '- ' + g; }).join('\n') : '- none',
      '',
      'Checked with the AI Search & JSON-LD Schema Generator, Starlight Web Lab'
    ].join('\n');
  }

  [C.title, C.desc, C.schema].forEach(function (el) {
    el.addEventListener('input', function () { buildCheck(); save(); });
    el.addEventListener('change', function () { buildCheck(); save(); });
  });
  checkboxes.forEach(function (cb) {
    cb.addEventListener('change', function () { buildCheck(); save(); });
  });

  $('#c-reset').addEventListener('click', function () {
    C.title.value = '';
    C.desc.value = '';
    C.schema.value = '';
    checkboxes.forEach(function (cb) { cb.checked = false; });
    buildCheck();
    save();
    setStatus(C_STATUS, 'Check reset.', false);
  });

  $('#c-copy').addEventListener('click', function () {
    copyText(lastReport, function (err) {
      if (err) setStatus(C_STATUS, 'Copy failed. Select the text and copy it manually.', true);
      else setStatus(C_STATUS, 'Result copied.', false);
    });
  });

  /* ==========================================================
     Copy buttons
     ========================================================== */

  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var jsonBtn = target.closest('[data-copy-json]');
    var scriptBtn = target.closest('[data-copy-script]');
    if (!jsonBtn && !scriptBtn) return;

    var btn = jsonBtn || scriptBtn;
    var kind = btn.dataset.copyJson || btn.dataset.copyScript;
    var payload = kind === 'product' ? productOutput : faqOutput;
    var statusEl = kind === 'product' ? P_STATUS : FAQ_STATUS;
    var text = jsonBtn ? payload.json : payload.script;

    if (!text) {
      setStatus(statusEl, 'Nothing to copy yet. Fill the required fields first.', true);
      return;
    }
    copyText(text, function (err) {
      if (err) {
        setStatus(statusEl, 'Copy failed. Select the code and copy it manually.', true);
      } else {
        flashButton(btn);
        setStatus(statusEl, 'Copied to clipboard.', false);
      }
    });
  });

  /* ==========================================================
     Persistence (localStorage only)
     ========================================================== */

  function collectState() {
    var product = {};
    Object.keys(P).forEach(function (k) { if (P[k]) product[k] = P[k].value; });
    var checks = {};
    checkboxes.forEach(function (cb) { checks[cb.dataset.check] = cb.checked; });
    return {
      product: product,
      faq: faqItems.map(function (i) { return { q: i.q, a: i.a }; }),
      check: {
        title: C.title.value,
        desc: C.desc.value,
        schema: C.schema.value,
        checks: checks
      }
    };
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(collectState())); } catch (e) { /* private mode */ }
  }

  function restore() {
    var raw;
    try { raw = localStorage.getItem(LS_KEY); } catch (e) { return; }
    if (!raw) return;
    var state;
    try { state = JSON.parse(raw); } catch (e) { return; }
    if (!state || typeof state !== 'object') return;

    if (state.product) {
      Object.keys(P).forEach(function (k) {
        if (P[k] && typeof state.product[k] === 'string') P[k].value = state.product[k];
      });
    }
    if (Array.isArray(state.faq) && state.faq.length) {
      faqItems = state.faq.map(function (i) {
        return { q: typeof i.q === 'string' ? i.q : '', a: typeof i.a === 'string' ? i.a : '' };
      });
    }
    if (state.check) {
      if (typeof state.check.title === 'string') C.title.value = state.check.title;
      if (typeof state.check.desc === 'string') C.desc.value = state.check.desc;
      if (typeof state.check.schema === 'string') C.schema.value = state.check.schema;
      if (state.check.checks) {
        checkboxes.forEach(function (cb) {
          cb.checked = !!state.check.checks[cb.dataset.check];
        });
      }
    }
  }

  /* ==========================================================
     Init
     ========================================================== */

  restore();
  renderFaqRows();
  buildProduct();
  buildFaq();
  buildCheck();
})();
