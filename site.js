/* ============================================================
   Starlight SEO Lab — site.js (v1)
   Shared, dependency-free interaction layer. ~10 KB unminified.
   Nothing here talks to a network; it only decorates the page.
   Every effect checks prefers-reduced-motion before it starts.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  var reduceMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var hoverMedia = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : { matches: true };
  var reduce = function () { return !!reduceMedia.matches; };

  /* ---------------------------------------------------------- 1. card spotlight */
  (function spotlight() {
    var cards = $$('.card, .hub-card, .mini-card, .hero-demo, .flow-step');
    cards = cards.filter(function (el) {
      return !el.classList.contains('output-card') && !el.classList.contains('score-card');
    });
    if (!cards.length || !hoverMedia.matches) return;
    var frame = 0, active = null, px = 0, py = 0;
    function paint() {
      frame = 0;
      if (!active) return;
      var r = active.getBoundingClientRect();
      if (!r.width || !r.height) return;
      active.style.setProperty('--mx', ((px - r.left) / r.width * 100).toFixed(1) + '%');
      active.style.setProperty('--my', ((py - r.top) / r.height * 100).toFixed(1) + '%');
    }
    cards.forEach(function (el) {
      el.classList.add('spotlight');
      el.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        active = el; px = e.clientX; py = e.clientY;
        if (!frame) frame = requestAnimationFrame(paint);
      }, { passive: true });
      el.addEventListener('pointerleave', function () { active = null; });
    });
  })();

  /* ---------------------------------------------------------- 2. scroll reveal */
  (function reveal() {
    if (reduce()) return;
    var groups = [
      ['[data-reveal]', 0],
      ['.hub-card', 1],
      ['.mini-card', 1],
      ['.flow-step', 1],
      ['.faq-item', 1]
    ];
    var seen = [];
    groups.forEach(function (g) {
      $$(g[0]).forEach(function (el, i) {
        if (seen.indexOf(el) !== -1) return;
        seen.push(el);
        el.classList.add('reveal');
        if (g[1]) el.style.setProperty('--i', String(Math.min(i, 5)));
      });
    });
    if (!('IntersectionObserver' in window)) {
      seen.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    seen.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.92) { el.classList.add('is-in'); return; }
      io.observe(el);
    });
  })();

  /* ---------------------------------------------------------- 3. hero demo typing loop */
  (function demo() {
    var box = $('[data-demo]');
    var codeEl = $('[data-demo-code]');
    if (!box || !codeEl) return;

    var nameTarget = $('[data-demo-typed]');
    var state = $('[data-demo-state]');
    var pill = $('[data-demo-pill]');
    var caret = $('.demo-caret', box);

    var LINES = [
      ['{', 0],
      ['  "@context": "https://schema.org",', 0],
      ['  "@type": "Product",', 0],
      ['  "name": "Merino Wool Beanie",', 0],
      ['  "brand": { "@type": "Brand", "name": "North Trail Goods" },', 0],
      ['  "offers": {', 0],
      ['    "@type": "Offer",', 0],
      ['    "price": "29.00",', 1],
      ['    "priceCurrency": "USD",', 1],
      ['    "availability": "InStock"', 1],
      ['  }', 0],
      ['}', 0]
    ];
    var PRODUCT = 'Merino Wool Beanie';

    function setState(text, live) {
      if (!state) return;
      state.textContent = text;
      state.classList.toggle('is-live', !!live);
    }

    function build() {
      codeEl.textContent = '';
      return LINES.map(function (line) {
        var span = document.createElement('span');
        if (line[1]) span.className = 'tv';
        codeEl.appendChild(span);
        codeEl.appendChild(document.createTextNode('\n'));
        return { el: span, text: line[0] };
      });
    }

    function typeInto(el, text, speed, done) {
      var i = 0;
      (function tick() {
        if (i >= text.length) { done(); return; }
        var step = Math.min(text.length - i, speed > 40 ? 1 : 2);
        el.textContent += text.slice(i, i + step);
        i += step;
        setTimeout(tick, speed);
      })();
    }

    function cycle() {
      if (document.hidden) { setTimeout(cycle, 1200); return; }
      var rows = build();
      if (nameTarget) nameTarget.textContent = '';
      if (pill) pill.classList.remove('is-on');
      setState('typing', true);
      typeInto(nameTarget || { textContent: '' }, PRODUCT, 58, function () {
        setState('building json', true);
        var idx = 0;
        (function line() {
          if (idx >= rows.length) { finish(); return; }
          typeInto(rows[idx].el, rows[idx].text, 14, function () {
            idx += 1;
            setTimeout(line, 45);
          });
        })();
      });
      function finish() {
        setState('ready', false);
        if (pill) pill.classList.add('is-on');
        setTimeout(function () {
          if (pill) pill.classList.remove('is-on');
          setState('idle', false);
          setTimeout(cycle, 700);
        }, 2600);
      }
    }

    if (reduce()) {
      setState('ready', false);
      if (pill) pill.classList.add('is-on');
      return;
    }
    build();
    if (nameTarget) nameTarget.textContent = '';
    setState('typing', true);
    setTimeout(cycle, 260);
  })();

  /* ---------------------------------------------------------- 4. before / after slider */
  $$('[data-compare]').forEach(function (root) {
    var range = $('[data-compare-range]', root);
    if (!range) return;
    function apply() {
      var v = Math.max(0, Math.min(100, Number(range.value) || 0));
      root.style.setProperty('--split', v + '%');
      range.setAttribute('aria-valuetext', v + '% of the result with JSON-LD shown');
    }
    range.addEventListener('input', apply);
    apply();
  });

  /* ---------------------------------------------------------- 5. score count-up + celebration */
  (function scoreFx() {
    var ring = $('#c-ring');
    var scoreEl = $('#c-score');
    if (!ring || !scoreEl) return;
    var card = ring.closest('.score-card');
    var last = 0;
    var celebrated = false;
    var raf = 0;

    function burst() {
      if (!card || reduce()) return;
      var layer = document.createElement('div');
      layer.className = 'fx-layer';
      layer.setAttribute('aria-hidden', 'true');
      var colors = ['#20C7B8', '#7FE9DE', '#3FD6A8', '#F0B45E', '#E8F0F8'];
      for (var i = 0; i < 26; i++) {
        var p = document.createElement('span');
        var ang = (i / 26) * Math.PI * 2 + Math.random() * 0.4;
        var dist = 60 + Math.random() * 90;
        p.className = 'fx-p';
        p.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
        p.style.setProperty('--dy', Math.round(Math.sin(ang) * dist - 30) + 'px');
        p.style.setProperty('--rot', Math.round(Math.random() * 420 - 210) + 'deg');
        p.style.setProperty('--c', colors[i % colors.length]);
        p.style.setProperty('--d', Math.round(Math.random() * 140) + 'ms');
        p.style.setProperty('--t', (0.9 + Math.random() * 0.5).toFixed(2) + 's');
        layer.appendChild(p);
      }
      card.appendChild(layer);
      setTimeout(function () {
        if (layer.parentNode) layer.parentNode.removeChild(layer);
      }, 1800);
    }

    function animate(target) {
      var from = last;
      last = target;
      ring.classList.toggle('is-high', target >= 90);
      if (reduce() || from === target) {
        scoreEl.textContent = String(target);
        ring.style.setProperty('--p', String(target));
        if (target >= 90 && !celebrated) { celebrated = true; }
        return;
      }
      var start = 0;
      var dur = 720;
      if (raf) cancelAnimationFrame(raf);
      function step(now) {
        if (!start) start = now;
        var t = Math.min(1, (now - start) / dur);
        var e = 1 - Math.pow(1 - t, 3);
        var v = Math.round(from + (target - from) * e);
        scoreEl.textContent = String(v);
        ring.style.setProperty('--p', String(v));
        if (t < 1) { raf = requestAnimationFrame(step); }
        else {
          raf = 0;
          scoreEl.textContent = String(target);
          ring.style.setProperty('--p', String(target));
          if (target >= 90 && !celebrated) { celebrated = true; burst(); }
        }
      }
      raf = requestAnimationFrame(step);
    }

    window.StarlightFX = {
      score: function (value, isBlank) {
        var v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
        if (isBlank) { last = 0; scoreEl.textContent = '0'; ring.style.setProperty('--p', '0'); ring.classList.remove('is-high'); return; }
        animate(v);
      }
    };
  })();

  /* ---------------------------------------------------------- 6. empty states */
  $$('.empty-state[data-hide-on-input]').forEach(function (el) {
    var target = $(el.getAttribute('data-hide-on-input'));
    if (!target) return;
    var hide = function () { el.hidden = true; };
    target.addEventListener('input', hide, { once: true });
    target.addEventListener('change', hide, { once: true });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('[data-sample], .btn') && target.form && target.form.contains(document.activeElement)) hide();
    });
    $$('[data-sample]').forEach(function (b) { b.addEventListener('click', function () { setTimeout(hide, 60); }); });
  });
})();
