'use strict';
/* နက္ခတ်တာရာ — astronomy engine.
   Planetary positions: Paul Schlyter's low-precision formulae
   (accuracy ~1-2 arcminutes). All longitudes are geocentric ecliptic,
   tropical zodiac, equinox of date. */

var RAD = Math.PI / 180;
function sind(x) { return Math.sin(x * RAD); }
function cosd(x) { return Math.cos(x * RAD); }
function tand(x) { return Math.tan(x * RAD); }
function atan2d(y, x) { return Math.atan2(y, x) / RAD; }
function asind(x) { return Math.asin(Math.max(-1, Math.min(1, x))) / RAD; }
function rev(x) { x = x % 360; return x < 0 ? x + 360 : x; }

/* Day number: days since 2000 Jan 0.0 UT. y/m/D + UT hours (decimal). */
function dayNumber(y, m, D, utHours) {
  var d = 367 * y
    - Math.floor(7 * (y + Math.floor((m + 9) / 12)) / 4)
    - Math.floor(3 * (Math.floor((y + Math.floor((m - 9) / 7)) / 100) + 1) / 4)
    + Math.floor(275 * m / 9) + D - 730515;
  return d + (utHours || 0) / 24;
}

function elements(body, d) {
  switch (body) {
    case 'sun': return { N: 0, i: 0, w: 282.9404 + 4.70935e-5 * d, a: 1.0, e: 0.016709 - 1.151e-9 * d, M: 356.0470 + 0.9856002585 * d };
    case 'moon': return { N: 125.1228 - 0.0529538083 * d, i: 5.1454, w: 318.0634 + 0.1643573223 * d, a: 60.2666, e: 0.054900, M: 115.3654 + 13.0649929509 * d };
    case 'mercury': return { N: 48.3313 + 3.24587e-5 * d, i: 7.0047 + 5.00e-8 * d, w: 29.1241 + 1.01444e-5 * d, a: 0.387098, e: 0.205635 + 5.59e-10 * d, M: 168.6562 + 4.0923344368 * d };
    case 'venus': return { N: 76.6799 + 2.46590e-5 * d, i: 3.3946 + 2.75e-8 * d, w: 54.8910 + 1.38374e-5 * d, a: 0.723330, e: 0.006773 - 1.302e-9 * d, M: 48.0052 + 1.6021302244 * d };
    case 'mars': return { N: 49.5574 + 2.11081e-5 * d, i: 1.8497 - 1.78e-8 * d, w: 286.5016 + 2.92961e-5 * d, a: 1.523688, e: 0.093405 + 2.516e-9 * d, M: 18.6021 + 0.5240207766 * d };
    case 'jupiter': return { N: 100.4542 + 2.76854e-5 * d, i: 1.3030 - 1.557e-7 * d, w: 273.8777 + 1.64505e-5 * d, a: 5.20256, e: 0.048498 + 4.469e-9 * d, M: 19.8950 + 0.0830853001 * d };
    case 'saturn': return { N: 113.6634 + 2.38980e-5 * d, i: 2.4886 - 1.081e-7 * d, w: 339.3939 + 2.97661e-5 * d, a: 9.55475, e: 0.055546 - 9.499e-9 * d, M: 316.9670 + 0.0334442282 * d };
    case 'uranus': return { N: 74.0005 + 1.3978e-5 * d, i: 0.7733 + 1.9e-8 * d, w: 96.6612 + 3.0565e-5 * d, a: 19.18171 - 1.55e-8 * d, e: 0.047318 + 7.45e-9 * d, M: 142.5905 + 0.011725806 * d };
    case 'neptune': return { N: 131.7806 + 3.0173e-5 * d, i: 1.7700 - 2.55e-7 * d, w: 272.8461 - 6.027e-6 * d, a: 30.05826 + 3.313e-8 * d, e: 0.008606 + 2.15e-9 * d, M: 260.2471 + 0.005995147 * d };
  }
  return null;
}

