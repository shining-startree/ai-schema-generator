/* Any-type JSON-LD generator.
 *
 * The form is built from schema-types.js: pick a type, fill its fields, and the
 * JSON-LD is rebuilt on every keystroke with the required fields checked. The
 * values for each type are kept in localStorage so switching type does not lose
 * what was typed.
 */
(function () {
  'use strict';
  var STAR = window.STAR_SCHEMA;
  if (!STAR) return;

  var $ = function (id) { return document.getElementById(id); };
  var STORE = 'starschema:anytype:v1';
  var current = STAR.types[0].id;
  var values = load();

  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(STORE) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (err) {
      return {};
    }
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(values));
    } catch (err) {
      /* private mode */
    }
  }
  function typeById(id) {
    for (var i = 0; i < STAR.types.length; i++) if (STAR.types[i].id === id) return STAR.types[i];
    return STAR.types[0];
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- form ---------- */
  function fieldHTML(field, value) {
    var id = 'at-' + field.key.replace(/\./g, '-');
    var common = 'id="' + id + '" data-key="' + esc(field.key) + '"';
    var hint = field.hint ? '<p class="help">' + esc(field.hint) + '</p>' : '';
    var label = '<label for="' + id + '">' + esc(field.label) +
      (field.required ? ' <span class="req" aria-hidden="true">*</span>' : '') +
      (field.warn ? ' <span class="opt">recommended</span>' : '') + '</label>';
    var input;
    if (field.shape === 'textarea' || field.shape === 'lines' || field.shape === 'steps' ||
        field.shape === 'supplies' || field.shape === 'breadcrumb' || field.shape === 'faqs' ||
        field.shape === 'sameAs') {
      input = '<textarea ' + common + ' rows="' + (field.rows || 3) + '" placeholder="' + esc(field.placeholder || '') + '">' + esc(value || '') + '</textarea>';
    } else if (field.shape === 'select') {
      input = '<select ' + common + '>' + (field.options || []).map(function (opt) {
        return '<option value="' + esc(opt[0]) + '"' + (value === opt[0] ? ' selected' : '') + '>' + esc(opt[1]) + '</option>';
      }).join('') + '</select>';
    } else if (field.shape === 'date') {
      input = '<input type="date" ' + common + ' value="' + esc(value || '') + '">';
    } else if (field.shape === 'number') {
      input = '<input type="text" inputmode="decimal" ' + common + ' value="' + esc(value || '') + '" placeholder="' + esc(field.placeholder || '') + '">';
    } else if (field.shape === 'url') {
      input = '<input type="url" ' + common + ' value="' + esc(value || '') + '" placeholder="' + esc(field.placeholder || 'https://') + '">';
    } else {
      input = '<input type="text" ' + common + ' value="' + esc(value || '') + '" placeholder="' + esc(field.placeholder || '') + '">';
    }
    return '<div class="field' + (field.warn ? ' is-warn' : '') + '">' + label + input + hint + '</div>';
  }

  function renderForm() {
    var type = typeById(current);
    var bag = values[current] || (values[current] = {});
    var form = $('at-form');
    form.innerHTML =
      '<div class="field">' +
        '<label for="at-type">Type</label>' +
        '<select id="at-type">' + groupOptions(type.id) + '</select>' +
        '<p class="help">' + esc(type.hint || '') + '</p>' +
      '</div>' +
      type.fields.map(function (f) { return fieldHTML(f, bag[f.key]); }).join('') +
      '<div class="form-actions">' +
        '<button type="button" class="btn btn-ghost" id="at-example">Load an example</button>' +
        '<button type="button" class="btn btn-ghost" id="at-clear">Clear this type</button>' +
      '</div>';

    $('at-type').addEventListener('change', function (ev) {
      current = ev.target.value;
      renderForm();
      build();
    });
    form.querySelectorAll('[data-key]').forEach(function (el) {
      el.addEventListener('input', function () {
        (values[current] || (values[current] = {}))[el.dataset.key] = el.value;
        save();
        build();
      });
      el.addEventListener('change', function () {
        (values[current] || (values[current] = {}))[el.dataset.key] = el.value;
        save();
        build();
      });
    });
    $('at-example').addEventListener('click', loadExample);
    $('at-clear').addEventListener('click', function () {
      values[current] = {};
      save();
      renderForm();
      build();
    });
  }

  function groupOptions(selected) {
    var groups = {};
    STAR.types.forEach(function (t) {
      (groups[t.group] = groups[t.group] || []).push(t);
    });
    return Object.keys(groups).map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].map(function (t) {
        return '<option value="' + esc(t.id) + '"' + (t.id === selected ? ' selected' : '') + '>' + esc(t.label) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }

  /* ---------- build the JSON-LD ---------- */
  function setPath(obj, path, value) {
    var parts = path.split('.');
    var node = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!node[parts[i]] || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
      node = node[parts[i]];
    }
    node[parts[parts.length - 1]] = value;
  }

  function splitLines(text) {
    return String(text || '')
      .split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(Boolean);
  }

  function buildNode(type, bag) {
    var node = { '@context': 'https://schema.org', '@type': type.id };
    type.fields.forEach(function (f) {
      var raw = bag[f.key];
      if (raw == null || String(raw).trim() === '') return;
      var v = String(raw).trim();
      switch (f.shape) {
        case 'steps':
          /* schema.org wants HowTo.step, not HowTo.steps */
          setPath(node, f.key === 'steps' ? 'step' : f.key, splitLines(v).map(function (text) {
            return { '@type': 'HowToStep', text: text };
          }));
          break;
        case 'supplies':
          setPath(node, f.key === 'supplies' ? 'supply' : f.key, splitLines(v).map(function (name) {
            return { '@type': 'HowToSupply', name: name };
          }));
          break;
        case 'lines':
        case 'sameAs':
          setPath(node, f.key, splitLines(v));
          break;
        case 'breadcrumb':
          setPath(node, 'itemListElement', splitLines(v).map(function (line, i) {
            var bits = line.split('|').map(function (s) { return s.trim(); });
            var item = { '@type': 'ListItem', position: i + 1, name: bits[0] || 'Item ' + (i + 1) };
            if (bits[1]) item.item = bits[1];
            return item;
          }));
          break;
        case 'faqs':
          setPath(node, 'mainEntity', splitLines(v).map(function (line) {
            var bits = line.split('|');
            var q = (bits.shift() || '').trim();
            var a = bits.join('|').trim();
            return {
              '@type': 'Question',
              name: q,
              acceptedAnswer: { '@type': 'Answer', text: a }
            };
          }));
          break;
        case 'number':
          var n = parseFloat(v.replace(/[^0-9.\-]/g, ''));
          setPath(node, f.key, isFinite(n) ? n : v);
          break;
        default:
          setPath(node, f.key, v);
      }
    });

    /* shapes that imply a @type on the nested object */
    if (node.author && typeof node.author === 'object' && !node.author['@type']) node.author['@type'] = 'Person';
    if (node.publisher && typeof node.publisher === 'object') node.publisher['@type'] = 'Organization';
    if (node.offers && typeof node.offers === 'object') {
      node.offers['@type'] = 'Offer';
      if (node.offers.price != null) {
        node.offers.priceCurrency = node.offers.priceCurrency || 'USD';
        node.offers.price = String(node.offers.price);
      }
    }
    if (node.aggregateRating) {
      node.aggregateRating['@type'] = 'AggregateRating';
      if (!node.aggregateRating.bestRating) node.aggregateRating.bestRating = 5;
    }
    if (node.hiringOrganization) node.hiringOrganization['@type'] = 'Organization';
    if (node.jobLocation) node.jobLocation['@type'] = 'Place';
    if (node.baseSalary) {
      node.baseSalary['@type'] = 'MonetaryAmount';
      node.baseSalary.value['@type'] = 'QuantitativeValue';
    }
    if (node.location) node.location['@type'] = 'Place';
    if (node.address) node.address['@type'] = 'PostalAddress';
    if (node.geo) node.geo['@type'] = 'GeoCoordinates';
    if (node.brand) node.brand['@type'] = 'Brand';
    if (node.contactPoint) node.contactPoint['@type'] = 'ContactPoint';
    if (node.potentialAction) {
      node.potentialAction['@type'] = 'SearchAction';
      node.potentialAction.query = 'required name=search_term_string';
    }
    return node;
  }

  function build() {
    var type = typeById(current);
    var bag = values[current] || {};
    var node = buildNode(type, bag);
    var json = JSON.stringify(node, null, 2);
    var out = $('at-out');
    out.innerHTML = '<code>' + esc(json) + '</code>';
    window.__atJson = json;
    checks(type, bag, node);
  }

  function checks(type, bag, node) {
    var list = [];
    type.fields.forEach(function (f) {
      var filled = bag[f.key] != null && String(bag[f.key]).trim() !== '';
      if (f.required) {
        list.push({ state: filled ? 'ok' : 'err', text: filled ? f.label + ' is filled.' : f.label + ' is required by schema.org.' });
      } else if (f.warn) {
        list.push({ state: filled ? 'ok' : 'warn', text: filled ? f.label + ' is filled.' : f.label + ' is recommended: Google names it in the eligibility rules for this type.' });
      }
    });
    if (type.id === 'Product' && node.offers && !node.offers.url) {
      list.push({ state: 'warn', text: 'Add the product page URL: an offer without it cannot be checked against the page price.' });
    }
    if (['Article', 'NewsArticle', 'BlogPosting'].indexOf(type.id) !== -1 && !node.dateModified) {
      list.push({ state: 'info', text: 'dateModified is optional but tells a crawler the page is maintained.' });
    }
    var ul = $('at-checks');
    if (!ul) return;
    ul.innerHTML = list.map(function (item) {
      var mark = item.state === 'ok' ? '✓' : item.state === 'err' ? '✕' : item.state === 'warn' ? '!' : 'i';
      return '<li class="' + item.state + '"><span class="ico" aria-hidden="true">' + mark + '</span>' + esc(item.text) + '</li>';
    }).join('');
    var bad = list.filter(function (i) { return i.state === 'err'; }).length;
    var soft = list.filter(function (i) { return i.state === 'warn'; }).map(function (i) {
      return String(i.text).replace(/ is recommended.*$/, '').replace(/ is filled\.$/, '');
    });
    var status = $('at-status');
    if (status) {
      if (bad) {
        status.textContent = bad + ' required field' + (bad > 1 ? 's' : '') +
          ' still empty — the JSON-LD is written, but a rich-result test will flag it.' +
          (soft.length ? ' Also empty: ' + soft.join(', ') + '.' : '');
        status.className = 'status is-error';
      } else if (soft.length) {
        status.textContent = 'All required fields for ' + type.label + ' are filled. Recommended and still empty: ' + soft.join(', ') + '.';
        status.className = 'status';
      } else {
        status.textContent = 'All required fields for ' + type.label + ' are filled.';
        status.className = 'status';
      }
    }
  }

  /* ---------- example ---------- */
  var EXAMPLES = {
    Article: {
      headline: 'How a $4 supplier price becomes a $24 retail price',
      description: 'A worked example of the duty stack, the fees and the margin on 500 cotton t-shirts imported from China.',
      'author.name': 'Chanbyeol Son',
      datePublished: '2026-12-14',
      'publisher.name': 'Starlight Web Lab',
      'publisher.logo.url': 'https://starlightweblab.com/favicon-192.png',
      mainEntityOfPage: 'https://starlightweblab.com/guides/landed-cost-example.html'
    },
    Breadcrumb: { items: 'Home | https://starlightweblab.com/\nTools | https://starlightweblab.com/#tools\nImage Local | https://starlightweblab.com/image-local/' },
    Event: {
      name: 'Landed cost workshop', startDate: '2027-03-14T19:00:00+09:00', endDate: '2027-03-14T21:00:00+09:00',
      'location.name': 'Incheon Startup Hub', 'location.address.addressLocality': 'Incheon',
      'location.address.addressCountry': 'KR', 'offers.price': '30000', 'offers.priceCurrency': 'KRW'
    },
    FAQ: { faqs: 'How long does delivery take? | 2-3 business days in Korea, 7-10 days worldwide.\nCan I return it? | Yes, within 30 days in unopened condition.' },
    HowTo: {
      name: 'Find the HTS line for a product', description: 'Five minutes in the USITC schedule.',
      totalTime: 'PT5M', supplies: 'The product description\nIts main material',
      steps: 'Read the chapter notes for the material\nSearch the schedule by keyword\nCompare the 8-digit lines\nConfirm with your broker'
    },
    JobPosting: {
      title: 'Facilities maintenance officer', description: '<p>Full-time position at a public school in Incheon.</p>',
      datePosted: '2026-12-14', employmentType: 'FULL_TIME', 'hiringOrganization.name': 'Incheon Metropolitan Office of Education',
      'jobLocation.address.addressLocality': 'Incheon', 'jobLocation.address.addressCountry': 'KR',
      'baseSalary.value.value': '2800000', 'baseSalary.currency': 'KRW', 'baseSalary.value.unitText': 'MONTH'
    },
    LocalBusiness: {
      name: 'Freight Class Lab', 'address.streetAddress': '1 Mart Plaza', 'address.addressLocality': 'Chicago',
      'address.addressRegion': 'IL', 'address.postalCode': '60654', 'address.addressCountry': 'US',
      openingHours: 'Mo-Fr 09:00-18:00', priceRange: '$$'
    },
    Organization: {
      name: 'Starlight Web Lab', url: 'https://starlightweblab.com/', logo: 'https://starlightweblab.com/favicon-192.png',
      sameAs: 'https://starlightseolab.gumroad.com/\nhttps://www.fiverr.com/starlightseolab', 'contactPoint.email': 'hello@starlightweblab.com'
    },
    Person: { name: 'Chanbyeol Son', jobTitle: 'Independent web tool maker', url: 'https://starlightweblab.com/about.html', 'worksFor.name': 'Starlight Web Lab' },
    Product: {
      name: 'Merino Wool Beanie', description: '100% merino beanie, 48 g, one size fits 54-60 cm heads.',
      'brand.name': 'North Trail Goods', 'offers.price': '29', 'offers.priceCurrency': 'USD',
      'offers.availability': 'InStock', 'aggregateRating.ratingValue': '4.7', 'aggregateRating.reviewCount': '128'
    },
    Recipe: {
      name: 'Kimchi fried rice', 'recipeYield': '2 servings', 'totalTime': 'PT20M',
      recipeIngredient: '2 cups cooked rice\n1 cup chopped kimchi\n2 eggs\n1 tbsp gochujang',
      recipeInstructions: 'Fry the kimchi for two minutes.\nAdd the rice and gochujang.\nTop with a fried egg.'
    },
    VideoObject: {
      name: 'How to read an HTS line', description: 'Two minutes on the general, special and other columns.',
      thumbnailUrl: 'https://starlightweblab.com/og-image.png', uploadDate: '2026-12-14', duration: 'PT2M10S'
    },
    WebSite: { name: 'Starlight Web Lab', url: 'https://starlightweblab.com/', inLanguage: 'en', 'potentialAction.target': 'https://starlightweblab.com/?q={search_term_string}' }
  };

  function loadExample() {
    var ex = EXAMPLES[current];
    if (!ex) return;
    values[current] = Object.assign({}, ex);
    save();
    renderForm();
    build();
    var status = $('at-status');
    if (status) status.textContent = 'Example loaded for ' + typeById(current).label + '. Replace it with your own values.';
  }

  /* ---------- copy ---------- */
  function copy(text, button) {
    var done = function () {
      if (!button) return;
      var old = button.textContent;
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    } else {
      done();
    }
  }

  function boot() {
    if (!$('at-form')) return;
    renderForm();
    build();
    var jsonBtn = $('at-copy-json');
    var scriptBtn = $('at-copy-script');
    if (jsonBtn) jsonBtn.addEventListener('click', function () { copy(window.__atJson || '', jsonBtn); });
    if (scriptBtn) scriptBtn.addEventListener('click', function () {
      copy('<script type="application/ld+json">\n' + (window.__atJson || '') + '\n<\/script>', scriptBtn);
    });
    document.documentElement.dataset.anytypeReady = '1';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.ANYTYPE = {
    build: build,
    setType: function (id) { current = id; renderForm(); build(); },
    json: function () { return window.__atJson; },
    types: function () { return STAR.types.map(function (t) { return t.id; }); }
  };
})();
