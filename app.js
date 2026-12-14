'use strict';
/* နက္ခတ်တာရာ — UI */

var STORAGE_KEY = 'nakhat.v1';
var state = loadState();
var currentView = 'home';
var dailySign = null;
var reading = null; // {spread, question, cards:[{card, rev, flipped}], stage}
var editingProfile = false;
var homeCardFlipped = false;

function loadState() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      var p = JSON.parse(raw);
      return { profile: p.profile || null, history: Array.isArray(p.history) ? p.history : [] };
    }
  } catch (e) {}
  return { profile: null, history: [] };
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
var MONTH_NAMES = ['ဇန်နဝါရီ','ဖေဖော်ဝါရီ','မတ်','ဧပြီ','မေ','ဇွန်','ဇူလိုင်','ဩဂုတ်','စက်တင်ဘာ','အောက်တိုဘာ','နိုဝင်ဘာ','ဒီဇင်ဘာ'];
function dateLabel(s) {
  var p = String(s).split('-');
  return Number(p[2]) + ' ' + MONTH_NAMES[Number(p[1]) - 1] + ' ' + p[0];
}
function fmtDeg(lon) {
  var d = degInSign(lon);
  var whole = Math.floor(d);
  var min = Math.floor((d - whole) * 60);
  return whole + '°' + pad2(min) + '′';
}

/* ---------- deck ---------- */
var COURT_ICONS = { Page: '🧑', Knight: '🏇', Queen: '👸', King: '🤴' };
function buildDeck() {
  var deck = [];
  TAROT_MAJORS.forEach(function (c) {
    deck.push({
      id: 'major-' + c.n, nameMY: c.my, nameEN: c.en, num: c.num, icon: c.icon,
      kw: c.kw, up: c.up, rev: c.rev, grad: c.grad, major: true
    });
  });
  Object.keys(TAROT_SUITS).forEach(function (suitId) {
    var suit = TAROT_SUITS[suitId];
    TAROT_MINORS[suitId].forEach(function (m, i) {
      var rankEN = m[0], rankMY = m[1];
      var isCourt = !!COURT_ICONS[rankEN];
      deck.push({
        id: suitId + '-' + i,
        nameMY: suit.my + ' ' + rankMY,
        nameEN: rankEN + ' of ' + suit.en,
        num: suit.glyph,
        icon: isCourt ? COURT_ICONS[rankEN] : null,
        pips: isCourt ? 0 : i + 1,
        suitGlyph: suit.glyph,
        kw: m[2], up: m[3], rev: m[4], grad: suit.grad, major: false
      });
    });
  });
  return deck;
}
var DECK = buildDeck();
function cardById(id) { return DECK.find(function (c) { return c.id === id; }); }

function shuffleDeck(rng) {
  var deck = DECK.slice();
  rng = rng || Math.random;
  for (var i = deck.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return deck;
}

function cardFaceHtml(card, rev) {
  var art;
  if (card.icon) art = '<div class="tcard-art">' + card.icon + '</div>';
  else {
    var pips = '';
    for (var i = 0; i < card.pips; i++) pips += '<span>' + card.suitGlyph + '</span>';
    art = '<div class="tcard-pips">' + pips + '</div>';
  }
  return '<div class="tcard-face tcard-front' + (rev ? ' reversed' : '') + '" style="background:linear-gradient(160deg,' + card.grad[0] + ',' + card.grad[1] + ')">' +
    '<div class="rev-inner">' +
    '<div class="tcard-num">' + esc(card.num) + '</div>' + art +
    '<div class="tcard-name">' + esc(card.nameMY) + '</div>' +
    '<div class="tcard-name-en">' + esc(card.nameEN) + '</div>' +
    (rev ? '<div class="tcard-rev-tag">ပြောင်းပြန်</div>' : '') +
    '</div></div>';
}
function tarotCardHtml(card, rev, flipped, posLabel, idx) {
  return '<div class="tcard-wrap">' +
    (posLabel ? '<div class="tcard-pos">' + esc(posLabel) + '</div>' : '') +
    '<div class="tcard' + (flipped ? ' flipped' : '') + '" data-flip="' + idx + '">' +
    '<div class="tcard-face tcard-back"><div class="back-moon">🌙</div><div class="back-txt">နက္ခတ်တာရာ</div></div>' +
    cardFaceHtml(card, rev) +
    '</div>' +
    (flipped ? '<div class="tcard-name-under">' + esc(card.nameMY) + (rev ? ' <span class="rev">(ပြောင်းပြန်)</span>' : '') + '</div>' : '') +
    '</div>';
}

/* ---------- sky now ---------- */
function nowDayNumber() {
  var now = new Date();
  return dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate(),
    now.getUTCHours() + now.getUTCMinutes() / 60);
}
function moonPhaseInfo(pos) {
  var ph = moonPhase(pos.sun.lon, pos.moon.lon);
  var info = MOON_PHASES[MOON_PHASES.length - 1];
  for (var i = 0; i < MOON_PHASES.length; i++) {
    if (ph.elong < MOON_PHASES[i].max) { info = MOON_PHASES[i]; break; }
  }
  return { phase: ph, info: info };
}

function dailyCardDraw() {
  var seed = 'daily-' + todayStr() + '-' + (state.profile ? state.profile.date : 'guest');
  var rng = seededRng(seed);
  var deck = shuffleDeck(rng);
  return { card: deck[0], rev: rng() < 0.3 };
}

/* ---------- home ---------- */
function renderHome() {
  var pos = allPositions(nowDayNumber());
  var mp = moonPhaseInfo(pos);
  var sunSign = SIGNS[signOf(pos.sun.lon)];
  var moonSign = SIGNS[signOf(pos.moon.lon)];
  var dc = dailyCardDraw();
  var hour = new Date().getHours();
  var greet = hour < 12 ? 'မင်္ဂလာနံနက်ခင်းပါ' : hour < 17 ? 'မင်္ဂလာနေ့လယ်ခင်းပါ' : 'မင်္ဂလာညနေခင်းပါ';
  var name = state.profile && state.profile.name ? '၊ ' + esc(state.profile.name) : '';

  var html = '<div class="hero"><h1>' + greet + name + ' ✨</h1>' +
    '<div class="hero-sub">' + dateLabel(todayStr()) + ' · နေ ' + sunSign.glyph + ' ' + sunSign.my + 'ရာသီ · လ ' + moonSign.glyph + ' ' + moonSign.my + 'ရာသီ</div></div>';

  html += '<div class="card"><h2>🌙 ဒီနေ့ လအခြေအနေ</h2>' +
    '<div style="display:flex;gap:16px;align-items:center">' +
    '<div class="moon-visual">' + mp.info.icon + '</div>' +
    '<div><div style="font-size:19px;font-weight:800;color:#f0d9a0">' + mp.info.my + '</div>' +
    '<div class="muted">လအလင်း ' + Math.round(mp.phase.illum * 100) + '% · လအသက် ' + mp.phase.ageDays.toFixed(1) + ' ရက်</div>' +
    '<div>' + mp.info.desc + '</div></div></div></div>';

  html += '<div class="card"><h2>🃏 ဒီနေ့၏ ကတ်</h2>' +
    '<div class="spread-area"><div class="spread-grid cols-1">' +
    tarotCardHtml(dc.card, dc.rev, homeCardFlipped, '', 'home') +
    '</div></div>' +
    (homeCardFlipped
      ? '<p style="text-align:center" class="reading-kw">' + esc(dc.card.kw) + '</p><p>' + esc(dc.rev ? dc.card.rev : dc.card.up) + '</p>'
      : '<p class="muted" style="text-align:center">ကတ်ကို နှိပ်ပြီး လှန်ကြည့်ပါ</p>') +
    '</div>';

  html += '<div class="tile-grid">' +
    '<button class="tile" data-goto="tarot"><span class="t-icon">🃏</span><span class="t-name">တာရော့ ဟောမယ်</span><div class="t-desc">ကတ် ၇၈ ချပ် · ဟောနည်းစုံ</div></button>' +
    '<button class="tile" data-goto="chart"><span class="t-icon">🔮</span><span class="t-name">မွေးဇာတာ</span><div class="t-desc">ဂြိုဟ်တည်နေရာ အတိအကျ + မဟာဘုတ်</div></button>' +
    '<button class="tile" data-goto="daily"><span class="t-icon">✨</span><span class="t-name">နေ့စဉ် ဟောစာတမ်း</span><div class="t-desc">ရာသီအလိုက် ဒီနေ့ကံ</div></button>' +
    '<button class="tile" data-goto="more"><span class="t-icon">🔢</span><span class="t-name">ဂဏန်း · လိုက်ဖက်မှု</span><div class="t-desc">ဂဏန်းဗေဒင်နှင့် နှစ်ဦးလိုက်ဖက်မှု</div></button>' +
    '</div>';

  if (!state.profile) {
    html += '<div class="card"><h2>👤 ကိုယ်ပိုင်ဇာတာ တည်ဆောက်ပါ</h2>' +
      '<p>မွေးသက္ကရာဇ်၊ မွေးချိန်နှင့် မွေးရပ်ကို ထည့်လိုက်ရင် နေရာသီ၊ လရာသီ၊ လဂ်နှင့် ဂြိုဟ်အားလုံး၏ တည်နေရာကို နက္ခတ္တဗေဒ တွက်ချက်မှုဖြင့် အတိအကျ တွက်ပေးမည်။</p>' +
      '<button class="btn" data-goto="chart">ဇာတာ စတင်မယ်</button></div>';
  } else {
    var chart = computeChart(state.profile);
    html += '<div class="card"><h2>🔮 သင့်ဇာတာ အကျဉ်း</h2><div class="big3" style="margin-bottom:4px">' +
      big3Card('☉', 'နေရာသီ', chart.positions.sun.lon) +
      big3Card('☽', 'လရာသီ', chart.positions.moon.lon) +
      big3Card('⬆', 'လဂ်', chart.asc) +
      '</div><button class="btn btn-ghost" data-goto="chart">ဇာတာ အပြည့်အစုံ ကြည့်ရန်</button></div>';
  }
  return html;
}