function keplerE(Mdeg, e) {
  var M = rev(Mdeg);
  var E = M + e * (180 / Math.PI) * sind(M) * (1 + e * cosd(M));
  for (var k = 0; k < 12; k++) {
    var E1 = E - (E - e * (180 / Math.PI) * sind(E) - M) / (1 - e * cosd(E));
    if (Math.abs(E1 - E) < 1e-7) { E = E1; break; }
    E = E1;
  }
  return E;
}

/* Heliocentric (Moon: geocentric) ecliptic lon/lat + distance, unperturbed. */
function orbitalPosition(el) {
  var E = keplerE(el.M, el.e);
  var xv = el.a * (cosd(E) - el.e);
  var yv = el.a * (Math.sqrt(1 - el.e * el.e) * sind(E));
  var v = atan2d(yv, xv);
  var r = Math.sqrt(xv * xv + yv * yv);
  var vw = v + el.w;
  var xh = r * (cosd(el.N) * cosd(vw) - sind(el.N) * sind(vw) * cosd(el.i));
  var yh = r * (sind(el.N) * cosd(vw) + cosd(el.N) * sind(vw) * cosd(el.i));
  var zh = r * (sind(vw) * sind(el.i));
  return {
    lon: rev(atan2d(yh, xh)),
    lat: atan2d(zh, Math.sqrt(xh * xh + yh * yh)),
    r: r, xh: xh, yh: yh, zh: zh, v: v
  };
}

function sunPosition(d) {
  var el = elements('sun', d);
  var E = keplerE(el.M, el.e);
  var xv = cosd(E) - el.e;
  var yv = Math.sqrt(1 - el.e * el.e) * sind(E);
  var v = atan2d(yv, xv);
  var r = Math.sqrt(xv * xv + yv * yv);
  var lon = rev(v + el.w);
  return {
    lon: lon, lat: 0, r: r,
    xs: r * cosd(lon), ys: r * sind(lon),
    meanLon: rev(el.M + el.w), M: rev(el.M), w: el.w
  };
}

function moonPosition(d, sun) {
  var el = elements('moon', d);
  var pos = orbitalPosition(el);
  var Ms = sun.M, Mm = rev(el.M);
  var Nm = rev(el.N), wm = el.w;
  var Ls = sun.meanLon;
  var Lm = rev(Mm + wm + Nm);
  var D = rev(Lm - Ls);
  var F = rev(Lm - Nm);
  var lon = pos.lon
    - 1.274 * sind(Mm - 2 * D) + 0.658 * sind(2 * D) - 0.186 * sind(Ms)
    - 0.059 * sind(2 * Mm - 2 * D) - 0.057 * sind(Mm - 2 * D + Ms)
    + 0.053 * sind(Mm + 2 * D) + 0.046 * sind(2 * D - Ms)
    + 0.041 * sind(Mm - Ms) - 0.035 * sind(D) - 0.031 * sind(Mm + Ms)
    - 0.015 * sind(2 * F - 2 * D) + 0.011 * sind(Mm - 4 * D);
  var lat = pos.lat
    - 0.173 * sind(F - 2 * D) - 0.055 * sind(Mm - F - 2 * D)
    - 0.046 * sind(Mm + F - 2 * D) + 0.033 * sind(F + 2 * D)
    + 0.017 * sind(2 * Mm + F);
  var r = pos.r - 0.58 * cosd(Mm - 2 * D) - 0.46 * cosd(2 * D);
  return { lon: rev(lon), lat: lat, r: r, node: Nm };
}

