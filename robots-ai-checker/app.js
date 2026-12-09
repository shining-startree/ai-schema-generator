/* ============================================================
   AI Crawler robots.txt Generator & Checker — Starlight SEO Lab
   Static, client-side only. No network calls.
   ============================================================ */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };
  var STORE = 'ssl-robots-v2';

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
     Crawler data
     ========================================================== */

  var BOTS = [
    { token: 'GPTBot', owner: 'OpenAI', kind: 'Training', role: 'Collects pages that may be used to train OpenAI models. Separate from ChatGPT search.', follows: 'yes' },
    { token: 'OAI-SearchBot', owner: 'OpenAI', kind: 'Search', role: 'Crawls for ChatGPT search answers and citations. Blocking it can remove your pages from those answers.', follows: 'yes' },
    { token: 'ChatGPT-User', owner: 'OpenAI', kind: 'User fetch', role: 'Opens a page because a person asked ChatGPT to. May not follow robots.txt.', follows: 'sometimes' },
    { token: 'ClaudeBot', owner: 'Anthropic', kind: 'Training', role: 'Training crawl for Anthropic models.', follows: 'yes' },
    { token: 'Claude-SearchBot', owner: 'Anthropic', kind: 'Search', role: 'Builds the index Claude uses for search answers.', follows: 'yes' },
    { token: 'Claude-User', owner: 'Anthropic', kind: 'User fetch', role: 'Fetches a page on a Claude user\'s request; Anthropic says it follows robots.txt.', follows: 'yes' },
    { token: 'Google-Extended', owner: 'Google', kind: 'Control token', role: 'Not a crawler. Tells Google whether Googlebot-fetched content may train Gemini models and ground answers outside Search. No effect on Search ranking.', follows: 'n/a' },
    { token: 'Applebot-Extended', owner: 'Apple', kind: 'Control token', role: 'Control token for Apple intelligence features; ordinary Applebot search crawling is separate.', follows: 'n/a' },
    { token: 'CCBot', owner: 'Common Crawl', kind: 'Training', role: 'Builds the public Common Crawl corpus that many models train on.', follows: 'yes' },
    { token: 'PerplexityBot', owner: 'Perplexity', kind: 'Search', role: 'Indexes pages for Perplexity answers and citations.', follows: 'yes' },
    { token: 'Perplexity-User', owner: 'Perplexity', kind: 'User fetch', role: 'Fetches on a user request; may not follow robots.txt.', follows: 'sometimes' },
    { token: 'meta-externalagent', owner: 'Meta', kind: 'Training', role: 'Meta AI training and indexing.', follows: 'yes' },
    { token: 'meta-webindexer', owner: 'Meta', kind: 'Search', role: 'Indexes pages for Meta AI search.', follows: 'not stated' },
    { token: 'Amazonbot', owner: 'Amazon', kind: 'Training', role: 'Feeds Alexa and Amazon AI features.', follows: 'yes' },
    { token: 'Amzn-SearchBot', owner: 'Amazon', kind: 'Search', role: 'Search crawler for Alexa answers.', follows: 'yes' },
    { token: 'Amzn-User', owner: 'Amazon', kind: 'User fetch', role: 'Fetches a page for an Alexa user request; may not follow robots.txt.', follows: 'sometimes' },
    { token: 'DuckAssistBot', owner: 'DuckDuckGo', kind: 'Search', role: 'Fetches sources for DuckDuckGo AI assist answers.', follows: 'yes' },
    { token: 'MistralAI-User', owner: 'Mistral', kind: 'User fetch', role: 'Fetches a page for a Mistral user request.', follows: 'not stated' },
    { token: 'Bytespider', owner: 'ByteDance', kind: 'Training', role: 'ByteDance crawler. Public documentation is thin, and some site operators report it not following robots.txt.', follows: 'disputed' }
  ];

  var PRESETS = {
    search: {
      label: 'AI search yes, training no',
      star: 'allow',
      block: ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'meta-externalagent', 'Bytespider']
    },
    open: { label: 'Allow everything', star: 'allow', block: [] },
    closed: {
      label: 'Block all AI crawlers',
      star: 'allow',
      block: BOTS.map(function (b) { return b.token; })
    }
  };

  /* ==========================================================
     Parser and analysis
     ========================================================== */

  function parseRobots(text) {
    var res = { groups: [], sitemaps: [], issues: [], lineCount: 0 };
    var raw = String(text || '').replace(/^\uFEFF/, '');
    var lines = raw.split(/\r?\n/);
    res.lineCount = lines.length;
    var cur = null;

    lines.forEach(function (line, idx) {
      var n = idx + 1;
      var l = line.replace(/#.*$/, '').trim();
      if (!l) { cur = null; return; }

      var m = l.match(/^([A-Za-z][A-Za-z0-9_-]*)\s*:\s*(.*)$/);
      if (!m) {
        res.issues.push({ sev: 'err', text: 'Line ' + n + ' is not a "field: value" directive: "' + l + '". Crawlers skip malformed lines.' });
        return;
      }
      var field = m[1].toLowerCase();
      var val = m[2].trim();

      if (field === 'user-agent') {
        if (!val) {
          res.issues.push({ sev: 'err', text: 'Line ' + n + ': User-agent has no name after the colon.' });
          return;
        }
        if (!cur || cur.rules.length) {
          cur = { agents: [], rules: [], line: n };
          res.groups.push(cur);
        }
        cur.agents.push(val.toLowerCase());
        return;
      }

      if (field === 'sitemap') {
        res.sitemaps.push({ url: val, line: n });
        return;
      }

      if (!cur) {
        res.issues.push({ sev: 'warn', text: 'Line ' + n + ': the ' + m[1] + ' directive appears before any User-agent line, so no crawler reads it.' });
        cur = { agents: [], rules: [], line: n };
        res.groups.push(cur);
      }

      if (field === 'allow' || field === 'disallow') {
        cur.rules.push({ type: field, path: val, line: n });
        return;
      }
      if (field === 'crawl-delay') {
        cur.rules.push({ type: 'crawl-delay', path: val, line: n });
        return;
      }
      res.issues.push({ sev: 'warn', text: 'Line ' + n + ': unknown directive "' + m[1] + '". RFC 9309 defines only user-agent, allow and disallow; crawlers may ignore it.' });
    });

    return res;
  }

  function decide(rules) {
    var rootBlocked = false;
    var paths = [];
    var sawEmpty = false;
    rules.forEach(function (r) {
      if (r.type !== 'disallow') return;
      if (r.path === '/') { rootBlocked = true; return; }
      if (r.path === '') { sawEmpty = true; return; }
      paths.push(r.path);
    });
    if (rootBlocked) return { status: 'blocked', paths: paths };
    if (paths.length) return { status: 'partial', paths: paths };
    return { status: 'allowed', paths: [], emptyDisallow: sawEmpty };
  }

  function rulesFor(parsed, token) {
    var lower = token.toLowerCase();
    var named = parsed.groups.filter(function (g) { return g.agents.indexOf(lower) > -1; });
    if (named.length) {
      return {
        source: 'named',
        groups: named,
        rules: named.reduce(function (all, g) { return all.concat(g.rules); }, [])
      };
    }
    var wild = parsed.groups.filter(function (g) { return g.agents.indexOf('*') > -1; });
    if (wild.length) {
      return {
        source: 'wildcard',
        groups: wild,
        rules: wild.reduce(function (all, g) { return all.concat(g.rules); }, [])
      };
    }
    return { source: 'none', groups: [], rules: [] };
  }

  function statusLabel(src, dec) {
    var n = dec.paths ? dec.paths.length : 0;
    var via = src === 'wildcard' ? ' via *' : '';
    if (dec.status === 'blocked') return 'Blocked' + via;
    if (dec.status === 'partial') return 'Allowed' + via + ', ' + n + ' path' + (n === 1 ? '' : 's') + ' blocked';
    return 'Allowed' + via;
  }

  function badgeClass(status) {
    if (status === 'blocked') return 'is-bad';
    if (status === 'partial') return 'is-warn';
    return 'is-good';
  }

  var CANON = {};
  BOTS.forEach(function (b) { CANON[b.token.toLowerCase()] = b.token; });
  function displayAgent(a) {
    if (a === '*') return '* (everyone else)';
    return CANON[a] || a;
  }

  function analyze(text) {
    var parsed = parseRobots(text);
    var issues = parsed.issues.slice();
    var verdicts = [];

    BOTS.forEach(function (bot) {
      var r = rulesFor(parsed, bot.token);
      var dec = decide(r.rules);
      verdicts.push({
        token: bot.token,
        owner: bot.owner,
        kind: bot.kind,
        follows: bot.follows,
        source: r.source,
        status: dec.status,
        label: statusLabel(r.source, dec),
        paths: dec.paths,
        groups: r.groups
      });
    });

    var starRules = rulesFor(parsed, '*');
    var starDec = decide(starRules.rules);

    if (!trim(text)) {
      return { issues: [{ sev: 'info', text: 'The file is empty. An empty robots.txt allows everything.' }], verdicts: [], empty: true };
    }

    if (starDec.status === 'blocked') {
      var namedSearch = ['googlebot', 'bingbot'].filter(function (t) {
        return parsed.groups.some(function (g) { return g.agents.indexOf(t) > -1; });
      });
      issues.push({
        sev: namedSearch.length === 2 ? 'warn' : 'err',
        text: namedSearch.length === 2
          ? 'The wildcard group disallows everything, but Googlebot and Bingbot have groups of their own, so ordinary search still works. Every crawler you did not name — including new AI bots — cannot fetch anything.'
          : 'The wildcard group says "Disallow: /", which blocks every crawler that is not named in the file. Googlebot and Bingbot are not named here, so they are blocked too. If that is not what you meant, remove the root Disallow or add groups for Googlebot and Bingbot.'
      });
    }

    /* named-group trap: wildcard paths not repeated in named groups */
    var starPaths = [];
    starRules.groups.forEach(function (g) {
      g.rules.forEach(function (r) {
        if (r.type === 'disallow' && r.path && r.path !== '/') starPaths.push(r.path);
      });
    });
    var namedGroups = parsed.groups.filter(function (g) { return g.agents.indexOf('*') === -1 && g.agents.length; });
    if (starPaths.length && namedGroups.length) {
      namedGroups.forEach(function (g) {
        var own = g.rules.map(function (r) { return r.type + ' ' + r.path; });
        var missing = starPaths.filter(function (p) { return own.indexOf('disallow ' + p) === -1; });
        if (!missing.length) return;
        var rootBlocked = g.rules.some(function (r) { return r.type === 'disallow' && r.path === '/'; });
        if (rootBlocked) return;
        issues.push({
          sev: 'warn',
          text: 'Group for ' + g.agents.map(displayAgent).join(', ') + ' (line ' + g.line + ') does not repeat ' + missing.map(function (p) { return '"Disallow: ' + p + '"'; }).join(', ') + ' from the wildcard group. A named crawler reads only its own group (RFC 9309), so it may fetch ' + (missing.length > 1 ? 'those paths' : 'that path') + '. Copy the rule into the group.'
        });
      });
    }

    /* AI-specific notes */
    var gptBot = verdicts.filter(function (v) { return v.token === 'GPTBot'; })[0];
    var oai = verdicts.filter(function (v) { return v.token === 'OAI-SearchBot'; })[0];
    if (gptBot && oai && gptBot.status === 'blocked' && oai.status !== 'blocked') {
      issues.push({ sev: 'ok', text: 'Training is blocked while OAI-SearchBot stays allowed: ChatGPT search can still cite these pages.' });
    }
    if (gptBot && oai && gptBot.status !== 'blocked' && oai.status === 'blocked') {
      issues.push({ sev: 'info', text: 'GPTBot is allowed but OAI-SearchBot is blocked. That keeps pages in the training crawl while removing them from ChatGPT search answers, which is the opposite of most stores\' intent.' });
    }

    verdicts.forEach(function (v) {
      if (v.status === 'blocked' && v.token === 'Google-Extended') {
        issues.push({ sev: 'info', text: 'Google-Extended is blocked. That opts out of Gemini training and grounding outside Search; Google says Search ranking is unaffected.' });
      }
      if (v.status === 'blocked' && v.token === 'Applebot-Extended') {
        issues.push({ sev: 'info', text: 'Applebot-Extended is blocked. Ordinary Applebot search crawling and Siri suggestions are controlled by the Applebot rules, not this token.' });
      }
      if (v.status === 'blocked' && v.token === 'CCBot') {
        issues.push({ sev: 'info', text: 'CCBot is blocked, so these pages leave the Common Crawl corpus that many models train on. That is a training decision; it does not change what ChatGPT or Perplexity can cite today.' });
      }
      if (v.status === 'blocked' && v.kind === 'User fetch') {
        issues.push({ sev: 'warn', text: v.token + ' is blocked in robots.txt, but user-triggered fetchers often ignore robots.txt. A server or CDN rule is the only reliable block.' });
      }
    });

    if (!parsed.sitemaps.length) {
      issues.push({ sev: 'info', text: 'No Sitemap: line. It is optional, but one line helps every crawler that reads the file find the sitemap.' });
    } else if (parsed.sitemaps.length > 1) {
      issues.push({ sev: 'info', text: parsed.sitemaps.length + ' Sitemap: lines found. That is allowed; check each one returns 200.' });
    }
    parsed.sitemaps.forEach(function (s) {
      if (!/^https?:\/\//i.test(s.url)) {
        issues.push({ sev: 'warn', text: 'Line ' + s.line + ': the Sitemap value must be an absolute URL, not "' + s.url + '".' });
      } else if (/^http:/i.test(s.url)) {
        issues.push({ sev: 'warn', text: 'Line ' + s.line + ': the sitemap is listed over http. Use https to avoid a redirect.' });
      }
    });

    if (!namedGroups.some(function (g) { return g.agents.some(function (a) { return a !== '*'; }); })) {
      issues.push({ sev: 'info', text: 'No crawler is named in this file, so every AI crawler follows the wildcard group. That is a valid choice when you want one rule for all of them.' });
    }

    var lowerCheck = [];
    parsed.groups.forEach(function (g) {
      g.agents.forEach(function (a) {
        if (a !== a.toLowerCase()) lowerCheck.push(a);
      });
    });
    if (lowerCheck.length) {
      issues.push({ sev: 'info', text: 'User-agent names are matched case-insensitively, so mixed case (' + lowerCheck.slice(0, 3).join(', ') + ') is fine. Keeping one spelling makes the file easier to review.' });
    }

    var seenTokens = {};
    parsed.groups.forEach(function (g) {
      g.agents.forEach(function (a) {
        if (seenTokens[a]) {
          issues.push({ sev: 'info', text: 'There is more than one group for "' + displayAgent(a) + '" (lines ' + seenTokens[a] + ' and ' + g.line + '). Crawlers merge them; one group is easier to read.' });
        } else {
          seenTokens[a] = g.line;
        }
      });
    });

    parsed.groups.forEach(function (g) {
      var hasRootBlock = g.rules.some(function (r) { return r.type === 'disallow' && r.path === '/'; });
      var hasRootAllow = g.rules.some(function (r) { return r.type === 'allow' && r.path === '/'; });
      if (hasRootBlock && hasRootAllow) {
        issues.push({ sev: 'warn', text: 'Group for ' + g.agents.map(displayAgent).join(', ') + ' (line ' + g.line + ') has both "Allow: /" and "Disallow: /". Remove one; a file with both is read differently depending on how the crawler breaks the tie.' });
      }
      var emptyDisallow = g.rules.some(function (r) { return r.type === 'disallow' && r.path === ''; });
      if (emptyDisallow) {
        issues.push({ sev: 'info', text: 'Group for ' + g.agents.map(displayAgent).join(', ') + ' (line ' + g.line + ') has an empty "Disallow:" line, which means allow everything. That is valid; an empty value is not a block.' });
      }
    });

    var blockedCount = verdicts.filter(function (v) { return v.status === 'blocked'; }).length;
    var partialCount = verdicts.filter(function (v) { return v.status === 'partial'; }).length;
    var allowedCount = verdicts.length - blockedCount - partialCount;
    issues.push({
      sev: 'info',
      text: 'Of the ' + verdicts.length + ' AI crawlers tracked: ' + blockedCount + ' blocked, ' + partialCount + ' allowed with path exclusions, ' + allowedCount + ' allowed without restriction. Wildcard group is ' + (starDec.status === 'blocked' ? 'closed' : starDec.status === 'partial' ? 'partly closed' : 'open') + '.'
    });

    return { issues: issues, verdicts: verdicts, parsed: parsed, empty: false };
  }

  function tally(issues) {
    var c = { err: 0, warn: 0, ok: 0, info: 0 };
    issues.forEach(function (i) { c[i.sev] = (c[i.sev] || 0) + 1; });
    return c;
  }
  var ICONS = { err: '✕', warn: '!', ok: '✓', info: 'i' };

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

  function renderVerdicts(host, wrap, verdicts) {
    if (!host) return;
    host.innerHTML = '';
    if (verdicts.length && wrap) wrap.hidden = false;
    verdicts.forEach(function (v) {
      var li = document.createElement('li');
      var code = document.createElement('code');
      code.textContent = v.token;
      var badge = document.createElement('span');
      badge.className = 'badge ' + badgeClass(v.status);
      badge.textContent = v.label;
      li.appendChild(code);
      li.appendChild(badge);
      host.appendChild(li);
    });
  }

  /* ==========================================================
     TAB 1 — builder
     ========================================================== */

  var els = {
    site: $('#rb-site'),
    paths: $('#rb-paths'),
    star: $('#rb-star'),
    bots: $('#rb-bots'),
    count: $('#rb-count'),
    out: $('#rb-out'),
    status: $('#rb-status'),
    checks: $('#rb-checks')
  };

  var state = {
    preset: 'search',
    block: PRESETS.search.block.slice(),
    star: 'allow',
    site: '',
    paths: ''
  };

  function isBlocked(token) { return state.block.indexOf(token) > -1; }

  function load() {
    try {
      var raw = window.localStorage.getItem(STORE);
      if (!raw) return;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return;
      if (p.preset && PRESETS[p.preset]) state.preset = p.preset;
      if (Array.isArray(p.block)) {
        state.block = BOTS.filter(function (b) { return p.block.indexOf(b.token) > -1; }).map(function (b) { return b.token; });
      }
      if (p.star === 'block' || p.star === 'allow') state.star = p.star;
      state.site = trim(p.site);
      state.paths = trim(p.paths);
    } catch (e) { /* ignore */ }
  }

  function save() {
    try { window.localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  function applyPreset(name) {
    var p = PRESETS[name];
    if (!p) return;
    state.preset = name;
    state.block = p.block.slice();
    state.star = p.star;
    $$('.preset').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.preset === name);
    });
  }

  function renderBots() {
    if (!els.bots) return;
    els.bots.innerHTML = '';
    BOTS.forEach(function (bot) {
      var row = document.createElement('div');
      row.className = 'bot-row';

      var checkWrap = document.createElement('div');
      checkWrap.className = 'bot-check';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = 'bot-' + bot.token.toLowerCase().replace(/[^a-z0-9]/g, '-');
      cb.checked = isBlocked(bot.token);
      cb.setAttribute('aria-label', 'Block ' + bot.token);
      checkWrap.appendChild(cb);

      var name = document.createElement('label');
      name.className = 'bot-name';
      name.setAttribute('for', cb.id);
      name.innerHTML = '<code>' + bot.token + '</code><small>' + bot.owner + ' · ' + bot.kind + '</small>';

      var role = document.createElement('p');
      role.className = 'bot-role';
      role.innerHTML = '<b>' + (cb.checked ? 'Blocked' : 'Allowed') + '</b> — ' + bot.role;

      cb.addEventListener('change', function () {
        var idx = state.block.indexOf(bot.token);
        if (cb.checked && idx === -1) state.block.push(bot.token);
        if (!cb.checked && idx > -1) state.block.splice(idx, 1);
        state.preset = 'custom';
        $$('.preset').forEach(function (b) { b.classList.remove('is-active'); });
        role.innerHTML = '<b>' + (cb.checked ? 'Blocked' : 'Allowed') + '</b> — ' + bot.role;
        updateCount();
        build(true);
      });

      row.appendChild(checkWrap);
      row.appendChild(name);
      row.appendChild(role);
      els.bots.appendChild(row);
    });
    updateCount();
  }

  function updateCount() {
    if (!els.count) return;
    var blocked = state.block.length;
    els.count.innerHTML = '<b>' + blocked + '</b> blocked · <b>' + (BOTS.length - blocked) + '</b> allowed';
  }

  function parsePaths(raw) {
    return String(raw || '').split(/\r?\n/).map(function (p) { return trim(p); })
      .filter(function (p) { return p && p.charAt(0) === '/'; });
  }

  function siteRoot(input) {
    var v = trim(input);
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    var m = v.match(/^(https?:\/\/[^/?#]+)/i);
    return m ? m[1] : '';
  }

  function build(persist) {
    var lines = [];
    var paths = parsePaths(els.paths ? els.paths.value : state.paths);
    var root = siteRoot(els.site ? els.site.value : state.site);
    var preset = PRESETS[state.preset];

    lines.push('# robots.txt — Starlight SEO Lab AI crawler builder');
    if (root) lines.push('# Site: ' + root + '/');
    lines.push('# Policy: ' + (preset ? preset.label : 'Custom mix'));
    lines.push('# A crawler that matches a named group reads only that group (RFC 9309),');
    lines.push('# so path rules are repeated inside every group it applies to.');
    lines.push('');

    lines.push('User-agent: *');
    if (state.star === 'block') {
      lines.push('Disallow: /');
    } else {
      lines.push('Allow: /');
      paths.forEach(function (p) { lines.push('Disallow: ' + p); });
    }
    lines.push('');

    var blocked = [];
    var allowed = [];
    BOTS.forEach(function (bot) {
      if (isBlocked(bot.token)) blocked.push(bot);
      else allowed.push(bot);
    });

    blocked.forEach(function (bot) {
      lines.push('User-agent: ' + bot.token);
      lines.push('Disallow: /');
      lines.push('');
    });

    /* Allowed crawlers need an explicit group only when the wildcard is closed;
       with an open wildcard they already inherit allow. Paths are still repeated
       because a group that exists for any reason stops inheriting. */
    allowed.forEach(function (bot) {
      if (state.star !== 'block' && !paths.length) return;
      lines.push('User-agent: ' + bot.token);
      lines.push('Allow: /');
      paths.forEach(function (p) { lines.push('Disallow: ' + p); });
      lines.push('');
    });

    if (root) {
      lines.push('Sitemap: ' + root + '/sitemap.xml');
      lines.push('');
    }

    var text = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '\n');
    var pre = els.out ? (els.out.querySelector('code') || els.out) : null;
    if (pre) pre.textContent = text;

    var result = analyze(text);
    lastBuilt = text;

    if (els.checks) {
      els.checks.innerHTML = '';
      var shown = result.issues.filter(function (i) { return i.sev !== 'info'; }).slice(0, 6);
      if (!shown.length) {
        shown = [{ sev: 'ok', text: 'No conflicting rules. Each blocked crawler has its own Disallow: / group; the wildcard stays open for ordinary search.' }];
      }
      shown.forEach(function (item) {
        var li = document.createElement('li');
        li.className = item.sev === 'ok' ? 'ok' : item.sev;
        var ico = document.createElement('span');
        ico.className = 'ico';
        ico.setAttribute('aria-hidden', 'true');
        ico.textContent = ICONS[item.sev] || 'i';
        var span = document.createElement('span');
        span.textContent = item.text;
        li.appendChild(ico);
        li.appendChild(span);
        els.checks.appendChild(li);
      });
    }

    if (persist) save();
    return text;
  }

  var lastBuilt = '';

  /* ---------------------------------------------------------- builder events */

  $$('.preset').forEach(function (btn) {
    btn.addEventListener('click', function () {
      applyPreset(btn.dataset.preset);
      renderBots();
      build(true);
    });
  });

  if (els.star) {
    els.star.addEventListener('change', function () {
      state.star = els.star.value;
      state.preset = 'custom';
      $$('.preset').forEach(function (b) { b.classList.remove('is-active'); });
      build(true);
    });
  }

  if (els.site) {
    els.site.addEventListener('input', function () { state.site = els.site.value; build(true); });
  }
  if (els.paths) {
    els.paths.addEventListener('input', function () { state.paths = els.paths.value; build(true); });
  }

  var resetBtn = $('#rb-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      var name = PRESETS[state.preset] ? state.preset : 'search';
      applyPreset(name);
      renderBots();
      build(true);
      setStatus(els.status, 'Reset to “' + PRESETS[name].label + '”.');
    });
  }

  var copyBtn = $('#rb-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      copyText(lastBuilt, function (err) {
        if (err) { setStatus(els.status, 'Copy failed. Select the text and copy it manually.', true); return; }
        flash(copyBtn);
      });
    });
  }

  var dlBtn = $('#rb-download');
  if (dlBtn) {
    dlBtn.addEventListener('click', function () {
      download('robots.txt', lastBuilt);
      setStatus(els.status, 'Downloaded. Upload it so it answers at /robots.txt, then check the live copy in tab 2.');
    });
  }

  /* ==========================================================
     TAB 2 — checker
     ========================================================== */

  var input = $('#rb-input');
  var meta = $('#rb-meta');
  var issuesHost = $('#rb-issues');
  var tallyHost = $('#rb-tally');
  var verdictHost = $('#rb-verdicts');
  var verdictWrap = $('#rb-verdict-wrap');
  var reportBtn = $('#rb-copy-report');
  var lastReport = '';

  var TRAP = [
    '# Demo store robots.txt — deliberately contains one common trap',
    'User-agent: *',
    'Allow: /',
    'Disallow: /cart',
    'Disallow: /checkout',
    '',
    'User-agent: GPTBot',
    'Disallow: /',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: CCBot',
    'Disallow: /',
    '',
    'Sitemap: http://demo.example/sitemap.xml'
  ].join('\n');

  function updateMeta() {
    if (!meta || !input) return;
    var v = input.value;
    meta.innerHTML = '<span><b>' + v.length.toLocaleString() + '</b> characters</span><span><b>' + (v ? v.split(/\r?\n/).length : 0) + '</b> lines</span>';
  }

  function run() {
    if (!input || !trim(input.value)) {
      setStatus(els.status, 'Paste a robots.txt first.', true);
      return;
    }
    var result = analyze(input.value);
    renderTally(tallyHost, result.issues);
    renderIssues(issuesHost, result.issues);
    renderVerdicts(verdictHost, verdictWrap, result.verdicts);
    var c = tally(result.issues);
    lastReport = 'robots.txt check — ' + c.err + ' error(s), ' + c.warn + ' warning(s)\n\n' +
      result.issues.map(function (i) { return '[' + i.sev.toUpperCase() + '] ' + i.text; }).join('\n') +
      '\n\nEffective status:\n' + result.verdicts.map(function (v) { return v.token + ': ' + v.label; }).join('\n');
  }

  if (input) {
    input.addEventListener('input', function () {
      updateMeta();
      if (input.value.length > 40) run();
    });
  }

  var runBtn = $('#rb-run');
  if (runBtn) runBtn.addEventListener('click', run);

  var sampleBtn = $('#rb-sample');
  if (sampleBtn) {
    sampleBtn.addEventListener('click', function () {
      input.value = TRAP;
      updateMeta();
      run();
    });
  }

  var clearInput = $('#rb-clear-input');
  if (clearInput) {
    clearInput.addEventListener('click', function () {
      input.value = '';
      updateMeta();
      if (tallyHost) tallyHost.innerHTML = '';
      if (issuesHost) issuesHost.innerHTML = '<li class="issue info"><span class="ico">i</span><span class="body">Paste a file and press <b>Check file</b>.</span></li>';
      if (verdictWrap) verdictWrap.hidden = true;
      if (verdictHost) verdictHost.innerHTML = '';
      lastReport = '';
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
  if (els.site) els.site.value = state.site;
  if (els.paths) els.paths.value = state.paths;
  if (els.star) els.star.value = state.star;
  $$('.preset').forEach(function (b) {
    b.classList.toggle('is-active', b.dataset.preset === state.preset);
  });
  renderBots();
  build(false);
  updateMeta();
})();