function big3Card(glyph, label, lon) {
  var s = SIGNS[signOf(lon)];
  return '<div class="big3-card"><div class="big3-glyph">' + glyph + '</div>' +
    '<div class="big3-label">' + label + '</div>' +
    '<div class="big3-sign">' + s.glyph + ' ' + s.my + '</div>' +
    '<div class="big3-deg">' + fmtDeg(lon) + '</div></div>';
}

/* ---------- tarot ---------- */
function renderTarot() {
if (reading) return renderReading();
var html = '<div class="hero"><h1>🃏 တာရော့</h1>' +
'<div class="hero-sub">စိတ်ကို ငြိမ်သက်အောင်ထားပြီး မေးခွန်းကို စိတ်ထဲတွင် တွေးကာ ဟောနည်းတစ်ခု ရွေးပါ</div></div>';
html += '<div class="card"><h2>ဟောနည်း ရွေးပါ</h2>';
SPREADS.forEach(function (s) {
html += '<button class="list-row" data-spread="' + s.id + '">' +
'<span class="list-icon">' + s.icon + '</span>' +
'<span class="list-main"><span class="list-title">' + s.name + '</span>' +
'<span class="list-sub" style="display:block">' + s.desc + ' · ကတ် ' + s.positions.length + ' ချပ်</span></span>' +
'<span style="color:#e8c476;font-weight:800">›</span></button>';
});
html += '</div>';
html += '<div class="card"><h2>💡 ဟောနည်း အကြံပြုချက်</h2>' +
'<p class="muted">မေးခွန်းကို ရှင်းလင်းစွာ တွေးပါ။ ကတ်များသည် အနာဂတ်ကို အတိအကျ သတ်မှတ်ပေးခြင်းမဟုတ်ဘဲ လက်ရှိအခြေအနေနှင့် ရွေးချယ်စရာများကို မြင်သာအောင် ပြပေးခြင်းဖြစ်သည်။ ပြောင်းပြန်ကတ်များသည် အတွင်းပိုင်း သို့မဟုတ် ပိတ်ဆို့နေသော စွမ်းအင်ကို ပြသည်။</p></div>';
return html;
}

function startReading(spreadId) {
var spread = SPREADS.find(function (s) { return s.id === spreadId;});
reading = { spread: spread, question: '', cards: [], stage: 'ask'};
render();
}

function renderReading() {
var spread = reading.spread;
var html = '<button class="chip" data-action="back-tarot" style="margin-bottom:12px">← ဟောနည်းများသို့</button>';
html += '<div class="card"><h2>' + spread.icon + ' ' + spread.name + '</h2>';

if (reading.stage === 'ask') {
html += '<label class="field">မေးခွန်း (မထည့်လည်း ရတယ်)' +
'<input id="qInput" type="text" placeholder="ဥပမာ အလုပ်အကိုင် အခြေအနေ ဘယ်လိုရှိမလဲ" value="' + esc(reading.question) + '"></label>' +
'<div class="deck-stack" id="deckStack">' +
'<div class="deck-card" style="transform:rotate(-4deg) translateX(-7px)"></div>' +
'<div class="deck-card" style="transform:rotate(3deg) translateX(7px)"></div>' +
'<div class="deck-card"><div class="back-moon" style="font-size:44px">🌙</div><div class="back-txt" style="font-size:11px;letter-spacing:3px;color:#e8c476;font-weight:800;margin-top:8px">နက္ခတ်တာရာ</div></div>' +
'</div>' +
'<button class="btn" data-action="shuffle">🔀 ကတ်မွှေပြီး ဆွဲမယ်</button></div>';
return html;
}

if (reading.question) html += '<p class="muted">မေးခွန်း — ' + esc(reading.question) + '</p>';

var cols = spread.cols;
html += '<div class="spread-area"><div class="spread-grid cols-' + cols + '">';
reading.cards.forEach(function (rc, i) {
html += tarotCardHtml(rc.card, rc.rev, rc.flipped, spread.positions[i], i);
});
html += '</div></div>';

var flippedCount = reading.cards.filter(function (c) { return c.flipped;}).length;
if (flippedCount < reading.cards.length) {
html += '<p class="muted" style="text-align:center">ကတ်များကို တစ်ခုချင်း နှိပ်ပြီး လှန်ပါ (' + flippedCount + '/' + reading.cards.length + ')</p>' +
'<button class="btn btn-ghost" data-action="flip-all">အားလုံး လှန်မယ်</button>';
} else {
html += readingInterpretationHtml();
html += '<button class="btn" data-action="save-reading">💾 မှတ်တမ်းတွင် သိမ်းမယ်</button>' +
'<button class="btn btn-violet" data-action="copy-reading">📋 ဟောချက်ကို ကူးယူမယ်</button>' +
'<button class="btn btn-ghost" data-action="again">🔄 နောက်တစ်ကြိမ် ဟောမယ်</button>';
}
html += '</div>';
return html;
}

var YES_CARDS = ['major-19','major-17','major-21','major-1','major-3','major-6','major-7','major-8','major-10','major-14','major-20','major-0','major-4','major-5','major-11'];
var NO_CARDS = ['major-16','major-15','major-13','major-18','major-12','major-9'];
function yesNoVerdict(rc) {
var score = 0;
if (YES_CARDS.indexOf(rc.card.id) >= 0) score += 2;
else if (NO_CARDS.indexOf(rc.card.id) >= 0) score -= 2;
else if (rc.card.id.indexOf('cups-') === 0 || rc.card.id.indexOf('pentacles-') === 0) score += 1;
else if (rc.card.id.indexOf('swords-') === 0) score -= 1;
if (rc.rev) score = -score;
if (score >= 1) return { txt: 'ဟုတ်တယ် ✅', desc: 'ကတ်က အကောင်းဘက်ကို ညွှန်ပြနေသည်။ ယုံကြည်မှုဖြင့် ရှေ့ဆက်ပါ။'};
if (score <= -1) return { txt: 'မဟုတ်ဘူး ❌', desc: 'ကတ်က သတိထားရန် ညွှန်ပြနေသည်။ အချိန်ယူပြီး ပြန်စဉ်းစားပါ။'};
return { txt: 'မသေချာသေးဘူး 🌙', desc: 'အခြေအနေသည် သင့်ဆုံးဖြတ်ချက်ပေါ် မူတည်နေသည်။ ကတ်အဓိပ္ပာယ်ကို သေချာဖတ်ပါ။'};
}

