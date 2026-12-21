/* shotwise: reine Rechenfunktionen (WHS-Näherung). Keine DOM-Zugriffe. */
(function (g) {
  'use strict';
  const r1 = x => Math.round(x * 10) / 10;

  // Spielvorgabe = Index x Slope/113 + (CR - Par), auf ganze Zahl gerundet
  function playingHcp(index, slope, cr, par) {
    return Math.round(index * slope / 113 + (cr - par));
  }

  // Vorgabeschläge auf einem Loch (si = Stroke Index 1..18); Plus-Vorgaben geben Schläge zurück
  function received(ph, si) {
    if (ph >= 0) return Math.floor(ph / 18) + (si <= ph % 18 ? 1 : 0);
    const n = -ph;
    return -(Math.floor(n / 18) + (si > 18 - (n % 18) ? 1 : 0));
  }

  // holes [{par,si}], strokes [n], ph = Spielvorgabe
  function scoreHoles(holes, strokes, ph) {
    let gross = 0, pts = 0, ags = 0, par = 0;
    holes.forEach((h, i) => {
      const s = strokes[i], sr = received(ph, h.si);
      gross += s;
      par += h.par;
      pts += Math.max(0, 2 + h.par + sr - s);
      ags += Math.min(s, h.par + 2 + sr); // Netto-Doppelbogey als Obergrenze
    });
    return { gross, pts, ags, par, net: gross - ph };
  }

  // Bereinigtes Brutto aus Stableford-Punkten (18 Loch)
  const agsFromPoints = (ph, par, pts) => ph + par + 36 - pts;

  // Score Differential (ohne PCC)
  const diff = (ags, cr, slope) => r1(113 / slope * (ags - cr));

  // Anzahl zählender Ergebnisse und Anpassung nach WHS
  const ADJ = {
    3: [1, -2], 4: [1, -1], 5: [1, 0], 6: [2, -1], 7: [2, 0], 8: [2, 0],
    9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0],
    15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0], 20: [8, 0]
  };

  // sds: Differentials chronologisch (älteste zuerst). Nutzt die letzten 20.
  function indexFrom(sds) {
    const last = sds.slice(-20), n = last.length;
    if (n < 3) return null;
    const [k, adj] = ADJ[n];
    const off = sds.length - n;
    const order = last.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || b.i - a.i);
    const used = order.slice(0, k);
    const avg = used.reduce((s, x) => s + x.v, 0) / k + adj;
    return { index: Math.min(54, r1(avg)), n, k, usedIdx: used.map(x => x.i + off) };
  }

  // Index nach jeder Runde (null, solange weniger als 3 Runden)
  function history(sds) {
    return sds.map((_, i) => {
      const r = indexFrom(sds.slice(0, i + 1));
      return r ? r.index : null;
    });
  }

  // list: Runden mit Lochdaten r.h [{par,s,p,f,g}]
  function holeStats(list) {
    const o = {
      n: list.length, holes: 0, puttRounds: 0, puttSum: 0,
      firHit: 0, firN: 0, girHit: 0, girN: 0,
      byPar: { 3: [0, 0], 4: [0, 0], 5: [0, 0] },
      dist: { eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0 }
    };
    list.forEach(r => {
      let allP = true, ps = 0;
      r.h.forEach(h => {
        const d = h.s - h.par;
        o.holes++;
        if (d <= -2) o.dist.eagle++; else if (d === -1) o.dist.birdie++;
        else if (d === 0) o.dist.par++; else if (d === 1) o.dist.bogey++; else o.dist.double++;
        if (o.byPar[h.par]) { o.byPar[h.par][0] += d; o.byPar[h.par][1]++; }
        if (typeof h.p === 'number') ps += h.p; else allP = false;
        if (h.par >= 4 && typeof h.f === 'boolean') { o.firN++; if (h.f) o.firHit++; }
        if (typeof h.g === 'boolean') { o.girN++; if (h.g) o.girHit++; }
      });
      if (allP) { o.puttRounds++; o.puttSum += ps; }
    });
    return o;
  }

  const api = { r1, playingHcp, received, scoreHoles, agsFromPoints, diff, indexFrom, history, holeStats };
  g.GolfCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
