/* Berthline v3 — the working board, made physical.
   Builder B owns this file + assets/. Builder C owns index.html +
   css/board.css. Contract: js/CONTRACTS.md.
   Architecture: persistent plan DOM (built once, mutated thereafter) so
   hull drag, camera, wake and bob can run on springs. One hand-rolled
   spring integrator drives hull, camera, sheet detents, tide scrub and
   count-up — one physics voice, no CDN dependency, state completes
   instantly under prefers-reduced-motion. Validation/copy/state machine
   are v2's, unchanged. */
(function () {
  'use strict';

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var M = 13; /* plan units per metre — hulls, berths and scale share it */
  /* Design space: 1000 x 494 always. Spine y 172-204, north berths above,
     south below, fairway 378-454. Mobile keeps this geometry and moves a
     camera over it (task-framed pan/zoom) instead of transposing. */

  /* ---------- data (v2, frozen) ---------- */
  var BERTHS = [
    { id: 'B1',  side: 'N', length: 8,    power: true,  water: true,  sill: 2.6, walk: 118 },
    { id: 'B2',  side: 'S', length: 9,    power: true,  water: true,  sill: 2.6, walk: 104, occupant: 'Wren',        departs: 'Sun 09:00', img: 'boat-small' },
    { id: 'B3',  side: 'N', length: 12,   power: false, water: true,  sill: 1.2, walk: 96 },
    { id: 'B4',  side: 'S', length: 10,   power: true,  water: true,  sill: 2.6, walk: 88,  occupant: 'Osprey',      departs: 'Sat 16:00', img: 'boat-cream' },
    { id: 'B5',  side: 'N', length: 12,   power: true,  water: true,  sill: 0.5, walk: 74 },
    { id: 'B6',  side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 66,  hold: 'pontoon repair' },
    { id: 'B7',  side: 'N', length: 9.5,  power: true,  water: false, sill: 2.6, walk: 58 },
    { id: 'B8',  side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 52,  occupant: 'Marlin',      departs: 'Sat 11:30', clash: true, img: 'boat-navy' },
    { id: 'B9',  side: 'N', length: 10,   power: true,  water: true,  sill: 2.6, walk: 46,  occupant: 'Tern',        departs: 'Sun 08:00', img: 'boat-grey' },
    { id: 'B10', side: 'S', length: 12,   power: true,  water: true,  sill: 2.6, walk: 40,  suggested: true },
    { id: 'B11', side: 'N', length: 8.5,  power: false, water: false, sill: 2.6, walk: 30 },
    { id: 'B12', side: 'S', length: 12,   power: true,  water: false, sill: 2.6, walk: 18 }
  ];
  var BOATS = {
    kittiwake: { name: 'SV Kittiwake', length: 11, draft: 1.9, needsPower: true, needsWater: true,  arrival: 'Sat 11:00', tideAtArrival: 1.1, img: 'boat-kittiwake', home: [340, 412] },
    corella:   { name: 'MV Corella',   length: 11.5, draft: 2.4, needsPower: false, berth: 'B3', img: 'boat-corella', home: [500, 412] }
  };
  var STAFF = [
    { id: 'ana',   name: 'Ana',   note: 'Dock crew, on since 06:00',        ticket: false, reason: 'Ana doesn’t hold a fuel ticket. The fuel dock can’t run on a borrowed one.' },
    { id: 'jack',  name: 'Jack',  note: 'Dock crew, ticket lapsed in March', ticket: false, reason: 'Jack’s fuel ticket lapsed in March. Berthline won’t roster him on the fuel dock until it’s renewed.' },
    { id: 'priya', name: 'Priya', note: 'Dock crew, fuel ticket to 2028',    ticket: true }
  ];
  var TIDE_SLOTS = [
    { time: '09:00', tide: 1.1 }, { time: '09:40', tide: 1.35 },
    { time: '10:15', tide: 1.7 }, { time: '11:00', tide: 2.05 }
  ];
  /* Continuous tide curve for the scrub (minutes from midnight, metres).
     Slot values sit exactly on it; 12:20 is high water. */
  var TIDE_CURVE = [[480, 0.82], [540, 1.1], [580, 1.35], [615, 1.7], [660, 2.05], [740, 2.5]];
  var CLEARANCE = 0.3;

  var TASKS = {
    clash:   { clock: 'Fri 21:04', tide: 'Low water 06:12 Sat',
               sentence: 'Kittiwake arrives at 11:00 tomorrow. B8 is taken until 11:30.',
               slab: 'Pick a berth for Kittiwake', foot: '11 m, needs power and water, draws 1.9 m' },
    roster:  { clock: 'Sat 07:12', tide: 'Rising, high water 12:20',
               sentence: 'Sam has called in sick. The fuel dock opens at 08:00 and needs a ticket holder.',
               slab: 'Pick who takes the fuel dock', foot: 'Sat 08:00–12:00, fuel ticket required' },
    tide:    { clock: 'Sat 09:40', tide: 'Rising, 1.35 m and climbing',
               sentence: 'Corella draws 2.4 m and is booked into B3. The sill there is shallow — pick her arrival.',
               slab: 'Pick an arrival slot', foot: 'B3 sill 1.2 m charted, needs 0.3 m under the keel' },
    invoice: { clock: 'Sun 17:40', tide: 'Falling, low water 19:05',
               sentence: 'The weekend’s departures are on the board. Close the run and reconcile the week.',
               slab: 'Close the Sunday run', foot: '3 card payments still unmatched' },
    complete:{ clock: 'Sun 17:52', tide: 'Falling, low water 19:05',
               sentence: 'Week closed: $4,812 reconciled, 0 unmatched. That was one Saturday on the board.',
               slab: 'Put your marina on this board', foot: 'Plans are priced by berth, not by seat' }
  };
  /* Time-of-day tint arc: multiply overlay per task, subtle, never a swap. */
  var TINTS = {
    clash:    'rgba(24,44,74,0.13)',   /* Fri night */
    roster:   'rgba(214,164,96,0.10)', /* Sat first light */
    tide:     'rgba(190,214,205,0.05)',/* Sat mid-morning */
    invoice:  'rgba(198,120,52,0.13)', /* Sun evening */
    complete: 'rgba(52,52,92,0.11)'    /* Sun dusk */
  };

  /* ---------- validation engine (v2, frozen) ---------- */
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

  function rateCard(berths) {
    var n = Math.max(0, Math.floor(Number(berths) || 0));
    if (n <= 40)  return { band: 'Up to 40 berths',  monthly: 49,  yearly: 490,  flat: false };
    if (n <= 120) return { band: '41–120 berths',    monthly: 99,  yearly: 990,  flat: false };
    if (n <= 200) return { band: '121–200 berths',   monthly: 179, yearly: 1790, flat: false };
    return { band: 'Over 200 berths', monthly: 179, yearly: 1790, flat: true };
  }

  function tideAt(minutes) {
    var c = TIDE_CURVE;
    if (minutes <= c[0][0]) return c[0][1];
    for (var i = 1; i < c.length; i++) {
      if (minutes <= c[i][0]) {
        var t = (minutes - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
        t = t * t * (3 - 2 * t); /* smoothstep between surveyed points */
        return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
      }
    }
    return c[c.length - 1][1];
  }
  function slotMinutes(time) { var p = time.split(':'); return (+p[0]) * 60 + (+p[1]); }

  /* ---------- state ---------- */
  var S;
  function freshState() {
    return { task: 'clash', placedBerth: null, selectedBerth: null, rosterPick: null,
             tideSlot: null, tidePreview: null, closed: false, log: [] };
  }

  /* ---------- spring integrator (one physics voice) ----------
     Semi-implicit Euler at fixed substeps; velocity survives retargeting.
     Defaults: k=170 c=26 (soft stop, breathing overshoot);
     hull k=90 c=20 m=1.4 (heavy, water-dragged); sheet k=210 c=30. */
  function Spring(x, k, c, m) {
    this.x = x; this.v = 0; this.target = x;
    this.k = k || 170; this.c = c || 26; this.m = m || 1;
    this.active = false;
  }
  Spring.prototype.to = function (target, k, c, m) {
    if (k) this.k = k; if (c) this.c = c; if (m) this.m = m;
    this.target = target;
    if (reduced) { this.x = target; this.v = 0; this.active = false; }
    else this.active = true;
    wake();
  };
  Spring.prototype.jump = function (x) { this.x = x; this.target = x; this.v = 0; this.active = false; };
  Spring.prototype.step = function (dt) {
    if (!this.active) return;
    var steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    var h = dt / steps;
    for (var i = 0; i < steps; i++) {
      var a = (-this.k * (this.x - this.target) - this.c * this.v) / this.m;
      this.v += a * h; this.x += this.v * h;
    }
    if (Math.abs(this.x - this.target) < 0.02 && Math.abs(this.v) < 0.02) {
      this.x = this.target; this.v = 0; this.active = false;
    }
  };

  /* ---------- geometry ---------- */
  function berthRect(b, i) {
    var x = 70 + i * 74, h = b.length * M;
    return b.side === 'N' ? { x: x, y: 172 - h, w: 64, h: h }
                          : { x: x, y: 204, w: 64, h: h };
  }
  function berthCentre(b, i) { var r = berthRect(b, i); return [r.x + r.w / 2, r.y + r.h / 2]; }
  function berthHeading(b) { return b.side === 'N' ? -90 : 90; } /* bow out */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angleLerp(a, b, t) {
    var d = ((b - a + 540) % 360) - 180;
    return a + d * t;
  }

  /* ---------- injected styles for B's systems ----------
     C owns layout/typography; these rules cover only elements board.js
     emits (hulls, gauge, scrub, camera furniture) plus state hooks.
     Token-driven with fallbacks so C's palette wins. */
  var CSS = [
    '.pier-plan.v3-ready{position:relative;overflow:hidden;container-type:inline-size}',
    '.v3-world{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}',
    '.v3-water{position:absolute;inset:-2%;width:104%;height:104%;object-fit:cover;pointer-events:none}',
    '.v3-tint{position:absolute;inset:0;pointer-events:none;transition:background-color 1400ms ease;z-index:1}',
    '.v3-waterline{position:absolute;left:0;right:0;bottom:0;pointer-events:none;z-index:1;',
    ' background:linear-gradient(to top,rgba(71,100,126,.28),rgba(71,100,126,0));opacity:0;transition:opacity 600ms ease}',
    '.v3-chart{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}',
    '.v3-spine{position:absolute;background:url(assets/pontoon-strip.webp) repeat-x center/ auto 160%;',
    ' box-shadow:0 2px 7px rgba(18,51,44,.35),inset 0 0 0 1px rgba(28,43,38,.45);z-index:3}',
    '.v3-finger{position:absolute;background:url(assets/pontoon-strip.webp) repeat center/140% auto;',
    ' box-shadow:inset 0 0 0 1px rgba(28,43,38,.35);z-index:3;pointer-events:none}',
    '.v3-plate{position:absolute;z-index:4;box-shadow:0 3px 10px rgba(18,51,44,.38);outline:1px solid rgba(28,43,38,.5);',
    ' transition:box-shadow 500ms ease,outline-color 500ms ease;pointer-events:none}',
    '.v3-plate img{display:block;width:100%;height:100%;object-fit:cover}',
    '.v3-plate .v3-plate-name{position:absolute;left:0;right:0;bottom:-17px;text-align:center;',
    ' font:italic 500 12.5px/1 "Newsreader",Georgia,serif;color:var(--ink,#1c2b26);',
    ' text-shadow:0 0 5px rgba(250,247,240,.9),0 0 3px rgba(250,247,240,.9)}',
    '.v3-plate.is-live{outline:2px solid var(--harbour,#0e6b5c);box-shadow:0 3px 14px rgba(14,107,92,.45)}',
    '.v3-spine-name{position:absolute;top:50%;transform:translateY(-50%);z-index:4;pointer-events:none;',
    ' font:italic 500 11px/1 "Newsreader",Georgia,serif;color:#f4f1e8;letter-spacing:.14em;',
    ' text-shadow:0 1px 4px rgba(0,0,0,.55)}',
    /* hulls */
    '.hull{position:absolute;left:0;top:0;z-index:6;pointer-events:none;will-change:transform}',
    '.hull img{display:block;width:100%;height:auto;pointer-events:none;-webkit-user-drag:none}',
    '.hull::before{content:"";position:absolute;inset:12% 2% 4% 6%;border-radius:50%;',
    ' background:radial-gradient(ellipse at center,rgba(14,38,32,.42),rgba(14,38,32,0) 68%);',
    ' transform:translate(4px,7px);z-index:-1}',
    '.hull-occupant{z-index:5}',
    '.hull-draggable{pointer-events:auto;cursor:grab;touch-action:none;z-index:8}',
    '.hull-draggable:active{cursor:grabbing}',
    '.hull-name{position:absolute;left:50%;top:calc(100% + 2px);transform:translateX(-50%) rotate(var(--hull-rot,0deg));',
    ' font:italic 500 13.5px/1 "Newsreader",Georgia,serif;white-space:nowrap;color:var(--ink,#1c2b26);',
    ' text-shadow:0 0 6px rgba(250,247,240,.95),0 0 3px rgba(250,247,240,.95);pointer-events:none}',
    '.hull-placed .hull-name{display:none}',
    '.berth-btn b,.berth-btn .berth-state,.berth-btn .berth-sub{text-shadow:0 0 6px rgba(250,247,240,.95),0 0 3px rgba(250,247,240,.95),0 1px 2px rgba(250,247,240,.8)}',
    /* berth state hooks */
    '.berth-btn{z-index:7}',
    '.berth-btn .v3-berth-meta{position:absolute;display:flex;align-items:center;gap:2px;max-width:none;white-space:nowrap;',
    ' font-size:clamp(7px,0.92cqw,9.5px);font-weight:600;letter-spacing:.02em;color:var(--ink,#1c2b26);opacity:.82;',
    ' text-shadow:0 0 5px rgba(250,247,240,.9),0 0 3px rgba(250,247,240,.9);pointer-events:none}',
    '.berth-btn[data-side="N"] .v3-berth-meta{bottom:4px;right:4px}',
    '.berth-btn[data-side="S"] .v3-berth-meta{bottom:4px;left:4px}',
    '.berth-btn .v3-berth-meta svg{width:clamp(6px,0.82cqw,8.5px);height:clamp(6px,0.82cqw,8.5px);flex:none}',
    '.berth-btn[data-clash="true"]{background:repeating-linear-gradient(45deg,rgba(179,53,43,.16) 0 6px,transparent 6px 12px);',
    ' box-shadow:inset 0 0 0 2px var(--signal,#b3352b)}',
    '.berth-btn[data-clash="true"] .berth-sub{color:var(--signal,#b3352b);font-weight:700}',
    '@keyframes v3-breathe{0%,100%{box-shadow:inset 0 0 0 2px rgba(14,107,92,.95)}50%{box-shadow:inset 0 0 0 2px rgba(14,107,92,.30)}}',
    '.berth-btn[data-state="suggested"]{animation:v3-breathe 2.4s ease-in-out infinite}',
    '.berth-btn[data-drag-over="valid"]{box-shadow:inset 0 0 0 2.5px var(--harbour,#0e6b5c);background:rgba(14,107,92,.14);animation:none}',
    '.berth-btn[data-drag-over="invalid"]{box-shadow:inset 0 0 0 2.5px var(--signal,#b3352b);background:rgba(179,53,43,.10);animation:none}',
    '.berth-btn[data-flash="true"]{box-shadow:inset 0 0 0 2px var(--harbour,#0e6b5c);background:rgba(14,107,92,.12)}',
    '.berth-btn[data-grounded="true"]{box-shadow:inset 0 -4px 0 var(--signal,#b3352b)}',
    '.berth-btn[data-side="N"][data-grounded="true"]{box-shadow:inset 0 4px 0 var(--signal,#b3352b)}',
    '.berth-btn:focus-visible{outline:2px solid var(--harbour,#0e6b5c);outline-offset:-2px}',
    /* tide gauge instrument (fixed to plan viewport, outside camera) */
    '.tide-gauge{position:absolute;right:8px;top:50%;transform:translateY(-50%);z-index:9;',
    ' width:28px;height:min(46%,230px);min-height:150px;border:1.5px solid rgba(28,43,38,.65);border-radius:3px;',
    ' background:rgba(250,247,240,.72);overflow:visible;transition:width 500ms cubic-bezier(.25,.74,.22,.99);pointer-events:none}',
    '.tide-gauge.is-live{width:40px}',
    '.tide-gauge-fill{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(to top,rgba(51,80,107,.85),rgba(71,100,126,.55));',
    ' border-top:2px solid #33506b}',
    '.v3-gauge-tick{position:absolute;left:0;width:9px;height:1.5px;background:rgba(28,43,38,.7)}',
    '.v3-gauge-tick b{position:absolute;left:12px;top:-6px;font:600 10px/1 var(--sans,sans-serif);color:var(--ink,#1c2b26)}',
    '.v3-gauge-tick:nth-of-type(4) b{top:3px}',
    '.v3-gauge-draft{position:absolute;left:-5px;right:-5px;height:0;border-top:2px dashed var(--signal,#b3352b);opacity:0;transition:opacity 400ms}',
    '.tide-gauge.is-live .v3-gauge-draft{opacity:1}',
    '.v3-gauge-draft b{position:absolute;left:2px;top:-15px;white-space:nowrap;',
    ' font:600 10.5px/1 var(--sans,sans-serif);color:var(--signal,#b3352b);',
    ' text-shadow:0 0 5px rgba(250,247,240,.95)}',
    '.tide-gauge-readout{position:absolute;right:-2px;top:-27px;bottom:auto;height:auto;white-space:nowrap;',
    ' font:700 14px/1 "Archivo",var(--sans,sans-serif);font-variation-settings:"wdth" 118;color:#33506b;',
    ' font-variant-numeric:tabular-nums;text-shadow:0 0 6px rgba(250,247,240,.95),0 0 3px rgba(250,247,240,.95)}',
    /* pier-strip camera indicator (mobile) */
    '.v3-pier-strip{position:absolute;left:12px;bottom:10px;z-index:9;width:118px;height:14px;display:none;pointer-events:none}',
    '.v3-pier-strip .v3-strip-spine{position:absolute;left:0;right:0;top:6px;height:2px;background:rgba(28,43,38,.55)}',
    '.v3-pier-strip .v3-strip-window{position:absolute;top:0;height:14px;border:1.5px solid var(--harbour,#0e6b5c);',
    ' border-radius:2px;background:rgba(14,107,92,.14)}',
    /* tide scrub */
    '.v3-tide-scrub{margin:4px 0 14px;user-select:none;-webkit-user-select:none}',
    '.v3-scrub-track{position:relative;height:104px;touch-action:none;cursor:ew-resize}',
    '.v3-scrub-track svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}',
    '.v3-scrub-handle{position:absolute;top:0;bottom:18px;width:26px;margin-left:-13px;cursor:grab;touch-action:none}',
    '.v3-scrub-handle::before{content:"";position:absolute;left:50%;top:6px;bottom:0;width:2.5px;margin-left:-1.25px;',
    ' background:var(--harbour,#0e6b5c);border-radius:2px}',
    '.v3-scrub-handle::after{content:"";position:absolute;left:50%;top:0;width:17px;height:17px;margin-left:-8.5px;',
    ' border-radius:50%;background:var(--bone,#faf7f0);border:2.5px solid var(--harbour,#0e6b5c);',
    ' box-shadow:0 2px 7px rgba(18,51,44,.35)}',
    '.v3-scrub-handle:focus-visible{outline:2px solid var(--harbour,#0e6b5c);outline-offset:3px;border-radius:4px}',
    '.v3-scrub-handle.is-clear::after{background:var(--harbour,#0e6b5c)}',
    '.v3-scrub-readout{display:flex;align-items:baseline;gap:12px;margin-top:2px}',
    '.v3-scrub-time{font:700 30px/1 "Archivo",var(--sans,sans-serif);font-variation-settings:"wdth" 118;',
    ' font-variant-numeric:tabular-nums;color:var(--ink,#1c2b26)}',
    '.v3-scrub-depth{font-size:14.5px;color:#33506b;font-weight:600;font-variant-numeric:tabular-nums}',
    '.v3-scrub-depth.is-clear{color:var(--harbour,#0e6b5c)}',
    /* invoice poster total */
    '.invoice-total .v3-total-num{font-family:"Archivo",var(--sans,sans-serif);font-variation-settings:"wdth" 122;',
    ' font-weight:750;font-variant-numeric:tabular-nums}',
    '@media (max-width:1100px){.berth-btn .v3-berth-meta svg{display:none}}',
    /* mobile: camera stage — plan keeps desktop geometry, camera frames it */
    '@media (max-width:900px){',
    ' .pier-plan.v3-ready{height:min(38svh,400px);min-height:300px}',
    ' .v3-pier-strip{display:block}',
    ' .tide-gauge{right:4px;height:140px;min-height:140px;width:23px}',
    ' .tide-gauge.is-live{width:32px}',
    ' .tide-gauge-readout{font-size:12.5px;top:-22px}',
    ' .hull-name{font-size:9px;transform:translateX(-38%) rotate(var(--hull-rot,0deg))}',
    ' .berth-btn .v3-berth-meta{font-size:7.5px}',
    ' .berth-btn .v3-berth-meta svg{display:none}',
    ' .v3-spine-name{font-size:9px}',
    ' .berth-btn b{font-size:10.5px}',
    ' .berth-btn .berth-state,.berth-btn .berth-sub{font-size:8px}',
    ' .v3-plate .v3-plate-name{font-size:8.5px;bottom:-13px}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    ' .berth-btn[data-state="suggested"]{animation:none;box-shadow:inset 0 0 0 2px rgba(14,107,92,.9)}',
    ' .v3-tint,.v3-waterline,.tide-gauge{transition:none}',
    '}'
  ].join('\n');

  function injectCSS() {
    if (document.getElementById('v3-board-style')) return;
    var st = document.createElement('style');
    st.id = 'v3-board-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ---------- DOM ---------- */
  var el = {};
  var plan, world, chartSvg, wakePath, mooringG, walkPath, tintEl, waterlineEl, waterImg;
  var gaugeEl, gaugeFill, gaugeReadout, stripWindow;
  var berthBtns = {};   /* id -> button (persistent) */
  var hulls = {};       /* id -> hull record */
  var fuelPlate, officePlate;

  function grab() {
    ['board-clock', 'board-tide', 'pier-plan', 'task-sentence',
     'task-body', 'task-reason', 'logbook', 'slab-action'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
    plan = el['pier-plan'];
    return !!plan;
  }

  function pctX(u) { return (u / 10) + '%'; }        /* units -> % of world w */
  function pctY(u) { return (u / 494 * 100) + '%'; } /* units -> % of world h */

  var PLUG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 1v3M8 1v3M2.5 4h7v2.2a3.5 3.5 0 0 1-7 0Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  var DROP = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.2C6 1.2 2.4 5.6 2.4 8a3.6 3.6 0 0 0 7.2 0C9.6 5.6 6 1.2 6 1.2Z" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

  function sounding(x, y, whole, tenth) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="middle" ' +
      'font-family="Newsreader,Georgia,serif" font-style="italic" font-size="15" fill="#33506b">' +
      whole + '<tspan dy="3" font-size="10.5">' + tenth + '</tspan></text>';
  }

  function buildPlan() {
    injectCSS();
    plan.classList.add('v3-ready');
    plan.style.aspectRatio = '1000 / 494'; /* mobile CSS height overrides */
    plan.innerHTML = '';
    world = document.createElement('div');
    world.className = 'v3-world';
    plan.appendChild(world);

    waterImg = document.createElement('img');
    waterImg.className = 'v3-water';
    waterImg.src = 'assets/water-plate.webp';
    waterImg.alt = '';
    waterImg.setAttribute('aria-hidden', 'true');
    world.appendChild(waterImg);

    tintEl = document.createElement('div');
    tintEl.className = 'v3-tint';
    world.appendChild(tintEl);
    waterlineEl = document.createElement('div');
    waterlineEl.className = 'v3-waterline';
    world.appendChild(waterlineEl);

    /* Chart layer: berth hairlines, isobath curves, soundings, fairway,
       compass rose, walk line, wake, mooring lines. */
    var s = [];
    s.push('<svg class="v3-chart" viewBox="0 0 1000 494" preserveAspectRatio="none" aria-hidden="true" focusable="false">');
    s.push('<defs><filter id="v3-wake-blur" x="-60%" y="-60%" width="220%" height="220%">' +
           '<feGaussianBlur stdDeviation="5"/></filter></defs>');
    /* berth water delineation — hairline, no white cards */
    BERTHS.forEach(function (b, i) {
      var r = berthRect(b, i);
      s.push('<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h +
        '" fill="rgba(250,247,240,0.10)" stroke="rgba(28,43,38,0.38)" stroke-width="1"/>');
    });
    /* smooth isobaths around B3 / B5 shallows (dash-dot, labelled in break) */
    [[250, '1.2'], [398, '0.5']].forEach(function (cfg) {
      var cx = cfg[0];
      [86, 108].forEach(function (rx, k) {
        var ry = 118 + k * 26;
        s.push('<path d="M' + (cx - rx) + ',196 C' + (cx - rx) + ',' + (196 - ry) + ' ' +
          (cx - rx * 0.4) + ',' + (196 - ry - 18) + ' ' + cx + ',' + (196 - ry - 18) +
          ' C' + (cx + rx * 0.4) + ',' + (196 - ry - 18) + ' ' + (cx + rx) + ',' + (196 - ry) +
          ' ' + (cx + rx) + ',196" fill="none" stroke="#47647e" stroke-width="1.2" ' +
          'stroke-dasharray="9 4 2 4" opacity="' + (0.75 - k * 0.25) + '"/>');
      });
      s.push('<text x="' + cx + '" y="368" text-anchor="middle" font-family="Newsreader,Georgia,serif" ' +
        'font-style="italic" font-size="14" fill="#33506b">sill ' + cfg[1] + ' m</text>');
    });
    /* fairway */
    s.push('<rect x="40" y="378" width="920" height="76" fill="none" stroke="rgba(71,100,126,0.55)" ' +
           'stroke-width="1.2" stroke-dasharray="6 6"/>');
    /* soundings: denser near shallows, sparse in fairway */
    s.push(sounding(140, 40, '3', '1'), sounding(322, 34, '2', '8'), sounding(472, 40, '3', '6'),
           sounding(620, 34, '3', '9'), sounding(768, 40, '4', '1'), sounding(916, 40, '4', '4'),
           sounding(180, 368, '2', '7'), sounding(546, 368, '3', '3'), sounding(842, 368, '3', '8'),
           sounding(660, 440, '4', '2'), sounding(884, 404, '4', '6'));
    /* compass rose, small, north-east water */
    s.push('<g transform="translate(952,52)" stroke="rgba(28,43,38,0.75)" fill="rgba(28,43,38,0.75)">' +
      '<circle r="17" fill="none" stroke-width="1" opacity="0.6"/>' +
      '<path d="M0,-21 L4,0 L0,21 L-4,0 Z" stroke="none"/>' +
      '<path d="M-21,0 L0,-4 L21,0 L0,4 Z" stroke="none" opacity="0.45"/>' +
      '<text y="-26" text-anchor="middle" font-size="13" font-family="Newsreader,Georgia,serif" ' +
      'font-style="italic" stroke="none">N</text></g>');
    /* neatline double rule */
    s.push('<rect x="7" y="7" width="986" height="480" fill="none" stroke="rgba(28,43,38,0.55)" stroke-width="1.6"/>');
    s.push('<rect x="12" y="12" width="976" height="470" fill="none" stroke="rgba(28,43,38,0.35)" stroke-width="0.8"/>');
    /* walk line office -> fuel (roster), drawn when Priya is picked */
    s.push('<path id="v3-walk" d="M934,188 L66,188" fill="none" stroke="#0e6b5c" stroke-width="2.4" ' +
           'stroke-dasharray="1 7" stroke-linecap="round" opacity="0"/>');
    s.push('<path id="v3-wake" d="" fill="rgba(250,247,240,0.55)" filter="url(#v3-wake-blur)" opacity="0"/>');
    s.push('<g id="v3-mooring" stroke="rgba(28,43,38,0.8)" stroke-width="1.6" opacity="0"></g>');
    s.push('</svg>');
    var chartWrap = document.createElement('div');
    chartWrap.innerHTML = s.join('');
    chartSvg = chartWrap.firstChild;
    world.appendChild(chartSvg);
    wakePath = chartSvg.querySelector('#v3-wake');
    mooringG = chartSvg.querySelector('#v3-mooring');
    walkPath = chartSvg.querySelector('#v3-walk');

    /* fingers between berths */
    for (var fi = 0; fi <= 12; fi++) {
      ['N', 'S'].forEach(function (side) {
        var len = 0;
        [fi - 1, fi].forEach(function (bi) {
          if (BERTHS[bi] && BERTHS[bi].side === side) len = Math.max(len, BERTHS[bi].length * M);
        });
        if (!len) return;
        var f = document.createElement('div');
        f.className = 'v3-finger';
        f.style.left = pctX(65 + fi * 74);
        f.style.width = pctX(10);
        if (side === 'N') { f.style.top = pctY(172 - len); f.style.height = pctY(len); }
        else { f.style.top = pctY(204); f.style.height = pctY(len); }
        world.appendChild(f);
      });
    }
    /* spine */
    var spine = document.createElement('div');
    spine.className = 'v3-spine';
    spine.style.left = pctX(40); spine.style.width = pctX(920);
    spine.style.top = pctY(172); spine.style.height = pctY(32);
    world.appendChild(spine);
    var pierName = document.createElement('span');
    pierName.className = 'v3-spine-name';
    pierName.textContent = 'PIER B';
    pierName.style.left = '50%'; pierName.style.top = pctY(188);
    pierName.style.transform = 'translate(-50%,-50%)';
    world.appendChild(pierName);

    /* fuel + office plates astride the spine ends */
    fuelPlate = plate('assets/fuel-dock.webp', 'Fuel dock', 22, 142, 70);
    officePlate = plate('assets/office-roof.webp', 'Office', 906, 142, 70);
    world.appendChild(fuelPlate);
    world.appendChild(officePlate);

    /* berth buttons (persistent) */
    BERTHS.forEach(function (b, i) {
      var r = berthRect(b, i);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'berth-btn';
      btn.dataset.berth = b.id;
      btn.dataset.side = b.side;
      if (b.clash) btn.dataset.clash = 'true';
      btn.style.position = 'absolute';
      btn.style.left = pctX(r.x); btn.style.top = pctY(r.y);
      btn.style.width = pctX(r.w); btn.style.height = pctY(r.h);
      btn.innerHTML = '<b>' + b.id + '</b>' +
        '<span class="berth-state"></span><span class="berth-sub"></span>' +
        '<span class="v3-berth-meta">' + fmt(b.length) + ' m' +
        (b.power ? PLUG : '') + (b.water ? DROP : '') + '</span>';
      btn.addEventListener('click', function () { pickBerth(b.id); });
      btn.addEventListener('keydown', function (e) {
        var btns = BERTHS.map(function (bb) { return berthBtns[bb.id]; })
          .filter(function (x) { return x && !x.disabled; });
        var idx = btns.indexOf(btn), next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = btns[idx + 1];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = btns[idx - 1];
        else if (e.key === 'Home') next = btns[0];
        else if (e.key === 'End') next = btns[btns.length - 1];
        if (next) { e.preventDefault(); next.focus({ preventScroll: true }); }
      });
      berthBtns[b.id] = btn;
      world.appendChild(btn);
    });

    /* occupant hulls (persistent, bobbing) */
    BERTHS.forEach(function (b, i) {
      if (!b.occupant) return;
      var c = berthCentre(b, i);
      hulls['occ-' + b.id] = makeHull('occ-' + b.id, b.img, (b.length - 1.2) * M,
        c[0], c[1], berthHeading(b), 'hull hull-occupant', null);
    });
    /* moving hulls */
    hulls.kittiwake = makeHull('kittiwake', BOATS.kittiwake.img, BOATS.kittiwake.length * M,
      BOATS.kittiwake.home[0], BOATS.kittiwake.home[1], 0, 'hull', BOATS.kittiwake.name);
    hulls.corella = makeHull('corella', BOATS.corella.img, BOATS.corella.length * M,
      BOATS.corella.home[0], BOATS.corella.home[1], 0, 'hull', BOATS.corella.name);
    hulls.corella.el.style.display = 'none';

    /* tide gauge instrument — fixed to viewport, outside the camera */
    gaugeEl = document.createElement('div');
    gaugeEl.className = 'tide-gauge';
    gaugeEl.setAttribute('aria-hidden', 'true');
    var ticks = '';
    [0, 1, 2, 3].forEach(function (m) {
      ticks += '<span class="v3-gauge-tick" style="bottom:' + (m / 3 * 100) + '%"><b>' + m + '</b></span>';
    });
    gaugeEl.innerHTML = '<div class="tide-gauge-fill"></div>' + ticks +
      '<span class="v3-gauge-draft" style="bottom:' + (1.5 / 3 * 100) + '%"><b>1.5</b></span>' +
      '<span class="tide-gauge-readout">0.6 m</span>';
    plan.appendChild(gaugeEl);
    gaugeFill = gaugeEl.querySelector('.tide-gauge-fill');
    gaugeReadout = gaugeEl.querySelector('.tide-gauge-readout');

    /* pier-strip camera indicator */
    var strip = document.createElement('div');
    strip.className = 'v3-pier-strip';
    strip.setAttribute('aria-hidden', 'true');
    strip.innerHTML = '<span class="v3-strip-spine"></span><span class="v3-strip-window"></span>';
    plan.appendChild(strip);
    stripWindow = strip.querySelector('.v3-strip-window');

    layoutWorld();
  }

  function plate(src, name, x, y, w) {
    var d = document.createElement('div');
    d.className = 'v3-plate';
    d.style.left = pctX(x); d.style.top = pctY(y); d.style.width = pctX(w);
    d.style.aspectRatio = '760 / 516';
    d.innerHTML = '<img src="' + src + '" alt="" aria-hidden="true">' +
      '<span class="v3-plate-name">' + name + '</span>';
    return d;
  }

  function makeHull(id, img, lenUnits, cx, cy, heading, cls, name) {
    var d = document.createElement('div');
    d.className = cls;
    d.dataset.hull = id;
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<img src="assets/' + img + '.webp" alt="" draggable="false">' +
      (name ? '<span class="hull-name">' + esc(name) + '</span>' : '');
    world.appendChild(d);
    var rec = {
      id: id, el: d, len: lenUnits,
      x: new Spring(cx, 90, 20, 1.4), y: new Spring(cy, 90, 20, 1.4),
      heading: heading, headingTarget: heading,
      bobPhase: Math.random() * Math.PI * 2, bobAmp: 1.3,
      visible: true, gone: false
    };
    return rec;
  }

  /* ---------- camera (mobile task-framed pan/zoom; desktop identity) ---------- */
  var cam = { cx: new Spring(500, 120, 24), cy: new Spring(247, 120, 24),
              scale: new Spring(1, 120, 24), whole: false };
  var FRAMES = { /* centre x, centre y, visible width in units */
    clash:    [555, 295, 560],
    roster:   [290, 265, 580],
    tide:     [330, 280, 600],
    invoice:  [500, 247, 1000],
    complete: [500, 247, 1000]
  };
  function isMobile() { return window.innerWidth <= 900; }
  function planSize() { return { w: plan.clientWidth || 1000, h: plan.clientHeight || 494 }; }
  function unitPx() { return planSize().w / 1000; }

  function frameTask(task, instant) {
    if (!isMobile()) {
      cam.cx.jump(500); cam.cy.jump(247); cam.scale.jump(1);
    } else {
      var f = FRAMES[task] || FRAMES.invoice;
      var targetScale = 1000 / f[2];
      /* Wide-short stages (tablet): never zoom past filling the height,
         or north berths and the fairway hull fall out of frame. */
      var ps = planSize();
      var fillH = ps.h / (unitPx() * 494) * 1.02;
      if (targetScale > fillH) targetScale = fillH;
      if (instant || reduced) {
        cam.cx.jump(f[0]); cam.cy.jump(f[1]); cam.scale.jump(targetScale);
      } else {
        cam.cx.to(f[0]); cam.cy.to(f[1]); cam.scale.to(targetScale);
      }
    }
    cam.whole = (task === 'invoice' || task === 'complete');
    applyCamera();
    wake();
  }
  function clampCamera(rubber) {
    var ps = planSize(), u = unitPx(), sc = cam.scale.x;
    var visW = ps.w / (u * sc), visH = ps.h / (u * sc);
    function cl(v, vis, total) {
      if (vis >= total) return total / 2;
      var lo = vis / 2, hi = total - vis / 2;
      if (!rubber) return clamp(v, lo, hi);
      if (v < lo) return lo + (v - lo) * 0.35; /* rubber-band past edge */
      if (v > hi) return hi + (v - hi) * 0.35;
      return v;
    }
    return [cl(cam.cx.x, visW, 1000), cl(cam.cy.x, visH, 494), visW];
  }
  var worldSizedFor = 0;
  function applyCamera() {
    if (!world) return;
    var ps = planSize(), u = unitPx();
    if (worldSizedFor !== ps.w) { /* size only on resize — never per frame */
      worldSizedFor = ps.w;
      world.style.width = ps.w + 'px';
      world.style.height = (ps.w * 494 / 1000) + 'px';
    }
    var c = clampCamera(panDrag.active);
    var tx = ps.w / 2 - c[0] * u * cam.scale.x;
    var ty = ps.h / 2 - c[1] * u * cam.scale.x;
    world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + cam.scale.x + ')';
    if (stripWindow) {
      var visW = Math.min(1000, c[2]);
      stripWindow.style.left = clamp((c[0] - visW / 2) / 10, 0, 100) + '%';
      stripWindow.style.width = (visW / 10) + '%';
    }
  }
  function layoutWorld() { applyCamera(); renderHulls(0); }

  /* client point -> design units (inverse camera) */
  function toUnits(clientX, clientY) {
    var r = plan.getBoundingClientRect();
    var ps = planSize(), u = unitPx();
    var c = clampCamera(false);
    return [
      c[0] + (clientX - r.left - ps.w / 2) / (u * cam.scale.x),
      c[1] + (clientY - r.top - ps.h / 2) / (u * cam.scale.x)
    ];
  }

  /* ---------- render loop ---------- */
  var rafId = 0, lastT = 0, boardVisible = true, inTick = false;
  var parallax = { x: 0, y: 0, tx: 0, ty: 0 };
  function wake() {
    if (inTick) return; /* tick reschedules itself; never multiply loops */
    if (!rafId && boardVisible) { lastT = performance.now(); rafId = requestAnimationFrame(tick); }
  }
  function tick(now) {
    rafId = 0; inTick = true;
    var dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
    lastT = now;
    var busy = false;
    [cam.cx, cam.cy, cam.scale].forEach(function (sp) { sp.step(dt); if (sp.active) busy = true; });
    if (panDrag.active || Math.abs(panDrag.vx) > 2 || Math.abs(panDrag.vy) > 2) {
      stepPan(dt); busy = true;
    }
    Object.keys(hulls).forEach(function (id) {
      var h = hulls[id];
      h.x.step(dt); h.y.step(dt);
      if (h.x.active || h.y.active) busy = true;
      /* heading eases toward target; yaw-by-velocity feeds headingTarget */
      var prev = h.heading;
      h.heading = angleLerp(h.heading, h.headingTarget, reduced ? 1 : 1 - Math.exp(-dt * 5.5));
      if (Math.abs(((h.heading - prev + 540) % 360) - 180) > 0.01) busy = true;
    });
    if (drag.active) { stepDrag(dt); busy = true; }
    if (glide.active) { stepGlide(dt); busy = true; }
    if (scrubSpring && scrubSpring.active) { scrubSpring.step(dt); applyScrub(scrubSpring.x, false); busy = true; }
    if (countSpring && countSpring.active) { countSpring.step(dt); applyCount(); busy = true; }
    /* lagged pointer parallax on the water plate (desktop, subtle) */
    if (!reduced && !isMobile()) {
      parallax.x = lerp(parallax.x, parallax.tx, 0.04);
      parallax.y = lerp(parallax.y, parallax.ty, 0.04);
      if (Math.abs(parallax.tx - parallax.x) > 0.05) busy = true;
      if (waterImg) waterImg.style.transform =
        'translate(' + parallax.x.toFixed(2) + 'px,' + parallax.y.toFixed(2) + 'px)';
    }
    applyCamera();
    renderHulls(now / 1000);
    updateWake();
    if (!reduced && boardVisible) busy = true; /* bob keeps the board alive */
    inTick = false;
    if (busy && boardVisible && !rafId) rafId = requestAnimationFrame(tick);
  }

  function renderHulls(tSec) {
    var u = unitPx();
    Object.keys(hulls).forEach(function (id) {
      var h = hulls[id];
      if (!h.visible) return;
      var bob = (!reduced && !drag.active || drag.hull !== h) && !h.gone
        ? Math.sin(tSec * (Math.PI * 2 / 6) + h.bobPhase) * h.bobAmp : 0;
      var wpx = Math.round(h.len * u);
      if (h._wpx !== wpx) { h._wpx = wpx; h.el.style.width = wpx + 'px'; }
      h.el.style.transform = 'translate(' + (h.x.x * u) + 'px,' + ((h.y.x + bob) * u) + 'px)' +
        ' translate(-50%,-50%) rotate(' + h.heading.toFixed(2) + 'deg)';
      if (h.fade != null) h.el.style.opacity = h.fade;
      var rot = Math.round(-h.heading);
      if (h._rot !== rot) { h._rot = rot; h.el.style.setProperty('--hull-rot', rot + 'deg'); }
    });
  }

  function updateWake() {
    var h = drag.active ? drag.hull : (glide.active ? glide.hull : movingHull);
    if (!h || reduced) { if (wakePath) wakePath.setAttribute('opacity', '0'); return; }
    var vx = h.x.v, vy = h.y.v;
    var speed = Math.hypot(vx, vy);
    if (speed < 14) { wakePath.setAttribute('opacity', '0'); return; }
    var ang = Math.atan2(vy, vx);
    var bx = h.x.x - Math.cos(ang) * h.len * 0.42;
    var by = h.y.x - Math.sin(ang) * h.len * 0.42;
    var spread = 0.32 + Math.min(0.25, speed / 900);
    var len = h.len * (0.55 + Math.min(0.9, speed / 260));
    function pt(a, d) { return (bx + Math.cos(a) * d).toFixed(1) + ',' + (by + Math.sin(a) * d).toFixed(1); }
    wakePath.setAttribute('d', 'M' + pt(ang + Math.PI, 6) +
      ' L' + pt(ang + Math.PI - spread, len) +
      ' Q' + pt(ang + Math.PI, len * 1.12) + ' ' + pt(ang + Math.PI + spread, len) + ' Z');
    wakePath.setAttribute('opacity', Math.min(0.5, speed / 420).toFixed(3));
  }

  /* mooring lines from hull corners to finger cleats; ghost = dashed */
  function drawMooring(hull, berth, ghost, progress) {
    if (!mooringG) return;
    if (!berth) { mooringG.setAttribute('opacity', '0'); mooringG.innerHTML = ''; return; }
    var i = BERTHS.indexOf(berth), r = berthRect(berth, i);
    var cx = hull.x.x, cy = hull.y.x, hl = hull.len / 2 * 0.86;
    var rad = hull.heading * Math.PI / 180;
    var bow = [cx + Math.cos(rad) * hl, cy + Math.sin(rad) * hl];
    var stern = [cx - Math.cos(rad) * hl, cy - Math.sin(rad) * hl];
    var rootY = berth.side === 'N' ? 172 : 204;
    var mouthY = berth.side === 'N' ? r.y + 4 : r.y + r.h - 4;
    var cleats = [[r.x + 2, mouthY], [r.x + r.w - 2, mouthY], [r.x + 2, rootY], [r.x + r.w - 2, rootY]];
    var pts = [bow, bow, stern, stern];
    var html = '';
    for (var k = 0; k < 4; k++) {
      html += '<line x1="' + pts[k][0].toFixed(1) + '" y1="' + pts[k][1].toFixed(1) +
        '" x2="' + cleats[k][0] + '" y2="' + cleats[k][1] + '"' +
        (ghost ? ' stroke-dasharray="4 4"' : '') + '/>';
    }
    mooringG.innerHTML = html;
    mooringG.setAttribute('opacity', String(progress == null ? (ghost ? 0.55 : 0.9) : progress));
  }

  /* ---------- berth labels / states ---------- */
  function berthParts(b) {
    var late = (S.task === 'invoice' || S.task === 'complete');
    if (S.placedBerth === b.id) return ['Kittiwake', ''];
    if (b.id === 'B3' && late) return ['Corella', ''];
    if (b.hold) return ['hold', b.hold];
    if (b.occupant) {
      if (late && (b.id === 'B8' || b.id === 'B4')) return [b.occupant, 'departed'];
      return [b.occupant, 'to ' + b.departs.replace('Sat ', '')];
    }
    return ['free', ''];
  }
  function berthWord(b) {
    var p = berthParts(b);
    return p[1] ? p[0] + ' ' + p[1] : p[0];
  }
  function berthState(b) {
    if (S.placedBerth === b.id) return 'placed';
    if (S.selectedBerth === b.id) return 'selected';
    if (b.hold) return 'hold';
    if (b.occupant && !(S.task !== 'clash' && (b.id === 'B8' || b.id === 'B4') &&
        (S.task === 'invoice' || S.task === 'complete'))) return 'occupied';
    if (b.suggested && S.task === 'clash' && !S.placedBerth) return 'suggested';
    return 'free';
  }
  function berthLabel(b) {
    return b.id + ', ' + fmt(b.length) + ' metres, ' + (b.power ? 'power' : 'no power') +
      (b.water ? ', water' : '') + ', ' + berthWord(b);
  }

  function gaugeTide() {
    if (S.tidePreview != null) return S.tidePreview;
    return (S.task === 'clash' || S.task === 'roster') ? 0.6 : 1.35;
  }
  function syncGauge() {
    var t = gaugeTide();
    gaugeFill.style.height = clamp(t / 3 * 100, 0, 100) + '%';
    gaugeReadout.textContent = fmt(Math.round(t * 100) / 100) + ' m';
    gaugeEl.classList.toggle('is-live', S.task === 'tide');
    /* waterline wash rises with the tide during the tide task */
    var wash = S.task === 'tide' ? clamp((t - 0.8) / 1.7, 0, 1) : 0;
    waterlineEl.style.opacity = wash.toFixed(2);
    waterlineEl.style.height = (wash * 62) + '%';
  }

  function syncPlan() {
    BERTHS.forEach(function (b) {
      var btn = berthBtns[b.id];
      if (!btn) return;
      if (btn.dataset.state !== 'rejected' || S.task !== 'clash') btn.dataset.state = berthState(b);
      btn.disabled = S.task !== 'clash';
      var parts = berthParts(b);
      btn.querySelector('.berth-state').textContent = parts[0];
      btn.querySelector('.berth-sub').textContent = parts[1];
      btn.setAttribute('aria-label', berthLabel(b));
      if (b.clash) btn.dataset.clash = (S.task === 'clash') ? 'true' : 'false';
    });
    tintEl.style.backgroundColor = TINTS[S.task] || 'transparent';
    document.body.style.setProperty('--v3-tint', TINTS[S.task] || 'transparent');
    fuelPlate.classList.toggle('is-live', S.task === 'roster');
    syncGauge();
    /* hull visibility per task */
    hulls.corella.visible = (S.task === 'tide' || S.task === 'invoice' || S.task === 'complete');
    hulls.corella.el.style.display = hulls.corella.visible ? '' : 'none';
    hulls.kittiwake.el.classList.toggle('hull-draggable',
      S.task === 'clash' && !S.placedBerth && !reduced);
    hulls.kittiwake.el.classList.toggle('hull-placed', !!S.placedBerth);
    hulls.corella.el.classList.toggle('hull-placed',
      S.task === 'invoice' || S.task === 'complete');
    wake();
  }

  /* ---------- hull drag (signature interaction) ---------- */
  var drag = { active: false, hull: null, pointerId: null, grabDX: 0, grabDY: 0,
               tx: 0, ty: 0, overBerth: null, overValid: false, moved: false };
  var glide = { active: false, hull: null, vx: 0, vy: 0, homeAt: 0 };
  var movingHull = null;
  var hullAtBerth = null; /* berth id the hull physically sits in, pre-commit */

  function nearestBerth(x, y) {
    var best = null, bestD = 1e9;
    BERTHS.forEach(function (b, i) {
      var c = berthCentre(b, i);
      var d = Math.hypot(x - c[0], y - c[1]);
      if (d < bestD) { bestD = d; best = b; }
    });
    return { berth: best, dist: bestD };
  }
  function emit(name, detail) {
    document.dispatchEvent(new CustomEvent('berthline:' + name, { detail: detail || {} }));
  }

  function bindDrag() {
    var hullEl = hulls.kittiwake.el;
    hullEl.addEventListener('pointerdown', function (e) {
      if (S.task !== 'clash' || S.placedBerth || reduced) return;
      e.preventDefault();
      var p = toUnits(e.clientX, e.clientY);
      var h = hulls.kittiwake;
      drag.active = true; drag.hull = h; drag.pointerId = e.pointerId;
      drag.grabDX = h.x.x - p[0]; drag.grabDY = h.y.x - p[1];
      drag.tx = h.x.x; drag.ty = h.y.x; drag.moved = false;
      drag.overBerth = null;
      glide.active = false;
      hullAtBerth = null;
      h.x.to(h.x.x, 90, 20, 1.4); h.y.to(h.y.x, 90, 20, 1.4);
      try { hullEl.setPointerCapture(e.pointerId); } catch (err) {}
      emit('hull:drag', { phase: 'start' });
      wake();
    });
    hullEl.addEventListener('pointermove', function (e) {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      var p = toUnits(e.clientX, e.clientY);
      drag.tx = p[0] + drag.grabDX;
      drag.ty = p[1] + drag.grabDY;
      drag.moved = true;
      wake();
    });
    function endDrag(e) {
      if (!drag.active || e.pointerId !== drag.pointerId) return;
      drag.active = false;
      var h = drag.hull;
      clearDragOver();
      var near = nearestBerth(h.x.x, h.y.x);
      var verdict = near.berth ? checkBerth('kittiwake', near.berth.id) : null;
      if (near.dist < 62 && verdict && verdict.ok) {
        settleIntoBerth(near.berth, true);
      } else if (near.dist < 62 && verdict && !verdict.ok) {
        /* invalid drop: resistance wins, hull is pushed back to the mouth */
        var i = BERTHS.indexOf(near.berth), r = berthRect(near.berth, i);
        var mouthY = near.berth.side === 'N' ? r.y + r.h + 58 : r.y - 58;
        h.x.to(r.x + r.w / 2, 70, 17, 1.4);
        h.y.to(mouthY, 70, 17, 1.4);
        h.headingTarget = 0;
        reason(verdict.reason, false);
        shake(berthBtns[near.berth.id]);
        emit('hull:settle', { berth: near.berth.id, ok: false });
        glideHomeLater(h, 1400);
      } else {
        /* release in open water: inertia glide, friction stop, drift home */
        glide.active = true; glide.hull = h;
        glide.vx = h.x.v; glide.vy = h.y.v;
        glide.homeAt = performance.now() + 2600;
        h.x.active = false; h.y.active = false;
        emit('hull:settle', { berth: null, ok: false });
      }
      wake();
    }
    hullEl.addEventListener('pointerup', endDrag);
    hullEl.addEventListener('pointercancel', endDrag);
  }

  function clearDragOver() {
    BERTHS.forEach(function (b) { delete berthBtns[b.id].dataset.dragOver; });
    if (!hullAtBerth) drawMooring(hulls.kittiwake, null);
  }

  function stepDrag() {
    var h = drag.hull;
    var tx = drag.tx, ty = drag.ty;
    var near = nearestBerth(tx, ty);
    var over = null, valid = false;
    if (near.dist < 96) {
      over = near.berth;
      valid = checkBerth('kittiwake', over.id).ok;
      var c = berthCentre(over, BERTHS.indexOf(over));
      var pull = clamp(1 - near.dist / 96, 0, 1);
      if (valid) {
        /* magnetism: centre draws the hull in, rubber-band soft */
        tx = lerp(tx, c[0], pull * 0.62);
        ty = lerp(ty, c[1], pull * 0.62);
      } else {
        /* invalid: resistance stiffens — target barely yields */
        tx = lerp(tx, c[0], pull * 0.16);
        ty = lerp(ty, c[1], pull * 0.16);
      }
    }
    if (over !== drag.overBerth) {
      drag.overBerth = over; drag.overValid = valid;
      BERTHS.forEach(function (b) { delete berthBtns[b.id].dataset.dragOver; });
      if (over) {
        berthBtns[over.id].dataset.dragOver = valid ? 'valid' : 'invalid';
        var verdict = checkBerth('kittiwake', over.id);
        reason(verdict.reason, verdict.ok); /* live reason while dragging */
        if (valid) drawMooring(h, over, true);
        else drawMooring(h, null);
        emit('hull:hover-berth', { berth: over.id, ok: valid });
      } else {
        drawMooring(h, null);
      }
    }
    if (over && valid) drawMooring(h, over, true);
    /* spring follow with lag; stiffen against invalid berths */
    var stiff = (over && !valid) ? 150 : 90;
    h.x.to(clamp(tx, 60, 940), stiff, 20, 1.4);
    h.y.to(clamp(ty, 46, 452), stiff, 20, 1.4);
    /* yaw toward velocity, capped so she never spins */
    var speed = Math.hypot(h.x.v, h.y.v);
    if (speed > 26) {
      var want = Math.atan2(h.y.v, h.x.v) * 180 / Math.PI;
      h.headingTarget = angleLerp(h.heading, want, 0.55);
    }
  }

  function settleIntoBerth(berth, fromDrag) {
    var h = hulls.kittiwake;
    var c = berthCentre(berth, BERTHS.indexOf(berth));
    h.x.to(c[0], 62, 16.5, 1.4);  /* breathing overshoot on settle */
    h.y.to(c[1], 62, 16.5, 1.4);
    h.headingTarget = berthHeading(berth);
    hullAtBerth = berth.id;
    drawMooring(h, berth, false);
    emit('hull:settle', { berth: berth.id, ok: true });
    if (fromDrag) pickBerth(berth.id, true);
    wake();
  }

  function glideHomeLater(h, delay) {
    glide.active = true; glide.hull = h;
    glide.vx = 0; glide.vy = 0;
    glide.homeAt = performance.now() + delay;
  }
  function stepGlide(dt) {
    var h = glide.hull;
    if (!h) { glide.active = false; return; }
    var speed = Math.hypot(glide.vx, glide.vy);
    if (speed > 4) {
      /* inertia decay tau ~340ms: drag fast = travel further */
      var decay = Math.exp(-dt / 0.34);
      glide.vx *= decay; glide.vy *= decay;
      var nx = h.x.x + glide.vx * dt, ny = h.y.x + glide.vy * dt;
      /* soft bounce off plan bounds */
      if (nx < 76 || nx > 924) { glide.vx *= -0.42; nx = clamp(nx, 76, 924); }
      if (ny < 52 || ny > 448) { glide.vy *= -0.42; ny = clamp(ny, 52, 448); }
      h.x.jump(nx); h.y.jump(ny);
      if (speed > 26) h.headingTarget = angleLerp(h.heading,
        Math.atan2(glide.vy, glide.vx) * 180 / Math.PI, 0.4);
    } else if (performance.now() > glide.homeAt) {
      glide.active = false;
      if (S.task === 'clash' && !S.placedBerth && !hullAtBerth) {
        h.x.to(BOATS.kittiwake.home[0], 42, 15, 1.4);
        h.y.to(BOATS.kittiwake.home[1], 42, 15, 1.4);
        h.headingTarget = 0;
      }
    }
  }

  /* ---------- camera pan (water background) + double-tap ---------- */
  var panDrag = { active: false, pointerId: null, startX: 0, startY: 0,
                  camX: 0, camY: 0, vx: 0, vy: 0, lastX: 0, lastY: 0, lastT: 0, moved: false };
  function bindPan() {
    plan.addEventListener('pointerdown', function (e) {
      if (!isMobile() || reduced) return;
      if (e.target.closest('.berth-btn,.hull,.tide-gauge')) return;
      panDrag.active = true; panDrag.pointerId = e.pointerId;
      panDrag.startX = panDrag.lastX = e.clientX;
      panDrag.startY = panDrag.lastY = e.clientY;
      panDrag.camX = cam.cx.x; panDrag.camY = cam.cy.x;
      panDrag.vx = panDrag.vy = 0; panDrag.moved = false;
      panDrag.lastT = performance.now();
      cam.cx.active = cam.cy.active = false;
      wake();
    });
    plan.addEventListener('pointermove', function (e) {
      if (!panDrag.active || e.pointerId !== panDrag.pointerId) return;
      var u = unitPx() * cam.scale.x;
      var dx = (e.clientX - panDrag.startX) / u;
      var dy = (e.clientY - panDrag.startY) / u;
      if (Math.abs(e.clientX - panDrag.startX) + Math.abs(e.clientY - panDrag.startY) > 6) panDrag.moved = true;
      cam.cx.x = panDrag.camX - dx;
      cam.cy.x = panDrag.camY - dy;
      var now = performance.now(), dt = Math.max(1, now - panDrag.lastT) / 1000;
      panDrag.vx = -((e.clientX - panDrag.lastX) / u) / dt;
      panDrag.vy = -((e.clientY - panDrag.lastY) / u) / dt;
      panDrag.lastX = e.clientX; panDrag.lastY = e.clientY; panDrag.lastT = now;
      applyCamera();
    });
    function endPan(e) {
      if (!panDrag.active || e.pointerId !== panDrag.pointerId) return;
      panDrag.active = false;
      wake(); /* stepPan carries momentum + rubber-band return */
    }
    plan.addEventListener('pointerup', endPan);
    plan.addEventListener('pointercancel', endPan);
    plan.addEventListener('dblclick', function (e) {
      if (!isMobile() || e.target.closest('.berth-btn,.hull')) return;
      if (cam.whole) frameTask(S.task);
      else {
        cam.cx.to(500); cam.cy.to(247); cam.scale.to(1);
        cam.whole = true; wake();
      }
    });
  }
  function stepPan(dt) {
    if (panDrag.active) return;
    var decay = Math.exp(-dt / 0.34);
    panDrag.vx *= decay; panDrag.vy *= decay;
    cam.cx.x += panDrag.vx * dt;
    cam.cy.x += panDrag.vy * dt;
    /* rubber-band back inside bounds */
    var c = clampCamera(false);
    if (Math.abs(c[0] - cam.cx.x) > 0.5 || Math.abs(c[1] - cam.cy.x) > 0.5) {
      cam.cx.to(c[0], 170, 26); cam.cy.to(c[1], 170, 26);
      panDrag.vx = panDrag.vy = 0;
    }
    if (Math.abs(panDrag.vx) <= 2 && Math.abs(panDrag.vy) <= 2) panDrag.vx = panDrag.vy = 0;
  }

  /* ---------- mobile sheet detent drag (C owns detent layout) ---------- */
  function bindDetents() {
    var rail = document.getElementById('task-rail');
    var handle = document.getElementById('rail-handle');
    if (!rail || !handle) return;
    var DETENTS = ['peek', 'half', 'full'];
    var dragY = null, startY = 0, lastY = 0, lastT = 0, vel = 0, moved = false;
    var offset = new Spring(0, 210, 30);
    var raf = 0;
    function renderOffset() {
      rail.style.transform = offset.x ? 'translateY(' + offset.x.toFixed(1) + 'px)' : '';
    }
    function settle() {
      cancelAnimationFrame(raf);
      var last = performance.now();
      (function step(now) {
        var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
        offset.step(dt); renderOffset();
        if (offset.active) raf = requestAnimationFrame(step);
        else rail.style.transform = '';
      })(performance.now());
    }
    handle.addEventListener('pointerdown', function (e) {
      if (window.innerWidth > 900 || reduced) return;
      dragY = e.pointerId; startY = lastY = e.clientY;
      lastT = performance.now(); vel = 0; moved = false;
      offset.jump(0);
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    });
    handle.addEventListener('pointermove', function (e) {
      if (dragY !== e.pointerId) return;
      var dy = e.clientY - startY;
      if (Math.abs(dy) > 6) moved = true;
      /* rubber-band resistance past the end detents */
      var idx = DETENTS.indexOf(rail.dataset.detent || 'peek');
      var resist = (idx === 0 && dy > 0) || (idx === 2 && dy < 0) ? 0.32 : 0.82;
      offset.x = dy * resist; offset.target = offset.x;
      renderOffset();
      var now = performance.now();
      vel = (e.clientY - lastY) / Math.max(1, now - lastT) * 1000;
      lastY = e.clientY; lastT = now;
    });
    function endDetent(e) {
      if (dragY !== e.pointerId) return;
      dragY = null;
      if (!moved) { offset.jump(0); renderOffset(); return; } /* tap: C cycles */
      var idx = DETENTS.indexOf(rail.dataset.detent || 'peek');
      var dy = e.clientY - startY;
      /* velocity-aware snap: a flick travels a detent, a slow drag needs distance */
      if (vel < -320 || dy < -64) idx = Math.min(2, idx + (vel < -900 ? 2 : 1));
      else if (vel > 320 || dy > 64) idx = Math.max(0, idx - (vel > 900 ? 2 : 1));
      rail.dataset.detent = DETENTS[idx];
      handle.setAttribute('aria-expanded', idx > 0 ? 'true' : 'false');
      offset.v = vel * 0.6;
      offset.to(0, 210, 30);
      settle();
      /* swallow the click C's tap-cycle would otherwise receive */
      var swallow = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
      handle.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(function () { handle.removeEventListener('click', swallow, { capture: true }); }, 350);
    }
    handle.addEventListener('pointerup', endDetent);
    handle.addEventListener('pointercancel', endDetent);
  }

  /* ---------- pointer parallax + visibility ---------- */
  function bindAmbient() {
    plan.addEventListener('pointermove', function (e) {
      if (reduced || isMobile() || e.pointerType === 'touch') return;
      var r = plan.getBoundingClientRect();
      parallax.tx = ((e.clientX - r.left) / r.width - 0.5) * 12;
      parallax.ty = ((e.clientY - r.top) / r.height - 0.5) * 8;
      wake();
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        boardVisible = entries[0].isIntersecting && !document.hidden;
        if (boardVisible) wake();
      }, { threshold: 0.02 }).observe(plan);
    }
    document.addEventListener('visibilitychange', function () {
      boardVisible = !document.hidden;
      if (boardVisible) wake();
    });
  }

  /* ---------- logbook / reason / slab ---------- */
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
  function bindSlabPress() {
    var slab = el['slab-action'];
    if (!slab || reduced) return;
    slab.addEventListener('pointerdown', function () {
      if (!slab.disabled) animate(slab, [{ transform: 'scale(0.985)' }],
        { duration: 110, easing: 'ease-out', fill: 'forwards' });
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      slab.addEventListener(ev, function () {
        animate(slab, [{ transform: 'scale(1.004)' }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'cubic-bezier(.25,.74,.22,.99)' });
      });
    });
  }

  /* ---------- tide scrub ---------- */
  var scrubEl = null, scrubHandle = null, scrubTimeEl = null, scrubDepthEl = null;
  var scrubSpring = null, scrubMinutes = 540;
  var SCRUB_MIN = 480, SCRUB_MAX = 740;

  function scrubSvg() {
    var W = 320, H = 86, padB = 18;
    function X(min) { return (min - SCRUB_MIN) / (SCRUB_MAX - SCRUB_MIN) * W; }
    function Y(tide) { return H - padB - (tide - 0.6) / (2.7 - 0.6) * (H - padB - 8); }
    var pts = [];
    for (var m = SCRUB_MIN; m <= SCRUB_MAX; m += 10) pts.push([X(m), Y(tideAt(m))]);
    var d = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' L');
    var clearY = Y(1.5);
    var ticks = TIDE_SLOTS.map(function (s) {
      var x = X(slotMinutes(s.time));
      return '<line x1="' + x + '" y1="' + (H - padB) + '" x2="' + x + '" y2="' + (H - padB + 5) +
        '" stroke="rgba(28,43,38,.55)" stroke-width="1.4"/>' +
        '<text x="' + x + '" y="' + (H - 2) + '" text-anchor="middle" font-size="10.5" ' +
        'fill="var(--muted,#46584e)" font-variant-numeric="tabular-nums">' + s.time + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="' + d + ' L' + W + ',' + (H - padB) + ' L0,' + (H - padB) + ' Z" fill="rgba(71,100,126,.16)"/>' +
      '<line x1="0" y1="' + clearY + '" x2="' + W + '" y2="' + clearY + '" stroke="#b3352b" ' +
      'stroke-width="1.3" stroke-dasharray="5 4" opacity="0.75"/>' +
      '<text x="' + (W - 2) + '" y="' + (clearY - 4) + '" text-anchor="end" font-size="10" fill="#b3352b">2.7 m needed</text>' +
      '<path d="' + d + '" fill="none" stroke="#47647e" stroke-width="2.4" stroke-linecap="round"/>' +
      ticks + '</svg>';
  }

  function buildScrub(body) {
    var wrap = document.createElement('div');
    wrap.className = 'v3-tide-scrub';
    wrap.innerHTML =
      '<div class="v3-scrub-track">' + scrubSvg() +
      '<div class="v3-scrub-handle" tabindex="0" role="slider" ' +
      'aria-label="Corella arrival time" aria-valuemin="480" aria-valuemax="740" ' +
      'aria-valuenow="540" aria-valuetext="09:00"></div></div>' +
      '<div class="v3-scrub-readout"><span class="v3-scrub-time">09:00</span>' +
      '<span class="v3-scrub-depth"></span></div>';
    body.appendChild(wrap);
    scrubEl = wrap.querySelector('.v3-scrub-track');
    scrubHandle = wrap.querySelector('.v3-scrub-handle');
    scrubTimeEl = wrap.querySelector('.v3-scrub-time');
    scrubDepthEl = wrap.querySelector('.v3-scrub-depth');
    scrubSpring = new Spring(scrubMinutes, 170, 26);

    var scrubDrag = null;
    function minutesFromEvent(e) {
      var r = scrubEl.getBoundingClientRect();
      return clamp(SCRUB_MIN + (e.clientX - r.left) / r.width * (SCRUB_MAX - SCRUB_MIN),
        SCRUB_MIN, SCRUB_MAX);
    }
    scrubEl.addEventListener('pointerdown', function (e) {
      scrubDrag = e.pointerId;
      try { scrubEl.setPointerCapture(e.pointerId); } catch (err) {}
      scrubSpring.jump(minutesFromEvent(e));
      applyScrub(scrubSpring.x, false);
      e.preventDefault();
    });
    scrubEl.addEventListener('pointermove', function (e) {
      if (scrubDrag !== e.pointerId) return;
      var target = minutesFromEvent(e);
      /* soft magnet detents at the four slot times + clearance moment */
      TIDE_SLOTS.forEach(function (s) {
        var sm = slotMinutes(s.time);
        if (Math.abs(target - sm) < 9) target = lerp(target, sm, 0.65);
      });
      scrubSpring.to(target, 260, 30);
      wake();
    });
    function endScrub(e) {
      if (scrubDrag !== e.pointerId) return;
      scrubDrag = null;
      /* settle onto the nearest slot; the slot is the booking */
      var nearest = TIDE_SLOTS.reduce(function (a, s) {
        return Math.abs(slotMinutes(s.time) - scrubSpring.x) <
               Math.abs(slotMinutes(a.time) - scrubSpring.x) ? s : a;
      });
      scrubSpring.to(slotMinutes(nearest.time), 210, 27);
      pickTideSlot(nearest.time);
      wake();
    }
    scrubEl.addEventListener('pointerup', endScrub);
    scrubEl.addEventListener('pointercancel', endScrub);
    scrubHandle.addEventListener('keydown', function (e) {
      var idx = TIDE_SLOTS.findIndex(function (s) {
        return Math.abs(slotMinutes(s.time) - scrubMinutes) < 1;
      });
      var next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = TIDE_SLOTS[Math.min(3, idx + 1)];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = TIDE_SLOTS[Math.max(0, idx - 1)];
      else if (e.key === 'Home') next = TIDE_SLOTS[0];
      else if (e.key === 'End') next = TIDE_SLOTS[3];
      if (next) {
        e.preventDefault();
        scrubMinutes = slotMinutes(next.time); /* reduced-motion springs don't tick applyScrub */
        scrubSpring.to(scrubMinutes, 210, 27);
        applyScrub(scrubMinutes, true);
        pickTideSlot(next.time);
        wake();
      }
    });
    applyScrub(scrubMinutes, true);
  }

  function applyScrub(minutes, silent) {
    scrubMinutes = minutes;
    var tide = tideAt(minutes);
    var depth = berthById('B3').sill + tide;
    var clear = depth >= BOATS.corella.draft + CLEARANCE;
    var hh = Math.floor(minutes / 60), mm = Math.round(minutes % 60);
    if (mm === 60) { hh += 1; mm = 0; }
    var timeStr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    if (scrubHandle) {
      scrubHandle.style.left = ((minutes - SCRUB_MIN) / (SCRUB_MAX - SCRUB_MIN) * 100) + '%';
      scrubHandle.classList.toggle('is-clear', clear);
      scrubHandle.setAttribute('aria-valuenow', String(Math.round(minutes)));
      scrubHandle.setAttribute('aria-valuetext', timeStr + ', ' + fmt(depth) + ' metres over the sill');
    }
    if (scrubTimeEl) scrubTimeEl.textContent = timeStr;
    if (scrubDepthEl) {
      scrubDepthEl.textContent = fmt(Math.round(depth * 100) / 100) + ' m over the sill' +
        (clear ? ' — she floats' : ' — she would touch');
      scrubDepthEl.classList.toggle('is-clear', clear);
    }
    S.tidePreview = tide;
    syncGauge();
    /* Corella floats toward B3 as depth allows; grounds at the sill */
    var h = hulls.corella;
    if (S.task === 'tide' && h.visible) {
      var progress = clamp((depth - 2.3) / 0.4, 0, 1);
      var b3 = berthCentre(berthById('B3'), 2);
      var mouth = [b3[0], 306];
      var x, y;
      if (progress < 0.55) {
        var t1 = progress / 0.55;
        x = lerp(BOATS.corella.home[0], mouth[0], t1);
        y = lerp(BOATS.corella.home[1], mouth[1], t1);
        h.headingTarget = angleLerp(0, -90, clamp((t1 - 0.45) / 0.55, 0, 1)) +
          (progress > 0.25 && !clear ? 2 : 0); /* grounded tilt */
      } else {
        var t2 = (progress - 0.55) / 0.45;
        x = lerp(mouth[0], b3[0], t2);
        y = lerp(mouth[1], b3[1], t2);
        h.headingTarget = -90;
      }
      h.x.to(x, 60, 18, 1.4); h.y.to(y, 60, 18, 1.4);
      berthBtns.B3.dataset.grounded = (progress > 0.25 && !clear) ? 'true' : 'false';
      movingHull = h;
    }
    wake();
  }

  function pickTideSlot(time) {
    var slot = TIDE_SLOTS.filter(function (s) { return s.time === time; })[0];
    var verdict = checkTideSlot(slot);
    document.querySelectorAll('.option-btn').forEach(function (b) {
      if (b.getAttribute('data-option') === time) {
        b.dataset.state = verdict.ok ? 'selected' : 'rejected';
        if (!verdict.ok) shake(b);
      } else delete b.dataset.state;
    });
    if (!verdict.ok) {
      S.tideSlot = null;
      reason(verdict.reason, false);
      setSlab(TASKS.tide.slab, TASKS.tide.foot, false);
      return;
    }
    S.tideSlot = time;
    reason(verdict.reason, true);
    setSlab('Bring Corella in at ' + time, fmt(verdict.depth) + ' m over the B3 sill', true);
  }

  /* ---------- invoice ---------- */
  var countSpring = null, countEl = null, unmatchedEl = null;
  function invoiceRows() {
    var b = S.placedBerth || 'B10';
    return [
      { label: 'SV Kittiwake — ' + b + ', 2 nights + power', amount: 160, berth: b },
      { label: 'MV Corella — B3, 1 night, arrived ' + (S.tideSlot || '10:15'), amount: 68, berth: 'B3' },
      { label: 'SV Marlin — B8, 3 nights + power', amount: 240, berth: 'B8' },
      { label: 'MV Osprey — lift and 2 nights', amount: 385, berth: 'B4' },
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
      return '<div class="invoice-row"' + (r.berth ? ' data-berth="' + r.berth + '"' : '') +
        '><span>' + esc(r.label) + '</span><b>' + money(r.amount) + '</b></div>';
    }).join('');
    html += '<div class="invoice-total"><span class="v3-unmatched">' +
      (S.closed ? 'Week reconciled, 0 unmatched' : '3 card payments unmatched') +
      '</span><b class="v3-total-num">' + money(total) + '</b></div>';
    return html;
  }
  function applyCount() {
    if (!countEl || !countSpring) return;
    countEl.textContent = money(Math.max(0, Math.round(countSpring.x)));
    if (unmatchedEl && !S.closed) {
      var left = Math.max(0, 3 - Math.floor(countSpring.x / 4812 * 3.4));
      unmatchedEl.textContent = left === 0 ? 'Matching card payments…' :
        left + ' card payment' + (left === 1 ? '' : 's') + ' unmatched';
    }
  }
  function runInvoiceArrival() {
    /* Marlin and Osprey cast off and glide out as their rows land */
    [['occ-B8', 0], ['occ-B4', 420]].forEach(function (cfg) {
      var h = hulls[cfg[0]];
      if (!h || h.gone) return;
      h.gone = true;
      setTimeout(function () {
        if (reduced) { h.visible = false; h.el.style.display = 'none'; return; }
        movingHull = h;
        h.y.to(412, 34, 13, 1.4);           /* out to the fairway */
        h.headingTarget = 90;
        setTimeout(function () {
          h.headingTarget = 0;               /* turn east and leave */
          h.x.to(1120, 22, 11, 1.4);
          var fade = new Spring(1, 60, 18);
          fade.to(0);
          (function fadeStep() {
            fade.step(1 / 60);
            h.fade = Math.max(0, fade.x);
            if (fade.active) requestAnimationFrame(fadeStep);
            else { h.visible = false; h.el.style.display = 'none'; }
          })();
        }, 1150);
        wake();
      }, cfg[1]);
    });
    /* total counts up with tabular spring; unmatched ticks down */
    countEl = el['task-body'] ? el['task-body'].querySelector('.v3-total-num') : null;
    unmatchedEl = el['task-body'] ? el['task-body'].querySelector('.v3-unmatched') : null;
    if (countEl) {
      countSpring = new Spring(reduced ? 4812 : 0, 72, 20);
      countSpring.to(4812);
      applyCount();
      wake();
    }
    /* row hover/tap flashes its berth on the plan */
    if (el['task-body']) {
      el['task-body'].querySelectorAll('.invoice-row[data-berth]').forEach(function (row) {
        var btn = berthBtns[row.dataset.berth];
        if (!btn) return;
        row.addEventListener('mouseenter', function () { btn.dataset.flash = 'true'; });
        row.addEventListener('mouseleave', function () { delete btn.dataset.flash; });
        row.addEventListener('click', function () {
          btn.dataset.flash = 'true';
          setTimeout(function () { delete btn.dataset.flash; }, 900);
        });
      });
    }
  }

  /* ---------- task rendering ---------- */
  function renderTask(focus) {
    var t = TASKS[S.task];
    document.body.dataset.boardState = S.task;
    if (el['board-clock'] && el['board-clock'].textContent !== t.clock) {
      el['board-clock'].textContent = t.clock; /* never blank mid-roll */
      animate(el['board-clock'],
        [{ opacity: 0.25, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(.25,.74,.22,.99)' });
    }
    if (el['board-tide']) el['board-tide'].textContent = t.tide;
    if (el['task-sentence']) el['task-sentence'].textContent = t.sentence;
    reason('');
    var body = el['task-body'];
    if (body) {
      body.innerHTML = '';
      scrubEl = scrubHandle = null;
      if (S.task === 'roster') body.innerHTML = STAFF.map(function (p) {
        return '<button type="button" class="option-btn" data-option="' + p.id + '">' +
          '<b>' + p.name + '</b><span>' + esc(p.note) + '</span></button>';
      }).join('');
      if (S.task === 'tide') {
        buildScrub(body);
        var opts = document.createElement('div');
        opts.innerHTML = TIDE_SLOTS.map(function (s) {
          var depth = berthById('B3').sill + s.tide;
          return '<button type="button" class="option-btn" data-option="' + s.time + '">' +
            '<b>' + s.time + '</b><span>' + fmt(depth) + ' m over the sill</span></button>';
        }).join('');
        body.appendChild(opts);
      }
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
      runInvoiceArrival();
    }
    if (S.task === 'complete') {
      if (countSpring) { countSpring.jump(4812); }
      countEl = body ? body.querySelector('.v3-total-num') : null;
      if (countEl) countEl.textContent = money(4812);
    }
    syncPlan();
    frameTask(S.task);
    if (focus && el['task-sentence']) el['task-sentence'].focus({ preventScroll: true });
  }

  /* ---------- actions ---------- */
  function pickBerth(id, fromDrag) {
    if (S.task !== 'clash') return;
    var verdict = checkBerth('kittiwake', id);
    BERTHS.forEach(function (b) {
      var btn = berthBtns[b.id];
      if (btn.dataset.state === 'rejected') btn.dataset.state = berthState(b);
    });
    var btn = berthBtns[id];
    if (!verdict.ok) {
      S.selectedBerth = null;
      if (btn) { btn.dataset.state = 'rejected'; shake(btn); }
      reason(verdict.reason, false);
      setSlab(TASKS.clash.slab, TASKS.clash.foot, false);
      if (!fromDrag) drawMooring(hulls.kittiwake, null);
      return;
    }
    S.selectedBerth = id;
    syncPlan();
    if (!fromDrag) {
      /* tap/keyboard: ghost mooring lines from waiting hull to the berth */
      if (hullAtBerth !== id) drawMooring(hulls.kittiwake, verdict.berth, true);
      if (btn && document.activeElement === document.body) btn.focus({ preventScroll: true });
    }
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
        walkPath.setAttribute('opacity', '0');
        return;
      }
      S.rosterPick = id; btn.dataset.state = 'selected';
      reason('Priya holds a fuel ticket to 2028 and isn’t on until 12:00. The swap is clean.', true);
      setSlab('Approve the swap — Priya on fuel', 'Sam off sick, Priya Sat 08:00–12:00', true);
      /* Priya's walk, office to fuel dock, drawn along the spine */
      walkPath.setAttribute('opacity', '0.9');
      if (!reduced && walkPath.animate) {
        walkPath.animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: 700, easing: 'ease-out' });
      }
    }
    if (S.task === 'tide') {
      if (scrubSpring) { scrubSpring.to(slotMinutes(id), 210, 27); wake(); }
      pickTideSlot(id);
    }
  }

  function advance(next) {
    S.task = next;
    renderTask(true);
  }

  function glideHullTo(boatId, berth, done) {
    var h = hulls[boatId];
    var c = berthCentre(berth, BERTHS.indexOf(berth));
    if (reduced) {
      h.x.jump(c[0]); h.y.jump(c[1]); h.heading = h.headingTarget = berthHeading(berth);
      drawMooring(h, berth, false);
      if (done) done();
      return;
    }
    movingHull = h;
    h.x.to(c[0], 52, 16, 1.4);
    h.y.to(c[1], 52, 16, 1.4);
    h.headingTarget = berthHeading(berth);
    var check = setInterval(function () {
      drawMooring(h, berth, Math.hypot(h.x.x - c[0], h.y.x - c[1]) > 26);
      if (!h.x.active && !h.y.active) {
        clearInterval(check);
        drawMooring(h, berth, false);
        if (done) done();
      }
    }, 50);
    wake();
  }

  function slabAction() {
    if (S.task === 'clash' && S.selectedBerth) {
      S.placedBerth = S.selectedBerth; S.selectedBerth = null;
      var placed = S.placedBerth;
      setSlab('Moving Kittiwake…', '', false);
      syncPlan();
      glideHullTo('kittiwake', berthById(placed), function () {
        log('Fri 21:06', 'Kittiwake moved to ' + placed + ' for Sat 11:00. B8 clash cleared — Marlin keeps her berth to 11:30.');
        advance('roster');
      });
    } else if (S.task === 'roster' && S.rosterPick) {
      log('Sat 07:14', 'Roster swap approved: Priya on the fuel dock 08:00–12:00, Sam off sick.');
      log('Sat 07:15', 'Ruth Callaghan, Saltwick: “The ticket rule ended a problem I had been solving by text message for six years.” (sample entry)');
      walkPath.setAttribute('opacity', '0');
      advance('tide');
    } else if (S.task === 'tide' && S.tideSlot) {
      var slot = S.tideSlot;
      S.task = 'invoice';
      setSlab('Bringing Corella in…', '', false);
      syncPlan();
      glideHullTo('corella', berthById('B3'), function () {
        log('Sat ' + slot, 'Corella into B3 on the tide, ' +
          fmt(berthById('B3').sill + TIDE_SLOTS.filter(function (s) { return s.time === slot; })[0].tide - BOATS.corella.draft) +
          ' m under her keel.');
        delete berthBtns.B3.dataset.grounded;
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

  function seedLog() {
    if (el.logbook) el.logbook.innerHTML = '';
    S.log = [];
    log('Fri 21:04', 'Tomorrow’s arrivals checked. One clash flagged on Pier B.');
    log('Fri 21:04', 'Berthline suggests B10 for Kittiwake — same length, power and water.');
  }

  function resetHulls() {
    var k = hulls.kittiwake, c = hulls.corella;
    k.x.jump(BOATS.kittiwake.home[0]); k.y.jump(BOATS.kittiwake.home[1]);
    k.heading = k.headingTarget = 0; k.fade = null; k.el.style.opacity = '';
    c.x.jump(BOATS.corella.home[0]); c.y.jump(BOATS.corella.home[1]);
    c.heading = c.headingTarget = 0; c.fade = null; c.el.style.opacity = '';
    ['occ-B8', 'occ-B4'].forEach(function (id) {
      var h = hulls[id], b = berthById(id.slice(4));
      var ctr = berthCentre(b, BERTHS.indexOf(b));
      h.x.jump(ctr[0]); h.y.jump(ctr[1]);
      h.heading = h.headingTarget = berthHeading(b);
      h.gone = false; h.visible = true; h.fade = null;
      h.el.style.display = ''; h.el.style.opacity = '';
    });
    hullAtBerth = null;
    drag.active = false; glide.active = false;
    scrubMinutes = 540;
    S.tidePreview = null;
    drawMooring(k, null);
    if (walkPath) walkPath.setAttribute('opacity', '0');
  }

  function reset() {
    S = freshState();
    resetHulls();
    seedLog();
    renderTask(true);
  }

  /* Capability replay (C dispatches berthline:replay): land on that task
     with earlier tasks completed the canonical way. */
  function replayTo(task) {
    if (!TASKS[task]) return;
    S = freshState();
    resetHulls();
    seedLog();
    if (task !== 'clash') {
      S.placedBerth = 'B10';
      var k = hulls.kittiwake, c10 = berthCentre(berthById('B10'), 9);
      k.x.jump(c10[0]); k.y.jump(c10[1]);
      k.heading = k.headingTarget = berthHeading(berthById('B10'));
      hullAtBerth = 'B10';
      log('Fri 21:06', 'Kittiwake moved to B10 for Sat 11:00. B8 clash cleared — Marlin keeps her berth to 11:30.');
    }
    if (task === 'tide' || task === 'invoice' || task === 'complete') {
      S.rosterPick = 'priya';
      log('Sat 07:14', 'Roster swap approved: Priya on the fuel dock 08:00–12:00, Sam off sick.');
    }
    if (task === 'invoice' || task === 'complete') {
      S.tideSlot = '10:15';
      var c = hulls.corella, cb = berthCentre(berthById('B3'), 2);
      c.x.jump(cb[0]); c.y.jump(cb[1]);
      c.heading = c.headingTarget = berthHeading(berthById('B3'));
      log('Sat 10:15', 'Corella into B3 on the tide, 0.5 m under her keel.');
    }
    if (task === 'complete') S.closed = true;
    S.task = task;
    renderTask(true);
    if (S.placedBerth) drawMooring(hulls.kittiwake, berthById(S.placedBerth), false);
  }

  /* Rate-card receipt binding (layout sheet owns slider/poster). */
  function bindRateCard() {
    var input = document.querySelector('[data-rate-input]');
    var output = document.querySelector('[data-rate-output]');
    if (!input || !output) return;
    function update() {
      if (!input.value || Number(input.value) < 1) {
        output.textContent = 'Enter your berth count to see the price.';
        return;
      }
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
    buildPlan();
    if (el['slab-action']) el['slab-action'].addEventListener('click', slabAction);
    bindSlabPress();
    bindDrag();
    bindPan();
    bindDetents();
    bindAmbient();
    document.addEventListener('berthline:replay', function (e) {
      replayTo(e.detail && e.detail.task);
    });
    var resizeTimer, wasMobile = isMobile();
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        layoutWorld();
        if (isMobile() !== wasMobile) { wasMobile = isMobile(); frameTask(S.task, true); }
        wake();
      }, 120);
    });
    seedLog();
    renderTask(false);
    frameTask(S.task, true);
    bindRateCard();
    wake();
  }

  window.Berthline = {
    checkBerth: checkBerth, checkTideSlot: checkTideSlot, rateCard: rateCard,
    reset: function () { if (S) reset(); },
    replay: replayTo,
    frameTask: function (task) { frameTask(task || S.task); },
    state: function () { return S ? JSON.parse(JSON.stringify(S)) : null; },
    berths: BERTHS
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
