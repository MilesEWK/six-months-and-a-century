/* Six Months and a Century
   Every fact rendered on the page comes from data/cases.json.
   Missing values are shown as "UNKNOWN" — this script never fills gaps itself. */
(function () {
  'use strict';

  // Edit this when you change the site.
  var LAST_UPDATED = '2026-12-10';

  var DATA_URL = 'data/cases.json';
  var WORLD_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json';
  var UNKNOWN = 'UNKNOWN';

  var STAGES = ['Atrocity', 'Documentation', 'Suppression', 'Accountability'];

  var CATEGORIES = {
    documented: 'Documented, never formally addressed',
    destroyed: 'Records destroyed/hidden, later exposed',
    recognized: 'Formally recognized, contested'
  };


  // Comparison table columns -> case id (for swatches); holocaust has none
  var COMPARE_COLS = [
    { key: 'holocaust', label: 'Holocaust', caseId: null },
    { key: 'congo', label: 'Congo', caseId: 180 },
    { key: 'kenya', label: 'Kenya', caseId: 404 },
    { key: 'namibia', label: 'Namibia', caseId: 516 }
  ];

  // ISO 3166-1 numeric codes for African countries/territories
  var AFRICA_IDS = new Set([
    12, 24, 72, 108, 120, 132, 140, 148, 174, 178, 180, 204, 226, 231, 232, 262,
    266, 270, 288, 324, 384, 404, 426, 430, 434, 450, 454, 466, 478, 480, 504,
    508, 516, 562, 566, 624, 646, 678, 686, 690, 694, 706, 710, 716, 728, 729,
    732, 748, 768, 788, 800, 818, 834, 854, 894
  ]);
  // Features in world-atlas 110m that have no numeric id but are in Africa
  var AFRICA_NAMES = new Set(['Somaliland']);

  var data = null;
  var casesById = new Map();
  var lastTrigger = null;
  var currentId = null;

  var $ = function (id) { return document.getElementById(id); };

  // ---------- small helpers ----------

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function isBlank(v) {
    return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  }

  // Returns a node: the value, or a styled UNKNOWN
  function valueNode(v) {
    if (isBlank(v)) return el('span', { class: 'unknown', text: UNKNOWN });
    return document.createTextNode(String(v));
  }

  function badge() {
    return el('span', { class: 'badge', title: 'Not yet verified against a source', text: 'unverified' });
  }

  // URL -> dated citation ("Title, Outlet, date"), from every sourceTitle in the data
  // plus data.sourceTitles for sources not attached to an event. Falls back to the domain.
  var SOURCE_TITLES = {};
  function indexSourceTitles(d) {
    (function walk(o) {
      if (Array.isArray(o)) { o.forEach(walk); return; }
      if (!o || typeof o !== 'object') return;
      if (o.source && o.sourceTitle) SOURCE_TITLES[o.source] = o.sourceTitle;
      Object.keys(o).forEach(function (k) { if (k !== 'sourceTitles') walk(o[k]); });
    })(d);
    Object.keys(d.sourceTitles || {}).forEach(function (u) { SOURCE_TITLES[u] = d.sourceTitles[u]; });
  }
  function srcLabel(url) { return SOURCE_TITLES[url] || hostOf(url); }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
  }

  function sourceLink(url, labelPrefix) {
    var prefix = labelPrefix === undefined ? 'Source: ' : labelPrefix;
    if (isBlank(url)) {
      return el('span', { class: 'source' }, [prefix, el('span', { class: 'unknown', text: UNKNOWN })]);
    }
    return el('span', { class: 'source' }, [
      prefix,
      el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, [
        srcLabel(url),
        el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' })
      ])
    ]);
  }

  function stageClass(stage) {
    return 'stage-' + String(stage || '').toLowerCase();
  }

  function categoryLabel(cat) {
    return CATEGORIES[cat] || UNKNOWN;
  }

  function eventsByStage(c) {
    var groups = {};
    STAGES.forEach(function (s) { groups[s] = []; });
    (c.events || []).forEach(function (ev) {
      if (groups[ev.stage]) groups[ev.stage].push(ev);
      else {
        // Unknown stage label in data: keep it visible rather than dropping it
        groups[ev.stage] = groups[ev.stage] || [];
        groups[ev.stage].push(ev);
      }
    });
    return groups;
  }

  // ---------- header / footer ----------

  function renderHeader() {
    var meta = data.meta || {};
    if (!isBlank(meta.title)) {
      $('page-title').textContent = meta.title;
      document.title = meta.title;
    }
    $('research-question').replaceChildren(valueNode(meta.question));
    $('framing').replaceChildren(valueNode(meta.framing));
  }

  function renderFooter() {
    var t = $('last-updated');
    t.setAttribute('datetime', LAST_UPDATED);
    var d = new Date(LAST_UPDATED + 'T00:00:00Z');
    t.textContent = isNaN(d) ? LAST_UPDATED
      : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }

  // ---------- legend ----------

  function renderLegend() {
    var ul = $('legend');
    ul.replaceChildren();
    data.cases.forEach(function (c) {
      var btn = el('button', {
        type: 'button',
        class: 'legend-btn',
        'data-id': c.id,
        'aria-haspopup': 'dialog',
        'aria-label': categoryLabel(c.category) + ': ' + (c.modernName || UNKNOWN) + '. Open record.'
      }, [
        el('span', { class: 'swatch ' + c.category, 'aria-hidden': 'true' }),
        el('span', null, [
          categoryLabel(c.category),
          el('span', { class: 'legend-country', text: c.modernName || UNKNOWN })
        ])
      ]);
      btn.addEventListener('click', function () { openPanel(c.id, btn); });
      ul.appendChild(el('li', null, [btn]));
    });
  }

  // ---------- map ----------

  function setStatus(msg, isError) {
    var s = $('map-status');
    s.textContent = msg || '';
    s.classList.toggle('is-error', !!isError);
  }

  function renderMap(world) {
    var svg = d3.select('#map');
    var W = 600, H = 640;
    svg.attr('viewBox', '0 0 ' + W + ' ' + H).attr('preserveAspectRatio', 'xMidYMid meet');

    var all = topojson.feature(world, world.objects.countries).features;
    var africa = all.filter(function (f) {
      var id = f.id === undefined ? NaN : +f.id;
      return AFRICA_IDS.has(id) || AFRICA_NAMES.has(f.properties && f.properties.name);
    });

    var projection = d3.geoMercator().fitExtent([[12, 12], [W - 12, H - 12]],
      { type: 'FeatureCollection', features: africa });
    var path = d3.geoPath(projection);

    var others = africa.filter(function (f) { return !casesById.has(+f.id); });
    var cases = africa.filter(function (f) { return casesById.has(+f.id); });

    // Non-interactive background countries
    svg.append('g')
      .attr('aria-hidden', 'true')
      .selectAll('path')
      .data(others)
      .join('path')
      .attr('class', 'country')
      .attr('d', path);

    // Interactive case countries, drawn last so their outlines sit on top
    var g = svg.append('g');
    g.selectAll('path')
      .data(cases)
      .join('path')
      .attr('class', function (f) { return 'country case ' + casesById.get(+f.id).category; })
      .attr('d', path)
      .attr('data-id', function (f) { return +f.id; })
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-haspopup', 'dialog')
      .attr('aria-label', function (f) {
        var c = casesById.get(+f.id);
        return (c.modernName || UNKNOWN) + ', historically ' + (c.historicalName || UNKNOWN) +
          '. ' + categoryLabel(c.category) + '. Open record.';
      })
      .on('mouseenter', function (event, f) { showTooltip(f, event); })
      .on('mousemove', function (event, f) { showTooltip(f, event); })
      .on('mouseleave', hideTooltip)
      .on('focus', function (event, f) { showTooltip(f, null, this); })
      .on('blur', hideTooltip)
      .on('click', function (event, f) { openPanel(+f.id, this); })
      .on('keydown', function (event, f) {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
          event.preventDefault();
          openPanel(+f.id, this);
        }
      });

    var missing = data.cases.filter(function (c) {
      return !cases.some(function (f) { return +f.id === c.id; });
    });
    if (missing.length) {
      setStatus('Not found on the base map: ' + missing.map(function (c) { return c.modernName; }).join(', ') +
        '. Use the legend below to open those records.', true);
    } else {
      setStatus('');
    }
    if (currentId !== null) markSelected(currentId);
  }

  function showTooltip(f, event, node) {
    var c = casesById.get(+f.id);
    if (!c) return;
    var tip = $('tooltip');
    var frame = tip.parentNode.getBoundingClientRect();
    var x, y;
    if (event) {
      x = event.clientX - frame.left;
      y = event.clientY - frame.top;
    } else {
      var b = node.getBoundingClientRect();
      x = b.left + b.width / 2 - frame.left;
      y = b.top + b.height / 2 - frame.top;
    }
    tip.replaceChildren(
      el('strong', { text: c.modernName || UNKNOWN }),
      el('span', { text: c.historicalName || UNKNOWN })
    );
    // Keep inside the frame horizontally
    x = Math.max(110, Math.min(frame.width - 110, x));
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.hidden = false;
  }

  function hideTooltip() { $('tooltip').hidden = true; }

  function markSelected(id) {
    d3.select('#map').classed('has-selection', id !== null);
    d3.selectAll('#map .country.case')
      .classed('is-selected', function (f) { return +f.id === id; })
      .attr('aria-expanded', function (f) { return +f.id === id ? 'true' : 'false'; });
  }

  // ---------- motion (GSAP); everything still works without it ----------

  function hasGsap() { return typeof gsap !== 'undefined'; }
  function motionOK() { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function isSheet() { return window.matchMedia('(max-width: 899.98px)').matches; }

  // Record reveal. Highlight on the map (CSS) and the record land together:
  // one entrance per container, no stagger (people open these again and again).
  function revealRecord(isNew) {
    if (!hasGsap() || !motionOK()) return;
    var panel = $('panel'), content = $('panel-content');
    var midExit = gsap.isTweening(panel);   // reopened while the sheet was leaving
    gsap.killTweensOf([panel, content]);
    if (isSheet() && (isNew || midExit)) {
      // Bottom sheet rises from the edge it lives on; its content is already there.
      // If it was mid-exit, it turns around from where it is instead of jumping.
      var to = { yPercent: 0, duration: 0.32, ease: 'power3.out', clearProps: 'transform' };
      if (midExit) gsap.to(panel, to); else gsap.fromTo(panel, { yPercent: 100 }, to);
    } else {
      gsap.set(panel, { clearProps: 'transform' });
      // Same container, new record: the content settles in place
      gsap.fromTo(content, { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'opacity,visibility,transform' });
    }
  }

  // Returns true if it will hide the panel itself when the exit finishes
  function dismissRecord(done) {
    if (!hasGsap() || !motionOK() || !isSheet()) return false;
    var panel = $('panel');
    gsap.killTweensOf(panel);
    gsap.to(panel, { yPercent: 100, duration: 0.2, ease: 'power2.in', onComplete: function () {
      gsap.set(panel, { clearProps: 'transform' });
      done();
    } });
    return true;
  }

  // The Gap: every bar grows at the same rate (years per second), so the
  // Holocaust row lands almost at once while the colonial rows keep running.
  var GAP_YEARS_PER_SEC = 45;
  function animateGap(chart) {
    if (!hasGsap() || typeof ScrollTrigger === 'undefined') return;
    gsap.registerPlugin(ScrollTrigger);
    var mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', function () {
      var tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { trigger: chart, start: 'top 75%', once: true }
      });
      chart.querySelectorAll('.gap-row').forEach(function (row) {
        var bar = row.querySelector('.gap-bar');
        if (!bar) return;
        var d = Math.max(0.12, (parseFloat(row.getAttribute('data-years')) || 0) / GAP_YEARS_PER_SEC);
        // Lead: the bar. Its acknowledgment dot and number land on its arrival.
        tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: d }, 0);
        tl.fromTo(row.querySelectorAll('.gap-dot-end, .gap-num'),
          { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: 'power1.out' }, Math.max(0, d - 0.04));
      });
      return function () { tl.progress(1); };
    });
  }

  // ---------- Figure 1: one timeline with all four cases (its own page, #the-wait) ----------
  // Bars run from each case's end year to its first acknowledgment (data.gap.rows).
  // Markers are the dated events from data.cases[].events (and the Holocaust row's
  // own events): Documentation = record made, Suppression = destroyed or hidden,
  // Accountability = trial or acknowledgment. Undated or decade-only events are left
  // out unless they carry a "plotYear".
  //
  // Motion is deliberately plain: a continuous floating-point year drives the playhead
  // and bars in one requestAnimationFrame loop; the clock slows near clusters of events
  // and through 1945; markers fade in (opacity, scale 0.85 -> 1, 180ms). No springs.
  var FIG_LANES = [
    { key: 'holocaust', match: 'Holocaust', sub: 'Germany' },
    { key: 'congo', match: 'Congo', sub: 'Leopold II, then Belgium' },
    { key: 'namibia', match: 'Namibia', sub: 'Germany' },
    { key: 'kenya', match: 'Kenya', sub: 'Britain' }
  ];
  var STAGE_LABEL = {
    Documentation: 'Record made',
    Suppression: 'Record destroyed or hidden',
    Accountability: 'Trial or acknowledgment'
  };
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var SVGNS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  // "Nov 20, 1945" -> 1945.83; "1908" -> 1908; "1950s" or a range -> null
  function datePos(str, fallback) {
    if (typeof str !== 'string') return fallback;
    var ys = str.match(/\d{4}/g);
    if (!ys || ys.length !== 1 || /\d{4}s/.test(str)) return fallback;
    var y = +ys[0], low = str.toLowerCase(), m = -1;
    MONTHS.forEach(function (name, i) { if (m < 0 && new RegExp('\\b' + name).test(low)) m = i; });
    if (m >= 0) return y + m / 12 + 0.04;
    if (/end of/.test(low)) return y + 0.9;
    return y;
  }
  // One family of round marks, read in order: open = a record exists, solid = the record
  // was destroyed or hidden, half-filled crimson = the wrong was answered (trial or acknowledgment).
  function stageShape(stage) {
    return stage === 'Suppression' ? 'solid' : stage === 'Accountability' ? 'target' : 'open';
  }
  // Every mark carries a paper-coloured halo so neighbours stay separable on a bar.
  function shapeSvg(kind, parent, cx, cy, s) {
    if (kind === 'solid') return sv('circle', { class: 'mk-shape', cx: cx, cy: cy, r: s, fill: '#111111', stroke: '#FFFFFF', 'stroke-width': 2 }, parent);
    if (kind === 'target') {
      var o = sv('circle', { class: 'mk-shape', cx: cx, cy: cy, r: s, fill: '#FFFFFF', stroke: '#8C2D19', 'stroke-width': 2 }, parent);
      sv('path', { class: 'mk-dot', d: 'M' + cx + ' ' + (cy - s) + 'A' + s + ' ' + s + ' 0 0 0 ' + cx + ' ' + (cy + s) + 'Z', fill: '#8C2D19' }, parent);
      return o;
    }
    return sv('circle', { class: 'mk-shape', cx: cx, cy: cy, r: s, fill: '#FFFFFF', stroke: '#111111', 'stroke-width': 2 }, parent);
  }
  function iconNode(kind) {
    var s = sv('svg', { viewBox: '0 0 16 16', class: 'lg-icon', 'aria-hidden': 'true' });
    if (kind === 'solid') sv('circle', { cx: 8, cy: 8, r: 5.5, fill: 'currentColor' }, s);
    else if (kind === 'target') { sv('circle', { cx: 8, cy: 8, r: 5.5, fill: 'none', stroke: '#8C2D19', 'stroke-width': 2 }, s); sv('path', { d: 'M8 2.5A5.5 5.5 0 0 0 8 13.5Z', fill: '#8C2D19' }, s); }
    else sv('circle', { cx: 8, cy: 8, r: 5.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }, s);
    return s;
  }
  // cubic-bezier(x1, y1, x2, y2) as a function of progress, same curve as CSS.
  function cubicBezier(x1, y1, x2, y2) {
    function A(a1, a2) { return 1 - 3 * a2 + 3 * a1; }
    function B(a1, a2) { return 3 * a2 - 6 * a1; }
    function C(a1) { return 3 * a1; }
    function at(t, a1, a2) { return ((A(a1, a2) * t + B(a1, a2)) * t + C(a1)) * t; }
    function slope(t, a1, a2) { return 3 * A(a1, a2) * t * t + 2 * B(a1, a2) * t + C(a1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x;
      for (var i = 0; i < 6; i++) {
        var sl = slope(t, x1, x2);
        if (Math.abs(sl) < 1e-6) break;
        t -= (at(t, x1, x2) - x) / sl;
      }
      if (!(t >= 0 && t <= 1) || Math.abs(at(t, x1, x2) - x) > 1e-4) {
        t = x;
        for (var j = 0; j < 40; j++) {
          var v = at(t, x1, x2);
          if (Math.abs(v - x) < 1e-6) break;
          if (v < x) lo = t; else hi = t;
          t = (lo + hi) / 2;
        }
      }
      return at(t, y1, y2);
    };
  }
  var EASE_OUT = cubicBezier(0.16, 1, 0.3, 1);
  var PLAY_ICONS = {
    play: 'M5 3.5v9l8-4.5z',
    pause: 'M4.5 3.5h2.5v9H4.5zM9 3.5h2.5v9H9z',
    replay: 'M8 3a5 5 0 1 1-4.33 2.5l1.3.75A3.5 3.5 0 1 0 8 4.5V7L4.5 3.75 8 .5z'
  };

  function initFigure() {
    var page = $('the-wait'), chart = $('fig-chart'), stage = $('fig-stage');
    if (!page || !chart || !stage) return;
    var rows = (data.gap || {}).rows || [];
    var lanes = FIG_LANES.map(function (L) {
      var r = rows.filter(function (x) { return x.case === L.match; })[0];
      if (!r || typeof r.endYear !== 'number' || typeof r.ackYear !== 'number') return null;
      var c = (data.cases || []).filter(function (x) { return String(x.modernName || '').indexOf(L.match) >= 0; })[0];
      var evs = (c ? c.events : r.events) || [];
      var end = datePos(r.endLabel, r.endYear), ack = datePos(r.ackLabel, r.ackYear);
      if (Math.floor(end) !== r.endYear) end = r.endYear;
      if (Math.floor(ack) !== r.ackYear) ack = r.ackYear;
      if (ack <= end) ack = end + 0.5;
      var events = evs.filter(function (e) { return e.stage !== 'Atrocity'; }).map(function (e) {
        var y = typeof e.plotYear === 'number' ? e.plotYear : datePos(e.date, null);
        return y === null ? null : { y: y, e: e, lane: L, kind: stageShape(e.stage) };
      }).filter(Boolean).sort(function (a, b) { return a.y - b.y; });
      return { L: L, r: r, end: end, ack: ack, events: events };
    }).filter(Boolean);
    if (!lanes.length) return;

    var all = [];
    lanes.forEach(function (ln) { ln.events.forEach(function (ev) { ev.ln = ln; all.push(ev); }); });
    all.sort(function (a, b) { return a.y - b.y || FIG_LANES.indexOf(a.lane) - FIG_LANES.indexOf(b.lane); });
    all.forEach(function (ev, i) { ev.i = i; });
    var first = Math.min.apply(null, lanes.map(function (l) { return l.end; })) - 2;
    // Run to the last acknowledgment or the last event, whichever is later, so every marker appears
    var last = Math.min(2025, Math.max.apply(null, lanes.map(function (l) { return l.ack; }).concat(all.map(function (ev) { return ev.y; }))) + 0.6);
    var X0 = 1900, X1 = 2025;

    // Table 1
    $('fig-table-body').replaceChildren.apply($('fig-table-body'), lanes.map(function (ln) {
      var tr = el('tr', null, [
        el('th', { scope: 'row' }, [el('i'), ln.r.case || UNKNOWN]),
        el('td', { 'data-l': 'Responsible state', text: ln.L.sub }),
        el('td', { 'data-l': 'Atrocity ended', text: ln.r.endLabel || UNKNOWN }),
        el('td', { 'data-l': 'First acknowledgment', text: ln.r.ackLabel || UNKNOWN }),
        el('td', { class: 'num', text: ln.r.gapText || UNKNOWN })
      ]);
      tr.style.setProperty('--c', 'var(--c-' + ln.L.key + ')');
      ln.tr = tr;
      return tr;
    }));

    // Log: every plotted event, in date order. The date button shows it on the chart.
    var logEl = $('fig-log');
    logEl.replaceChildren();
    all.forEach(function (ev) {
      var src = ev.e.source;
      var go = el('button', { type: 'button', class: 'lg-year', 'aria-label': 'Show on the chart: ' + (ev.e.date || Math.floor(ev.y)) + ', ' + ev.lane.match,
        text: isBlank(ev.e.date) ? String(Math.floor(ev.y)) : ev.e.date });
      go.addEventListener('click', function () {
        $('fig-card').scrollIntoView({ block: 'start', behavior: motionOK() ? 'smooth' : 'auto' });
        goToEvent(ev);
      });
      var li = el('li', { id: 'fig-ev-' + ev.i }, [
        go,
        el('span', { class: 'lg-case' }, [el('i'), ev.lane.match]),
        iconNode(ev.kind),
        el('span', { class: 'lg-text' }, [ev.e.text || UNKNOWN,
          isBlank(src) ? null : el('span', { class: 'lg-src' }, ['Source: ', el('a', { href: src, target: '_blank', rel: 'noopener noreferrer', text: srcLabel(src) })])])
      ]);
      li.style.setProperty('--c', 'var(--c-' + ev.lane.key + ')');
      ev.li = li;
      logEl.appendChild(li);
    });

    // Log filters: one case and one type at a time; the two combine (case AND type).
    var fCase = 'all', fType = 'all';
    var caseOpts = [{ v: 'all', t: 'All cases' }].concat(lanes.map(function (ln) {
      return { v: ln.L.key, t: ln.r.case, sw: ln.L.key };
    }));
    var typeOpts = [{ v: 'all', t: 'All types' }].concat(['Documentation', 'Suppression', 'Accountability'].map(function (st) {
      return { v: st, t: STAGE_LABEL[st], icon: stageShape(st) };
    }));
    function filterButtons(box, opts, get, set) {
      var btns = opts.map(function (o) {
        var b = el('button', { type: 'button', class: 'flt-btn', 'aria-pressed': o.v === get() ? 'true' : 'false' }, [
          o.sw ? el('i', { style: '--c: var(--c-' + o.sw + ')' }) : o.icon ? iconNode(o.icon) : null, o.t]);
        b.addEventListener('click', function () {
          set(o.v);
          btns.forEach(function (x, i) { x.setAttribute('aria-pressed', opts[i].v === get() ? 'true' : 'false'); });
          applyFilters();
        });
        return b;
      });
      box.replaceChildren.apply(box, btns);
      return btns;
    }
    var caseBtns = filterButtons($('flt-case'), caseOpts, function () { return fCase; }, function (v) { fCase = v; });
    var typeBtns = filterButtons($('flt-type'), typeOpts, function () { return fType; }, function (v) { fType = v; });
    function applyFilters() {
      var n = 0;
      all.forEach(function (ev) {
        var show = (fCase === 'all' || ev.lane.key === fCase) && (fType === 'all' || ev.e.stage === fType);
        ev.li.hidden = !show;
        if (show) n++;
      });
      var parts = [];
      if (fCase !== 'all') parts.push(caseOpts.filter(function (o) { return o.v === fCase; })[0].t);
      if (fType !== 'all') parts.push(STAGE_LABEL[fType].toLowerCase());
      $('fig-log-count').textContent = n === all.length ? 'Showing all ' + n + ' events.' :
        'Showing ' + n + ' of ' + all.length + ' events: ' + parts.join(', ') + '.';
      $('fig-log-empty').hidden = n > 0;
    }
    $('flt-reset').addEventListener('click', function () {
      fCase = 'all'; fType = 'all';
      caseBtns.forEach(function (x, i) { x.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'); });
      typeBtns.forEach(function (x, i) { x.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'); });
      applyFilters();
    });
    applyFilters();

    var yearEl = $('fig-year'), capA = $('fig-cap-a'), capB = $('fig-cap-b'), srLive = $('fig-live');
    var range = $('fig-range'), playBtn = $('fig-play'), prevBtn = $('fig-prev'), nextBtn = $('fig-next'), allBtn = $('fig-all');
    var cite = $('fig-cite');
    range.min = String(first); range.max = String(last);

    // ---- playback clock: years per unit of time slow near dated events and through 1945 ----
    var keyYears = all.map(function (ev) { return ev.y; });
    lanes.forEach(function (ln) { keyYears.push(ln.end, ln.ack); });
    // Speed changes are broad and capped so the motion never lurches: wide bells around
    // events (at most ~2x slower), a longer, softer slowdown through 1945, and an ease
    // in and out at the two ends of the timeline.
    function weight(y) {
      var s = 0;
      for (var i = 0; i < keyYears.length; i++) { var d = (y - keyYears[i]) / 2.2; if (d > -4 && d < 4) s += Math.exp(-d * d); }
      var n = (y - 1945.6) / 1.6, a = (y - first) / 2.5, z = (y - last) / 2.5;
      return 1 + 0.55 * (1 - Math.exp(-s)) * 2 + 4 * Math.exp(-n * n) + 1.5 * Math.exp(-a * a) + 1.5 * Math.exp(-z * z);
    }
    var STEP = 0.05, prof = [], acc = 0;
    for (var py = first; py < last; py += STEP) { prof.push(acc); acc += STEP * weight(py + STEP / 2); }
    prof.push(acc);
    var MS_PER_UNIT = 20000 / acc;
    function msAt(y) {
      var f = (Math.max(first, Math.min(last, y)) - first) / STEP, i = Math.min(prof.length - 2, Math.floor(f));
      return (prof[i] + (prof[i + 1] - prof[i]) * (f - i)) * MS_PER_UNIT;
    }
    function yearAt(ms) {
      var u = ms / MS_PER_UNIT;
      if (u <= 0) return first;
      if (u >= prof[prof.length - 1]) return last;
      var lo = 0, hi = prof.length - 1;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (prof[mid] <= u) lo = mid; else hi = mid; }
      return Math.min(last, first + STEP * (lo + (u - prof[lo]) / (prof[hi] - prof[lo])));
    }

    var P = last, built = null, isStatic = false;
    var pinned = null, hovered = null;   // items: { ev } or { ln }

    // ---- caption: fixed-height block, two layers cross-fading over 200ms ----
    var capFront = capA, capBack = capB, capKey = null;
    function setCaption(key, nodes) {
      if (key === capKey) return;
      capKey = key;
      capBack.replaceChildren.apply(capBack, nodes);
      capBack.classList.add('is-on');
      capFront.classList.remove('is-on');
      var t = capFront; capFront = capBack; capBack = t;
    }
    function evCaption(ev) {
      return [el('span', { class: 'cap-date', text: ev.e.date || String(Math.floor(ev.y)) }),
        el('span', { class: 'cap-case' }, [el('i', { style: '--c: var(--c-' + ev.lane.key + ')' }), ev.lane.match]),
        document.createTextNode(ev.e.text || UNKNOWN)];
    }
    function announce(text) { srLive.textContent = text; }
    function evSentence(ev) {
      return (ev.e.date || Math.floor(ev.y)) + '. ' + ev.lane.match + '. ' + (STAGE_LABEL[ev.e.stage] || '') + ': ' + (ev.e.text || UNKNOWN) +
        (ev.e.sourceTitle ? ' Source: ' + ev.e.sourceTitle + '.' : '');
    }

    function build() {
      var W = chart.clientWidth, H = chart.clientHeight;
      if (!W || !H) return;
      var narrow = W < 700;
      var L = narrow ? 6 : 168, R = narrow ? 10 : 112, T = 46, B = 8;
      var laneH = (H - T - B) / lanes.length;
      // Narrow: each lane is a label band (name, state, duration) over a plot band.
      // Gridlines and the playhead run only through the plot bands, never through text.
      var LABEL_H = 46;
      var band = function (li) {
        var top = T + laneH * li;
        return narrow ? { y1: top + LABEL_H, y2: top + laneH - 4, top: top } : { y1: T - 6, y2: H - B, top: top };
      };
      var bands = lanes.map(function (_, li) { return band(li); });
      var gridSpans = narrow ? bands : [{ y1: T - 6, y2: H - B }];
      var x = function (y) { return L + (y - X0) / (X1 - X0) * (W - L - R); };
      var crisp = function (v) { return Math.round(v) + 0.5; };
      var pxYear = (W - L - R) / (X1 - X0);
      var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Timeline, 1900 to 2025, of the wait for acknowledgment in four cases' });
      chart.replaceChildren(svg);   // attached first so text can be measured
      var defs = sv('defs', null, svg);
      var pat = sv('pattern', { id: 'fig-years', patternUnits: 'userSpaceOnUse', x: x(X0), y: 0, width: pxYear, height: 10 }, defs);
      sv('rect', { x: 0, y: 0, width: Math.max(0.8, Math.min(1.2, pxYear * 0.18)), height: 10, fill: 'rgba(255,255,255,0.42)' }, pat);

      // Axis: hairline gridlines at decades, heavier at half-centuries
      var step = narrow ? 25 : 10;
      var axis = sv('g', { class: 'tick', 'aria-hidden': 'true' }, svg);
      for (var d = X0; d <= X1; d += step) {
        gridSpans.forEach(function (sp) {
          sv('line', { x1: crisp(x(d)), x2: crisp(x(d)), y1: sp.y1, y2: sp.y2, stroke: d % 50 === 0 ? '#D4D4D4' : '#EDEDED', 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, axis);
        });
        var tx = sv('text', { x: x(d), y: T - 12, 'text-anchor': d === X0 && narrow ? 'start' : d === X1 && narrow ? 'end' : 'middle' }, axis);
        tx.textContent = String(d);
      }

      var heads = sv('g', { 'aria-hidden': 'true' }, svg);
      if (narrow) {
        var hn = sv('text', { class: 'col-head', x: W, y: 12, 'text-anchor': 'end' }, heads); hn.textContent = 'Years until acknowledged';
        var ya = sv('text', { class: 'col-head', x: 0, y: 12 }, heads); ya.textContent = 'Case';
      } else {
        var h1 = sv('text', { class: 'col-head', x: W - R + 14, y: 12 }, heads); h1.textContent = 'Years until';
        var h2 = sv('text', { class: 'col-head', x: W - R + 14, y: 26 }, heads); h2.textContent = 'acknowledged';
        var h3 = sv('text', { class: 'col-head', x: 0, y: 12 }, heads); h3.textContent = 'Case and state responsible';
        var ya2 = sv('text', { class: 'col-head', x: L - 26, y: T - 12, 'text-anchor': 'end' }, heads); ya2.textContent = 'Year';
      }

      // Row rules: a 1px divider between cases, so the eye tracks from name to duration
      var rows = sv('g', { class: 'row-rules', 'aria-hidden': 'true' }, svg);
      for (var ri = 1; ri < lanes.length; ri++) {
        var ry = crisp(T + laneH * ri);
        sv('line', { x1: 0, x2: W, y1: ry, y2: ry, stroke: '#EFEFEF', 'stroke-width': 1, 'shape-rendering': 'crispEdges' }, rows);
      }

      var cs = getComputedStyle(page);
      var parts = lanes.map(function (ln, li) {
        var bd = bands[li];
        var cy = narrow ? (bd.y1 + bd.y2) / 2 : T + laneH * li + laneH * 0.5;
        var g = sv('g', { class: 'lane' }, svg);
        var col = cs.getPropertyValue('--c-' + ln.L.key).trim() || '#111111';
        var tcol = cs.getPropertyValue('--t-' + ln.L.key).trim() || col;
        var began = typeof ln.r.startYear === 'number' ? 'Began ' + ln.r.startYear : '';
        var labels = sv('g', { 'aria-hidden': 'true' }, g);
        if (narrow) {
          var nm = sv('text', { class: 'lane-name', x: 0, y: bd.top + 20 }, labels); nm.textContent = ln.r.case;
          var sb = sv('text', { class: 'lane-sub', x: 0, y: bd.top + 37 }, labels); sb.textContent = ln.L.sub;
          if (began) { var bg = sv('text', { class: 'lane-began', x: sb.getComputedTextLength() + 10, y: bd.top + 37 }, labels); bg.textContent = began; }
        } else {
          var nm2 = sv('text', { class: 'lane-name', x: 0, y: cy - 9 }, labels); nm2.textContent = ln.r.case;
          var sb2 = sv('text', { class: 'lane-sub', x: 0, y: cy + 8 }, labels); sb2.textContent = ln.L.sub;
          if (began) { var bg2 = sv('text', { class: 'lane-began', x: 0, y: cy + 24 }, labels); bg2.textContent = began; }
        }
        sv('line', { x1: L, x2: W - R, y1: crisp(cy), y2: crisp(cy), stroke: '#C8C8C8', 'stroke-dasharray': '2 4', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' }, g);
        var bh = narrow ? 14 : 20;
        var barLabel = ln.r.case + ': ' + (ln.r.gapText || UNKNOWN) + ', from ' + (ln.r.endLabel || ln.r.endYear) + ' to ' + (ln.r.ackLabel || ln.r.ackYear) + '.';
        var bar = sv('rect', { class: 'bar', x: x(ln.end), y: cy - bh / 2, width: 0, height: bh, rx: 0, fill: col, 'shape-rendering': 'crispEdges', tabindex: '0', role: 'button', 'aria-label': barLabel }, g);
        var tex = sv('rect', { x: x(ln.end), y: cy - bh / 2, width: 0, height: bh, rx: 0, fill: 'url(#fig-years)', 'pointer-events': 'none' }, g);
        var lab = sv('text', { class: 'gap-label', y: narrow ? bd.top + 20 : cy + 5, x: narrow ? W : W - R + 14, 'text-anchor': narrow ? 'end' : 'start', 'aria-hidden': 'true' }, g);
        lab.style.fill = tcol;
        ln.cy = cy;
        wire(bar, { ln: ln });

        // Markers: a run of markers closer than MIN px apart fans out vertically from the
        // bar (0, above, below, further above, ...). Each keeps its true x, and a hairline
        // leader ties an offset marker back to its date on the bar.
        var MIN = 14, SP = narrow ? 14 : 17;
        var fan = [0, -1, 1, -2, 2];
        var clusters = [], cur = null;
        ln.events.forEach(function (ev) {
          var mx = x(ev.y);
          if (cur && mx - cur.lastX < MIN) { cur.items.push(ev); cur.lastX = mx; }
          else { cur = { items: [ev], lastX: mx }; clusters.push(cur); }
        });
        var mkLayer = sv('g', null, g);
        clusters.forEach(function (cl) {
          cl.items.forEach(function (ev, k) {
            var mx = x(ev.y), dy = (cl.items.length > 1 ? fan[k % fan.length] : 0) * SP;
            var mg = sv('g', { class: 'mk mk-' + ev.kind, tabindex: '0', role: 'button', 'aria-label': evSentence(ev) }, mkLayer);
            if (dy) sv('line', { class: 'mk-lead', x1: crisp(mx), x2: crisp(mx), y1: cy, y2: cy + dy, 'shape-rendering': 'crispEdges' }, mg);
            sv('circle', { class: 'mk-ring', cx: mx, cy: cy + dy, r: cl.items.length > 1 ? 9.5 : 12, fill: 'transparent' }, mg);
            shapeSvg(ev.kind, mg, mx, cy + dy, narrow ? 5 : 6);
            ev.node = mg; ev.ax = mx; ev.ay = cy + dy;
            wire(mg, { ev: ev });
          });
        });
        return { ln: ln, g: g, bar: bar, tex: tex, lab: lab, cy: cy };
      });

      var ph = sv('g', { class: 'playhead', 'aria-hidden': 'true' }, svg);
      // The playhead group is moved with a transform; narrow layouts draw one segment per plot band
      var phl = sv('path', { d: (narrow ? bands : [{ y1: T - 4, y2: H - B }]).map(function (sp) { return 'M0 ' + sp.y1 + 'V' + sp.y2; }).join('') }, ph);
      svg.addEventListener('click', function (e) {
        if (!e.target.closest('.mk, .bar')) unpin();
      });
      built = { svg: svg, x: x, parts: parts, phl: phl, ph: ph };
      update(P);
      refreshFocus();
    }

    // Hover / focus shows a card; click / Enter pins it. Anchor is in chart pixels.
    function wire(node, item) {
      node.addEventListener('mouseenter', function () { hovered = item; refreshFocus(); });
      node.addEventListener('mouseleave', function () { if (hovered === item) { hovered = null; refreshFocus(); } });
      node.addEventListener('focus', function () { hovered = item; refreshFocus(); });
      node.addEventListener('blur', function () { if (hovered === item) { hovered = null; refreshFocus(); } });
      node.addEventListener('click', function (e) { e.stopPropagation(); pin(item); });
      node.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(item); }
      });
    }
    function sameItem(a, b) { return !!a && !!b && (a.ev ? a.ev === b.ev : a.ln === b.ln); }
    function laneOf(item) { return item ? (item.ev ? item.ev.ln : item.ln) : null; }

    function pin(item) {
      stopAll();
      if (item.ev && item.ev.y > P + 1e-6) update(item.ev.y);   // never pin a hidden marker
      pinned = item;
      all.forEach(function (ev) { ev.li.classList.toggle('is-sel', !!item.ev && ev === item.ev); });
      if (item.ev) announce(evSentence(item.ev));
      else announce(item.ln.r.case + '. ' + (item.ln.r.note || ''));
      capKey = null;
      update(P);
      refreshFocus();
    }
    function unpin() {
      if (!pinned) return;
      pinned = null;
      all.forEach(function (ev) { ev.li.classList.remove('is-sel'); });
      capKey = null;
      update(P);
      refreshFocus();
    }

    // Dim the other cases and show the card for whatever is hovered, else what is pinned.
    function refreshFocus() {
      if (!built) return;
      var item = hovered || pinned, lane = laneOf(item);
      built.svg.classList.toggle('has-focus', !!lane);
      built.parts.forEach(function (pt) {
        pt.g.classList.toggle('is-active', pt.ln === lane);
        pt.ln.tr.classList.toggle('is-dim', !!lane && pt.ln !== lane);
      });
      all.forEach(function (ev) {
        if (ev.node) ev.node.classList.toggle('is-sel', !!item && sameItem(item, { ev: ev }));
      });
      built.parts.forEach(function (pt) { pt.bar.classList.toggle('is-sel', !!item && !item.ev && item.ln === pt.ln); });
      if (item) showCard(item); else hideCard();
    }

    function hideCard() { cite.classList.remove('is-on'); cite.setAttribute('aria-hidden', 'true'); }
    function showCard(item) {
      var isPinned = sameItem(item, pinned), ln = laneOf(item), nodes;
      var swatch = el('i', { style: '--c: var(--c-' + ln.L.key + ')' });
      var src, title;
      if (item.ev) {
        var e = item.ev.e;
        src = e.source; title = e.sourceTitle;
        nodes = [
          el('p', { class: 'cite-meta' }, [
            el('span', { class: 'cite-date', text: e.date || String(Math.floor(item.ev.y)) }),
            el('span', { class: 'cite-stage' }, [iconNode(item.ev.kind), STAGE_LABEL[e.stage] || e.stage])
          ]),
          el('p', { class: 'cite-case' }, [swatch, ln.r.case, el('span', { text: ' · ' + ln.L.sub })]),
          el('p', { class: 'cite-text', text: e.text || UNKNOWN })
        ];
      } else {
        src = ln.r.source; title = ln.r.sourceTitle;
        nodes = [
          el('p', { class: 'cite-meta' }, [
            el('span', { class: 'cite-date', text: ln.r.endYear + '–' + ln.r.ackYear }),
            el('span', { class: 'cite-stage', text: 'Wait: ' + (ln.r.gapText || UNKNOWN) })
          ]),
          el('p', { class: 'cite-case' }, [swatch, ln.r.case, el('span', { text: ' · ' + ln.L.sub })]),
          el('p', { class: 'cite-text', text: ln.r.note || UNKNOWN })
        ];
      }
      nodes.push(el('p', { class: 'cite-src' }, [
        el('span', { class: 'cite-src-k', text: 'Source' }),
        isBlank(src) ? el('span', { class: 'unknown', text: UNKNOWN }) :
          el('a', { href: src, target: '_blank', rel: 'noopener noreferrer' }, [title || srcLabel(src),
            el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' })])
      ]));
      if (isPinned) {
        var close = el('button', { type: 'button', class: 'cite-close', 'aria-label': 'Close citation', text: '×' });
        close.addEventListener('click', function (e) { e.stopPropagation(); unpin(); });
        nodes.unshift(close);
      }
      cite.replaceChildren.apply(cite, nodes);
      cite.classList.toggle('is-pinned', isPinned);
      cite.setAttribute('aria-hidden', 'false');
      placeCard(item);
      cite.classList.add('is-on');
    }
    function placeCard(item) {
      if (!item || !built) return;
      var a = item.ev ? { x: item.ev.ax, y: item.ev.ay } : { x: built.x(Math.min(P, item.ln.ack)), y: item.ln.cy };
      var W = chart.clientWidth, H = chart.clientHeight;
      var cw = cite.offsetWidth, ch = cite.offsetHeight;
      var left = a.x + 16;
      if (left + cw > W) left = a.x - 16 - cw;
      left = Math.max(0, Math.min(W - cw, left));
      var top = a.y - ch - 14;
      if (top < 0) top = a.y + 16;
      top = Math.max(0, Math.min(Math.max(0, H - ch), top));
      cite.style.left = Math.round(left) + 'px';
      cite.style.top = Math.round(top) + 'px';
    }

    function update(p) {
      P = Math.max(first, Math.min(last, p));
      var done = P >= last - 0.01;
      yearEl.textContent = isStatic ? '1900–2025' : String(Math.floor(P));
      range.value = String(P);
      range.style.setProperty('--p', ((P - first) / ((last - first) || 1) * 100).toFixed(2) + '%');
      range.setAttribute('aria-valuetext', isStatic ? 'All years' : String(Math.floor(P)));
      var passed = -1;
      all.forEach(function (ev) {
        var future = ev.y > P + 1e-6;
        if (!future) passed = ev.i;
        if (ev.node) ev.node.classList.toggle('is-future', future);
      });
      if (built) {
        var x = built.x;
        built.parts.forEach(function (pt) {
          var ln = pt.ln, to = Math.min(P, ln.ack), w = Math.max(0, x(to) - x(ln.end));
          if (P >= ln.end) w = Math.max(w, 3);
          pt.bar.setAttribute('width', w); pt.tex.setAttribute('width', w);
          var arrived = P >= ln.ack, started = P >= ln.end, n = Math.floor(to - ln.end);
          pt.lab.textContent = !started ? '' : arrived ? (ln.r.gapText || UNKNOWN) : (n < 1 ? 'months' : n + (n === 1 ? ' yr' : ' yrs'));
          pt.lab.setAttribute('opacity', arrived ? 1 : 0.72);
        });
        var px = x(Math.min(P, X1));
        built.phl.setAttribute('transform', 'translate(' + px + ' 0)');
        built.ph.classList.toggle('is-off', isStatic || done);
      }
      // Caption: the pinned event, else the latest event passed
      if (pinned && pinned.ev) setCaption('ev' + pinned.ev.i, evCaption(pinned.ev));
      else if (isStatic) setCaption('static', [el('span', { class: 'cap-date', text: 'All years' }),
        document.createTextNode(all.length + ' dated events across four cases. Hover or select a marker for its citation; use ← and → to step through them in order.')]);
      else if (passed >= 0) setCaption('ev' + passed, evCaption(all[passed]));
      else setCaption('none', [document.createTextNode('The wait begins.')]);
      page.classList.toggle('is-finished', done);
      syncButtons();
      if (pinned && built && cite.classList.contains('is-on') && !hovered) placeCard(pinned);
    }

    // ---- transport ----
    var raf = 0, tw = 0, playing = false;
    function stopAll() {
      if (raf) cancelAnimationFrame(raf);
      if (tw) cancelAnimationFrame(tw);
      raf = tw = 0;
      if (playing) { playing = false; syncButtons(); }
    }
    function setStatic(on) { isStatic = on; page.classList.toggle('is-static', on); capKey = null; }
    function play() {
      stopAll(); unpin(); setStatic(false);
      if (P >= last - 0.01) update(first);
      if (!motionOK()) { showAll(); return; }
      playing = true; syncButtons();
      var startMs = msAt(P), t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var y = yearAt(startMs + (ts - t0));
        update(y);
        if (y >= last - 1e-6) { raf = 0; playing = false; showAll(true); return; }
        raf = requestAnimationFrame(frame);
      }
      raf = requestAnimationFrame(frame);
    }
    function pause() {
      stopAll();
      var cur = all.filter(function (ev) { return ev.y <= P + 1e-6; }).pop();
      announce('Paused at ' + Math.floor(P) + '.' + (cur ? ' Latest event: ' + evSentence(cur) : ''));
    }
    function showAll(fromPlayback) {
      stopAll();
      if (!fromPlayback) unpin();
      setStatic(true);
      update(last);
      if (!fromPlayback) announce('Showing the complete chart, 1900 to 2025.');
    }
    // Glide the playhead to a year (420ms, decelerating), then run done().
    function tweenTo(y, done) {
      stopAll(); setStatic(false);
      if (!motionOK() || Math.abs(y - P) < 1e-3) { update(y); if (done) done(); return; }
      var from = P, t0 = null, D = 420;
      function f(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min(1, (ts - t0) / D);
        update(from + (y - from) * EASE_OUT(k));
        if (k < 1) tw = requestAnimationFrame(f); else { tw = 0; if (done) done(); }
      }
      tw = requestAnimationFrame(f);
    }
    function goToEvent(ev) {
      unpin();
      tweenTo(ev.y, function () { pin({ ev: ev }); });
    }
    function step(dir) {
      var target = null;
      if (pinned && pinned.ev) target = all[pinned.ev.i + dir] || null;
      else if (dir > 0) target = (P <= first + 1e-3 ? all[0] : all.filter(function (ev) { return ev.y > P + 1e-3; })[0]) || null;
      else target = all.filter(function (ev) { return ev.y < P - 1e-3; }).pop() || null;
      if (!target) {
        if (dir > 0) showAll(); else { unpin(); tweenTo(first); }
        return;
      }
      goToEvent(target);
    }
    function syncButtons() {
      var mode = playing ? 'pause' : P >= last - 0.01 ? 'replay' : 'play';
      if (playBtn.getAttribute('data-mode') !== mode) {
        playBtn.setAttribute('data-mode', mode);
        playBtn.querySelector('path').setAttribute('d', PLAY_ICONS[mode]);
        playBtn.querySelector('.fig-ctl-label').textContent = mode === 'pause' ? 'Pause' : mode === 'replay' ? 'Replay' : 'Play';
      }
      allBtn.setAttribute('aria-pressed', isStatic ? 'true' : 'false');
    }
    playBtn.addEventListener('click', function () {
      if (playing) pause(); else play();
    });
    prevBtn.addEventListener('click', function () { step(-1); });
    nextBtn.addEventListener('click', function () { step(1); });
    allBtn.addEventListener('click', function () { showAll(); });
    range.addEventListener('input', function () {
      stopAll(); unpin(); setStatic(false);
      var v = parseFloat(range.value);
      if (v >= last - 0.01) showAll(true); else update(v);
    });
    range.addEventListener('change', function () { announce('Year ' + Math.floor(P) + '.'); });

    // Keyboard: ← / → step between events anywhere on the figure page (the scrubber included),
    // Home / End jump to the start / complete chart, Escape closes a pinned citation.
    document.addEventListener('keydown', function (e) {
      if (!document.documentElement.classList.contains('view-visual')) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var t = e.target, tag = t && t.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && t.type !== 'range') || (t && t.isContentEditable)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
      else if ((e.key === 'Home' || e.key === 'End') && (t === range || page.contains(t) || t === document.body)) {
        e.preventDefault();
        if (e.key === 'Home') { unpin(); tweenTo(first); } else showAll();
      }
      else if (e.key === 'Escape' && pinned) { unpin(); }
    });

    window.addEventListener('beforeprint', function () {
      if (!document.documentElement.classList.contains('view-visual')) return;
      showAll(); hovered = null; hideCard(); build();
    });

    var ro = new ResizeObserver(function () { if (document.documentElement.classList.contains('view-visual')) build(); });
    ro.observe(chart);

    var shown = false;
    function routeFigure() {
      var on = location.hash === '#the-wait';
      document.documentElement.classList.toggle('view-visual', on);
      if (on && !shown) {
        window.scrollTo(0, 0);
        build();
        if (motionOK()) { setStatic(false); update(first); setTimeout(function () { if (!pinned && P <= first + 1e-3) play(); }, 450); }
        else showAll();
      }
      if (!on) {
        stopAll();
        if (shown) {
          var back = document.getElementById(decodeURIComponent(location.hash.slice(1)));
          if (back) back.scrollIntoView();
        }
      }
      shown = on;
    }
    window.addEventListener('hashchange', routeFigure);
    routeFigure();
  }

  function refreshScroll() {
    if (hasGsap() && typeof ScrollTrigger !== 'undefined') {
      requestAnimationFrame(function () { ScrollTrigger.refresh(); });
    }
  }

  // ---------- country panel ----------

  function renderTimeline(c) {
    var groups = eventsByStage(c);
    var stageNames = Object.keys(groups); // STAGES first (insertion order), then any unexpected ones

    var ol = el('ol', { class: 'timeline', 'aria-label': 'Timeline by stage' });
    stageNames.forEach(function (stage) {
      var items = groups[stage];
      var li = el('li', { class: 'stage ' + stageClass(stage) }, [
        el('span', { class: 'stage-marker' }, [el('span', { class: 'stage-dot', 'aria-hidden': 'true' }), stage])
      ]);
      if (!items.length) {
        li.appendChild(el('p', { class: 'stage-empty' }, [
          el('span', { class: 'unknown', text: UNKNOWN }),
          ' — no events listed for this stage in the data.'
        ]));
      } else {
        var inner = el('ol');
        items.forEach(function (ev) {
          var p = el('p', null, [valueNode(ev.text)]);
          if (ev.verify === true) p.appendChild(badge());
          inner.appendChild(el('li', { class: 'event' }, [
            el('span', { class: 'event-date' }, [valueNode(ev.date)]),
            p,
            sourceLink(ev.source)
          ]));
        });
        li.appendChild(inner);
      }
      ol.appendChild(li);
    });

    // Screen-reader table version of the same timeline
    var tbody = el('tbody');
    stageNames.forEach(function (stage) {
      groups[stage].forEach(function (ev) {
        tbody.appendChild(el('tr', null, [
          el('th', { scope: 'row', text: stage }),
          el('td', null, [valueNode(ev.date)]),
          el('td', null, [valueNode(ev.text)]),
          el('td', null, [isBlank(ev.source) ? valueNode('') :
            el('a', { href: ev.source, target: '_blank', rel: 'noopener noreferrer' }, [srcLabel(ev.source)])]),
          el('td', { text: ev.verify === true ? 'Unverified' : 'Sourced' })
        ]));
      });
    });
    var table = el('table', { class: 'visually-hidden' }, [
      el('caption', { text: 'Timeline for ' + (c.modernName || UNKNOWN) + ', as a table' }),
      el('thead', null, [el('tr', null, [
        el('th', { scope: 'col', text: 'Stage' }),
        el('th', { scope: 'col', text: 'Date' }),
        el('th', { scope: 'col', text: 'Event' }),
        el('th', { scope: 'col', text: 'Source' }),
        el('th', { scope: 'col', text: 'Status' })
      ])]),
      tbody
    ]);

    return el('section', { class: 'panel-section', 'aria-labelledby': 'panel-timeline-h' }, [
      el('h3', { id: 'panel-timeline-h', text: 'Timeline' }),
      ol,
      table
    ]);
  }

  function renderGap(c) {
    var start = c.gapStart, end = c.gapEnd;
    var ok = typeof start === 'number' && typeof end === 'number' && isFinite(start) && isFinite(end);
    var body;
    if (ok) {
      var n = end - start;
      body = [
        el('p', { class: 'gap-figure', text: String(n) }),
        el('p', { class: 'gap-desc', text: 'years from end of atrocities to first formal acknowledgment' }),
        el('p', { class: 'gap-range' }, ['End of atrocities: ' + start + ' · First formal acknowledgment: ' + end])
      ];
    } else {
      body = [
        el('p', { class: 'gap-figure' }, [el('span', { class: 'unknown', text: UNKNOWN })]),
        el('p', { class: 'gap-range' }, [
          'End of atrocities: ', valueNode(start), ' · First formal acknowledgment: ', valueNode(end)
        ])
      ];
    }
    return el('section', { class: 'panel-section', 'aria-labelledby': 'panel-gap-h' },
      [el('h3', { id: 'panel-gap-h', text: 'The Gap' })].concat(body));
  }

  function renderDiscrepancies(c) {
    var list = c.discrepancies || [];
    var sec = el('section', { class: 'panel-section', 'aria-labelledby': 'panel-disc-h' }, [
      el('h3', { id: 'panel-disc-h', text: 'Contested figures' })
    ]);
    if (!list.length) {
      sec.appendChild(el('p', null, [valueNode('')]));
      return sec;
    }
    list.forEach(function (d) {
      sec.appendChild(el('div', { class: 'disc' }, [
        el('h4', null, [valueNode(d.item)]),
        el('div', { class: 'disc-grid' }, [
          el('div', { class: 'disc-cell' }, [
            el('span', { class: 'disc-label', text: 'Source A' }), valueNode(d.a), sourceLink(d.aSource, '')
          ]),
          el('div', { class: 'disc-cell' }, [
            el('span', { class: 'disc-label', text: 'Source B' }), valueNode(d.b), sourceLink(d.bSource, '')
          ])
        ])
      ]));
    });
    return sec;
  }

  function renderPanel(c) {
    var meta = el('dl', { class: 'panel-meta' }, [
      el('dt', { text: 'Historical name' }), el('dd', null, [valueNode(c.historicalName)]),
      el('dt', { text: 'Colonizer' }), el('dd', null, [valueNode(c.colonizer)]),
      el('dt', { text: 'Years' }), el('dd', null, [valueNode(c.years)]),
      el('dt', { text: 'Furthest stage' }), el('dd', null, [
        el('span', { class: 'swatch ' + c.category, 'aria-hidden': 'true' }), categoryLabel(c.category)
      ])
    ]);

    $('panel-content').replaceChildren(
      el('p', { class: 'panel-eyebrow', text: 'Case record' }),
      el('h2', { id: 'panel-title' }, [valueNode(c.modernName)]),
      meta,
      renderTimeline(c),
      renderGap(c),
      renderDiscrepancies(c)
    );
  }

  function openPanel(id, trigger) {
    var c = casesById.get(id);
    if (!c) return;
    hideTooltip();
    lastTrigger = trigger || null;
    var panel = $('panel');
    var isNew = panel.hidden || currentId === null;
    currentId = id;
    renderPanel(c);
    panel.hidden = false;
    $('map-layout').classList.add('panel-open');
    markSelected(id);
    var inner = $('panel-inner');
    inner.scrollTop = 0;
    panel.scrollTop = 0;
    inner.focus({ preventScroll: isSheet() });
    revealRecord(isNew);
  }

  function closePanel() {
    var panel = $('panel');
    if (panel.hidden || currentId === null) return;
    var hide = function () { panel.hidden = true; $('map-layout').classList.remove('panel-open'); };
    if (!dismissRecord(hide)) hide();
    currentId = null;
    markSelected(null);
    if (lastTrigger && document.contains(lastTrigger)) {
      lastTrigger.focus();
    } else {
      $('map-heading').setAttribute('tabindex', '-1');
      $('map-heading').focus();
    }
    lastTrigger = null;
  }

  // ---------- The Gap panel ----------

  var GAP_AXIS = { from: 1900, to: 2025, step: 25 };
  // Bar color per row, reusing the map palette; Holocaust is neutral gray
  var GAP_COLORS = { Holocaust: 'neutral', Kenya: 'destroyed', Congo: 'documented', Namibia: 'recognized' };
  // Gap rows -> case ids (for the Sources list)
  var GAP_CASE_IDS = { Kenya: 404, Congo: 180, Namibia: 516 };

  function isYear(v) { return typeof v === 'number' && isFinite(v); }

  function renderGapPanel() {
    var gap = data.gap;
    var section = $('gap');
    if (!gap) { section.hidden = true; return; }

    if (!isBlank(gap.title)) $('gap-heading').textContent = gap.title;
    $('gap-subtitle').replaceChildren(valueNode(gap.subtitle));
    $('gap-framing').replaceChildren(valueNode(gap.framing));

    var span = GAP_AXIS.to - GAP_AXIS.from;
    var pct = function (y) { return (Math.max(GAP_AXIS.from, Math.min(GAP_AXIS.to, y)) - GAP_AXIS.from) / span * 100; };
    var rows = gap.rows || [];
    var maxGap = rows.reduce(function (m, r) {
      return isYear(r.endYear) && isYear(r.ackYear) ? Math.max(m, r.ackYear - r.endYear) : m;
    }, 0) || 1;

    // Axis with ticks every 25 years
    var axis = el('div', { class: 'gap-axis', 'aria-hidden': 'true' }, [el('div', { class: 'gap-axis-spacer' })]);
    var axisTrack = el('div', { class: 'gap-axis-track' });
    for (var y = GAP_AXIS.from; y <= GAP_AXIS.to; y += GAP_AXIS.step) {
      var tick = el('span', { class: 'gap-tick', text: String(y) });
      tick.style.left = pct(y) + '%';
      axisTrack.appendChild(tick);
    }
    axis.appendChild(axisTrack);

    var list = el('ol', { class: 'gap-rows' });
    rows.forEach(function (r, i) {
      var ok = isYear(r.endYear) && isYear(r.ackYear);
      var label = (r.case || UNKNOWN) + ': ' + (isBlank(r.gapText) ? UNKNOWN : r.gapText) +
        ', from ' + (ok ? r.endYear : UNKNOWN) + ' to ' + (ok ? r.ackYear : UNKNOWN) + '.';
      var color = GAP_COLORS[r.case] || 'neutral';

      var line = el('div', { class: 'gap-line', 'aria-hidden': 'true' });
      if (ok) {
        var zero = r.ackYear === r.endYear;
        line.appendChild(el('span', { class: 'gap-bar ' + color }));
        if (!zero) line.appendChild(el('span', { class: 'gap-dot gap-dot-start ' + color }));
        line.appendChild(el('span', { class: 'gap-dot gap-dot-end ' + color }));
      }
      line.appendChild(el('span', { class: 'gap-num' }, [valueNode(r.gapText)]));

      var body = el('div', { class: 'gap-body' }, [
        line,
        el('p', { class: 'gap-note' }, [valueNode(r.note)]),
        el('p', { class: 'gap-src' }, [isBlank(r.source) ? sourceLink('') :
          el('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer' }, [
            'Source', el('span', { class: 'visually-hidden', text: ' for ' + (r.case || '') + ' (opens in a new tab)' })
          ])])
      ]);

      var row = el('div', { class: 'gap-row', role: 'group', 'aria-label': label }, [
        el('div', { class: 'gap-case', text: r.case || UNKNOWN }), body
      ]);
      if (ok) {
        row.style.setProperty('--ds', pct(r.endYear) + '%');
        row.style.setProperty('--de', pct(r.ackYear) + '%');
        row.style.setProperty('--m', ((r.ackYear - r.endYear) / maxGap * 100) + '%');
      }
      row.style.setProperty('--i', i);
      if (ok) row.setAttribute('data-years', String(r.ackYear - r.endYear));
      list.appendChild(el('li', null, [row]));
    });

    var chart = $('gap-chart');
    chart.replaceChildren(axis, list);

    // Screen-reader table
    var tbody = el('tbody');
    rows.forEach(function (r) {
      tbody.appendChild(el('tr', null, [
        el('th', { scope: 'row' }, [valueNode(r.case)]),
        el('td', null, [valueNode(r.endLabel)]),
        el('td', null, [valueNode(r.ackLabel)]),
        el('td', null, [valueNode(r.gapText)]),
        el('td', null, [isBlank(r.source) ? valueNode('') :
          el('a', { href: r.source, target: '_blank', rel: 'noopener noreferrer' }, [srcLabel(r.source)])])
      ]));
    });
    $('gap-table').replaceChildren(
      el('caption', { text: (gap.title || 'The Gap') + ': ' + (gap.subtitle || '') }),
      el('thead', null, [el('tr', null, ['Case', 'Ended', 'Acknowledged', 'Gap', 'Source'].map(function (h) {
        return el('th', { scope: 'col', text: h });
      }))]),
      tbody
    );

    animateGap(chart);
  }

  // ---------- comparison ----------

  // A cell is a string, or { value, note }: the value is set in the serif, the note
  // underneath in small grey type. "" or a missing value shows as UNKNOWN.
  function cellParts(v) {
    if (v && typeof v === 'object') return { value: v.value, note: v.note || '' };
    return { value: v, note: '' };
  }
  function renderComparison() {
    var cmp = data.comparison || {};
    var rows = cmp.rows || [];
    var table = $('compare-table');

    var spanRow = el('tr', { class: 'compare-span' }, [
      el('td'),
      el('th', { scope: 'col', class: 'compare-ref' }, ['Reference case']),
      el('th', { scope: 'colgroup', colspan: String(COMPARE_COLS.length - 1) }, ['Colonial cases'])
    ]);
    var headRow = el('tr', null, [el('th', { scope: 'col' }, [el('span', { class: 'visually-hidden', text: 'Measure' })])]);
    COMPARE_COLS.forEach(function (col) {
      var c = col.caseId !== null ? casesById.get(col.caseId) : null;
      headRow.appendChild(el('th', { scope: 'col', class: col.caseId === null ? 'compare-ref' : null }, [
        el('span', { class: 'compare-case' }, [
          c ? el('span', { class: 'swatch ' + c.category, 'aria-hidden': 'true' }) : null,
          col.label
        ]),
        c && c.colonizer ? el('span', { class: 'compare-state', text: String(c.colonizer).split(' (')[0] }) : el('span', { class: 'compare-state', text: 'Nazi Germany' })
      ]));
    });

    var tbody = el('tbody');
    rows.forEach(function (row, i) {
      var r = typeof row === 'string' ? { label: row } : (row || {});
      var isYears = i === rows.length - 1;   // last row: the wait, set large
      var th = el('th', { scope: 'row' }, [r.label || UNKNOWN, r.note ? el('span', { class: 'compare-rownote', text: r.note }) : null]);
      var tr = el('tr', isYears ? { class: 'compare-years' } : null, [th]);
      COMPARE_COLS.forEach(function (col) {
        var cell = cellParts((cmp[col.key] || [])[i]);
        var none = cell.value === 'None';
        var td = el('td', { class: (col.caseId === null ? 'compare-ref' : '') + (none ? ' is-none' : '') }, [
          el('span', { class: isYears ? 'compare-big' : 'compare-val' }, [valueNode(cell.value)]),
          cell.note ? el('span', { class: 'compare-cellnote', text: cell.note }) : null
        ]);
        if (typeof cell.value === 'string' && /\(verify\)/i.test(cell.value + cell.note)) td.appendChild(badge());
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    table.replaceChildren(
      el('caption', null, [
        el('span', { class: 'compare-cap-k', text: 'Table. ' }),
        'Records, trials, and recognition across four cases'
      ]),
      el('thead', null, [spanRow, headRow]),
      tbody
    );

    var hUrls = holocaustUrls(cmp);
    var parts = [el('span', { class: 'compare-src-k', text: 'Sources: ' }), 'Holocaust column, '];
    if (!hUrls.length) parts.push(valueNode(''));
    hUrls.forEach(function (u, i) {
      if (i) parts.push('; ');
      parts.push(el('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, [
        srcLabel(u),
        el('span', { class: 'visually-hidden', text: ' (opens in a new tab)' })
      ]));
    });
    parts.push('. Congo, Kenya, and Namibia columns: the sources listed for each case in Sources, below.');
    $('compare-source').replaceChildren.apply($('compare-source'), parts);
  }

  function holocaustUrls(cmp) {
    var seen = new Set();
    return [cmp.holocaustSource].concat(cmp.holocaustSources || []).filter(function (u) {
      if (isBlank(u) || seen.has(u)) return false;
      seen.add(u);
      return true;
    });
  }

  // ---------- sources ----------

  function renderSources() {
    var wrap = $('sources-list');
    wrap.replaceChildren();

    function group(title, urls) {
      var seen = new Set();
      var unique = urls.filter(function (u) {
        if (isBlank(u) || seen.has(u)) return false;
        seen.add(u);
        return true;
      });
      var ol = el('ol');
      unique.forEach(function (u) {
        ol.appendChild(el('li', null, [
          el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: srcLabel(u) }),
          el('span', { class: 'src-url', text: ' ' + u })
        ]));
      });
      if (!unique.length) ol.appendChild(el('li', null, [valueNode('')]));
      wrap.appendChild(el('div', { class: 'source-group' }, [el('h3', { text: title }), ol]));
    }

    data.cases.forEach(function (c) {
      var urls = [];
      (c.events || []).forEach(function (e) { urls.push(e.source); });
      (c.discrepancies || []).forEach(function (d) { urls.push(d.aSource, d.bSource); });
      gapRows().forEach(function (r) { if (GAP_CASE_IDS[r.case] === c.id) urls.push(r.source); });
      group((c.modernName || UNKNOWN) + ' (' + (c.historicalName || UNKNOWN) + ')', urls);
    });

    var cmp = data.comparison || {};
    var hUrls = holocaustUrls(cmp);
    gapRows().forEach(function (r) { if (r.case === 'Holocaust') hUrls.push(r.source); });
    if (hUrls.length) group('Holocaust (comparison and gap panels)', hUrls);
  }

  function gapRows() {
    return (data.gap && data.gap.rows) || [];
  }

  // ---------- essay note previews ----------

  // Shows a note's text in a small tooltip when its marker is hovered or focused.
  function initNotePreviews() {
    var refs = document.querySelectorAll('.essay-body .note-ref a[href^="#note-"]');
    if (!refs.length) return;
    var tip = el('div', { class: 'note-tip', id: 'note-tip', role: 'tooltip', hidden: true });
    document.body.appendChild(tip);
    var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
    var active = null;

    function noteContent(a) {
      var li = document.getElementById(a.getAttribute('href').slice(1));
      if (!li) return null;
      var copy = li.cloneNode(true);
      copy.querySelectorAll('.note-back').forEach(function (n) { n.remove(); });
      var frag = document.createDocumentFragment();
      frag.appendChild(el('span', { class: 'note-tip-num', text: a.textContent + '.' }));
      while (copy.firstChild) frag.appendChild(copy.firstChild);
      return frag;
    }

    function show(a) {
      var content = noteContent(a);
      if (!content) return;
      active = a;
      tip.replaceChildren(content);
      tip.hidden = false;
      a.setAttribute('aria-describedby', 'note-tip');
      var r = a.getBoundingClientRect();
      var w = tip.offsetWidth, h = tip.offsetHeight;
      var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      var top = r.top - h - 8;
      if (top < 8) top = r.bottom + 8;
      tip.style.left = (left + window.scrollX) + 'px';
      tip.style.top = (top + window.scrollY) + 'px';
    }

    function hide() {
      if (active) active.removeAttribute('aria-describedby');
      active = null;
      tip.hidden = true;
    }

    refs.forEach(function (a) {
      a.addEventListener('mouseenter', function () { if (canHover.matches) show(a); });
      a.addEventListener('mouseleave', hide);
      a.addEventListener('focus', function () { if (a.matches(':focus-visible')) show(a); });
      a.addEventListener('blur', hide);
      a.addEventListener('click', hide);
    });
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && active) hide();
    });
    window.addEventListener('scroll', function () { if (active && !active.matches(':focus')) hide(); }, { passive: true });
  }

  // ---------- footnotes: collapsed by default, opened when a note is followed ----------

  function initNoteDetails() {
    function openFor(hash) {
      if (!hash || hash.indexOf('#note-') !== 0) return;
      var li = document.getElementById(hash.slice(1));
      var d = li && li.closest('details');
      if (d) d.open = true;
    }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#note-"]');
      if (a) openFor(a.getAttribute('href'));
    });
    window.addEventListener('hashchange', function () { openFor(location.hash); });
    openFor(location.hash);
  }

  // ---------- essay reader: chooser page, next-essay buttons ----------

  var ESSAY_BLURBS = {
    'essay-introduction': 'Who kept the records, who destroyed them, and the historians who argue over a line from Windhoek to Auschwitz.',
    'essay-congo': 'Leopold II\'s rubber regime, eight days of burning archives, and a king\'s letter of regret.',
    'essay-kenya': 'Operation Legacy, files burned or hidden for fifty years, and the five Kenyans who took Britain to court.',
    'essay-namibia': 'The first genocide of the 20th century, and the Blue Book that was ordered destroyed.',
    'essay-conclusion': 'The three cases side by side with Nuremberg, and what the records, and their absence, add up to.'
  };
  function initEssayReader() {
    var picker = $('essay-picker'), essayRoot = $('essay');
    if (!picker || !essayRoot) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    var essays = Array.prototype.map.call(essayRoot.querySelectorAll('.essay-section'), function (art) {
      var body = art.querySelector('.essay-body');
      var text = '';
      if (body) Array.prototype.forEach.call(body.children, function (c) {
        if (!c.classList.contains('endnotes')) text += ' ' + c.textContent;
      });
      var words = text.trim() ? text.trim().split(/\s+/).length : 0;
      var h = art.querySelector('h3');
      return {
        id: art.id, art: art, title: h ? h.textContent.trim() : art.id,
        ready: !art.querySelector('.essay-placeholder'),
        minutes: Math.max(1, Math.round(words / 220))
      };
    });
    var ready = essays.filter(function (e) { return e.ready; });
    if (!ready.length) return;
    var totalMin = ready.reduce(function (n, e) { return n + e.minutes; }, 0);
    var plan = null;      // ids the reader chose, in page order
    var lastFocus = null;

    // --- two pages: the main page, and the essays page (#essays) ---
    var teaserList = $('teaser-list');
    if (teaserList) essays.forEach(function (e) {
      teaserList.appendChild(el('li', { class: e.ready ? '' : 'is-soon' }, [
        el('span', { class: 'teaser-title', text: e.title }),
        el('span', { class: 'teaser-meta', text: e.ready ? e.minutes + ' min' : 'Coming soon' })
      ]));
    });
    function isEssayHash(h) {
      return h === 'essays' || /^(essay-|note-|ref-)/.test(h);
    }
    var onEssays = false;
    function route() {
      var h = decodeURIComponent(location.hash.slice(1));
      var want = isEssayHash(h);
      if (want !== onEssays) {
        onEssays = want;
        document.documentElement.classList.toggle('view-essays', want);
        closePanel();
      }
      if (!want) {
        if (!picker.hidden) closePicker();
        var t = h && document.getElementById(h);
        if (t) t.scrollIntoView(); else if (!h) window.scrollTo(0, 0);
        return;
      }
      if (h === 'essays') {
        window.scrollTo(0, 0);
        if (!plan) openPicker();
      } else {
        var target = document.getElementById(h);
        if (target) {
          var art = target.closest('.essay-section');
          if (art && art.hidden) endPlan();
          var d = target.closest('details');
          if (d) d.open = true;
          target.scrollIntoView();
        }
      }
    }
    window.addEventListener('hashchange', route);
    document.documentElement.classList.add('reader-on');

    // --- chooser page ---
    function minutesOf(ids) {
      return essays.filter(function (e) { return ids.indexOf(e.id) !== -1; })
        .reduce(function (n, e) { return n + e.minutes; }, 0);
    }

    function buildPicker() {
      var list = el('ul', { class: 'picker-list' });
      essays.forEach(function (e) {
        var box = el('input', { type: 'checkbox', id: 'pick-' + e.id, value: e.id, checked: e.ready, disabled: !e.ready });
        var meta = e.ready ? (e.minutes + ' min read') : 'Coming soon';
        list.appendChild(el('li', { class: 'picker-item' + (e.ready ? '' : ' is-soon') }, [
          el('label', { for: 'pick-' + e.id }, [
            box,
            el('span', { class: 'picker-item-text' }, [
              el('span', { class: 'picker-item-title', text: e.title }),
              el('span', { class: 'picker-item-blurb', text: ESSAY_BLURBS[e.id] || '' }),
              el('span', { class: 'picker-item-meta', text: meta })
            ])
          ])
        ]));
      });

      var allBtn = el('button', { type: 'button', class: 'picker-all' }, [
        el('span', { class: 'picker-all-title', text: 'Read all ' + ready.length + ' essays' }),
        el('span', { class: 'picker-all-sub', text: 'Recommended · about ' + totalMin + ' min' })
      ]);
      var someBtn = el('button', { type: 'button', class: 'picker-some' });
      var warn = el('p', { class: 'picker-warn', 'aria-live': 'polite' });

      function update() {
        var ids = checkedIds();
        var missing = ready.filter(function (e) { return ids.indexOf(e.id) === -1; });
        someBtn.textContent = ids.length ? 'Read the ' + ids.length + ' I picked · ' + minutesOf(ids) + ' min' : 'Pick at least one essay';
        someBtn.disabled = !ids.length;
        warn.textContent = missing.length && ids.length
          ? 'You\'ll skip ' + missing.map(function (e) { return e.title; }).join(' and ') +
            '. Each case shows a different way the record was controlled, so the argument works best when you read them all.'
          : '';
      }
      function checkedIds() {
        return Array.prototype.filter.call(list.querySelectorAll('input:checked'), function () { return true; })
          .map(function (i) { return i.value; });
      }
      list.addEventListener('change', update);
      allBtn.addEventListener('click', function () { startPlan(ready.map(function (e) { return e.id; })); });
      someBtn.addEventListener('click', function () { startPlan(checkedIds()); });

      var close = el('button', { type: 'button', class: 'picker-close', 'aria-label': 'Close' }, ['×']);
      close.addEventListener('click', closePicker);

      picker.replaceChildren(el('div', { class: 'picker-inner' }, [
        close,
        el('p', { class: 'picker-eyebrow', text: 'Six Months and a Century' }),
        el('h2', { id: 'picker-h', tabindex: '-1', text: 'Read the essays' }),
        el('p', { class: 'picker-lede', text: 'The map shows when each case was answered. The essays show why it took so long. ' +
          'In Kenya the files were burned, in Namibia the report was destroyed, and in the Congo Leopold sent his archives to the furnaces. ' +
          'Read together, they show one pattern.' }),
        allBtn,
        el('p', { class: 'picker-or', text: 'Or choose which ones to read' }),
        list,
        warn,
        someBtn
      ]));
      update();
    }

    function openPicker() {
      lastFocus = document.activeElement;
      buildPicker();
      picker.hidden = false;
      document.documentElement.classList.add('picker-open');
      $('picker-h').focus();
    }
    function closePicker() {
      picker.hidden = true;
      document.documentElement.classList.remove('picker-open');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    picker.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc') { e.stopPropagation(); closePicker(); }
      if (e.key === 'Tab') {
        var f = picker.querySelectorAll('button:not([disabled]), input:not([disabled])');
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    picker.addEventListener('click', function (e) { if (e.target === picker) closePicker(); });

    // --- reading list: decides which essays show and what comes next (no "read" tracking) ---
    var chooseBtn = el('button', { type: 'button', class: 'choose-btn' }, ['Choose which essays to read']);
    chooseBtn.addEventListener('click', openPicker);
    var showAllBtn = el('button', { type: 'button', class: 'linkish', hidden: true }, ['Show all essays']);
    showAllBtn.addEventListener('click', function () { endPlan(); });
    var top = essayRoot.querySelector('.essays-top');
    if (top) top.appendChild(el('div', { class: 'essays-choose' }, [chooseBtn, showAllBtn]));
    function startPlan(ids) {
      plan = essays.filter(function (e) { return ids.indexOf(e.id) !== -1; }).map(function (e) { return e.id; });
      closePicker();
      essays.forEach(function (e) { e.art.hidden = plan.indexOf(e.id) === -1; });
      render();
      goTo(plan[0]);
    }
    function endPlan() {
      plan = null;
      essays.forEach(function (e) { e.art.hidden = false; });
      render();
    }
    function goTo(id) {
      var art = $(id);
      if (!art) return;
      art.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
      var h = art.querySelector('h3');
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    }
    function byId(id) { return essays.filter(function (x) { return x.id === id; })[0]; }

    // At the end of each chosen essay: a button to the next one.
    function nextCard(e) {
      var card = e.art.querySelector('.essay-next');
      if (!card) { card = el('div', { class: 'essay-next' }); e.art.appendChild(card); }
      var idx = plan ? plan.indexOf(e.id) : -1;
      var nextId = idx !== -1 ? plan[idx + 1] : null;
      var add = null;
      if (idx !== -1 && !nextId) {
        add = ready.filter(function (x) { return plan.indexOf(x.id) === -1; })[0] || null;
      }
      if (!nextId && !add) { card.hidden = true; return; }
      card.hidden = false;
      var target = nextId ? byId(nextId) : add;
      var b = el('button', { type: 'button', class: 'next-btn' }, ['Next: ' + target.title + ' \u2192']);
      b.addEventListener('click', function () {
        if (add) {
          plan.push(add.id);
          plan = essays.filter(function (x) { return plan.indexOf(x.id) !== -1; }).map(function (x) { return x.id; });
          add.art.hidden = false;
          render();
        }
        goTo(target.id);
      });
      card.replaceChildren(el('p', { class: 'next-meta', text: target.minutes + ' min read' }), b);
    }

    function render() {
      essays.forEach(nextCard);
      showAllBtn.hidden = !plan;
    }

    render();
    route();
  }

  // ---------- boot ----------

  function boot() {
    renderFooter();
    initNotePreviews();
    initNoteDetails();
    initEssayReader();
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Esc') closePanel();
    });
    $('panel-close').addEventListener('click', closePanel);
    // Sections show and hide between the main page and the essays page
    window.addEventListener('hashchange', refreshScroll);

    setStatus('Loading…');

    fetch(DATA_URL)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (json) {
        data = json;
        indexSourceTitles(data);
        (data.cases || []).forEach(function (c) { casesById.set(c.id, c); });
        renderHeader();
        renderLegend();
        initFigure();
        renderGapPanel();
        renderComparison();
        renderSources();
        loadMap();
      })
      .catch(function (err) {
        console.error(err);
        setStatus('Could not load data/cases.json (' + err.message + '). If you opened index.html directly from ' +
          'your files, run a local server instead — see README.md.', true);
      });
  }

  function loadMap() {
    if (typeof d3 === 'undefined' || typeof topojson === 'undefined') {
      setStatus('The map libraries could not be loaded (check your connection). Use the legend below to open each record.', true);
      return;
    }
    setStatus('Loading map…');
    d3.json(WORLD_URL)
      .then(function (world) { renderMap(world); refreshScroll(); })
      .catch(function (err) {
        console.error(err);
        setStatus('The base map could not be loaded (check your connection). Use the legend below to open each record.', true);
      });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