function plutoHelio(d) {
  var S = 50.03 + 0.033459652 * d;
  var P = 238.95 + 0.003968789 * d;
  var lon = 238.9508 + 0.00400703 * d
    - 19.799 * sind(P) + 19.848 * cosd(P)
    + 0.897 * sind(2 * P) - 4.956 * cosd(2 * P)
    + 0.610 * sind(3 * P) + 1.211 * cosd(3 * P)
    - 0.341 * sind(4 * P) - 0.190 * cosd(4 * P)
    + 0.128 * sind(5 * P) - 0.034 * cosd(5 * P)
    - 0.038 * sind(6 * P) + 0.031 * cosd(6 * P)
    + 0.020 * sind(S - P) - 0.010 * cosd(S - P);
  var lat = -3.9082
    - 5.453 * sind(P) - 14.975 * cosd(P)
    + 3.527 * sind(2 * P) + 1.673 * cosd(2 * P)
    - 1.051 * sind(3 * P) + 0.328 * cosd(3 * P)
    + 0.179 * sind(4 * P) - 0.292 * cosd(4 * P)
    + 0.019 * sind(5 * P) + 0.100 * cosd(5 * P)
    - 0.031 * sind(6 * P) - 0.026 * cosd(6 * P)
    + 0.011 * cosd(S - P);
  var r = 40.72 + 6.68 * sind(P) + 6.90 * cosd(P)
    - 1.18 * sind(2 * P) - 0.03 * cosd(2 * P)
    + 0.15 * sind(3 * P) - 0.14 * cosd(3 * P);
  return { lon: rev(lon), lat: lat, r: r };
}

var PLANET_IDS = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/* Geocentric ecliptic positions of all bodies at day number d.
   Returns { sun:{lon,lat,r}, moon:{...}, ..., _sun: sunDetail } */
function allPositions(d) {
  var sun = sunPosition(d);
  var out = { sun: { lon: sun.lon, lat: 0, r: sun.r }, _sun: sun };
  out.moon = moonPosition(d, sun);

  var Mj = rev(elements('jupiter', d).M);
  var Msat = rev(elements('saturn', d).M);
  var Mu = rev(elements('uranus', d).M);

  ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'].forEach(function (id) {
    var el = elements(id, d);
    var pos = orbitalPosition(el);
    var lon = pos.lon, lat = pos.lat;
    if (id === 'jupiter') {
      lon += -0.332 * sind(2 * Mj - 5 * Msat - 67.6) - 0.056 * sind(2 * Mj - 2 * Msat + 21)
        + 0.042 * sind(3 * Mj - 5 * Msat + 21) - 0.036 * sind(Mj - 2 * Msat)
        + 0.022 * cosd(Mj - Msat) + 0.023 * sind(2 * Mj - 3 * Msat + 52)
        - 0.016 * sind(Mj - 5 * Msat - 69);
    } else if (id === 'saturn') {
      lon += 0.812 * sind(2 * Mj - 5 * Msat - 67.6) - 0.229 * cosd(2 * Mj - 4 * Msat - 2)
        + 0.119 * sind(Mj - 2 * Msat - 3) + 0.046 * sind(2 * Mj - 6 * Msat - 69)
        + 0.014 * sind(Mj - 3 * Msat + 32);
      lat += -0.020 * cosd(2 * Mj - 4 * Msat - 2) + 0.018 * sind(2 * Mj - 6 * Msat - 49);
    } else if (id === 'uranus') {
      lon += 0.040 * sind(Msat - 2 * Mu + 6) + 0.035 * sind(Msat - 3 * Mu + 33)
        - 0.015 * sind(Mj - Mu + 20);
    }
    var xh = pos.r * cosd(lon) * cosd(lat);
    var yh = pos.r * sind(lon) * cosd(lat);
    var zh = pos.r * sind(lat);
    var xg = xh + sun.xs, yg = yh + sun.ys, zg = zh;
    out[id] = {
      lon: rev(atan2d(yg, xg)),
      lat: atan2d(zg, Math.sqrt(xg * xg + yg * yg)),
      r: Math.sqrt(xg * xg + yg * yg + zg * zg)
    };
  });

  var pl = plutoHelio(d);
  var pxh = pl.r * cosd(pl.lon) * cosd(pl.lat);
  var pyh = pl.r * sind(pl.lon) * cosd(pl.lat);
  var pzh = pl.r * sind(pl.lat);
  var pxg = pxh + sun.xs, pyg = pyh + sun.ys;
  out.pluto = {
    lon: rev(atan2d(pyg, pxg)),
    lat: atan2d(pzh, Math.sqrt(pxg * pxg + pyg * pyg)),
    r: Math.sqrt(pxg * pxg + pyg * pyg + pzh * pzh)
  };
  return out;
}

