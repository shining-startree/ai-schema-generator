/* ============================================================
   llms.txt Generator & Validator — Starlight SEO Lab
   Static, client-side only. No network calls, no storage beyond
   this browser's localStorage.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  var STORE = 'ssl-llms-v2';

  function trim(v) { return String(v == null ? '' : v).trim(); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
  function flash(btn, label) {
    if (!btn) return;
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.classList.add('copied');
    btn.textContent = label || 'Copied';
    setTimeout(function () {
      btn.classList.remove('copied');
      btn.textContent = btn.dataset.label;
    }, 1500);
  }
  function download(filename, text) {
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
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
      if (next) { e.preventDefault(); activateTab(next.dataset.tab, true); }
    });
  });

  /* ==========================================================
     Validator — shared by both tabs
     ========================================================== */

  function validate(text) {
    var issues = [];
    var raw = String(text || '').replace(/^\uFEFF/, '');
    if (!trim(raw)) {
      return [{ sev: 'err', text: 'The file is empty. At minimum it needs an H1 line with the name of the site or project.' }];
    }

    var lines = raw.split(/\r?\n/);
    var firstIdx = -1;
    for (var i = 0; i < lines.length; i++) { if (trim(lines[i]) !== '') { firstIdx = i; break; } }
    var first = trim(lines[firstIdx] || '');

    if (!/^#\s+\S/.test(first)) {
      issues.push({
        sev: 'err',
        text: 'Line ' + (firstIdx + 1) + ' is not an H1. The first non-empty line must be "# Your site name"; the proposal makes that the only required section.'
      });
    } else {
      var title = first.replace(/^#\s+/, '').trim();
      if (title.length > 80) {
        issues.push({ sev: 'warn', text: 'The H1 is ' + title.length + ' characters. Keep it to the name an agent would recognise; this is the title of the project, not a tagline.' });
      } else {
        issues.push({ sev: 'ok', text: 'Starts with an H1: “' + title + '”.' });
      }
    }

    var h1s = [];
    lines.forEach(function (l, idx) { if (/^#\s+\S/.test(trim(l))) h1s.push(idx + 1); });
    if (h1s.length > 1) {
      issues.push({ sev: 'err', text: 'Found ' + h1s.length + ' H1 lines (lines ' + h1s.join(', ') + '). One H1 names the site; H2 is reserved for the link sections.' });
    }

    var firstH2 = -1;
    for (var j = 0; j < lines.length; j++) { if (/^##\s+/.test(trim(lines[j]))) { firstH2 = j; break; } }
    var topEnd = firstH2 === -1 ? lines.length : firstH2;
    var top = lines.slice(0, topEnd);

    var quote = '';
    top.forEach(function (l) { if (!quote && /^>\s*\S/.test(trim(l))) quote = trim(l).replace(/^>\s*/, ''); });
    if (!quote) {
      issues.push({ sev: 'warn', text: 'No summary blockquote. Put a line starting with "> " directly under the H1: the format describes a short summary there, and it is the part an agent reads first.' });
    } else if (quote.length < 40) {
      issues.push({ sev: 'warn', text: 'The summary blockquote is only ' + quote.length + ' characters (' + JSON.stringify(quote.slice(0, 40)) + '). One complete sentence about what the site offers and to whom works better.' });
    } else if (quote.length > 400) {
      issues.push({ sev: 'warn', text: 'The summary blockquote is ' + quote.length + ' characters. Keep the summary to one or two sentences; put detail in the body or behind the links.' });
    } else {
      issues.push({ sev: 'ok', text: 'Summary blockquote found (' + quote.length + ' characters).' });
    }

    var baseLine = '';
    top.forEach(function (l) { if (!baseLine && /^Base URL:/i.test(trim(l))) baseLine = trim(l); });
    var baseUrl = '';
    if (baseLine) {
      baseUrl = trim(baseLine.replace(/^Base URL:\s*/i, ''));
      if (!/^https?:\/\/[^\s/]+/i.test(baseUrl) || /\s/.test(baseUrl)) {
        issues.push({ sev: 'warn', text: 'The Base URL line does not hold one absolute URL. Expected something like "Base URL: https://example.com/docs/".' });
      } else {
        issues.push({ sev: 'ok', text: 'Base URL resolves relative links: ' + baseUrl });
      }
    }

    var sections = [];
    var current = null;
    lines.forEach(function (line, idx) {
      var t = trim(line);
      if (/^###\s+/.test(t)) return;
      if (/^##\s+/.test(t)) {
        current = { name: t.replace(/^##\s+/, ''), items: [], line: idx + 1, prose: 0 };
        sections.push(current);
        return;
      }
      if (/^#\s+/.test(t)) { current = null; return; }
      if (!current) return;
      if (!t) return;
      if (/^[-*+]\s+/.test(t)) current.items.push({ raw: t, line: idx + 1 });
      else if (!/^>/.test(t)) current.prose += 1;
    });

    if (!sections.length) {
      issues.push({ sev: 'warn', text: 'No H2 section with a link list. The file still parses, but an agent gets no pages to fetch; add at least one "## Section" with "- [Title](url)" items.' });
    }

    var badLinks = 0;
    var relative = [];
    var httpLinks = 0;
    var seen = {};

    sections.forEach(function (sec) {
      if (!sec.items.length) {
        issues.push({ sev: 'warn', text: 'Section “' + sec.name + '” (line ' + sec.line + ') has no list items. Remove the section or add at least one link.' });
        return;
      }
      sec.items.forEach(function (it) {
        var m = it.raw.match(/^[-*+]\s+\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
        if (!m) {
          badLinks++;
          issues.push({
            sev: 'err',
            text: 'Line ' + it.line + ': this list item has no Markdown link. Each item under an H2 must be "[Title](url)", with any note after a colon.'
          });
          return;
        }
        var name = m[1];
        var url = m[2];
        if (!trim(name)) {
          issues.push({ sev: 'warn', text: 'Line ' + it.line + ': the link title is empty. Use the page name a reader would recognise.' });
        }
        if (/^#/.test(url)) {
          issues.push({ sev: 'warn', text: 'Line ' + it.line + ': "' + url + '" is a fragment, not a page an agent can fetch.' });
        } else if (/^(mailto|tel):/i.test(url)) {
          issues.push({ sev: 'warn', text: 'Line ' + it.line + ': "' + url + '" is a contact link. Link contact details from prose instead of a file list.' });
        } else if (/^https?:\/\//i.test(url)) {
          if (/^http:/i.test(url)) httpLinks++;
        } else {
          relative.push({ url: url, line: it.line });
        }
        if (seen[url]) {
          issues.push({ sev: 'warn', text: 'Line ' + it.line + ': duplicate link to ' + url + ' (first at line ' + seen[url] + '). List each page once.' });
        } else {
          seen[url] = it.line;
        }
      });
    });

    if (relative.length && !baseUrl) {
      var list = relative.slice(0, 3).map(function (r) { return 'line ' + r.line + ' (“' + r.url + '”)'; }).join(', ');
      issues.push({
        sev: 'warn',
        text: relative.length + ' relative link' + (relative.length === 1 ? '' : 's') + ' (' + list + (relative.length > 3 ? ', …' : '') + ') with no Base URL line. They only resolve against the URL the file was fetched from, so a moved file breaks them.'
      });
    } else if (relative.length) {
      issues.push({ sev: 'ok', text: relative.length + ' relative link' + (relative.length === 1 ? '' : 's') + ' resolved by the Base URL line.' });
    }
    if (httpLinks) {
      issues.push({ sev: 'warn', text: httpLinks + ' link' + (httpLinks === 1 ? '' : 's') + ' use http://. Serve the pages and the links over https so an agent does not hit a redirect or a mixed-content block.' });
    }

    var fences = (raw.match(/^```/gm) || []).length;
    if (fences % 2) {
      issues.push({ sev: 'warn', text: 'There is an odd number of ``` code fences (' + fences + '), so one block is left open.' });
    }

    if (sections.some(function (s) { return /^optional$/i.test(s.name); })) {
      issues.push({ sev: 'info', text: 'This file has an “## Optional” section. Agents may skip those links when they need a shorter context, so keep only secondary pages there.' });
    }

    if (raw.length > 30000) {
      issues.push({ sev: 'warn', text: 'The file is ' + raw.length.toLocaleString() + ' characters. The proposal keeps llms.txt small and puts detail behind links so the file still fits in an agent\'s context.' });
    } else {
      issues.push({ sev: 'info', text: 'File size: ' + raw.length.toLocaleString() + ' characters, ' + lines.length + ' lines, ' + sections.length + ' section' + (sections.length === 1 ? '' : 's') + '.' });
    }

    if (badLinks > 1) {
      issues.push({ sev: 'info', text: badLinks + ' items in total are missing a link. Fix them all before publishing; the list is the point of the file.' });
    }

    return issues;
  }

  function tally(issues) {
    var c = { err: 0, warn: 0, ok: 0, info: 0 };
    issues.forEach(function (i) { c[i.sev] = (c[i.sev] || 0) + 1; });
    return c;
  }

  function renderTally(host, issues) {
    if (!host) return;
    var c = tally(issues);
    var parts = [];
    if (c.err) parts.push('<span class="tally err">' + c.err + ' error' + (c.err === 1 ? '' : 's') + '</span>');
    if (c.warn) parts.push('<span class="tally warn">' + c.warn + ' warning' + (c.warn === 1 ? '' : 's') + '</span>');
    if (c.ok) parts.push('<span class="tally ok">' + c.ok + ' passed</span>');
    if (c.info) parts.push('<span class="tally info">' + c.info + ' note' + (c.info === 1 ? '' : 's') + '</span>');
    host.innerHTML = parts.join('');
  }

  var ICONS = { err: '✕', warn: '!', ok: '✓', info: 'i' };

  function renderIssues(host, issues) {
    if (!host) return;
    host.innerHTML = '';
    issues.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'issue ' + item.sev;
      var ico = document.createElement('span');
      ico.className = 'ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = ICONS[item.sev] || 'i';
      var body = document.createElement('span');
      body.className = 'body';
      body.textContent = item.text;
      li.appendChild(ico);
      li.appendChild(body);
      host.appendChild(li);
    });
  }

  function reportText(issues) {
    var c = tally(issues);
    var head = 'llms.txt check — ' + c.err + ' error(s), ' + c.warn + ' warning(s), ' + c.ok + ' passed';
    return head + '\n\n' + issues.map(function (i) {
      return '[' + i.sev.toUpperCase() + '] ' + i.text;
    }).join('\n');
  }

  /* ==========================================================
     TAB 1 — builder
     ========================================================== */

  var els = {
    name: $('#lt-name'),
    url: $('#lt-url'),
    summary: $('#lt-summary'),
    details: $('#lt-details'),
    sections: $('#lt-sections'),
    out: $('#lt-out'),
    status: $('#lt-status'),
    checks: $('#lt-checks')
  };

  var state = {
    name: '',
    baseUrl: '',
    summary: '',
    details: '',
    sections: [{ heading: '', items: [{ title: '', url: '', note: '' }] }]
  };

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.name = trim(parsed.name);
        state.baseUrl = trim(parsed.baseUrl);
        state.summary = trim(parsed.summary);
        state.details = trim(parsed.details);
        if (Array.isArray(parsed.sections) && parsed.sections.length) {
          state.sections = parsed.sections.map(function (s) {
            return {
              heading: trim(s.heading),
              items: (Array.isArray(s.items) && s.items.length ? s.items : [{ title: '', url: '', note: '' }]).map(function (it) {
                return { title: trim(it.title), url: trim(it.url), note: trim(it.note) };
              })
            };
          });
        }
      }
    } catch (e) { /* private mode or corrupt value: start fresh */ }
  }

  function save() {
    try { window.localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function syncFields() {
    els.name.value = state.name;
    els.url.value = state.baseUrl;
    els.summary.value = state.summary;
    els.details.value = state.details;
  }

  function renderSections() {
    if (!els.sections) return;
    els.sections.innerHTML = '';
    state.sections.forEach(function (sec, si) {
      var block = document.createElement('div');
      block.className = 'sec-block';

      var head = document.createElement('div');
      head.className = 'sec-head';
      head.innerHTML = '<span>Section ' + (si + 1) + '</span>' +
        '<button type="button" class="mini-del" aria-label="Remove section ' + (si + 1) + '">×</button>';
      block.appendChild(head);

      var field = document.createElement('div');
      field.className = 'field';
      field.innerHTML = '<label for="sec-h-' + si + '">Section heading</label>' +
        '<input id="sec-h-' + si + '" type="text" placeholder="Documentation" value="' + esc(sec.heading) + '">';
      block.appendChild(field);

      var list = document.createElement('div');
      list.className = 'item-list';
      sec.items.forEach(function (it, ii) {
        var row = document.createElement('div');
        row.className = 'link-row';
        row.innerHTML =
          '<input type="text" class="li-title" placeholder="Page title" aria-label="Link title" value="' + esc(it.title) + '">' +
          '<input type="text" class="li-url mono" placeholder="https://example.com/page" aria-label="Link URL" value="' + esc(it.url) + '">' +
          '<input type="text" class="li-note" placeholder="Optional note" aria-label="Link note" value="' + esc(it.note) + '">' +
          '<button type="button" class="mini-del" aria-label="Remove link">×</button>';
        row.querySelector('.li-title').addEventListener('input', function (e) { it.title = e.target.value; build(true); });
        row.querySelector('.li-url').addEventListener('input', function (e) { it.url = e.target.value; build(true); });
        row.querySelector('.li-note').addEventListener('input', function (e) { it.note = e.target.value; build(true); });
        row.querySelector('.mini-del').addEventListener('click', function () {
          if (sec.items.length === 1) {
            sec.items[0] = { title: '', url: '', note: '' };
          } else {
            sec.items.splice(ii, 1);
          }
          renderSections();
          build(true);
        });
        list.appendChild(row);
      });
      block.appendChild(list);

      var actions = document.createElement('div');
      actions.className = 'form-actions';
      actions.innerHTML = '<button type="button" class="btn btn-ghost btn-sm">+ Add link</button>';
      actions.querySelector('button').addEventListener('click', function () {
        sec.items.push({ title: '', url: '', note: '' });
        renderSections();
        build(true);
      });
      block.appendChild(actions);

      block.querySelector('.sec-head .mini-del').addEventListener('click', function () {
        if (state.sections.length === 1) {
          state.sections = [{ heading: '', items: [{ title: '', url: '', note: '' }] }];
        } else {
          state.sections.splice(si, 1);
        }
        renderSections();
        build(true);
      });
      block.querySelector('input[type="text"]').addEventListener('input', function (e) {
        sec.heading = e.target.value;
        build(true);
      });

      els.sections.appendChild(block);
    });
  }

  function normalizeBase(u) {
    var v = trim(u);
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    if (v.charAt(v.length - 1) !== '/') v += '/';
    return v;
  }

  function build(output, persist) {
    var name = trim(state.name) || 'Your site name';
    var summary = trim(state.summary);
    var out = [];

    out.push('# ' + name);
    out.push('');
    out.push('> ' + (summary || 'One sentence that tells an agent what this site is and who it is for.'));
    out.push('');

    var base = normalizeBase(state.baseUrl);
    if (base) {
      out.push('Base URL: ' + base);
      out.push('');
    }

    var details = trim(state.details);
    if (details) {
      details.split(/\n{2,}/).forEach(function (para) {
        var p = trim(para);
        if (p) { out.push(p); out.push(''); }
      });
    }

    state.sections.forEach(function (sec) {
      var heading = trim(sec.heading);
      if (!heading) return;
      var items = sec.items.filter(function (it) { return trim(it.title) && trim(it.url); });
      if (!items.length) return;
      out.push('## ' + heading);
      out.push('');
      items.forEach(function (it) {
        var line = '- [' + trim(it.title) + '](' + trim(it.url) + ')';
        var note = trim(it.note);
        if (note) line += ': ' + note;
        out.push(line);
      });
      out.push('');
    });

    var text = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+\n$/, '\n');

    if (els.out) {
      var codeEl = els.out.querySelector('code') || els.out;
      codeEl.textContent = text;
    }

    var hasInput = trim(state.name) || trim(state.summary) || trim(state.details) ||
      state.sections.some(function (sec) {
        return trim(sec.heading) && sec.items.some(function (it) { return trim(it.title) && trim(it.url); });
      });

    var issues;
    if (!hasInput) {
      issues = [{ sev: 'info', text: 'Nothing to check yet. Fill in the name and summary — the format check runs on the output above as you type.' }];
    } else {
      issues = validate(text);
      if (!trim(state.name)) {
        issues.unshift({ sev: 'warn', text: 'The H1 still reads “Your site name”. Replace it before publishing: it is the one part of the file the format requires.' });
      }
      if (!trim(state.summary)) {
        issues.unshift({ sev: 'warn', text: 'The summary blockquote is still the placeholder sentence. Write one line about what the site is and who it is for.' });
      }
    }

    renderChecks(els.checks, issues);
    lastBuilt = text;
    lastBuiltIssues = issues;
    if (persist) save();
    return text;
  }

  function renderChecks(host, issues) {
    if (!host) return;
    host.innerHTML = '';
    var order = { err: 0, warn: 1, ok: 2, info: 3 };
    issues.slice().sort(function (a, b) { return order[a.sev] - order[b.sev]; }).forEach(function (item) {
      var li = document.createElement('li');
      li.className = item.sev;
      var ico = document.createElement('span');
      ico.className = 'ico';
      ico.setAttribute('aria-hidden', 'true');
      ico.textContent = ICONS[item.sev] || 'i';
      var span = document.createElement('span');
      span.textContent = item.text;
      li.appendChild(ico);
      li.appendChild(span);
      host.appendChild(li);
    });
  }

  var lastBuilt = '';
  var lastBuiltIssues = [];

  /* ---------------------------------------------------------- events */

  ['name', 'url', 'summary', 'details'].forEach(function (key) {
    var el = els[key];
    if (!el) return;
    el.addEventListener('input', function () {
      state[key === 'url' ? 'baseUrl' : key] = el.value;
      build(true);
    });
  });

  var addSection = $('#lt-add-section');
  if (addSection) {
    addSection.addEventListener('click', function () {
      state.sections.push({ heading: '', items: [{ title: '', url: '', note: '' }] });
      renderSections();
      build(true);
    });
  }

  var EXAMPLE = {
    name: 'North Trail Goods',
    baseUrl: 'https://northtrail.example/',
    summary: 'Outdoor clothing and gear for cold, wet weekends, sold direct in the US and Canada.',
    details: 'Every product page lists materials, weight and sizes as plain text, so the facts can be read without opening an image. Prices are in USD and include sales tax.',
    sections: [
      {
        heading: 'Products',
        items: [
          { title: 'Merino Wool Beanie', url: 'https://northtrail.example/products/merino-beanie.md', note: '100% merino, 48 g, one size, $29' },
          { title: 'Rain Shell Jacket', url: 'https://northtrail.example/products/rain-shell.md', note: '3-layer shell, 320 g, XS–XXL, $180' }
        ]
      },
      {
        heading: 'Guides',
        items: [
          { title: 'How to size a beanie', url: 'https://northtrail.example/guides/beanie-sizing.md', note: 'Head circumference chart in cm and inches' }
        ]
      },
      {
        heading: 'Optional',
        items: [
          { title: 'Returns and exchanges', url: 'https://northtrail.example/returns.md', note: '60 days, prepaid label' }
        ]
      }
    ]
  };

  var exampleBtn = $('#lt-example');
  if (exampleBtn) {
    exampleBtn.addEventListener('click', function () {
      state.name = EXAMPLE.name;
      state.baseUrl = EXAMPLE.baseUrl;
      state.summary = EXAMPLE.summary;
      state.details = EXAMPLE.details;
      state.sections = EXAMPLE.sections.map(function (s) {
        return { heading: s.heading, items: s.items.map(function (i) { return { title: i.title, url: i.url, note: i.note }; }) };
      });
      syncFields();
      renderSections();
      build(true);
      setStatus(els.status, 'Example loaded. Replace the domain and page paths with your own.');
    });
  }

  var clearBtn = $('#lt-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      state = { name: '', baseUrl: '', summary: '', details: '', sections: [{ heading: '', items: [{ title: '', url: '', note: '' }] }] };
      syncFields();
      renderSections();
      build(true);
      setStatus(els.status, 'Cleared. Nothing is saved until you type again.');
    });
  }

  var copyBtn = $('#lt-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      copyText(lastBuilt, function (err) {
        if (err) { setStatus(els.status, 'Copy failed. Select the text and copy it manually.', true); return; }
        flash(copyBtn);
      });
    });
  }

  var dlBtn = $('#lt-download');
  if (dlBtn) {
    dlBtn.addEventListener('click', function () {
      download('llms.txt', lastBuilt);
      setStatus(els.status, 'Downloaded llms.txt — check that your host serves it as text/plain.');
    });
  }

  /* ==========================================================
     TAB 2 — checker
     ========================================================== */

  var input = $('#lt-input');
  var meta = $('#lt-meta');
  var issuesHost = $('#lt-issues');
  var tallyHost = $('#lt-tally');
  var reportBtn = $('#lt-copy-report');

  var BROKEN = [
    'Starlight demo store — everything for the trail',
    '',
    'We sell outdoor gear. Ask us anything.',
    '',
    '## Products',
    '',
    '- Merino Wool Beanie https://northtrail.example/products/beanie',
    '- [Rain Shell](https://northtrail.example/products/rain-shell)',
    '- [Rain Shell](https://northtrail.example/products/rain-shell)',
    '',
    '## About',
    '',
    'Founded in 2019.',
    '',
    '## Docs',
    '',
    '- [Sizing guide](../guides/sizing.md): charts in cm',
    '- []()'
  ].join('\n');

  function updateMeta() {
    if (!meta || !input) return;
    var v = input.value;
    meta.innerHTML = '<span><b>' + v.length.toLocaleString() + '</b> characters</span><span><b>' + (v ? v.split(/\r?\n/).length : 0) + '</b> lines</span>';
  }

  function runCheck() {
    if (!input) return;
    var issues = validate(input.value);
    renderTally(tallyHost, issues);
    renderIssues(issuesHost, issues);
    lastReport = reportText(issues);
  }

  var lastReport = '';

  if (input) {
    input.addEventListener('input', function () {
      updateMeta();
      if (input.value.length > 40) runCheck();
    });
  }

  var runBtn = $('#lt-run');
  if (runBtn) {
    runBtn.addEventListener('click', function () {
      if (!trim(input.value)) {
        setStatus(els.status, 'Paste a file first.', true);
        input.focus();
        return;
      }
      runCheck();
    });
  }

  var sampleBtn = $('#lt-sample');
  if (sampleBtn) {
    sampleBtn.addEventListener('click', function () {
      input.value = BROKEN;
      updateMeta();
      runCheck();
    });
  }

  var clearInput = $('#lt-clear-input');
  if (clearInput) {
    clearInput.addEventListener('click', function () {
      input.value = '';
      updateMeta();
      renderTally(tallyHost, []);
      issuesHost.innerHTML = '<li class="issue info"><span class="ico">i</span><span class="body">Paste a file and press <b>Check file</b>.</span></li>';
      lastReport = '';
      input.focus();
    });
  }

  if (reportBtn) {
    reportBtn.addEventListener('click', function () {
      if (!lastReport) { setStatus(els.status, 'Run a check first.', true); return; }
      copyText(lastReport, function (err) {
        if (err) { setStatus(els.status, 'Copy failed.', true); return; }
        flash(reportBtn);
      });
    });
  }

  /* ---------------------------------------------------------- init */

  load();
  syncFields();
  renderSections();
  build(false);
  updateMeta();

  if (!lastBuilt || !trim(state.name + state.summary)) {
    if (issuesHost) {
      issuesHost.innerHTML = '<li class="issue info"><span class="ico">i</span><span class="body">Paste a file and press <b>Check file</b>. The broken example on the left shows what the results look like.</span></li>';
    }
  }
})();