function readingInterpretationHtml() {
var html = '';
if (reading.spread.id === 'yesno') {
var v = yesNoVerdict(reading.cards[0]);
html += '<div style="text-align:center;padding:10px 0 2px">' +
'<div style="font-size:30px;font-weight:800;color:#f0d9a0">' + v.txt + '</div>' +
'<p class="muted">' + v.desc + '</p></div>';
}
reading.cards.forEach(function (rc, i) {
html += '<div class="reading-item">' +
'<div class="reading-head"><span class="reading-pos">' + esc(reading.spread.positions[i]) + '</span>' +
'<span class="reading-name">' + esc(rc.card.nameMY) + (rc.rev? ' (ပြောင်းပြန်)': '') + '</span></div>' +
'<div class="reading-kw">' + esc(rc.card.kw) + '</div>' +
'<p>' + esc(rc.rev? rc.card.rev: rc.card.up) + '</p></div>';
});

var majors = reading.cards.filter(function (c) { return c.card.major;}).length;
var revs = reading.cards.filter(function (c) { return c.rev;}).length;
if (reading.cards.length >= 3) {
html += '<div class="reading-item"><div class="reading-head"><span class="reading-pos">အနှစ်ချုပ်</span></div><p>';
if (majors >= Math.ceil(reading.cards.length / 2)) {
html += 'Major Arcana ကတ်များ များပြားသဖြင့် ဒီကိစ္စသည် ဘဝ၏ အရေးကြီးသော အလှည့်အပြောင်းတစ်ခုနှင့် ဆက်စပ်နေသည်။ ';
} else {
html += 'နေ့စဉ်ဘဝနှင့် လက်တွေ့ကိစ္စများက အဓိက ဖြစ်နေပြီး သင့်လုပ်ဆောင်ချက်များက ရလဒ်ကို ပုံဖော်ပေးမည်။ ';
}
if (revs === 0) html += 'ကတ်အားလုံး တည့်မတ်နေသဖြင့် စွမ်းအင် စီးဆင်းမှု ကောင်းမွန်သည်။';
else if (revs >= Math.ceil(reading.cards.length / 2)) html += 'ပြောင်းပြန်ကတ်များ များသဖြင့် အတွင်းပိုင်း ပြန်လည်သုံးသပ်မှုနှင့် ပိတ်ဆို့နေသော အရာများကို အရင်ရှင်းလင်းရန် လိုအပ်သည်။';
else html += 'ပြောင်းပြန်ကတ် အချို့က သတိထားရမည့် နေရာများကို ညွှန်ပြနေသည်။';
html += '</p></div>';
}
return html;
}

function doShuffle() {
var q = document.getElementById('qInput');
if (q) reading.question = q.value.trim();
var stack = document.getElementById('deckStack');
if (stack) stack.classList.add('shuffling');
setTimeout(function () {
var deck = shuffleDeck(Math.random);
reading.cards = reading.spread.positions.map(function (_, i) {
return { card: deck[i], rev: Math.random() < 0.3, flipped: false};
});
reading.stage = 'draw';
render();
}, 1100);
}

function readingText() {
var lines = ['🔮 နက္ခတ်တာရာ — ' + reading.spread.name + ' (' + dateLabel(todayStr()) + ')'];
if (reading.question) lines.push('မေးခွန်း: ' + reading.question);
if (reading.spread.id === 'yesno') lines.push('အဖြေ: ' + yesNoVerdict(reading.cards[0]).txt);
reading.cards.forEach(function (rc, i) {
lines.push('');
lines.push('' + rc.card.nameMY + (rc.rev? ' (ပြောင်းပြန်)': '') + ' — ' + rc.card.kw);
lines.push(rc.rev? rc.card.rev: rc.card.up);
});
return lines.join('\n');
}

/* ---------- birth chart ---------- */
function computeChart(profile) {
  var p = profile.date.split('-');
  var y = Number(p[0]), m = Number(p[1]), day = Number(p[2]);
  var t = (profile.time || '12:00').split(':');
  var localHours = Number(t[0]) + Number(t[1] || 0) / 60;
  var utHours = localHours - (profile.tz != null ? profile.tz : 6.5);
  // normalize UT into date
  var dd = day, mm = m, yy = y;
  while (utHours < 0) { utHours += 24; dd--; }
  while (utHours >= 24) { utHours -= 24; dd++; }
  var base = new Date(Date.UTC(yy, mm - 1, dd));
  yy = base.getUTCFullYear(); mm = base.getUTCMonth() + 1; dd = base.getUTCDate();
  var d = dayNumber(yy, mm, dd, utHours);
  var positions = allPositions(d);
  var retro = {};
  PLANET_IDS.forEach(function (id) { retro[id] = isRetrograde(id, d); });
  var am = ascendantMC(d, utHours, profile.lat, profile.lon);
  return {
    positions: positions, retro: retro, asc: am.asc, mc: am.mc, d: d,
    aspects: findAspects(positions)
  };
}