function isRetrograde(id, d) {
  if (id === 'sun' || id === 'moon') return false;
  var a = allPositions(d - 0.5)[id].lon;
  var b = allPositions(d + 0.5)[id].lon;
  var diff = rev(b - a);
  if (diff > 180) diff -= 360;
  return diff < 0;
}

/* Ascendant & MC. latDeg geographic latitude, lonEast degrees east,
   utHours decimal UT, d day number (for obliquity + Sun mean longitude). */
function ascendantMC(d, utHours, latDeg, lonEast) {
  var sun = sunPosition(d);
  var ecl = 23.4393 - 3.563e-7 * d;
  var gmst0 = sun.meanLon + 180;              // degrees
  var lst = rev(gmst0 + utHours * 15 + lonEast); // RAMC in degrees
  var mc = rev(atan2d(tand(lst), cosd(ecl)));
  // MC must be in same half as RAMC
  if (Math.abs(rev(mc - lst + 180) - 180) > 90) mc = rev(mc + 180);
  var asc = rev(atan2d(cosd(lst), -(sind(lst) * cosd(ecl) + tand(latDeg) * sind(ecl))));
  return { asc: asc, mc: mc, lst: lst, ecl: ecl };
}

function signOf(lon) { return Math.floor(rev(lon) / 30); }
function degInSign(lon) { return rev(lon) % 30; }

function moonPhase(sunLon, moonLon) {
  var elong = rev(moonLon - sunLon);
  var illum = (1 - cosd(elong)) / 2;
  return { elong: elong, illum: illum, ageDays: elong / 12.19075 };
}

var ASPECT_DEFS = [
  { angle: 0,   id: 'conjunction', symbol: '☌', orb: 8, nature: 'neutral' },
  { angle: 60,  id: 'sextile',     symbol: '⚹', orb: 4, nature: 'good' },
  { angle: 90,  id: 'square',      symbol: '□', orb: 6, nature: 'hard' },
  { angle: 120, id: 'trine',       symbol: '△', orb: 6, nature: 'good' },
  { angle: 180, id: 'opposition',  symbol: '☍', orb: 8, nature: 'hard' }
];

function findAspects(positions, ids) {
  ids = ids || PLANET_IDS;
  var out = [];
  for (var i = 0; i < ids.length; i++) {
    for (var j = i + 1; j < ids.length; j++) {
      var a = positions[ids[i]], b = positions[ids[j]];
      if (!a || !b) continue;
      var diff = Math.abs(rev(a.lon - b.lon + 180) - 180);
      for (var k = 0; k < ASPECT_DEFS.length; k++) {
        var def = ASPECT_DEFS[k];
        var orbLimit = def.orb + ((ids[i] === 'sun' || ids[i] === 'moon' || ids[j] === 'sun' || ids[j] === 'moon') ? 2 : 0);
        var orb = Math.abs(diff - def.angle);
        if (orb <= orbLimit) {
          out.push({ a: ids[i], b: ids[j], aspect: def.id, symbol: def.symbol, nature: def.nature, orb: Math.round(orb * 10) / 10, angle: def.angle });
          break;
        }
      }
    }
  }
  out.sort(function (x, y) { return x.orb - y.orb; });
  return out;
}

/* ---------- Mahabote (Myanmar traditional) ---------- */
/* Weekday code: Saturday 0, Sunday 1 ... Friday 6.
   House index = (ME year - weekday code) mod 7.
   Houses: 0 Binga, 1 Atun, 2 Yaza, 3 Adipati, 4 Marana, 5 Thike, 6 Puti. */
function myanmarEraYear(y, m, day) {
  // Myanmar New Year falls ~16 April (after Thingyan). Approximation used
  // by popular calculators: from 16 April ME = CE-638, before CE-639.
  var afterNewYear = (m > 4) || (m === 4 && day >= 16);
  return y - (afterNewYear ? 638 : 639);
}
function weekdayCode(jsDay) { // JS: 0=Sunday..6=Saturday -> Sat=0,Sun=1..Fri=6
  return (jsDay + 1) % 7;
}
function mahabote(y, m, day, jsDay) {
  var me = myanmarEraYear(y, m, day);
  var code = weekdayCode(jsDay);
  var house = ((me - code) % 7 + 7) % 7;
  var chart = [];
  for (var i = 0; i < 7; i++) {
    chart.push(((me - i) % 7 + 7) % 7); // weekday code of planet in house i
  }
  return { meYear: me, weekdayCode: code, house: house, chart: chart };
}

