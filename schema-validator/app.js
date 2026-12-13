/* ============================================================
   JSON-LD Schema Validator — Starlight Web Lab
   Static, client-side only. No network calls.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  function trim(v) { return String(v == null ? '' : v).trim(); }
  function has(v) { return v !== undefined && v !== null && trim(v) !== ''; }
  function isAbsUrl(v) { return /^https?:\/\/[^\s]+$/i.test(String(v || '')); }
  function isIsoDate(v) {
    return /^\d{4}(-\d{2}(-\d{2})?)?([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(String(v || '').trim());
  }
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
  function flash(btn) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.classList.add('copied');
    btn.textContent = 'Copied';
    setTimeout(function () {
      btn.classList.remove('copied');
      btn.textContent = btn.dataset.label;
    }, 1500);
  }

  /* ==========================================================
     Vocabulary
     ========================================================== */

  var AVAILABILITY = [
    'InStock', 'OutOfStock', 'PreOrder', 'BackOrder', 'LimitedAvailability',
    'SoldOut', 'InStoreOnly', 'OnlineOnly', 'PreSale', 'Reserved', 'Discontinued'
  ];

  var URL_PROPS = ['url', 'image', 'logo', 'item', '@id', 'contentUrl', 'thumbnailUrl', 'sameAs', 'target', 'publisher', 'license'];
  var DATE_PROPS = ['datePublished', 'dateModified', 'priceValidUntil', 'uploadDate', 'validFrom', 'validThrough', 'availabilityStarts', 'availabilityEnds'];

  var KNOWN_TYPES = [
    'Product', 'IndividualProduct', 'ProductGroup', 'Offer', 'AggregateOffer', 'AggregateRating',
    'Review', 'FAQPage', 'Question', 'Answer', 'Article', 'BlogPosting', 'NewsArticle',
    'Organization', 'OnlineStore', 'Person', 'BreadcrumbList', 'ListItem', 'LocalBusiness',
    'Store', 'WebSite', 'WebPage', 'ImageObject', 'Brand', 'PostalAddress', 'ContactPoint',
    'SearchAction', 'OpeningHoursSpecification', 'GeoCoordinates', 'Thing', 'CreativeWork'
  ];

  /* ==========================================================
     Parsing
     ========================================================== */

  function extract(text) {
    var blocks = [];
    var found = false;
    var re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
    var m;
    while ((m = re.exec(text)) !== null) {
      found = true;
      blocks.push({ raw: m[1], label: 'script ' + blocks.length });
    }
    if (!found) blocks.push({ raw: text, label: 'input' });

    blocks.forEach(function (b) {
      try {
        b.data = JSON.parse(b.raw.replace(/^\uFEFF/, ''));
        b.ok = true;
      } catch (e) {
        b.ok = false;
        b.error = e;
      }
    });
    return { blocks: blocks, wrapped: found };
  }

  function syntaxIssue(block) {
    var raw = block.raw;
    var msg = String((block.error && block.error.message) || block.error || 'Invalid JSON');
    var posMatch = msg.match(/position\s+(\d+)/i);
    var line = 1;
    var col = 1;
    var hint = '';

    if (posMatch) {
      var pos = parseInt(posMatch[1], 10);
      var before = raw.slice(0, pos);
      line = before.split('\n').length;
      col = pos - before.lastIndexOf('\n');
      var around = raw.slice(Math.max(0, pos - 60), pos + 60);
      if (/,\s*[}\]]/.test(around)) hint = 'A trailing comma before a closing brace or bracket is the most common cause.';
    }
    if (!hint && /'\s*:/.test(raw)) hint = 'JSON needs double quotes around keys and strings; single quotes are not valid.';
    if (!hint && /[{,]\s*[A-Za-z_$][\w$-]*\s*:/.test(raw)) hint = 'Property names must be wrapped in double quotes.';
    if (!hint && /&\w+;/.test(raw)) hint = 'HTML entities such as &quot; or &amp; are not valid inside JSON strings; use the plain character.';
    if (!hint) hint = 'Look at the reported position: a missing comma, an unescaped quote or an unclosed brace is usually just above it.';

    var title = msg
      .replace(/^JSON\.parse:\s*/i, '')
      .replace(/\s+at position \d+ \(line \d+ column \d+\)$/i, '')
      .replace(/\s+in JSON at position \d+\(line \d+ column \d+\)$/i, '')
      .replace(/\s+in JSON at position \d+ \(line \d+ column \d+\)$/i, '')
      .replace(/\s+in JSON at position \d+$/i, '')
      .replace(/\s+at line \d+ column \d+ of the JSON data$/i, '')
      .replace(/\s+in JSON at position \d+ \(line \d+ column \d+\)/i, '');

    return {
      sev: 'err',
      path: block.label,
      title: 'JSON syntax error' + (posMatch ? ' at line ' + line + ', column ' + col : '') + ': ' + title,
      fix: hint
    };
  }

  function collect(val, path, out) {
    if (Array.isArray(val)) {
      val.forEach(function (v, i) { collect(v, path + '[' + i + ']', out); });
      return;
    }
    if (!val || typeof val !== 'object') return;
    if (val['@type']) out.push({ node: val, path: path });
    Object.keys(val).forEach(function (k) {
      if (k === '@context') return;
      var v = val[k];
      if (v && typeof v === 'object') {
        collect(v, k === '@graph' ? path + '.@graph' : path + '.' + k, out);
      }
    });
  }

  function typesOf(node) {
    var t = node['@type'];
    var arr = Array.isArray(t) ? t : [t];
    return arr.map(function (x) { return String(x).replace(/^https?:\/\/schema\.org\//, ''); }).filter(Boolean);
  }

  /* ==========================================================
     Checks
     ========================================================== */

  function add(list, sev, path, title, fix) {
    list.push({ sev: sev, path: path, title: title, fix: fix || '' });
  }

  function genericChecks(node, path, issues) {
    Object.keys(node).forEach(function (k) {
      var v = node[k];

      if (typeof v === 'string') {
        if (/<[a-z!/][^>]*>/i.test(v)) {
          add(issues, 'warn', path + '.' + k, 'This value contains HTML markup.', 'Structured data values are plain text. Remove the tags and keep the words a shopper reads.');
        }
      }

      if (URL_PROPS.indexOf(k) > -1) {
        var vals = Array.isArray(v) ? v : [v];
        vals.forEach(function (one) {
          if (typeof one === 'string' && trim(one) && !/^https?:\/\//i.test(one) && !/^[a-z]+:/i.test(one)) {
            add(issues, 'warn', path + '.' + k, 'Relative URL “' + one + '”.', 'Use an absolute URL starting with https:// so the value survives when the page is read by a crawler or an AI assistant.');
          }
        });
      }

      if (DATE_PROPS.indexOf(k) > -1 && has(v) && !isIsoDate(v)) {
        add(issues, 'warn', path + '.' + k, '“' + trim(v) + '” is not an ISO 8601 date.', 'Use a form such as 2026-12-09 or 2026-12-09T09:00:00+09:00.');
      }
    });
  }

  function checkOffer(node, path, issues, label) {
    var name = label || 'Offer';
    if (!has(node.price) && !has(node.priceSpecification)) {
      add(issues, 'err', path + '.price', name + ' has no price.', 'price is required. Write the number alone ("29.00"); the currency goes in priceCurrency.');
    }
    if (!has(node.priceCurrency)) {
      add(issues, 'err', path + '.priceCurrency', name + ' has no priceCurrency.', 'Use an ISO 4217 code: USD, EUR, KRW, GBP, JPY and so on.');
    }
    if (has(node.price) && typeof node.price !== 'number') {
      var p = trim(node.price);
      if (!/^\d+(\.\d+)?$/.test(p)) {
        add(issues, 'warn', path + '.price', 'price “' + p + '” is not a plain decimal number.', 'Remove currency symbols, spaces and thousands separators. A comma decimal ("29,00") is read as two values or rejected.');
      }
    }
    if (has(node.availability)) {
      var a = String(node.availability).replace(/^https?:\/\/schema\.org\//, '');
      if (AVAILABILITY.indexOf(a) === -1) {
        add(issues, 'warn', path + '.availability', '“' + a + '” is not a schema.org ItemAvailability value.', 'Use one of: ' + AVAILABILITY.join(', ') + '. “in stock” or “available” is not accepted.');
      }
    } else {
      add(issues, 'info', path + '.availability', 'No availability value.', 'Add InStock or OutOfStock. Google lists availability as strongly recommended, and it is one of the facts an AI answer quotes.');
    }
    if (has(node.priceValidUntil) && !isIsoDate(node.priceValidUntil)) {
      add(issues, 'warn', path + '.priceValidUntil', 'priceValidUntil is not an ISO 8601 date.', 'Use YYYY-MM-DD.');
    }
  }

  function checkRating(node, path, issues) {
    if (!has(node.ratingValue)) {
      add(issues, 'err', path + '.ratingValue', 'AggregateRating has no ratingValue.', 'Add the average rating as a number, for example 4.6.');
    }
    if (!has(node.reviewCount) && !has(node.ratingCount)) {
      add(issues, 'err', path, 'AggregateRating has no reviewCount or ratingCount.', 'Google needs the number of ratings behind the average.');
    }
    var value = Number(node.ratingValue);
    var best = has(node.bestRating) ? Number(node.bestRating) : 5;
    if (has(node.ratingValue) && isFinite(value)) {
      if (value < 0) add(issues, 'warn', path + '.ratingValue', 'ratingValue is negative.', 'Use a value between 0 and bestRating.');
      if (value > best) add(issues, 'warn', path + '.ratingValue', 'ratingValue ' + value + ' is above bestRating ' + best + '.', 'Set bestRating, or correct the value. A rating of 9.2 with no bestRating looks fabricated.');
    }
    if (has(node.ratingValue) && !isFinite(value)) {
      add(issues, 'warn', path + '.ratingValue', 'ratingValue is not a number.', 'Use digits only, with a dot for the decimal.');
    }
  }

  function checkReview(node, path, issues) {
    if (!has(node.reviewRating)) {
      add(issues, 'err', path + '.reviewRating', 'Review has no reviewRating.', 'Add a Rating object with ratingValue.');
    }
    if (!has(node.author)) {
      add(issues, 'err', path + '.author', 'Review has no author.', 'Name the person or organization who wrote it.');
    }
    if (!has(node.reviewBody) && !has(node.description)) {
      add(issues, 'warn', path + '.reviewBody', 'Review has no reviewBody.', 'Quote the review text; an average score with no text is harder for a crawler to trust.');
    }
  }

  function checkProduct(node, path, issues, stats) {
    stats.products += 1;
    if (!has(node.name)) {
      add(issues, 'err', path + '.name', 'Product has no name.', 'Google requires it, and it is the value an AI answer quotes most. Use the product name as a shopper reads it.');
    }
    if (!has(node.offers) && !has(node.review) && !has(node.aggregateRating)) {
      add(issues, 'err', path, 'Product has none of offers, review or aggregateRating.', 'Google asks for at least one of the three before a product snippet is possible.');
    }
    if (!has(node.image)) {
      add(issues, 'warn', path + '.image', 'Product has no image.', 'Add an absolute image URL, ideally 1200 px wide. Google lists image as recommended for snippets and required for merchant listings.');
    }
    if (!has(node.description)) {
      add(issues, 'warn', path + '.description', 'Product has no description.', 'Write the material, size and weight as plain text; that is the part an AI answer can quote.');
    }
    if (!has(node.brand) && !has(node.gtin) && !has(node.gtin13) && !has(node.gtin8) && !has(node.mpn)) {
      add(issues, 'warn', path + '.brand', 'No brand, GTIN or MPN.', 'Google uses brand plus an identifier to match the product across the web. Add brand at minimum.');
    }
    if (!has(node.url)) {
      add(issues, 'info', path + '.url', 'No product URL.', 'Recommended so the entity resolves to one page.');
    }
    if (has(node.aggregateRating) && !has(node.review)) {
      var ar = node.aggregateRating;
      var count = (ar && typeof ar === 'object') ? (ar.reviewCount || ar.ratingCount) : null;
      if (!has(count)) {
        add(issues, 'info', path + '.aggregateRating', 'A rating with no stated review count.', 'Only publish an aggregateRating if the page shows the reviews it comes from; invented ratings are a spam signal.');
      }
    }
  }

  function checkFaq(node, path, issues, stats) {
    if (!has(node.mainEntity)) {
      add(issues, 'err', path + '.mainEntity', 'FAQPage has no mainEntity.', 'mainEntity holds the list of Question objects; without it the page has no FAQ content.');
      return;
    }
    var list = Array.isArray(node.mainEntity) ? node.mainEntity : [node.mainEntity];
    if (!Array.isArray(node.mainEntity)) {
      add(issues, 'warn', path + '.mainEntity', 'mainEntity is a single Question, not a list.', 'Google documents an array of Question objects.');
    }
    var names = {};
    var good = 0;
    list.forEach(function (q, i) {
      if (!q || typeof q !== 'object') {
        add(issues, 'err', path + '.mainEntity[' + i + ']', 'Entry is not a Question object.', 'Each entry needs "@type": "Question", a name and an acceptedAnswer.');
        return;
      }
      if (!has(q.name)) add(issues, 'err', path + '.mainEntity[' + i + '].name', 'Question has no name.', 'Write the question exactly as it appears on the page.');
      else {
        if (names[trim(q.name)]) add(issues, 'warn', path + '.mainEntity[' + i + '].name', 'Duplicate question: “' + trim(q.name) + '”.', 'Merge the answers; duplicate questions split the same fact.');
        names[trim(q.name)] = true;
      }
      if (!has(q.acceptedAnswer)) {
        add(issues, 'err', path + '.mainEntity[' + i + '].acceptedAnswer', 'Question has no acceptedAnswer.', 'Add an Answer object with text.');
      } else if (!has(q.acceptedAnswer.text)) {
        add(issues, 'err', path + '.mainEntity[' + i + '].acceptedAnswer.text', 'Answer has no text.', 'Write the answer in one or two plain sentences.');
      } else {
        good += 1;
      }
    });
    stats.questions += good;
    if (list.length === 1) {
      add(issues, 'info', path, 'Only one question.', 'A single pair is valid, but an FAQ block with three to six real buying questions is more useful to an answer engine.');
    }
    if (good) {
      add(issues, 'info', path, 'FAQ rich results were retired on 2026-05-07 — Google no longer shows a FAQ snippet for any site, stores included.', 'The FAQPage type itself is still valid and still helps AI answer engines read the page, so keep it if the questions are real and visible; just expect no FAQ rich result in search.');
    }
  }

  function checkArticle(node, path, issues) {
    if (!has(node.headline)) {
      add(issues, 'err', path + '.headline', 'Article has no headline.', 'Google requires headline for article rich results.');
    } else if (trim(node.headline).length > 110) {
      add(issues, 'warn', path + '.headline', 'headline is ' + trim(node.headline).length + ' characters.', 'Google truncates headlines longer than 110 characters.');
    }
    if (!has(node.image)) {
      add(issues, 'err', path + '.image', 'Article has no image.', 'Google lists image as required for Article rich results. Use an absolute URL at least 1200 px wide.');
    }
    if (!has(node.datePublished)) {
      add(issues, 'err', path + '.datePublished', 'Article has no datePublished.', 'Add an ISO 8601 date such as 2026-12-09.');
    }
    if (!has(node.author)) {
      add(issues, 'err', path + '.author', 'Article has no author.', 'Add a Person or Organization with a name. Google uses it to attribute the article.');
    } else if (typeof node.author === 'object' && !Array.isArray(node.author)) {
      if (!has(node.author.name) && !has(node.author['@id'])) {
        add(issues, 'warn', path + '.author.name', 'author has no name.', 'Add the writer or organization name.');
      }
      if (!has(node.author.url) && !has(node.author['@id'])) {
        add(issues, 'info', path + '.author.url', 'author has no url.', 'Google recommends a profile URL so the author resolves to an entity.');
      }
    }
    if (has(node.dateModified) && has(node.datePublished)) {
      var pub = new Date(node.datePublished);
      var mod = new Date(node.dateModified);
      if (isFinite(pub) && isFinite(mod) && mod < pub) {
        add(issues, 'warn', path + '.dateModified', 'dateModified is earlier than datePublished.', 'Swap the values; a modification cannot predate publication.');
      }
    }
    if (!has(node.publisher)) {
      add(issues, 'warn', path + '.publisher', 'Article has no publisher.', 'Add the Organization that publishes the page, with a logo.');
    }
  }

  function checkOrganization(node, path, issues) {
    if (!has(node.name)) add(issues, 'err', path + '.name', 'Organization has no name.', 'Google uses it for the knowledge panel and for article attribution.');
    if (!has(node.url)) add(issues, 'warn', path + '.url', 'Organization has no url.', 'Add the homepage as an absolute URL.');
    if (!has(node.logo)) {
      add(issues, 'info', path + '.logo', 'Organization has no logo.', 'Only needed if the Organization is the subject of the block (publisher, brand, store). Google uses it in some search features.');
    } else if (typeof node.logo === 'object' && !has(node.logo.url) && !has(node.logo.contentUrl)) {
      add(issues, 'warn', path + '.logo.url', 'logo is an object with no url.', 'Use { "@type": "ImageObject", "url": "https://…" } or a plain URL string.');
    }
    if (!node.sameAs) add(issues, 'info', path + '.sameAs', 'No sameAs profile links.', 'List the social and directory profiles so the entity is unambiguous.');
    if (!node.address) add(issues, 'info', path + '.address', 'No address.', 'Add a PostalAddress if the business has a physical location.');
  }

  function checkBreadcrumb(node, path, issues) {
    if (!has(node.itemListElement)) {
      add(issues, 'err', path + '.itemListElement', 'BreadcrumbList has no itemListElement.', 'Add a ListItem array, one entry per crumb.');
      return;
    }
    var list = Array.isArray(node.itemListElement) ? node.itemListElement : [node.itemListElement];
    if (!Array.isArray(node.itemListElement)) {
      add(issues, 'warn', path + '.itemListElement', 'itemListElement is not an array.', 'BreadcrumbList expects a list of ListItem objects.');
    }
    list.forEach(function (item, i) {
      var p = path + '.itemListElement[' + i + ']';
      if (!item || typeof item !== 'object') {
        add(issues, 'err', p, 'Entry is not a ListItem.', 'Use { "@type": "ListItem", "position": 1, "name": "…", "item": "https://…" }.');
        return;
      }
      if (!has(item.position)) add(issues, 'err', p + '.position', 'ListItem has no position.', 'Number the crumbs from 1 in order.');
      else if (!/^\d+$/.test(trim(item.position))) add(issues, 'warn', p + '.position', 'position is not an integer.', 'Use 1, 2, 3 … in page order.');
      if (!has(item.name) && !(item.item && typeof item.item === 'object' && has(item.item.name))) {
        add(issues, 'warn', p + '.name', 'ListItem has no name.', 'Add the crumb label as it appears on the page.');
      }
      if (has(item.item) && typeof item.item === 'string' && !isAbsUrl(item.item)) {
        add(issues, 'warn', p + '.item', 'item is not an absolute URL.', 'Use the full https:// URL of the crumb.');
      }
    });
    if (list.length > 1) {
      add(issues, 'info', path, list.length + ' crumbs in the trail.', 'Check that the order matches the visible breadcrumb and that no step is skipped.');
    }
  }

  function checkLocalBusiness(node, path, issues) {
    if (!has(node.name)) add(issues, 'err', path + '.name', 'LocalBusiness has no name.', 'Use the business name exactly as it appears on the storefront and on Google Maps.');
    if (!has(node.address)) {
      add(issues, 'err', path + '.address', 'LocalBusiness has no address.', 'Add a PostalAddress; it is the property that makes a local result local.');
    } else if (typeof node.address === 'object') {
      var a = node.address;
      if (!has(a.streetAddress)) add(issues, 'warn', path + '.address.streetAddress', 'PostalAddress has no streetAddress.', 'Add the street line.');
      if (!has(a.addressLocality)) add(issues, 'warn', path + '.address.addressLocality', 'PostalAddress has no addressLocality.', 'Add the city.');
      if (!has(a.postalCode)) add(issues, 'warn', path + '.address.postalCode', 'PostalAddress has no postalCode.', 'Add the postal code.');
      if (!has(a.addressCountry)) add(issues, 'warn', path + '.address.addressCountry', 'PostalAddress has no addressCountry.', 'Add the ISO country code, for example KR or US.');
    }
    if (!has(node.telephone)) add(issues, 'info', path + '.telephone', 'No telephone.', 'Recommended for local results.');
    if (!has(node.openingHoursSpecification) && !has(node.openingHours)) add(issues, 'info', path + '.openingHoursSpecification', 'No opening hours.', 'Add them when the store has public hours; they feed the “open now” state in results.');
  }

  function checkWebSite(node, path, issues) {
    if (!has(node.name)) add(issues, 'warn', path + '.name', 'WebSite has no name.', 'Add the site name as it appears in search results.');
    if (!has(node.url)) add(issues, 'warn', path + '.url', 'WebSite has no url.', 'Add the homepage as an absolute URL.');
  }

  /* ==========================================================
     Main validation
     ========================================================== */

  function validate(text) {
    var issues = [];
    var types = {};
    var stats = { products: 0, questions: 0, unknown: {} };
    var raw = trim(text);

    if (!raw) {
      return {
        issues: [{ sev: 'info', path: '', title: 'Nothing to validate yet.', fix: 'Paste JSON-LD or load a sample. The check runs as you type.' }],
        types: {}, nodes: 0, empty: true
      };
    }

    var ex = extract(text);
    var out = [];
    var roots = [];

    ex.blocks.forEach(function (block) {
      if (!block.ok) {
        issues.push(syntaxIssue(block));
        issues.push({
          sev: 'info',
          path: block.label,
          title: 'Property checks did not run on this block.',
          fix: 'Nothing inside invalid JSON can be read, so fix the syntax first and the required-property check will run again as you type.'
        });
        return;
      }
      var data = block.data;
      if (data === null) {
        add(issues, 'warn', block.label, 'The block is the JSON literal null.', 'Expected an object with @context and @type.');
        return;
      }
      var arr = Array.isArray(data) ? data : [data];
      arr.forEach(function (r) {
        if (r && typeof r === 'object') roots.push({ node: r, path: '$' + (Array.isArray(data) ? '[' + arr.indexOf(r) + ']' : '') });
      });
      collect(data, '$', out);
    });

    roots.forEach(function (r) {
      var ctx = r.node['@context'];
      if (ctx === undefined) {
        add(issues, 'err', r.path + '.@context', 'No @context.', 'Add "@context": "https://schema.org" at the top of the block.');
      } else {
        var ctxStr = Array.isArray(ctx) ? ctx.join(' ') : (typeof ctx === 'object' ? JSON.stringify(ctx) : String(ctx));
        if (ctxStr.indexOf('schema.org') === -1) {
          add(issues, 'warn', r.path + '.@context', '@context does not point at schema.org.', 'Use "https://schema.org". A different vocabulary means Google reads none of these properties.');
        } else if (/^http:\/\/schema\.org/i.test(trim(ctxStr))) {
          add(issues, 'info', r.path + '.@context', '@context uses http://.', 'Use https://schema.org in new markup.');
        }
      }
    });

    out.forEach(function (entry) {
      var node = entry.node;
      var path = entry.path;
      var list = typesOf(node);

      list.forEach(function (t) { types[t] = (types[t] || 0) + 1; });

      genericChecks(node, path, issues);

      list.forEach(function (type) {
        switch (type) {
          case 'Product':
          case 'IndividualProduct':
          case 'ProductGroup':
            checkProduct(node, path, issues, stats);
            break;
          case 'Offer':
            checkOffer(node, path, issues, 'Offer');
            break;
          case 'AggregateOffer':
            if (!has(node.lowPrice)) add(issues, 'err', path + '.lowPrice', 'AggregateOffer has no lowPrice.', 'Add the cheapest variant price and its currency.');
            if (!has(node.priceCurrency)) add(issues, 'err', path + '.priceCurrency', 'AggregateOffer has no priceCurrency.', 'Use an ISO 4217 code.');
            if (!has(node.highPrice)) add(issues, 'info', path + '.highPrice', 'AggregateOffer has no highPrice.', 'Add the most expensive variant so the range is clear.');
            if (!has(node.offerCount)) add(issues, 'info', path + '.offerCount', 'AggregateOffer has no offerCount.', 'Add the number of variants covered.');
            break;
          case 'AggregateRating':
            checkRating(node, path, issues);
            break;
          case 'Review':
            checkReview(node, path, issues);
            break;
          case 'FAQPage':
            checkFaq(node, path, issues, stats);
            break;
          case 'Question':
            if (!has(node.name)) add(issues, 'err', path + '.name', 'Question has no name.', 'Write the question as a shopper would ask it.');
            if (!has(node.acceptedAnswer)) add(issues, 'err', path + '.acceptedAnswer', 'Question has no acceptedAnswer.', 'Add an Answer object with text.');
            break;
          case 'Answer':
            if (!has(node.text)) add(issues, 'err', path + '.text', 'Answer has no text.', 'Answer text is the value an AI assistant quotes.');
            break;
          case 'Article':
          case 'BlogPosting':
          case 'NewsArticle':
            checkArticle(node, path, issues);
            break;
          case 'Organization':
          case 'OnlineStore':
            checkOrganization(node, path, issues);
            break;
          case 'BreadcrumbList':
            checkBreadcrumb(node, path, issues);
            break;
          case 'LocalBusiness':
          case 'Store':
            checkLocalBusiness(node, path, issues);
            break;
          case 'WebSite':
            checkWebSite(node, path, issues);
            break;
          default:
            if (KNOWN_TYPES.indexOf(type) === -1) {
              stats.unknown[type] = true;
            }
        }
      });
    });

    if (stats.products > 1) {
      add(issues, 'warn', '$', stats.products + ' Product objects in one block.', 'Keep one Product per product page. Two Product blocks split the price from the rating, and neither is complete.');
    }

    var unknown = Object.keys(stats.unknown);
    if (unknown.length) {
      add(issues, 'info', '$', 'No specific rules for: ' + unknown.map(function (t) { return '"' + t + '"'; }).join(', ') + '.', 'Syntax, @context, URLs, dates and the generic checks still ran. Unknown @type values are ignored by consumers.');
    }

    if (!out.length && !issues.some(function (i) { return i.sev === 'err'; })) {
      add(issues, 'warn', '$', 'No object with an @type was found.', 'JSON-LD needs a typed entity such as "@type": "Product".');
    }

    if (out.length) {
      add(issues, 'info', '$', out.length + ' typed object' + (out.length === 1 ? '' : 's') + ' found in ' + ex.blocks.length + ' block' + (ex.blocks.length === 1 ? '' : 's') + '.', '');
    }

    return { issues: issues, types: types, nodes: out.length, empty: false };
  }

  /* ==========================================================
     Rendering
     ========================================================== */

  var ICONS = { err: '✕', warn: '!', ok: '✓', info: 'i' };
  /* Anything that came out of the pasted JSON goes back into the page only escaped. */
  function escHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function tally(issues) {
    var c = { err: 0, warn: 0, ok: 0, info: 0 };
    issues.forEach(function (i) { c[i.sev] = (c[i.sev] || 0) + 1; });
    return c;
  }

  function renderTally(host, issues, empty) {
    if (!host) return;
    if (empty) { host.innerHTML = ''; return; }
    var c = tally(issues);
    var parts = [];
    if (c.err) parts.push('<span class="tally err">' + c.err + ' error' + (c.err === 1 ? '' : 's') + '</span>');
    if (c.warn) parts.push('<span class="tally warn">' + c.warn + ' warning' + (c.warn === 1 ? '' : 's') + '</span>');
    if (!c.err && !c.warn) parts.push('<span class="tally ok">No errors or warnings</span>');
    if (c.info) parts.push('<span class="tally info">' + c.info + ' note' + (c.info === 1 ? '' : 's') + '</span>');
    if (!c.err && !c.warn && !c.info) parts.push('<span class="tally ok">No problems found</span>');
    host.innerHTML = parts.join('');
  }

  function renderIssues(host, issues) {
    if (!host) return;
    host.innerHTML = '';
    var order = { err: 0, warn: 1, info: 2, ok: 3 };
    issues.slice().sort(function (a, b) { return order[a.sev] - order[b.sev]; }).forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'issue ' + item.sev;
      var ico = document.createElement('span');
      ico.className = 'ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = ICONS[item.sev] || 'i';
      var body = document.createElement('span');
      body.className = 'body';
      var b = document.createElement('b');
      b.textContent = item.title;
      body.appendChild(b);
      if (item.path && item.path !== '$') {
        var code = document.createElement('code');
        code.textContent = item.path;
        body.appendChild(code);
      }
      if (item.fix) {
        var fix = document.createElement('span');
        fix.className = 'fix';
        fix.textContent = item.fix;
        body.appendChild(fix);
      }
      li.appendChild(ico);
      li.appendChild(body);
      host.appendChild(li);
    });
  }

  function renderTypes(host, types) {
    if (!host) return;
    var keys = Object.keys(types);
    if (!keys.length) { host.innerHTML = '<span>No types detected yet.</span>'; return; }
    host.innerHTML = '<span><b>Detected</b></span>' + keys.map(function (k) {
      return '<span>' + escHtml(k) + ' × <b>' + escHtml(types[k]) + '</b></span>';
    }).join('');
  }

  function reportText(issues, types) {
    var c = tally(issues);
    var head = 'JSON-LD validation — ' + c.err + ' error(s), ' + c.warn + ' warning(s), ' + c.info + ' note(s)';
    var typeList = Object.keys(types).map(function (k) { return k + ' ' + types[k]; }).join(', ');
    return head + '\nTypes: ' + (typeList || 'none') + '\n\n' + issues.map(function (i) {
      return '[' + i.sev.toUpperCase() + '] ' + (i.path ? i.path + ' — ' : '') + i.title + (i.fix ? ' → ' + i.fix : '');
    }).join('\n');
  }

  /* ==========================================================
     Samples
     ========================================================== */

  var SAMPLES = {
    product: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Merino Wool Beanie',
      brand: { '@type': 'Brand', name: 'North Trail Goods' },
      description: '100% merino beanie, 48 g, one size fits 54-60 cm heads. Warm at -10°C, packs into a coat pocket.',
      image: 'https://northtrail.example/img/merino-beanie.jpg',
      sku: 'NTG-BN-01',
      url: 'https://northtrail.example/products/merino-beanie',
      offers: {
        '@type': 'Offer',
        price: '29.00',
        priceCurrency: 'USD',
        availability: 'InStock',
        url: 'https://northtrail.example/products/merino-beanie'
      },
      aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.7', reviewCount: '38' }
    }, null, 2),
    faq: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How do I choose a beanie size?',
          acceptedAnswer: { '@type': 'Answer', text: 'Measure around the widest part of your head. One size fits 54 to 60 cm; above that, choose the large.' }
        },
        {
          '@type': 'Question',
          name: 'Is the beanie machine washable?',
          acceptedAnswer: { '@type': 'Answer', text: 'Wash cold on a wool cycle and dry flat. Do not tumble dry.' }
        }
      ]
    }, null, 2),
    article: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'How to size a merino beanie without guessing',
      image: ['https://northtrail.example/img/beanie-sizing.jpg'],
      datePublished: '2026-11-18',
      dateModified: '2026-12-02',
      author: { '@type': 'Person', name: 'Mira Han', url: 'https://northtrail.example/about/mira' },
      publisher: {
        '@type': 'Organization',
        name: 'North Trail Goods',
        logo: { '@type': 'ImageObject', url: 'https://northtrail.example/img/logo.png' }
      }
    }, null, 2),
    org: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'North Trail Goods',
      url: 'https://northtrail.example/',
      logo: 'https://northtrail.example/img/logo.png',
      sameAs: ['https://www.instagram.com/northtrailgoods', 'https://www.youtube.com/@northtrailgoods'],
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: 'help@northtrail.example' }
    }, null, 2),
    broken: [
      '{',
      '  "@context": "https://schema.org",',
      '  "@type": "Product",',
      '  "name": "Merino Wool Beanie",',
      '  "description": "<b>Warm</b> merino beanie",',
      '  "image": "/img/beanie.jpg",',
      '  "offers": {',
      '    "@type": "Offer",',
      '    "price": "$29.00",',
      '    "priceCurrency": "USD",',
      '    "availability": "in stock",',
      '  },',
      '}'
    ].join('\n')
  };

  /* ==========================================================
     Wiring
     ========================================================== */

  var input = $('#sv-input');
  var count = $('#sv-count');
  var issuesHost = $('#sv-issues');
  var tallyHost = $('#sv-tally');
  var typesHost = $('#sv-types');
  var reportBtn = $('#sv-copy-report');
  var statusEl = $('#sv-status');
  var lastReport = '';
  var timer = null;

  function updateCount() {
    if (!count || !input) return;
    var n = input.value.length;
    count.textContent = n.toLocaleString() + ' / 40,000';
    count.classList.toggle('is-warn', n > 36000);
    count.classList.toggle('is-bad', n > 40000);
  }

  function run() {
    if (!input) return;
    var result = validate(input.value);
    renderTally(tallyHost, result.issues, result.empty);
    renderIssues(issuesHost, result.issues);
    renderTypes(typesHost, result.types);
    lastReport = reportText(result.issues, result.types);
    return result;
  }

  if (input) {
    input.addEventListener('input', function () {
      updateCount();
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 320);
    });
  }

  var runBtn = $('#sv-run');
  if (runBtn) {
    runBtn.addEventListener('click', function () {
      if (!trim(input.value)) { setStatus(statusEl, 'Paste JSON-LD first.', true); input.focus(); return; }
      var r = run();
      if (r && r.issues.some(function (i) { return i.sev === 'err'; })) {
        setStatus(statusEl, 'Errors found. Each one names the path to fix.', true);
      } else {
        setStatus(statusEl, 'No errors in the pasted markup.');
      }
    });
  }

  var clearBtn = $('#sv-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      input.value = '';
      updateCount();
      if (tallyHost) tallyHost.innerHTML = '';
      if (typesHost) typesHost.innerHTML = '';
      if (issuesHost) issuesHost.innerHTML = '<li class="issue info"><span class="ico">i</span><span class="body">Paste JSON-LD or load a sample. Issues appear here with the path to the property.</span></li>';
      lastReport = '';
      input.focus();
    });
  }

  $$('[data-sample]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.dataset.sample;
      if (!SAMPLES[key]) return;
      input.value = SAMPLES[key];
      updateCount();
      var r = run();
      if (key === 'broken') {
        setStatus(statusEl, 'This sample starts with a syntax error (a trailing comma), so only that is reported first. It also contains HTML in a description, a relative image URL, a price with a currency symbol and an invalid availability value — fix the comma and the rest appear.');
      } else if (r) {
        setStatus(statusEl, 'Sample loaded.');
      }
      input.focus();
    });
  });

  if (reportBtn) {
    reportBtn.addEventListener('click', function () {
      if (!lastReport || !trim(input.value)) { setStatus(statusEl, 'Validate something first.', true); return; }
      copyText(lastReport, function (err) {
        if (err) { setStatus(statusEl, 'Copy failed.', true); return; }
        flash(reportBtn);
      });
    });
  }

  updateCount();
  if (input && trim(input.value)) run();
})();