function profileFormHtml() {
  var p = state.profile || { name: '', date: '', time: '', cityIdx: 0, lat: '', lon: '', tz: 6.5 };
  var cityOpts = CITIES.map(function (c, i) {
    return '<option value="' + i + '"' + (Number(p.cityIdx) === i ? ' selected' : '') + '>' + c.name + '</option>';
  }).join('');
  var tzOpts = [[6.5, 'မြန်မာ (UTC+6:30)'], [7, 'ထိုင်း (UTC+7)'], [8, 'စင်ကာပူ/တရုတ် (UTC+8)'], [5.5, 'အိန္ဒိယ (UTC+5:30)'], [9, 'ဂျပန်/ကိုရီးယား (UTC+9)'], [0, 'လန်ဒန် (UTC+0)'], [-5, 'အမေရိက အရှေ့ (UTC-5)'], [-8, 'အမေရိက အနောက် (UTC-8)']]
    .map(function (o) { return '<option value="' + o[0] + '"' + (Number(p.tz) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  return '<div class="card"><h2>👤 မွေးဖွားမှု အချက်အလက်</h2>' +
    '<label class="field">အမည်<input id="pName" type="text" value="' + esc(p.name) + '" placeholder="အမည် (မထည့်လည်း ရတယ်)"></label>' +
    '<div class="field-row">' +
    '<label class="field">မွေးသက္ကရာဇ်<input id="pDate" type="date" value="' + esc(p.date) + '"></label>' +
    '<label class="field">မွေးချိန်<input id="pTime" type="time" value="' + esc(p.time) + '"></label>' +
    '</div>' +
    '<span class="field-hint">မွေးချိန် မသိရင် နေ့လယ် 12:00 ထားပါ — လဂ်နှင့် လရာသီ အနည်းငယ် လွဲနိုင်သည်</span>' +
    '<label class="field">မွေးရပ်<select id="pCity">' + cityOpts + '</select></label>' +
    '<div class="field-row" id="latLonRow" style="' + (CITIES[p.cityIdx] && CITIES[p.cityIdx].lat == null ? '' : 'display:none') + '">' +
    '<label class="field">လတ္တီတွဒ်<input id="pLat" type="text" inputmode="decimal" value="' + esc(p.lat) + '" placeholder="16.84"></label>' +
    '<label class="field">လောင်ဂျီတွဒ်<input id="pLon" type="text" inputmode="decimal" value="' + esc(p.lon) + '" placeholder="96.17"></label>' +
    '</div>' +
    '<label class="field">အချိန်ဇုန်<select id="pTz">' + tzOpts + '</select></label>' +
    '<button class="btn" data-action="save-profile">🔮 ဇာတာ တွက်မယ်</button>' +
    (state.profile ? '<button class="btn btn-ghost" data-action="cancel-edit">မပြင်တော့ဘူး</button>' : '') +
    '</div>';
}

function wheelSvg(chart) {
  var cx = 200, cy = 200;
  var asc = chart.asc;
  function pt(lon, r) {
    var th = (180 + (lon - asc)) * Math.PI / 180;
    return [cx + r * Math.cos(th), cy - r * Math.sin(th)];
  }
  var svg = '<svg class="wheel-svg" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">';
  svg += '<defs><radialGradient id="wg" cx="50%" cy="50%" r="50%">' +
    '<stop offset="0%" stop-color="#2a1e5c"/><stop offset="100%" stop-color="#14102e"/></radialGradient></defs>';
  svg += '<circle cx="200" cy="200" r="196" fill="url(#wg)" stroke="rgba(232,196,118,0.7)" stroke-width="2"/>';
  svg += '<circle cx="200" cy="200" r="158" fill="none" stroke="rgba(201,162,255,0.45)" stroke-width="1"/>';
  svg += '<circle cx="200" cy="200" r="112" fill="none" stroke="rgba(201,162,255,0.35)" stroke-width="1"/>';

  var elemColors = { fire: 'rgba(255,122,89,0.16)', earth: 'rgba(168,198,134,0.16)', air: 'rgba(255,209,102,0.14)', water: 'rgba(110,198,255,0.16)' };
  for (var s = 0; s < 12; s++) {
    var lon0 = s * 30, lon1 = lon0 + 30;
    var a = pt(lon0, 196), b = pt(lon1, 196), c = pt(lon1, 158), e = pt(lon0, 158);
    svg += '<path d="M' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) +
      ' A196 196 0 0 0 ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) +
      ' L' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) +
      ' A158 158 0 0 1 ' + e[0].toFixed(1) + ' ' + e[1].toFixed(1) + ' Z" fill="' + elemColors[SIGNS[s].element] + '"/>';
    var g = pt(lon0 + 15, 177);
    svg += '<text x="' + g[0].toFixed(1) + '" y="' + (g[1] + 8).toFixed(1) + '" font-size="23" fill="#f0d9a0" text-anchor="middle">' + SIGNS[s].glyph + '</text>';
    var h1 = pt(lon0, 112), h2 = pt(lon0, 158);
    svg += '<line x1="' + h1[0].toFixed(1) + '" y1="' + h1[1].toFixed(1) + '" x2="' + h2[0].toFixed(1) + '" y2="' + h2[1].toFixed(1) + '" stroke="rgba(201,162,255,0.4)" stroke-width="1"/>';
  }

  // aspect lines
  var aspectColors = { good: 'rgba(123,228,149,0.55)', hard: 'rgba(255,110,90,0.55)', neutral: 'rgba(232,196,118,0.5)' };
  chart.aspects.forEach(function (asp) {
    if (asp.orb > 6) return;
    var p1 = pt(chart.positions[asp.a].lon, 110);
    var p2 = pt(chart.positions[asp.b].lon, 110);
    svg += '<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="' + aspectColors[asp.nature] + '" stroke-width="1.2"/>';
  });

  // ASC / MC markers
  var ascPt = pt(asc, 196), mcPt = pt(chart.mc, 196);
  svg += '<text x="' + (ascPt[0] + 4) + '" y="' + (ascPt[1] - 6) + '" font-size="13" font-weight="bold" fill="#ffd166">ASC</text>';
  svg += '<text x="' + (mcPt[0] + 4) + '" y="' + (mcPt[1] - 6) + '" font-size="13" font-weight="bold" fill="#ffd166">MC</text>';
  var ascIn = pt(asc, 112);
  svg += '<line x1="' + ascPt[0].toFixed(1) + '" y1="' + ascPt[1].toFixed(1) + '" x2="' + ascIn[0].toFixed(1) + '" y2="' + ascIn[1].toFixed(1) + '" stroke="#ffd166" stroke-width="2.4"/>';

  // planets with simple collision handling
  var items = PLANET_IDS.map(function (id) { return { id: id, lon: chart.positions[id].lon }; })
    .sort(function (x, y) { return x.lon - y.lon; });
  var placed = [];
  items.forEach(function (it) {
    var r = 136;
    for (var k = 0; k < placed.length; k++) {
      var diff = Math.abs(((it.lon - placed[k].lon + 540) % 360) - 180);
      if (diff < 9 && placed[k].r === r) r = 120;
    }
    it.r = r;
    placed.push(it);
    var p = pt(it.lon, r);
    var tick1 = pt(it.lon, 152), tick2 = pt(it.lon, 158);
    svg += '<line x1="' + tick1[0].toFixed(1) + '" y1="' + tick1[1].toFixed(1) + '" x2="' + tick2[0].toFixed(1) + '" y2="' + tick2[1].toFixed(1) + '" stroke="#e8c476" stroke-width="1.6"/>';
    svg += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="13" fill="rgba(20,16,46,0.88)" stroke="rgba(232,196,118,0.65)" stroke-width="1"/>';
    svg += '<text x="' + p[0].toFixed(1) + '" y="' + (p[1] + 6).toFixed(1) + '" font-size="16" fill="#fff" text-anchor="middle">' + PLANETS[it.id].glyph + '</text>';
  });

  svg += '</svg>';
  return '<div class="wheel-wrap"><div class="wheel-3d">' + svg + '</div></div>';
}

function houseOf(lon, asc) {
  return ((signOf(lon) - signOf(asc)) % 12 + 12) % 12 + 1;
}

function renderChart() {
  var html = '<div class="hero"><h1>🔮 မွေးဇာတာ</h1>' +
    '<div class="hero-sub">ဂြိုဟ်တည်နေရာများကို နက္ခတ္တဗေဒ တွက်ချက်မှုဖြင့် အတိအကျ တွက်ထားသည်</div></div>';
  if (!state.profile || editingProfile) {
    return html + profileFormHtml();
  }
  var p = state.profile;
  var chart = computeChart(p);
  var pos = chart.positions;

  html += '<div class="card"><h2>' + (p.name ? esc(p.name) + ' ၏ ဇာတာ' : 'သင့်ဇာတာ') + '</h2>' +
    '<p class="muted">' + dateLabel(p.date) + ' · ' + esc(p.time || '12:00') + ' · ' + esc(p.cityName || '') + '</p>' +
    wheelSvg(chart) +
    '<div class="big3">' +
    big3Card('☉', 'နေရာသီ', pos.sun.lon) +
    big3Card('☽', 'လရာသီ', pos.moon.lon) +
    big3Card('⬆', 'လဂ်', chart.asc) +
    '</div>' +
    '<p><b class="gold">☉ နေရာသီ — ' + SIGNS[signOf(pos.sun.lon)].my + ':</b> ' + SUN_TEXT[signOf(pos.sun.lon)] + '</p>' +
    '<p><b class="gold">☽ လရာသီ — ' + SIGNS[signOf(pos.moon.lon)].my + ':</b> ' + MOON_TEXT[signOf(pos.moon.lon)] + '</p>' +
    '<p><b class="gold">⬆ လဂ် — ' + SIGNS[signOf(chart.asc)].my + ':</b> ' + RISING_TEXT[signOf(chart.asc)] + '</p>' +
    '<button class="btn btn-ghost" data-action="edit-profile">✏️ အချက်အလက် ပြင်မယ်</button></div>';

  // planet table
  html += '<div class="card"><h2>🪐 ဂြိုဟ်တည်နေရာများ</h2><table class="planet-table">' +
    '<tr><th>ဂြိုဟ်</th><th>ရာသီ</th><th>ဒီဂရီ</th><th>ဘာဝ</th></tr>';
  PLANET_IDS.forEach(function (id) {
    var s = SIGNS[signOf(pos[id].lon)];
    html += '<tr><td>' + PLANETS[id].glyph + ' ' + PLANETS[id].my + (chart.retro[id] ? ' <span class="retro">R</span>' : '') + '</td>' +
      '<td>' + s.glyph + ' ' + s.my + '</td><td>' + fmtDeg(pos[id].lon) + '</td>' +
      '<td>' + houseOf(pos[id].lon, chart.asc) + '</td></tr>';
  });
  html += '<tr><td>⬆ လဂ် (ASC)</td><td>' + SIGNS[signOf(chart.asc)].glyph + ' ' + SIGNS[signOf(chart.asc)].my + '</td><td>' + fmtDeg(chart.asc) + '</td><td>1</td></tr>';
  html += '<tr><td>MC မိုးကုပ်စက်</td><td>' + SIGNS[signOf(chart.mc)].glyph + ' ' + SIGNS[signOf(chart.mc)].my + '</td><td>' + fmtDeg(chart.mc) + '</td><td>' + houseOf(chart.mc, chart.asc) + '</td></tr>';
  html += '</table><p class="muted">R = ပြောင်းပြန်သွားနေသော ဂြိုဟ် (Retrograde) · ဘာဝ = Whole Sign စနစ်</p></div>';

  // planet in sign interpretations
  html += '<div class="card"><h2>📖 ဂြိုဟ်အလိုက် ဟောချက်</h2>';
  PLANET_IDS.forEach(function (id) {
    var sIdx = signOf(pos[id].lon);
    var s = SIGNS[sIdx];
    var house = houseOf(pos[id].lon, chart.asc);
    html += '<div class="reading-item"><div class="reading-head">' +
      '<span class="reading-name">' + PLANETS[id].glyph + ' ' + PLANETS[id].my + ' — ' + s.my + 'ရာသီ</span></div>' +
      '<div class="reading-kw">' + PLANETS[id].keywords + ' · ' + HOUSES[house - 1].name + '</div>' +
      '<p>' + PLANETS[id].my + 'သည် ' + PLANETS[id].domain + 'ကို ကိုယ်စားပြုပြီး ' + s.my + 'ရာသီတွင် ' +
      SIGN_STYLE[sIdx] + ' ဖော်ပြတတ်သည်။ ' + HOUSES[house - 1].desc + 'နယ်ပယ်တွင် အထူးသက်ရောက်မှုရှိသည်။' +
      (chart.retro[id] ? ' ပြောင်းပြန်သွားနေသဖြင့် ဒီစွမ်းအင်ကို အတွင်းပိုင်းတွင် ပြန်လည်သုံးသပ်ရတတ်သည်။' : '') +
      '</p></div>';
  });
  html += '</div>';

  // aspects
  if (chart.aspects.length) {
    html += '<div class="card"><h2>🔗 ဂြိုဟ်ထောင့်များ (Aspects)</h2>';
    chart.aspects.slice(0, 14).forEach(function (asp) {
      var at = ASPECT_TEXT[asp.aspect];
      html += '<div class="aspect-row"><span class="aspect-sym aspect-' + asp.nature + '">' + asp.symbol + '</span>' +
        '<span><b>' + PLANETS[asp.a].my + '</b> နှင့် <b>' + PLANETS[asp.b].my + '</b> — ' + at.my +
        ' <span class="muted">(orb ' + asp.orb + '°)</span><br><span class="muted">' + at.desc + '</span></span></div>';
    });
    html += '</div>';
  }

  // element balance
  var elemCount = { fire: 0, earth: 0, air: 0, water: 0 };
  PLANET_IDS.forEach(function (id) { elemCount[SIGNS[signOf(pos[id].lon)].element]++; });
  html += '<div class="card"><h2>⚖️ ဓာတ်သဘာဝ မျှတမှု</h2>';
  Object.keys(ELEMENTS).forEach(function (k) {
    var e = ELEMENTS[k];
    html += '<div class="elem-row"><span class="e-name">' + e.icon + ' ' + e.my + 'ဓာတ်</span>' +
      '<span class="e-bar"><div style="width:' + (elemCount[k] * 10) + '%;background:' + e.color + '"></div></span>' +
      '<span class="e-num">' + elemCount[k] + '</span></div>' +
      '<p class="muted" style="margin:0 0 6px">' + e.desc + (elemCount[k] >= 4 ? ' — အားကောင်းသည်' : elemCount[k] === 0 ? ' — အားနည်းသည်၊ သတိထားဖြည့်ဆည်းပါ' : '') + '</p>';
  });
  html += '</div>';

  html += mahaboteHtml(p);
  return html;
}

function mahaboteHtml(p) {
  var parts = p.date.split('-');
  var y = Number(parts[0]), m = Number(parts[1]), day = Number(parts[2]);
  var jsDay = new Date(y, m - 1, day).getDay();
  var maha = mahabote(y, m, day, jsDay);
  var sign = WEEKDAY_SIGNS[maha.weekdayCode];
  var house = MAHA_HOUSES[maha.house];
  var wedPM = jsDay === 3 && p.time && Number(p.time.split(':')[0]) >= 12;
  var birth = new Date(y, m - 1, day);
  var age = (Date.now() - birth.getTime()) / (365.25 * 86400000);
  var period = currentLifePeriod(maha.weekdayCode, wedPM, age);

  var html = '<div class="card"><h2>🇲🇲 မဟာဘုတ် (မြန်မာရိုးရာ ဗေဒင်)</h2>' +
    '<div class="kv"><span>မွေးနေ့</span><b>' + sign.day + (jsDay === 3 ? (wedPM ? ' (နေ့လယ် — ရာဟု)' : ' (မနက်)') : '') + '</b></div>' +
    '<div class="kv"><span>မွေးနံ တိရစ္ဆာန်</span><b>' + sign.icon + ' ' + sign.animal + '</b></div>' +
    '<div class="kv"><span>မွေးနံ ဂြိုဟ်</span><b>' + PLANETS[wedPM ? 'rahu' : sign.planet].glyph + ' ' + PLANETS[wedPM ? 'rahu' : sign.planet].my + '</b></div>' +
    '<div class="kv"><span>မွေးနံ အရပ်</span><b>' + sign.direction + '</b></div>' +
    '<div class="kv"><span>နာမည် အက္ခရာ</span><b>' + sign.letters + '</b></div>' +
    '<div class="kv"><span>စရိုက်</span><b>' + sign.traits + '</b></div>' +
    '<div class="kv"><span>မြန်မာသက္ကရာဇ်</span><b>' + maha.meYear + ' ခုနှစ်</b></div>' +
    '<p style="margin-top:12px"><b class="gold">' + house.icon + ' ' + house.my + 'အိမ် — ' + house.meaning + '</b></p>' +
    '<p>' + house.text + '</p>' +
    '<div class="maha-grid" style="margin-top:14px">';
  maha.chart.forEach(function (code, i) {
    var h = MAHA_HOUSES[i];
    var ws = WEEKDAY_SIGNS[code];
    html += '<div class="maha-cell' + (i === maha.house ? ' mine' : '') + '">' +
      '<div class="maha-house">' + h.my + '</div>' +
      '<span class="m-icon">' + ws.icon + '</span>' +
      '<div class="maha-planet">' + PLANETS[ws.planet].my + '</div></div>';
  });
  html += '<div class="maha-cell"><div class="maha-house">သင်က</div><span class="m-icon">⭐</span><div class="maha-planet">' + house.my + 'အိမ်</div></div>';
  html += '</div>';
  if (period) {
    html += '<p style="margin-top:14px"><b class="gold">လက်ရှိ ဂြိုဟ်သက် — ' + PLANETS[period.planet].glyph + ' ' + PLANETS[period.planet].my + 'သက်</b> ' +
      '(' + period.years + ' နှစ်သက်၊ ' + period.intoYears + ' နှစ်ထဲ ရောက်နေပြီး နောက် ' + period.remainingYears + ' နှစ်ခန့် ကျန်သည်)<br>' +
      '<span class="muted">' + PLANETS[period.planet].domain + 'နယ်ပယ်များ အထူးအရေးပါသော ကာလဖြစ်သည်။</span></p>';
  }
  html += '</div>';
  return html;
}

/* ---------- daily horoscope ---------- */
function starsHtml(n) {
  var s = '';
  for (var i = 0; i < 5; i++) s += i < n ? '★' : '<span class="off">★</span>';
  return '<span class="stars-rating">' + s + '</span>';
}

function renderDaily() {
  var pos = allPositions(nowDayNumber());
  if (dailySign == null) {
    dailySign = state.profile
      ? signOf(computeChart(state.profile).positions.sun.lon)
      : signOf(pos.sun.lon);
  }
  var sign = SIGNS[dailySign];
  var rng = seededRng('horo-' + todayStr() + '-' + dailySign);
  function pick(arr) { return arr[Math.floor(rng() * arr.length)]; }
  function rating() { return 2 + Math.floor(rng() * 4); }
  var luckyNum = 1 + Math.floor(rng() * 99);
  var luckyColors = ['အနီ', 'အပြာ', 'အစိမ်း', 'အဝါ', 'ပန်းရောင်', 'ခရမ်း', 'အဖြူ', 'ရွှေရောင်', 'လိမ္မော်', 'အညို'];
  var luckyColor = pick(luckyColors);
  var luckyTime = (6 + Math.floor(rng() * 12)) + ':00 – ' + (8 + Math.floor(rng() * 12)) + ':00';
  var mp = moonPhaseInfo(pos);

  var html = '<div class="hero"><h1>✨ နေ့စဉ် ဟောစာတမ်း</h1>' +
    '<div class="hero-sub">' + dateLabel(todayStr()) + ' · လ ' + SIGNS[signOf(pos.moon.lon)].my + 'ရာသီတွင် · ' + mp.info.my + '</div></div>';

  html += '<div class="card"><h2>သင့်ရာသီ ရွေးပါ</h2><div class="sign-grid">';
  SIGNS.forEach(function (s, i) {
    html += '<button class="sign-btn' + (i === dailySign ? ' active' : '') + '" data-sign="' + i + '">' +
      '<span class="s-glyph">' + s.glyph + '</span><span class="s-name">' + s.my + '</span></button>';
  });
  html += '</div><p class="muted" style="margin-top:10px">' + sign.my + 'ရာသီ (' + sign.en + ') · ' + sign.dates + ' · ' + ELEMENTS[sign.element].icon + ' ' + ELEMENTS[sign.element].my + 'ဓာတ် · ' + sign.traits + '</p></div>';

  html += '<div class="card"><h2>' + sign.glyph + ' ' + sign.my + 'ရာသီ — ဒီနေ့</h2>' +
    '<p style="font-size:17px">' + pick(DAILY_POOL.general) + '</p>' +
    '<div class="kv"><span>💞 အချစ်ရေး</span>' + starsHtml(rating()) + '</div><p>' + pick(DAILY_POOL.love) + '</p>' +
    '<div class="kv"><span>💰 ငွေကြေး/အလုပ်</span>' + starsHtml(rating()) + '</div><p>' + pick(DAILY_POOL.money) + '</p>' +
    '<div class="kv"><span>🌿 ကျန်းမာရေး</span>' + starsHtml(rating()) + '</div><p>' + pick(DAILY_POOL.health) + '</p>' +
    '<p><b class="gold">💡 အကြံပြုချက်:</b> ' + pick(DAILY_POOL.advice) + '</p>' +
    '<div class="lucky-grid" style="margin-top:14px">' +
    '<div class="lucky-cell"><div class="lucky-label">ကံကောင်းဂဏန်း</div><div class="lucky-value">' + luckyNum + '</div></div>' +
    '<div class="lucky-cell"><div class="lucky-label">ကံကောင်းအရောင်</div><div class="lucky-value">' + luckyColor + '</div></div>' +
    '<div class="lucky-cell"><div class="lucky-label">ကံကောင်းအချိန်</div><div class="lucky-value" style="font-size:15px">' + luckyTime + '</div></div>' +
    '</div></div>';

  // real sky transits
  var retroList = PLANET_IDS.filter(function (id) { return isRetrograde(id, nowDayNumber()); });
  html += '<div class="card"><h2>🪐 ဒီနေ့ ကောင်းကင်အခြေအနေ (အမှန်တကယ်)</h2>' +
    '<div class="kv"><span>☉ နေ</span><b>' + SIGNS[signOf(pos.sun.lon)].my + ' ' + fmtDeg(pos.sun.lon) + '</b></div>' +
    '<div class="kv"><span>☽ လ</span><b>' + SIGNS[signOf(pos.moon.lon)].my + ' ' + fmtDeg(pos.moon.lon) + ' · ' + mp.info.my + '</b></div>' +
    '<div class="kv"><span>ပြောင်းပြန်သွားနေသော ဂြိုဟ်</span><b>' + (retroList.length ? retroList.map(function (id) { return PLANETS[id].my; }).join('၊ ') : 'မရှိပါ') + '</b></div>';

  if (state.profile) {
    var natal = computeChart(state.profile).positions;
    var hits = [];
    ['sun', 'moon'].forEach(function (target) {
      PLANET_IDS.forEach(function (id) {
        if (id === target) return;
        var diff = Math.abs(((pos[id].lon - natal[target].lon + 540) % 360) - 180);
        ASPECT_DEFS.forEach(function (def) {
          if (Math.abs(diff - def.angle) <= 2) {
            hits.push({ transit: id, target: target, def: def });
          }
        });
      });
    });
    if (hits.length) {
      html += '<p style="margin-top:12px"><b class="gold">သင့်ဇာတာကို ထိတွေ့နေသော ဂြိုဟ်များ</b></p>';
      hits.slice(0, 6).forEach(function (h) {
        html += '<div class="aspect-row"><span class="aspect-sym aspect-' + h.def.nature + '">' + h.def.symbol + '</span>' +
          '<span>ယနေ့ <b>' + PLANETS[h.transit].my + '</b> သည် သင့်မွေးဇာတာ <b>' + PLANETS[h.target].my + '</b> နှင့် ' +
          ASPECT_TEXT[h.def.id].my + ' ဖြစ်နေသည်<br><span class="muted">' + ASPECT_TEXT[h.def.id].desc + '</span></span></div>';
      });
    }
  }
  html += '</div>';
  return html;
}

/* ---------- more: numerology / compatibility / history / about ---------- */
var moreTab = 'numerology';
function renderMore() {
  var tabs = [
    { id: 'numerology', label: '🔢 ဂဏန်းဗေဒင်' },
    { id: 'compat', label: '💞 လိုက်ဖက်မှု' },
    { id: 'history', label: '📜 မှတ်တမ်း' },
    { id: 'about', label: 'ℹ️ အကြောင်း' }
  ];
  var html = '<div class="chips">' + tabs.map(function (t) {
    return '<button class="chip' + (moreTab === t.id ? ' active' : '') + '" data-moretab="' + t.id + '">' + t.label + '</button>';
  }).join('') + '</div>';
  if (moreTab === 'numerology') html += numerologyHtml();
  else if (moreTab === 'compat') html += compatHtml();
  else if (moreTab === 'history') html += historyHtml();
  else html += aboutHtml();
  return html;
}

function numerologyHtml() {
  var p = state.profile;
  var dateVal = p ? p.date : '';
  var nameVal = p && p.nameLatin ? p.nameLatin : '';
  var html = '<div class="card"><h2>🔢 ဂဏန်းဗေဒင်</h2>' +
    '<label class="field">မွေးသက္ကရာဇ်<input id="nDate" type="date" value="' + esc(dateVal) + '"></label>' +
    '<label class="field">အမည် (အင်္ဂလိပ်စာလုံးဖြင့်)<input id="nName" type="text" value="' + esc(nameVal) + '" placeholder="ဥပမာ Aung Khant"></label>' +
    '<button class="btn" data-action="calc-numerology">တွက်မယ်</button>' +
    '<div id="numResult"></div></div>';
  return html;
}

function numerologyResultHtml(dateStr, name) {
  var parts = dateStr.split('-');
  var y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
  var lp = lifePath(y, m, d);
  var py = personalYear(m, d, new Date().getFullYear());
  var html = '<div class="num-hero"><div class="muted">ဘဝလမ်းကြောင်း ဂဏန်း (Life Path)</div>' +
    '<div class="num-big">' + lp + '</div>' +
    '<div style="font-size:18px;font-weight:800;color:#f0d9a0">' + NUMEROLOGY[lp].title + '</div>' +
    '<p>' + NUMEROLOGY[lp].text + '</p></div>';
  var nn = nameNumber(name);
  if (nn) {
    html += '<div class="kv"><span>ကံကြမ္မာဂဏန်း (Destiny)</span><b>' + nn.destiny + ' — ' + NUMEROLOGY[nn.destiny].title + '</b></div>' +
      '<div class="kv"><span>ဝိညာဉ်ဂဏန်း (Soul Urge)</span><b>' + nn.soul + ' — ' + NUMEROLOGY[nn.soul].title + '</b></div>' +
      '<div class="kv"><span>ကိုယ်ရည်ကိုယ်သွေး (Personality)</span><b>' + nn.personality + ' — ' + NUMEROLOGY[nn.personality].title + '</b></div>';
  }
  html += '<div class="kv"><span>' + new Date().getFullYear() + ' ကိုယ်ပိုင်နှစ် (Personal Year)</span><b>' + py + '</b></div>' +
    '<p>' + PERSONAL_YEAR[py] + '</p>';
  return html;
}

function compatHtml() {
  return '<div class="card"><h2>💞 နှစ်ဦး လိုက်ဖက်မှု</h2>' +
    '<label class="field">ပထမလူ မွေးသက္ကရာဇ်<input id="cDate1" type="date" value="' + (state.profile ? esc(state.profile.date) : '') + '"></label>' +
    '<label class="field">ဒုတိယလူ မွေးသက္ကရာဇ်<input id="cDate2" type="date"></label>' +
    '<button class="btn" data-action="calc-compat">လိုက်ဖက်မှု စစ်မယ်</button>' +
    '<div id="compatResult"></div></div>';
}

function compatResultHtml(date1, date2) {
  function info(ds) {
    var p = ds.split('-');
    var d = dayNumber(Number(p[0]), Number(p[1]), Number(p[2]), 6);
    var pos = allPositions(d);
    return {
      sun: signOf(pos.sun.lon), moon: signOf(pos.moon.lon),
      lp: lifePath(Number(p[0]), Number(p[1]), Number(p[2])),
      weekday: new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()
    };
  }
  var a = info(date1), b = info(date2);
  var ea = SIGNS[a.sun].element, eb = SIGNS[b.sun].element;
  var elemScore;
  if (ea === eb) elemScore = 85;
  else if ((ea === 'fire' && eb === 'air') || (ea === 'air' && eb === 'fire') ||
           (ea === 'earth' && eb === 'water') || (ea === 'water' && eb === 'earth')) elemScore = 92;
  else if ((ea === 'fire' && eb === 'water') || (ea === 'water' && eb === 'fire') ||
           (ea === 'earth' && eb === 'air') || (ea === 'air' && eb === 'earth')) elemScore = 58;
  else elemScore = 72;
  var lpDiff = Math.abs(a.lp - b.lp);
  var lpScore = lpDiff === 0 ? 90 : lpDiff <= 2 ? 82 : lpDiff <= 4 ? 70 : 60;
  var moonDiff = Math.abs(((a.moon - b.moon + 18) % 12) - 6);
  var moonScore = moonDiff === 6 ? 88 : moonDiff === 0 ? 84 : moonDiff >= 4 ? 76 : 66;
  var total = Math.round(elemScore * 0.45 + lpScore * 0.3 + moonScore * 0.25);
  var verdict = total >= 85 ? 'အလွန်လိုက်ဖက်သည် 💖' : total >= 72 ? 'ကောင်းစွာ လိုက်ဖက်သည် 💗' : total >= 62 ? 'ညှိနှိုင်းရင် လိုက်ဖက်နိုင်သည် 💛' : 'စိန်ခေါ်မှုများသော်လည်း သင်ယူစရာများသည် 🌱';
  return '<div class="compat-score"><div class="compat-pct">' + total + '%</div>' +
    '<div style="font-size:18px;font-weight:800">' + verdict + '</div></div>' +
    '<div class="kv"><span>နေရာသီ</span><b>' + SIGNS[a.sun].glyph + ' ' + SIGNS[a.sun].my + ' × ' + SIGNS[b.sun].glyph + ' ' + SIGNS[b.sun].my + '</b></div>' +
    '<div class="kv"><span>ဓာတ်သဘာဝ</span><b>' + ELEMENTS[ea].icon + ' ' + ELEMENTS[ea].my + ' × ' + ELEMENTS[eb].icon + ' ' + ELEMENTS[eb].my + ' (' + elemScore + '%)</b></div>' +
    '<div class="kv"><span>လရာသီ (ခံစားချက်)</span><b>' + SIGNS[a.moon].my + ' × ' + SIGNS[b.moon].my + ' (' + moonScore + '%)</b></div>' +
    '<div class="kv"><span>ဘဝလမ်းကြောင်း ဂဏန်း</span><b>' + a.lp + ' × ' + b.lp + ' (' + lpScore + '%)</b></div>' +
    '<p class="muted">လိုက်ဖက်မှုဆိုတာ ရာသီတစ်ခုတည်းဖြင့် မဆုံးဖြတ်နိုင်ပါ။ နားလည်မှု၊ လေးစားမှုနှင့် ဆက်သွယ်ပြောဆိုမှုကသာ အဓိကဖြစ်သည်။</p>';
}

function historyHtml() {
  var html = '<div class="card"><h2>📜 ဟောချက် မှတ်တမ်းများ</h2>';
  if (!state.history.length) {
    html += '<div class="empty"><span class="empty-icon">📜</span>သိမ်းထားသော ဟောချက် မရှိသေးပါ။<br>တာရော့ဟောပြီး "မှတ်တမ်းတွင် သိမ်းမယ်" နှိပ်ပါ။</div>';
  } else {
    state.history.slice().reverse().forEach(function (h, ri) {
      var idx = state.history.length - 1 - ri;
      html += '<button class="list-row" data-history="' + idx + '">' +
        '<span class="list-icon">🃏</span>' +
        '<span class="list-main"><span class="list-title">' + esc(h.spreadName) + '</span>' +
        '<span class="list-sub" style="display:block">' + dateLabel(h.date) + (h.question ? ' · ' + esc(h.question) : '') + ' · ကတ် ' + h.cards.length + ' ချပ်</span></span>' +
        '<span style="color:#e8c476;font-weight:800">›</span></button>';
    });
  }
  html += '</div>';
  return html;
}

function aboutHtml() {
  return '<div class="card"><h2>ℹ️ နက္ခတ်တာရာ အကြောင်း</h2>' +
    '<p><b class="gold">တွက်ချက်မှုပိုင်း</b> — ဂြိုဟ်တည်နေရာများကို Paul Schlyter ၏ နက္ခတ္တဗေဒ ဖော်မြူလာများဖြင့် တွက်ထားပြီး တိကျမှုမှာ ၁–၂ arcminute အတွင်း ရှိသည်။ နေရာသီ၊ လရာသီ၊ လဂ်နှင့် ဂြိုဟ်ထောင့်များသည် အမှန်တကယ် ကောင်းကင်အခြေအနေနှင့် ကိုက်ညီသည်။ မဟာဘုတ်ကိုလည်း ရိုးရာနည်းလမ်းအတိုင်း အတိအကျ တွက်ထားသည်။</p>' +
    '<p><b class="gold">ဟောချက်ပိုင်း</b> — တာရော့နှင့် ဗေဒင်အဓိပ္ပာယ်ဖွင့်ဆိုချက်များသည် နှစ်ပေါင်းများစွာ လက်ဆင့်ကမ်းလာသော ရိုးရာအဓိပ္ပာယ်များ ဖြစ်သည်။ သိပ္ပံနည်းကျ သက်သေပြထားခြင်း မရှိသဖြင့် စိတ်အပန်းဖြေရန်နှင့် ကိုယ့်ကိုယ်ကို ပြန်လည်သုံးသပ်ရန်အတွက်သာ အသုံးပြုပါ။ အရေးကြီးသော ဆုံးဖြတ်ချက်များအတွက် ပညာရှင်အကြံဉာဏ်ကို ယူပါ။</p>' +
    '<p class="muted">မှတ်တမ်းအားလုံးသည် သင့်ဖုန်းထဲတွင်သာ သိမ်းထားပြီး အင်တာနက်မလိုဘဲ သုံးနိုင်သည်။</p>' +
    '<button class="btn btn-danger" data-action="clear-data">မှတ်တမ်းအားလုံး ဖျက်မယ်</button></div>';
}

/* ---------- render dispatch ---------- */
function render() {
  var view = document.getElementById('view');
  document.querySelectorAll('#tabbar .tab').forEach(function (b) {
    b.classList.toggle('active', b.getAttribute('data-view') === currentView);
  });
  if (currentView === 'home') view.innerHTML = renderHome();
  else if (currentView === 'tarot') view.innerHTML = renderTarot();
  else if (currentView === 'chart') { view.innerHTML = renderChart(); wireProfileForm(); }
  else if (currentView === 'daily') view.innerHTML = renderDaily();
  else if (currentView === 'more') view.innerHTML = renderMore();
  window.scrollTo(0, 0);
}

function wireProfileForm() {
  var citySel = document.getElementById('pCity');
  if (citySel) {
    citySel.addEventListener('change', function () {
      var row = document.getElementById('latLonRow');
      if (row) row.style.display = CITIES[Number(citySel.value)].lat == null ? '' : 'none';
    });
  }
}

var toastTimer = null;
function toast(msg) {
  var el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2200);
}

