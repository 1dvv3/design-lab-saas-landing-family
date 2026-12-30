/* Berthline v2 — the working board.
   State machine + pier plan to scale + validation engine.
   Motion is hand-rolled FLIP + WAAPI (no library): every state change
   completes instantly and correctly under prefers-reduced-motion.
   See js/CONTRACTS.md for DOM hooks. */
(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var M = 13; /* plan units per metre — hulls, berths and the metre rule share it */
  /* Design space (desktop): 1000 x 494. Spine y 172-204, north berths above
     it, south below, fairway 378-454, metre rule under that. Mobile
     transposes the same space (494 x 1000), spine vertical, labels upright.
     At 390px a berth button is ~47px tall: the 44px tap floor comes from
     the geometry, not from breaking the scale. */

  /* ---------- data ---------- */
  var BERTHS = [
    { id: 'B1',  side: 'N', length: 8,    power: true,  water: true,  sill: 2.6, walk: 118 },
    { id: 'B2',  side: 'S', length: 9,    power: true,  water: true,  sill: 2.6, walk: 104, occupant: 'Wren',        departs: 'Sun 09:00' },
    { id: 'B3',  side: 'N', length: 12,   power: false, water: true,  sill: 1.2, walk: 96 },
    { id: 'B4',  side: 'S', length: 10,   power: true,  water: true,  sill: 2.6, walk: 88,  occupant: 'Osprey',      departs: 'Sat 16:00' },
    { id: 'B5',  side: 'N', length: 12,   power: true,  water: true,  sill: 0.5, walk: 74 },
    { id: 'B6',  side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 66,  hold: 'pontoon repair' },
    { id: 'B7',  side: 'N', length: 9.5,  power: true,  water: false, sill: 2.6, walk: 58 },
    { id: 'B8',  side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 52,  occupant: 'Marlin',      departs: 'Sat 11:30', clash: true },
    { id: 'B9',  side: 'N', length: 10,   power: true,  water: true,  sill: 2.6, walk: 46,  occupant: 'Tern',        departs: 'Sun 08:00' },
    { id: 'B10', side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 40,  suggested: true },
    { id: 'B11', side: 'N', length: 8.5,  power: false, water: false, sill: 2.6, walk: 30 },
    { id: 'B12', side: 'S', length: 12,   power: true,  water: false, sill: 2.6, walk: 18 }
  ];
  var BOATS = {
    kittiwake: { name: 'SV Kittiwake', length: 11, draft: 1.9, needsPower: true, needsWater: true,  arrival: 'Sat 11:00', tideAtArrival: 1.1 },
    corella:   { name: 'MV Corella',   length: 11.5, draft: 2.4, needsPower: false, berth: 'B3' }
  };
  var STAFF = [
    { id: 'ana',   name: 'Ana',   note: 'Dock crew, on since 06:00',        ticket: false, reason: 'Ana doesn’t hold a fuel ticket. The fuel dock can’t run on a borrowed one.' },
    { id: 'jack',  name: 'Jack',  note: 'Dock crew, ticket lapsed in March', ticket: false, reason: 'Jack’s fuel ticket lapsed in March. Berthline won’t roster him on the fuel dock until it’s renewed.' },
    { id: 'priya', name: 'Priya', note: 'Dock crew, fuel ticket to 2028',    ticket: true }
  ];
  /* Tide height (m) by slot; depth over B3 sill = berth.sill + tide. */
  var TIDE_SLOTS = [
    { time: '09:00', tide: 1.1 }, { time: '09:40', tide: 1.35 },
    { time: '10:15', tide: 1.7 }, { time: '11:00', tide: 2.05 }
  ];
  var CLEARANCE = 0.3;

  var TASKS = {
    clash:   { clock: 'Fri 21:04', tide: 'Low water 06:12 Sat', title: 'Friday board, Pier B',
               sentence: 'Kittiwake arrives at 11:00 tomorrow. B8 is taken until 11:30.',
               slab: 'Pick a berth for Kittiwake', foot: '11 m, needs power and water, draws 1.9 m' },
    roster:  { clock: 'Sat 07:12', tide: 'Rising, high water 12:20', title: 'Saturday roster',
               sentence: 'Sam has called in sick. The fuel dock opens at 08:00 and needs a ticket holder.',
               slab: 'Pick who takes the fuel dock', foot: 'Sat 08:00–12:00, fuel ticket required' },
    tide:    { clock: 'Sat 09:40', tide: 'Rising, 1.35 m and climbing', title: 'Tide table, B3 sill',
               sentence: 'Corella draws 2.4 m and is booked into B3. The sill there is shallow — pick her arrival.',
               slab: 'Pick an arrival slot', foot: 'B3 sill 1.2 m charted, needs 0.3 m under the keel' },
    invoice: { clock: 'Sun 17:40', tide: 'Falling, low water 19:05', title: 'Sunday invoice run',
               sentence: 'The weekend’s departures are on the board. Close the run and reconcile the week.',
               slab: 'Close the Sunday run', foot: '3 card payments still unmatched' },
    complete:{ clock: 'Sun 17:52', tide: 'Falling, low water 19:05', title: 'The week, closed',
               sentence: 'Week closed: $4,812 reconciled, 0 unmatched. That was one Saturday on the board.',
               slab: 'Put your marina on this board', foot: 'Plans are priced by berth, not by seat' }
  };
  var ORDER = ['clash', 'roster', 'tide', 'invoice', 'complete'];

  /* ---------- validation engine (the product) ---------- */
  function berthById(id) { return BERTHS.filter(function (b) { return b.id === id; })[0]; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace(/\.0+$/, ''); }

  function checkBerth(boatId, berthId) {
    var boat = BOATS[boatId], b = berthById(berthId);
    if (!boat || !b) return { ok: false, reason: 'That berth isn’t on Pier B.' };
    if (b.hold) return { ok: false, code: 'hold',
      reason: b.id + ' is on hold — ' + b.hold + ' until Tuesday. No boat goes in there this weekend.' };
    if (b.occupant && b.clash) return { ok: false, code: 'clash',
      reason: b.id + ': arrival 11:00, previous boat leaves 11:30. ' + b.occupant + ' is still tied up there.' };
    if (b.occupant) return { ok: false, code: 'occupied',
      reason: b.id + ' has ' + b.occupant + ' in it until ' + b.departs + '.' };
    if (b.length < boat.length) return { ok: false, code: 'length',
      reason: b.id + ' is ' + fmt(b.length) + ' m. ' + boat.name.replace(/^(SV|MV) /, '') + ' is ' +
        fmt(boat.length) + ' m — she would hang ' + fmt(boat.length - b.length) + ' m into the fairway.' };
    if (boat.needsPower && !b.power) return { ok: false, code: 'power',
      reason: b.id + ' has no power on this finger. ' + boat.name.replace(/^(SV|MV) /, '') + ' asked for shore power.' };
    if (boat.needsWater && !b.water) return { ok: false, code: 'water',
      reason: b.id + ' has power but no water tap on this finger. Kittiwake is staying two nights and asked for water.' };
    var depth = b.sill + (boat.tideAtArrival || 0);
    if (depth < boat.draft + CLEARANCE) return { ok: false, code: 'draft',
      reason: b.id + ' has ' + fmt(depth) + ' m over the sill at 11:00. ' +
        boat.name.replace(/^(SV|MV) /, '') + ' draws ' + fmt(boat.draft) + ' m — she would sit on the bottom.' };
    return { ok: true, berth: b,
      reason: b.id + ' fits: ' + fmt(b.length) + ' m, power' + (b.water ? ' and water' : ', no water tap on this finger') +
        ', ' + b.walk + ' m walk to the office.' };
  }

  function checkTideSlot(slot) {
    var b = berthById(BOATS.corella.berth);
    var depth = b.sill + slot.tide;
    var need = BOATS.corella.draft + CLEARANCE;
    if (depth < need) return { ok: false, depth: depth,
      reason: slot.time + ' gives ' + fmt(depth) + ' m over the B3 sill. Corella draws 2.4 m and needs ' +
        fmt(need) + ' m with clearance — she would touch.' };
    return { ok: true, depth: depth,
      reason: slot.time + ' gives ' + fmt(depth) + ' m over the sill — ' + fmt(depth - BOATS.corella.draft) +
        ' m under Corella’s keel. She can come in.' };
  }

  /* Rate-card receipt logic: priced by berth, flat over 200. */
  function rateCard(berths) {
    var n = Math.max(0, Math.floor(Number(berths) || 0));
    if (n <= 40)  return { band: 'Up to 40 berths',  monthly: 49,  yearly: 490,  flat: false };
    if (n <= 120) return { band: '41–120 berths',    monthly: 99,  yearly: 990,  flat: false };
    if (n <= 200) return { band: '121–200 berths',   monthly: 179, yearly: 1790, flat: false };
    return { band: 'Over 200 berths', monthly: 179, yearly: 1790, flat: true };
  }

  /* ---------- state ---------- */
  var S;
  function freshState() {
    return { task: 'clash', placedBerth: null, selectedBerth: null, rosterPick: null,
             tideSlot: null, tidePreview: null, closed: false, log: [] };
  }

  /* ---------- DOM ---------- */
  var el = {};
  function grab() {
    ['board-clock', 'board-tide', 'pier-plan', 'task-title', 'task-sentence',
     'task-body', 'task-reason', 'logbook', 'slab-action'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
    return !!el['pier-plan'];
  }
  var vertical = false;
  function isVertical() { return window.matchMedia('(max-width: 760px)').matches; }
  /* Desktop design space 1000×560; mobile transposes it (spine vertical). */
  function P(x, y) { return vertical ? [y, x] : [x, y]; }
  function rect(x, y, w, h) {
    var a = P(x, y), b = P(x + w, y + h);
    return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]),
             w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
  }
  function viewBox() { return vertical ? [494, 1000] : [1000, 494]; }
  function pct(r) {
    var vb = viewBox();
    return 'left:' + (r.x / vb[0] * 100) + '%;top:' + (r.y / vb[1] * 100) +
           '%;width:' + (r.w / vb[0] * 100) + '%;height:' + (r.h / vb[1] * 100) + '%';
  }
  function berthRect(b, i) {
    var x = 70 + i * 74, h = b.length * M;
    return b.side === 'N' ? rect(x, 172 - h, 64, h) : rect(x, 204, 64, h);
  }
  function hullPath(lenM, wid) {
    var L = lenM * M, w = wid || 26;
    return 'M2,2 L' + (L * 0.7) + ',2 Q' + L + ',' + (w / 2) + ' ' + (L * 0.7) + ',' + (w - 2) +
           ' L2,' + (w - 2) + ' Q-5,' + (w / 2) + ' 2,2 Z';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* One motion gate: nothing animates under prefers-reduced-motion. */
  function animate(elm, frames, opts) {
    if (!elm || reduced || !elm.animate) return null;
    return elm.animate(frames, opts || { duration: 200, easing: 'cubic-bezier(.25,.74,.22,.99)' });
  }
  function shake(elm) {
    animate(elm, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-3px)', offset: 0.3 },
      { transform: 'translateX(2px)', offset: 0.65 }, { transform: 'translateX(0)' }
    ], { duration: 190, easing: 'ease-out' });
  }

  function renderPlan() {
    vertical = isVertical();
    var vb = viewBox(), plan = el['pier-plan'];
    plan.style.aspectRatio = vb[0] + ' / ' + vb[1];
    var svg = [];
    svg.push('<svg viewBox="0 0 ' + vb[0] + ' ' + vb[1] + '" aria-hidden="true" focusable="false" ' +
             'style="position:absolute;inset:0;width:100%;height:100%">');
    /* water */
    svg.push('<rect x="0" y="0" width="' + vb[0] + '" height="' + vb[1] + '" fill="var(--water,#dce8e2)"/>');
    /* depth contours around the shallow fingers (B3, B5) */
    [2, 4].forEach(function (i) {
      var r = berthRect(BERTHS[i], i);
      [10, 22].forEach(function (pad) {
        svg.push('<rect x="' + (r.x - pad) + '" y="' + (r.y - pad) + '" width="' + (r.w + pad * 2) +
          '" height="' + (r.h + pad * 2) + '" fill="none" stroke="var(--tide,#56748f)" stroke-width="1" opacity="0.45"/>');
      });
    });
    /* berth water + finger pontoons */
    BERTHS.forEach(function (b, i) {
      var r = berthRect(b, i);
      svg.push('<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h +
        '" fill="var(--paper,#f4f1e8)" opacity="0.55" stroke="var(--ink,#1c2b26)" stroke-width="1"/>');
    });
    /* timber spine with plank hairlines */
    var spine = rect(40, 172, 920, 32);
    svg.push('<rect x="' + spine.x + '" y="' + spine.y + '" width="' + spine.w + '" height="' + spine.h +
      '" fill="var(--timber,rgba(28,43,38,.14))" stroke="var(--ink,#1c2b26)" stroke-width="1.5"/>');
    for (var px = 64; px < 960; px += 24) {
      var a = P(px, 172), c2 = P(px, 204);
      svg.push('<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + c2[0] + '" y2="' + c2[1] +
        '" stroke="var(--ink,#1c2b26)" stroke-width="0.75" opacity="0.35"/>');
    }
    /* fairway + metre rule */
    var fw = rect(40, 378, 920, 76);
    svg.push('<rect x="' + fw.x + '" y="' + fw.y + '" width="' + fw.w + '" height="' + fw.h +
      '" fill="none" stroke="var(--tide,#56748f)" stroke-width="1" stroke-dasharray="5 5" opacity="0.6"/>');
    var ruleY = 466;
    for (var mtr = 0; mtr <= 20; mtr += 5) {
      var rp = P(70 + mtr * M, ruleY);
      svg.push('<line x1="' + rp[0] + '" y1="' + rp[1] + '" x2="' + (rp[0] + (vertical ? -7 : 0)) + '" y2="' + (rp[1] + (vertical ? 0 : 7)) +
        '" stroke="var(--ink,#1c2b26)" stroke-width="1"/>');
      svg.push('<text x="' + (rp[0] + (vertical ? -11 : 0)) + '" y="' + (rp[1] + (vertical ? 4 : 20)) +
        '" font-size="12" text-anchor="' + (vertical ? 'end' : 'middle') +
        '" fill="var(--ink,#1c2b26)">' + mtr + (mtr === 20 ? ' m' : '') + '</text>');
    }
    /* ends of the pier: fuel dock west, office east — walks are visible */
    var fuel = P(52, 192), office = P(948, 192), pier = P(500, 192);
    var spineRot = function (pt) {
      return vertical ? ' transform="rotate(-90 ' + pt[0] + ' ' + pt[1] + ')"' : '';
    };
    svg.push('<text x="' + fuel[0] + '" y="' + fuel[1] + '" font-size="12.5" text-anchor="' + (vertical ? 'middle' : 'start') + '"' + spineRot(fuel) + ' fill="var(--ink,#1c2b26)">Fuel</text>');
    svg.push('<text x="' + office[0] + '" y="' + office[1] + '" font-size="12.5" text-anchor="' + (vertical ? 'middle' : 'end') + '"' + spineRot(office) + ' fill="var(--ink,#1c2b26)">Office</text>');
    svg.push('<text x="' + pier[0] + '" y="' + pier[1] + '" font-size="12.5" letter-spacing="3" text-anchor="middle"' + spineRot(pier) + ' fill="var(--ink,#1c2b26)">PIER B</text>');
    var fwLabel = P(720, 397);
    svg.push('<text x="' + fwLabel[0] + '" y="' + fwLabel[1] + '" font-size="12" letter-spacing="2" text-anchor="middle" fill="var(--tide,#56748f)">FAIRWAY</text>');
    /* charted soundings in the open water — depths, not decoration */
    [[102, 42, '3.1'], [322, 32, '2.8'], [546, 30, '3.6'], [842, 40, '3.9'],
     [180, 372, '2.7'], [470, 372, '3.3'], [760, 372, '3.8'],
     [660, 432, '4.2'], [884, 408, '4.6']].forEach(function (sd) {
      var sp = P(sd[0], sd[1]);
      svg.push('<text x="' + sp[0] + '" y="' + sp[1] + '" font-size="11" text-anchor="middle" ' +
        'fill="var(--tide,#56748f)" opacity="0.8">' + sd[2] + '</text>');
    });
    /* occupant hulls, moored along their berths, bow pointing out */
    BERTHS.forEach(function (b, i) {
      if (b.occupant && S.placedBerth !== b.id) svg.push(occupantHull(b, i));
    });
    /* north point, in plan space: up on desktop, left when the plan turns */
    if (vertical) {
      svg.push('<g stroke="var(--ink,#1c2b26)" fill="var(--ink,#1c2b26)" opacity="0.75">' +
        '<line x1="46" y1="30" x2="24" y2="30" stroke-width="1.5"/>' +
        '<path d="M30,25 L16,30 L30,35 Z" stroke="none"/>' +
        '<text x="34" y="52" font-size="12" text-anchor="middle" stroke="none">N</text></g>');
    } else {
      var nx = vb[0] - 30;
      svg.push('<g stroke="var(--ink,#1c2b26)" fill="var(--ink,#1c2b26)" opacity="0.75">' +
        '<line x1="' + nx + '" y1="44" x2="' + nx + '" y2="22" stroke-width="1.5"/>' +
        '<path d="M' + (nx - 5) + ',28 L' + nx + ',16 L' + (nx + 5) + ',28 Z" stroke="none"/>' +
        '<text x="' + nx + '" y="60" font-size="12" text-anchor="middle" stroke="none">N</text></g>');
    }
    svg.push('</svg>');

    var html = svg.join('');
    BERTHS.forEach(function (b, i) {
      var state = berthState(b);
      var parts = berthParts(b);
      html += '<button type="button" class="berth-btn" data-berth="' + b.id + '" data-state="' + state +
        '" style="position:absolute;' + pct(berthRect(b, i)) + '"' +
        (S.task === 'clash' ? '' : ' disabled') +
        ' aria-label="' + esc(berthLabel(b)) + '"><b>' + b.id + '</b>' +
        '<span class="berth-state">' + esc(parts[0]) + '</span>' +
        (parts[1] ? '<span class="berth-sub">' + esc(parts[1]) + '</span>' : '') + '</button>';
    });
    /* tide gauge on the plan edge */
    var gaugeTide = S.tidePreview != null ? S.tidePreview : (S.task === 'clash' || S.task === 'roster' ? 0.6 : 1.35);
    var fillPct = Math.min(100, gaugeTide / 2.4 * 100);
    html += '<div class="tide-gauge" aria-hidden="true">' +
      '<div class="tide-gauge-fill" style="position:absolute;bottom:0;left:0;right:0;height:' + fillPct +
      '%"></div><span class="tide-gauge-readout">' + fmt(gaugeTide) + ' m</span></div>';
    /* moving hulls */
    html += hullHtml('kittiwake') + hullHtml('corella');
    plan.innerHTML = html;
    plan.querySelectorAll('.berth-btn').forEach(function (btn) {
      btn.addEventListener('click', function () { pickBerth(btn.getAttribute('data-berth')); });
      btn.addEventListener('keydown', function (e) {
        var btns = Array.prototype.slice.call(plan.querySelectorAll('.berth-btn:not(:disabled)'));
        var i = btns.indexOf(btn), next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = btns[i + 1];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = btns[i - 1];
        else if (e.key === 'Home') next = btns[0];
        else if (e.key === 'End') next = btns[btns.length - 1];
        if (next) { e.preventDefault(); next.focus(); }
      });
    });
  }

  function occupantHull(b, i) {
    var r = berthRect(b, i);
    var len = (b.length - 1.5) * M, beam = 38;
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    /* outward from the spine: N berths point north, S berths south;
       transposed on mobile (north is left) */
    var d = vertical ? [b.side === 'N' ? -1 : 1, 0] : [0, b.side === 'N' ? -1 : 1];
    var px = -d[1], py = d[0];
    function pt(along, across) {
      return (cx + d[0] * along + px * across).toFixed(1) + ',' +
             (cy + d[1] * along + py * across).toFixed(1);
    }
    var hl = len / 2, hb = beam / 2;
    return '<path d="M' + pt(-hl, -hb) + ' L' + pt(hl * 0.35, -hb) +
      ' Q' + pt(hl * 0.85, -hb * 0.55) + ' ' + pt(hl, 0) +
      ' Q' + pt(hl * 0.85, hb * 0.55) + ' ' + pt(hl * 0.35, hb) +
      ' L' + pt(-hl, hb) + ' Q' + pt(-hl - 6, 0) + ' ' + pt(-hl, -hb) + ' Z" ' +
      'fill="var(--paper,#f4f1e8)" fill-opacity="0.45" stroke="var(--ink,#1c2b26)" ' +
      'stroke-opacity="0.45" stroke-width="1.5"/>';
  }

  /* Berth label in two parts: the state word always shows; the sub-line
     (departure, hold detail) is dropped on narrow screens by CSS. */
  function berthParts(b) {
    if (S.placedBerth === b.id) return ['Kittiwake', ''];
    if (b.id === 'B3' && (S.task === 'invoice' || S.task === 'complete')) return ['Corella', ''];
    if (b.hold) return ['hold', b.hold];
    if (b.occupant) return [b.occupant, 'to ' + b.departs.replace('Sat ', '')];
    return ['free', ''];
  }
  function berthWord(b) {
    if (S.placedBerth === b.id) return 'Kittiwake';
    if (S.task !== 'clash' && b.id === 'B3' && (S.task === 'invoice' || S.task === 'complete')) return 'Corella';
    if (b.hold) return 'hold — ' + b.hold;
    if (b.occupant) return b.occupant + ' to ' + b.departs.replace('Sat ', '').replace('Sun ', 'Sun ');
    return 'free';
  }
  function berthState(b) {
    if (S.placedBerth === b.id) return 'placed';
    if (S.selectedBerth === b.id) return 'selected';
    if (b.hold) return 'hold';
    if (b.occupant) return 'occupied';
    if (b.suggested && S.task === 'clash' && !S.placedBerth) return 'suggested';
    return 'free';
  }
  function berthLabel(b) {
    return b.id + ', ' + fmt(b.length) + ' metres, ' + (b.power ? 'power' : 'no power') +
      (b.water ? ', water' : '') + ', ' + berthWord(b);
  }

  function insetHull(r, boat) {
    var L = boat.length * M;
    if (r.h >= r.w) return { x: r.x + (r.w - 40) / 2, y: r.y + (r.h - L) / 2, w: 40, h: L };
    return { x: r.x + (r.w - L) / 2, y: r.y + (r.h - 40) / 2, w: L, h: 40 };
  }
  function hullRect(boatId) {
    /* fairway waiting spot, or placed berth */
    if (boatId === 'kittiwake' && S.placedBerth) {
      var i = BERTHS.findIndex(function (b) { return b.id === S.placedBerth; });
      var r = berthRect(BERTHS[i], i);
      return { rect: insetHull(r, BOATS[boatId]), placed: true };
    }
    if (boatId === 'corella' && (S.task === 'invoice' || S.task === 'complete')) {
      var j = 2, r2 = berthRect(BERTHS[j], j);
      return { rect: insetHull(r2, BOATS[boatId]), placed: true };
    }
    if (boatId === 'corella' && S.task !== 'tide') return null;
    var x = boatId === 'kittiwake' ? 120 : 420;
    return { rect: rect(x, 390, BOATS[boatId].length * M, 40), placed: false };
  }
  function hullHtml(boatId) {
    var h = hullRect(boatId);
    if (!h) return '';
    var boat = BOATS[boatId], L = boat.length * M;
    var horiz = h.rect.w >= h.rect.h;
    var svg = horiz
      ? '<svg viewBox="0 0 ' + L + ' 40" preserveAspectRatio="none" style="width:100%;height:100%;display:block;overflow:visible">' +
        '<path d="' + hullPath(boat.length, 38) + '" fill="var(--paper,#f4f1e8)" stroke="var(--green,#0e6b5c)" stroke-width="2"/></svg>'
      : '<svg viewBox="0 0 40 ' + L + '" preserveAspectRatio="none" style="width:100%;height:100%;display:block;overflow:visible">' +
        '<path d="' + hullPath(boat.length, 38) + '" transform="translate(40 0) rotate(90)" ' +
        'fill="var(--paper,#f4f1e8)" stroke="var(--green,#0e6b5c)" stroke-width="2"/></svg>';
    return '<div class="hull' + (h.placed ? ' hull-placed' : '') + '" data-hull="' + boatId +
      '" aria-hidden="true" style="position:absolute;background:transparent;overflow:visible;' +
      pct(h.rect) + '">' + svg +
      '<span class="hull-name">' + esc(boat.name) + '</span></div>';
  }

  /* FLIP the hull from fairway to berth; instant under reduced motion. */
  function moveHull(boatId, done) {
    var plan = el['pier-plan'];
    var hull = plan.querySelector('[data-hull="' + boatId + '"]');
    if (!hull || reduced) { renderPlan(); if (done) done(); return; }
    var before = hull.getBoundingClientRect();
    renderPlan();
    var next = plan.querySelector('[data-hull="' + boatId + '"]');
    if (!next) { if (done) done(); return; }
    var after = next.getBoundingClientRect();
    var dx = before.left - after.left, dy = before.top - after.top;
    var sx = before.width / Math.max(after.width, 1), sy = before.height / Math.max(after.height, 1);
    if (next.animate) {
      /* FLIP with a slight settle past the berth centre, then rest */
      var anim = next.animate([
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')', transformOrigin: '0 0' },
        { transform: 'translate(' + (-dx * 0.015) + 'px,' + (-dy * 0.015) + 'px) scale(1.008,1.008)',
          transformOrigin: '0 0', offset: 0.82 },
        { transform: 'none', transformOrigin: '0 0' }
      ], { duration: 720, easing: 'cubic-bezier(.25,.74,.22,.99)' });
      anim.onfinish = done;
    } else if (done) done();
  }

  /* ---------- logbook / chrome ---------- */
  function log(time, text) {
    S.log.push({ time: time, text: text });
    if (!el.logbook) return;
    var li = document.createElement('li');
    li.className = 'log-entry';
    li.innerHTML = '<time>' + esc(time) + '</time> ' + esc(text);
    el.logbook.appendChild(li);
    animate(li, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
      { duration: 230, easing: 'cubic-bezier(.25,.74,.22,.99)' });
    el.logbook.scrollTop = el.logbook.scrollHeight;
  }
  function reason(text, ok) {
    if (!el['task-reason']) return;
    if (el['task-reason'].textContent !== (text || '')) {
      el['task-reason'].textContent = text || '';
      if (text) animate(el['task-reason'], [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    }
    el['task-reason'].dataset.state = ok ? 'ok' : 'rejected';
  }
  function setSlab(label, foot, enabled) {
    var slab = el['slab-action'];
    if (!slab) return;
    var changed = slab.textContent !== label || slab.dataset.foot !== (foot || '') ||
                  slab.disabled === !!enabled;
    slab.textContent = label;
    slab.dataset.foot = foot || '';
    slab.disabled = !enabled;
    if (changed) animate(slab,
      [{ opacity: 0.55, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
      { duration: 210, easing: 'cubic-bezier(.25,.74,.22,.99)' });
  }

  /* ---------- task rendering ---------- */
  function renderTask(focus) {
    var t = TASKS[S.task];
    document.body.dataset.boardState = S.task;
    if (el['board-clock'] && el['board-clock'].textContent !== t.clock) {
      el['board-clock'].textContent = t.clock;
      animate(el['board-clock'],
        [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(.25,.74,.22,.99)' });
    }
    if (el['board-tide']) el['board-tide'].textContent = t.tide;
    if (el['task-title']) el['task-title'].textContent = t.title;
    if (el['task-sentence']) el['task-sentence'].textContent = t.sentence;
    reason('');
    var body = el['task-body'];
    if (body) {
      body.innerHTML = '';
      if (S.task === 'roster') body.innerHTML = STAFF.map(function (p) {
        return '<button type="button" class="option-btn" data-option="' + p.id + '">' +
          '<b>' + p.name + '</b><span>' + esc(p.note) + '</span></button>';
      }).join('');
      if (S.task === 'tide') body.innerHTML = TIDE_SLOTS.map(function (s) {
        var depth = berthById('B3').sill + s.tide;
        return '<button type="button" class="option-btn" data-option="' + s.time + '">' +
          '<b>' + s.time + '</b><span>' + fmt(depth) + ' m over the sill</span></button>';
      }).join('');
      if (S.task === 'invoice' || S.task === 'complete') body.innerHTML = invoiceHtml();
      if (S.task === 'complete') body.innerHTML +=
        '<button type="button" class="reset-btn" data-reset>Run Saturday again</button>';
      body.querySelectorAll('.option-btn').forEach(function (btn) {
        btn.addEventListener('click', function () { pickOption(btn.getAttribute('data-option'), btn); });
      });
      var rb = body.querySelector('[data-reset]');
      if (rb) rb.addEventListener('click', reset);
    }
    setSlab(t.slab, t.foot, S.task === 'invoice' || S.task === 'complete');
    if (S.task === 'invoice' && body) {
      body.querySelectorAll('.invoice-row, .invoice-total').forEach(function (row, i) {
        animate(row, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
          { duration: 280, delay: i * 50, fill: 'backwards',
            easing: 'cubic-bezier(.25,.74,.22,.99)' });
      });
    }
    renderPlan();
    if (focus && el['task-sentence']) el['task-sentence'].focus({ preventScroll: true });
  }

  function invoiceRows() {
    var b = S.placedBerth || 'B10';
    return [
      { label: 'SV Kittiwake — ' + b + ', 2 nights + power', amount: 160 },
      { label: 'MV Corella — B3, 1 night, arrived ' + (S.tideSlot || '10:15'), amount: 68 },
      { label: 'SV Marlin — B8, 3 nights + power', amount: 240 },
      { label: 'MV Osprey — lift and 2 nights', amount: 385 },
      { label: 'Charter fleet — 6 boats, weekend', amount: 1940 },
      { label: 'Annual berth holders — monthly run', amount: 1486 },
      { label: 'Fuel dock — account sales', amount: 533 }
    ];
  }
  function money(n) { return '$' + n.toLocaleString('en-AU'); }
  function invoiceHtml() {
    var rows = invoiceRows();
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);
    var html = rows.map(function (r) {
      return '<div class="invoice-row"><span>' + esc(r.label) + '</span><b>' + money(r.amount) + '</b></div>';
    }).join('');
    html += '<div class="invoice-total"><span>' +
      (S.closed ? 'Week reconciled, 0 unmatched' : '3 card payments unmatched') +
      '</span><b>' + money(total) + '</b></div>';
    return html;
  }

  /* ---------- actions ---------- */
  function pickBerth(id) {
    if (S.task !== 'clash') return;
    var verdict = checkBerth('kittiwake', id);
    document.querySelectorAll('.berth-btn').forEach(function (btn) {
      if (btn.dataset.state === 'rejected') btn.dataset.state = berthState(berthById(btn.dataset.berth));
    });
    var btn = document.querySelector('[data-berth="' + id + '"]');
    if (!verdict.ok) {
      S.selectedBerth = null;
      if (btn) { btn.dataset.state = 'rejected'; shake(btn); }
      reason(verdict.reason, false);
      setSlab(TASKS.clash.slab, TASKS.clash.foot, false);
      return;
    }
    S.selectedBerth = id;
    renderPlan();
    var again = document.querySelector('[data-berth="' + id + '"]');
    if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
    reason(verdict.reason, true);
    setSlab('Move Kittiwake to ' + id,
      'Power' + (verdict.berth.water ? ' and water' : ', no water tap') + ', ' + verdict.berth.walk + ' m walk to office', true);
  }

  function pickOption(id, btn) {
    document.querySelectorAll('.option-btn').forEach(function (b) { delete b.dataset.state; });
    if (S.task === 'roster') {
      var person = STAFF.filter(function (p) { return p.id === id; })[0];
      if (!person.ticket) {
        S.rosterPick = null; btn.dataset.state = 'rejected'; shake(btn);
        reason(person.reason, false);
        setSlab(TASKS.roster.slab, TASKS.roster.foot, false);
        return;
      }
      S.rosterPick = id; btn.dataset.state = 'selected';
      reason('Priya holds a fuel ticket to 2028 and isn’t on until 12:00. The swap is clean.', true);
      setSlab('Approve the swap — Priya on fuel', 'Sam off sick, Priya Sat 08:00–12:00', true);
    }
    if (S.task === 'tide') {
      var slot = TIDE_SLOTS.filter(function (s) { return s.time === id; })[0];
      S.tidePreview = slot.tide;
      var verdict = checkTideSlot(slot);
      renderPlan(); /* gauge rises to the chosen time, pass or fail */
      document.querySelectorAll('.option-btn').forEach(function (b) {
        if (b.getAttribute('data-option') === id) {
          b.dataset.state = verdict.ok ? 'selected' : 'rejected';
          if (!verdict.ok) shake(b);
        }
      });
      if (!verdict.ok) {
        S.tideSlot = null;
        reason(verdict.reason, false);
        setSlab(TASKS.tide.slab, TASKS.tide.foot, false);
        return;
      }
      S.tideSlot = id;
      reason(verdict.reason, true);
      setSlab('Bring Corella in at ' + id, fmt(verdict.depth) + ' m over the B3 sill', true);
    }
  }

  function advance(next) {
    S.task = next;
    renderTask(true);
  }

  function slabAction() {
    if (S.task === 'clash' && S.selectedBerth) {
      S.placedBerth = S.selectedBerth; S.selectedBerth = null;
      var placed = S.placedBerth;
      setSlab('Moving Kittiwake…', '', false);
      moveHull('kittiwake', function () {
        log('Fri 21:06', 'Kittiwake moved to ' + placed + ' for Sat 11:00. B8 clash cleared — Marlin keeps her berth to 11:30.');
        advance('roster');
      });
    } else if (S.task === 'roster' && S.rosterPick) {
      log('Sat 07:14', 'Roster swap approved: Priya on the fuel dock 08:00–12:00, Sam off sick.');
      log('Sat 07:15', 'Ruth Callaghan, Saltwick: “The ticket rule ended a problem I had been solving by text message for six years.” (sample entry)');
      advance('tide');
    } else if (S.task === 'tide' && S.tideSlot) {
      var slot = S.tideSlot;
      S.task = 'invoice'; /* hullRect reads task to place Corella in B3 */
      setSlab('Bringing Corella in…', '', false);
      moveHull('corella', function () {
        log('Sat ' + slot, 'Corella into B3 on the tide, ' +
          fmt(berthById('B3').sill + TIDE_SLOTS.filter(function (s) { return s.time === slot; })[0].tide - BOATS.corella.draft) +
          ' m under her keel.');
        renderTask(true);
      });
    } else if (S.task === 'invoice') {
      S.closed = true;
      log('Sun 17:52', 'Invoice run closed. $4,812 reconciled against card and transfer, 0 unmatched.');
      log('Sun 17:52', 'Greta Lindqvist, Hamnvik: “Sunday invoicing went from an hour with a calculator to checking a list that was already right.” (sample entry)');
      advance('complete');
    } else if (S.task === 'complete') {
      var plans = document.getElementById('plans');
      if (plans) plans.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }
  }

  function reset() {
    S = freshState();
    if (el.logbook) el.logbook.innerHTML = '';
    seedLog();
    renderTask(true);
  }
  function seedLog() {
    if (el.logbook) el.logbook.innerHTML = '';
    log('Fri 21:04', 'Tomorrow’s arrivals checked. One clash flagged on Pier B.');
    log('Fri 21:04', 'Berthline suggests B10 for Kittiwake — same length, power and water.');
  }

  /* Optional rate-card receipt binding (layout sheet). */
  function bindRateCard() {
    var input = document.querySelector('[data-rate-input]');
    var output = document.querySelector('[data-rate-output]');
    if (!input || !output) return;
    function update() {
      var r = rateCard(input.value);
      var text = r.band + ': ' + money(r.monthly) + ' a month, or ' + money(r.yearly) +
        ' a year' + (r.flat ? ' — flat, however far past 200 you grow' : '') + '.';
      if (output.textContent !== text) {
        output.textContent = text;
        animate(output, [{ opacity: 0.4 }, { opacity: 1 }], { duration: 180 });
      }
    }
    input.addEventListener('input', update); update();
  }

  function init() {
    if (!grab()) return;
    S = freshState();
    if (el['slab-action']) el['slab-action'].addEventListener('click', slabAction);
    var resetBtn = document.getElementById('board-reset');
    if (resetBtn) { resetBtn.hidden = false; resetBtn.addEventListener('click', reset); }
    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (isVertical() !== vertical) renderPlan();
      }, 150);
    });
    seedLog();
    renderTask(false);
    bindRateCard();
  }

  window.Berthline = {
    checkBerth: checkBerth, checkTideSlot: checkTideSlot, rateCard: rateCard,
    reset: function () { if (S) reset(); },
    state: function () { return S ? JSON.parse(JSON.stringify(S)) : null; },
    berths: BERTHS
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