/* Planetary life periods (ဂြိုဟ်သက်), total 108 years. */
var LIFE_PERIODS = [
  { planet: 'sun', years: 6 }, { planet: 'moon', years: 15 },
  { planet: 'mars', years: 8 }, { planet: 'mercury', years: 17 },
  { planet: 'saturn', years: 10 }, { planet: 'jupiter', years: 19 },
  { planet: 'rahu', years: 12 }, { planet: 'venus', years: 21 }
];
var WEEKDAY_PLANET = { 0: 'saturn', 1: 'sun', 2: 'moon', 3: 'mars', 4: 'mercury', 5: 'jupiter', 6: 'venus' };
function currentLifePeriod(birthWeekdayCode, wednesdayPM, ageYears) {
  var startPlanet = (birthWeekdayCode === 4 && wednesdayPM) ? 'rahu' : WEEKDAY_PLANET[birthWeekdayCode];
  var startIdx = LIFE_PERIODS.findIndex(function (p) { return p.planet === startPlanet; });
  var age = ageYears % 108;
  var acc = 0;
  for (var k = 0; k < 8; k++) {
    var p = LIFE_PERIODS[(startIdx + k) % 8];
    if (age < acc + p.years) {
      return { planet: p.planet, years: p.years, intoYears: Math.floor(age - acc), remainingYears: Math.ceil(acc + p.years - age) };
    }
    acc += p.years;
  }
  return null;
}

/* ---------- Numerology ---------- */
function digitSum(n) {
  var s = 0;
  String(Math.abs(n)).split('').forEach(function (c) { s += Number(c) || 0; });
  return s;
}
function reduceNum(n, keepMaster) {
  while (n > 9 && !(keepMaster && (n === 11 || n === 22 || n === 33))) n = digitSum(n);
  return n;
}
function lifePath(y, m, d) {
  return reduceNum(reduceNum(m, true) + reduceNum(d, true) + reduceNum(y, true), true);
}
function personalYear(m, d, year) {
  return reduceNum(reduceNum(m, false) + reduceNum(d, false) + reduceNum(year, false), false);
}
var PYTHAGOREAN = { a:1,b:2,c:3,d:4,e:5,f:6,g:7,h:8,i:9,j:1,k:2,l:3,m:4,n:5,o:6,p:7,q:8,r:9,s:1,t:2,u:3,v:4,w:5,x:6,y:7,z:8 };
function nameNumber(name) {
  var s = 0, vowels = 0, cons = 0, found = false;
  String(name || '').toLowerCase().split('').forEach(function (c) {
    if (PYTHAGOREAN[c]) {
      found = true;
      s += PYTHAGOREAN[c];
      if ('aeiou'.indexOf(c) >= 0) vowels += PYTHAGOREAN[c]; else cons += PYTHAGOREAN[c];
    }
  });
  if (!found) return null;
  return { destiny: reduceNum(s, true), soul: reduceNum(vowels, true), personality: reduceNum(cons, true) };
}

/* ---------- seeded RNG (stable daily draws) ---------- */
function hashStr(str) {
  var h = 2166136261;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededRng(seedStr) {
  var a = hashStr(seedStr);
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    rev: rev, dayNumber: dayNumber, elements: elements, sunPosition: sunPosition,
    moonPosition: moonPosition, allPositions: allPositions, isRetrograde: isRetrograde,
    ascendantMC: ascendantMC, signOf: signOf, degInSign: degInSign, moonPhase: moonPhase,
    findAspects: findAspects, myanmarEraYear: myanmarEraYear, weekdayCode: weekdayCode,
    mahabote: mahabote, currentLifePeriod: currentLifePeriod,
    lifePath: lifePath, personalYear: personalYear, nameNumber: nameNumber,
    seededRng: seededRng, PLANET_IDS: PLANET_IDS
  };
}