function openSheet(html) {
  document.getElementById('sheet').innerHTML = '<div class="sheet-grab"></div>' + html;
  document.getElementById('sheetWrap').classList.remove('hidden');
}
function closeSheet() { document.getElementById('sheetWrap').classList.add('hidden'); }

/* ---------- starfield ---------- */
function initStars() {
  var canvas = document.getElementById('stars');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var stars = [];
  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    stars = [];
    var count = Math.min(170, Math.floor(window.innerWidth * window.innerHeight / 9000));
    for (var i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * canvas.width, y: Math.random() * canvas.height,
        r: Math.random() * 1.5 + 0.4, phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 1.2
      });
    }
  }
  resize();
  window.addEventListener('resize', resize);
  var t = 0;
  (function draw() {
    if (!document.hidden) {
      t += 0.016;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      stars.forEach(function (s) {
        var alpha = 0.35 + 0.65 * Math.abs(Math.sin(t * s.speed + s.phase));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,244,214,' + alpha.toFixed(3) + ')';
        ctx.fill();
      });
    }
    requestAnimationFrame(draw);
  })();
}

/* ---------- events ---------- */
function init() {
  initStars();
  document.querySelectorAll('#tabbar .tab').forEach(function (b) {
    b.addEventListener('click', function () {
      currentView = b.getAttribute('data-view');
      if (currentView !== 'tarot') reading = reading; // keep reading state
      render();
    });
  });
  document.getElementById('sheetBackdrop').addEventListener('click', closeSheet);

  document.getElementById('view').addEventListener('click', function (ev) {
    var gotoBtn = ev.target.closest('[data-goto]');
    if (gotoBtn) { currentView = gotoBtn.getAttribute('data-goto'); render(); return; }

    var spreadBtn = ev.target.closest('[data-spread]');
    if (spreadBtn) { startReading(spreadBtn.getAttribute('data-spread')); return; }

    var flipEl = ev.target.closest('[data-flip]');
    if (flipEl) {
      var idx = flipEl.getAttribute('data-flip');
      if (idx === 'home') { homeCardFlipped = true; render(); return; }
      if (reading && reading.cards[Number(idx)] && !reading.cards[Number(idx)].flipped) {
        reading.cards[Number(idx)].flipped = true;
        flipEl.classList.add('flipped');
        setTimeout(render, 780);
      }
      return;
    }

    var signBtn = ev.target.closest('[data-sign]');
    if (signBtn) { dailySign = Number(signBtn.getAttribute('data-sign')); render(); return; }

    var moreBtn = ev.target.closest('[data-moretab]');
    if (moreBtn) { moreTab = moreBtn.getAttribute('data-moretab'); render(); return; }

    var histBtn = ev.target.closest('[data-history]');
    if (histBtn) { showHistoryItem(Number(histBtn.getAttribute('data-history'))); return; }

    var actionBtn = ev.target.closest('[data-action]');
    if (!actionBtn) return;
    var action = actionBtn.getAttribute('data-action');

    if (action === 'back-tarot') { reading = null; render(); }
    else if (action === 'shuffle') doShuffle();
    else if (action === 'flip-all') {
      reading.cards.forEach(function (c) { c.flipped = true; });
      render();
    } else if (action === 'again') {
      reading = { spread: reading.spread, question: reading.question, cards: [], stage: 'ask' };
      render();
    } else if (action === 'save-reading') {
      state.history.push({
        date: todayStr(), spreadId: reading.spread.id, spreadName: reading.spread.name,
        question: reading.question,
        cards: reading.cards.map(function (rc, i) {
          return { id: rc.card.id, rev: rc.rev, pos: reading.spread.positions[i] };
        })
      });
      saveState();
      toast('မှတ်တမ်းတွင် သိမ်းပြီးပြီ ✓');
    } else if (action === 'copy-reading') {
      var txt = readingText();
      if (navigator.share) {
        navigator.share({ text: txt }).catch(function () {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(txt).then(function () { toast('ကူးယူပြီးပြီ ✓'); });
      }
    } else if (action === 'save-profile') {
      saveProfileFromForm();
    } else if (action === 'edit-profile') {
      editingProfile = true; render();
    } else if (action === 'cancel-edit') {
      editingProfile = false; render();
    } else if (action === 'calc-numerology') {
      var nd = document.getElementById('nDate').value;
      var nn = document.getElementById('nName').value.trim();
      if (!nd) { toast('မွေးသက္ကရာဇ် ထည့်ပါ'); return; }
      if (state.profile) { state.profile.nameLatin = nn; saveState(); }
      document.getElementById('numResult').innerHTML = numerologyResultHtml(nd, nn);
    } else if (action === 'calc-compat') {
      var d1 = document.getElementById('cDate1').value;
      var d2 = document.getElementById('cDate2').value;
      if (!d1 || !d2) { toast('မွေးသက္ကရာဇ် နှစ်ခုလုံး ထည့်ပါ'); return; }
      document.getElementById('compatResult').innerHTML = compatResultHtml(d1, d2);
    } else if (action === 'clear-data') {
      if (!confirm('မှတ်တမ်းအားလုံး ပျက်သွားမယ်။ သေချာလား?')) return;
      state = { profile: null, history: [] };
      saveState();
      dailySign = null; reading = null; editingProfile = false;
      currentView = 'home';
      render();
      toast('ဖျက်ပြီးပြီ');
    }
  });

  render();
}

function saveProfileFromForm() {
  var name = document.getElementById('pName').value.trim();
  var date = document.getElementById('pDate').value;
  var time = document.getElementById('pTime').value || '12:00';
  var cityIdx = Number(document.getElementById('pCity').value);
  var tz = Number(document.getElementById('pTz').value);
  if (!date) { toast('မွေးသက္ကရာဇ် ထည့်ပါ'); return; }
  var city = CITIES[cityIdx];
  var lat, lon, cityName;
  if (city.lat != null) {
    lat = city.lat; lon = city.lon; cityName = city.name;
  } else {
    lat = parseFloat(document.getElementById('pLat').value);
    lon = parseFloat(document.getElementById('pLon').value);
    cityName = 'ကိုယ်တိုင်ထည့်သောနေရာ';
    if (isNaN(lat) || isNaN(lon)) { toast('လတ္တီတွဒ်/လောင်ဂျီတွဒ် ထည့်ပါ'); return; }
  }
  state.profile = {
    name: name, date: date, time: time, cityIdx: cityIdx,
    cityName: cityName, lat: lat, lon: lon, tz: tz,
    nameLatin: state.profile ? state.profile.nameLatin : ''
  };
  saveState();
  editingProfile = false;
  dailySign = null;
  render();
  toast('ဇာတာ တွက်ပြီးပြီ 🔮');
}

function showHistoryItem(idx) {
  var h = state.history[idx];
  if (!h) return;
  var html = '<div class="sheet-title">🃏 ' + esc(h.spreadName) + '</div>' +
    '<p class="muted">' + dateLabel(h.date) + (h.question ? ' · ' + esc(h.question) : '') + '</p>';
  h.cards.forEach(function (hc) {
    var card = cardById(hc.id);
    if (!card) return;
    html += '<div class="reading-item"><div class="reading-head">' +
      '<span class="reading-pos">' + esc(hc.pos) + '</span>' +
      '<span class="reading-name">' + esc(card.nameMY) + (hc.rev ? ' (ပြောင်းပြန်)' : '') + '</span></div>' +
      '<div class="reading-kw">' + esc(card.kw) + '</div>' +
      '<p>' + esc(hc.rev ? card.rev : card.up) + '</p></div>';
  });
  html += '<button class="btn btn-danger" id="delHistory">ဒီမှတ်တမ်း ဖျက်မယ်</button>' +
    '<button class="btn btn-ghost" id="closeSheetBtn">ပိတ်မယ်</button>';
  openSheet(html);
  document.getElementById('closeSheetBtn').addEventListener('click', closeSheet);
  document.getElementById('delHistory').addEventListener('click', function () {
    if (!confirm('ဒီမှတ်တမ်းကို ဖျက်မလား?')) return;
    state.history.splice(idx, 1);
    saveState();
    closeSheet();
    render();
    toast('ဖျက်ပြီးပြီ');
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
