/* Graphiques (Chart.js) : création depuis une plage de cellules, panneau latéral,
 * mise à jour automatique, export PNG, et image intégrée au .xlsx.
 */
(function () {
  'use strict';
  var T = window.Tableur, U = T.util;
  var PALETTE = ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#CC79A7', '#56B4E9', '#F0E442', '#6c757d'];
  var instances = [], timer = null, enEdition = null;
  function pal() { return (T.palette && T.palette.length) ? T.palette : PALETTE; }   // modifiable par le bouton « Couleurs » (js/miseenpage.js)

  function $(id) { return document.getElementById(id); }

  Chart.register({
    id: 'fondBlanc',
    beforeDraw: function (chart) {
      var c = chart.ctx;
      c.save(); c.globalCompositeOperation = 'destination-over';
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, chart.width, chart.height);
      c.restore();
    }
  });
  Chart.defaults.color = '#1b2540';
  Chart.defaults.font.family = '"Atkinson Hyperlegible", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  Chart.defaults.font.size = 12;

  /* ---------------- lecture des données ---------------- */
  function analyserPlage(texte) {
    var m = /^\s*([A-Za-z]{1,3}\d{1,5})\s*(?::\s*([A-Za-z]{1,3}\d{1,5}))?\s*$/.exec(texte || '');
    if (!m) { return null; }
    var a = jspreadsheet.getIdFromColumnName(m[1].toUpperCase(), true),
        b = jspreadsheet.getIdFromColumnName((m[2] || m[1]).toUpperCase(), true);
    return { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) };
  }

  function nomPlage(p) {
    var n = function (x, y) { return jspreadsheet.getColumnNameFromId([x, y]); };
    return p.x1 === p.x2 && p.y1 === p.y2 ? n(p.x1, p.y1) : n(p.x1, p.y1) + ':' + n(p.x2, p.y2);
  }

  function lireMatrice(f, texte) {
    var p = analyserPlage(texte);
    if (!p || !f) { return null; }
    var M = [];
    for (var y = p.y1; y <= p.y2; y++) {
      var l = [];
      for (var x = p.x1; x <= p.x2; x++) {
        var td = f.inst.records[y] && f.inst.records[y][x];
        l.push(td ? td.textContent : '');
      }
      M.push(l);
    }
    return M;
  }

  function regionCourante(f, x, y) {
    var d = f.inst.options.data, p = { x1: x, y1: y, x2: x, y2: y };
    var plein = function (yy, xx) { return d[yy] && d[yy][xx] !== '' && d[yy][xx] != null; };
    var change = true;
    while (change) {
      change = false;
      var k;
      for (k = p.x1; k <= p.x2; k++) {
        if (p.y1 > 0 && plein(p.y1 - 1, k) && !change) { p.y1--; change = true; }
        if (p.y2 < d.length - 1 && plein(p.y2 + 1, k) && !change) { p.y2++; change = true; }
      }
      for (k = p.y1; k <= p.y2; k++) {
        if (p.x1 > 0 && plein(k, p.x1 - 1) && !change) { p.x1--; change = true; }
        if (p.x2 < d[0].length - 1 && plein(k, p.x2 + 1) && !change) { p.x2++; change = true; }
      }
    }
    return p;
  }

  /* ---------------- configuration Chart.js ---------------- */
  function configurer(g, M) {
    var r0 = g.entetes ? 1 : 0, c0 = g.etiquettes ? 1 : 0;
    var lignes = M.slice(r0), nbCols = (M[0] || []).length, k, c;
    if (!lignes.length || nbCols - c0 < 1) { return null; }

    var etiquettes = lignes.map(function (r, i) { return c0 ? String(r[0]) : String(i + 1); });
    var series = [];
    for (c = c0; c < nbCols; c++) {
      k = series.length;
      series.push({
        nom: g.entetes && M[0][c] !== '' ? M[0][c] : 'Série ' + (k + 1),
        valeurs: lignes.map(function (r) { return U.enNombre(r[c]); }),
        couleur: pal()[k % pal().length]
      });
    }
    if (!series.some(function (s) { return s.valeurs.some(function (v) { return v !== null; }); })) { return null; }

    var titre = { display: !!g.titre, text: g.titre || '', font: { size: 15 } };
    var legende = { display: series.length > 1 || g.type === 'secteurs', position: 'bottom' };
    var cfg;

    if (g.type === 'secteurs') {
      var s0 = series[0];
      cfg = { type: 'pie', data: { labels: etiquettes, datasets: [{
        label: s0.nom, data: s0.valeurs,
        backgroundColor: etiquettes.map(function (_, i) { return pal()[i % pal().length]; }),
        borderColor: '#fff', borderWidth: 2 }] },
        options: { plugins: { title: titre, legend: legende } } };
    } else if (g.type === 'boite') {
      cfg = configurerBoite(series, titre);
    } else if (g.type === 'nuage' || g.type === 'nuagedroite') {
      cfg = { type: 'scatter', data: { datasets: series.map(function (s) {
        return { label: s.nom, backgroundColor: s.couleur, borderColor: s.couleur, pointRadius: 4,
          data: lignes.map(function (r, i) {
            return { x: c0 ? U.enNombre(r[0]) : i + 1, y: s.valeurs[i] };
          }).filter(function (p) { return p.x !== null && p.y !== null; }) };
      }) }, options: { plugins: { title: titre, legend: legende },
        scales: { x: { title: { display: g.entetes && c0 && M[0][0] !== '', text: M[0][0] } } } } };
    } else {
      cfg = { type: g.type === 'lignes' ? 'line' : 'bar',
        data: { labels: etiquettes, datasets: series.map(function (s) {
          return { label: s.nom, data: s.valeurs, backgroundColor: s.couleur, borderColor: s.couleur,
                   tension: 0.15, pointRadius: g.type === 'lignes' ? 3 : 0 };
        }) },
        options: { indexAxis: g.type === 'barresH' ? 'y' : 'x', plugins: { title: titre, legend: legende },
                   scales: { y: { beginAtZero: g.type !== 'lignes' } } } };
    }
    if (!cfg) { return null; }
    if (g.type === 'nuagedroite') { ajouterDroites(cfg); }
    cfg.options.maintainAspectRatio = false;
    return cfg;
  }

  /* ---------------- statistiques : droite d'ajustement et boîte à moustaches (onglet « Stats ») ---------------- */
  function virg(n) { return String(Math.round(n * 1000) / 1000).replace('.', ','); }

  function ajouterDroites(cfg) {         // droite des moindres carrés + point moyen pour chaque série du nuage
    var ajout = [];
    cfg.data.datasets.forEach(function (d) {
      var pts = d.data, n = pts.length, mx = 0, my = 0, sxx = 0, sxy = 0, syy = 0, a, b, r, xs, x0, x1;
      if (n < 2) { return; }
      pts.forEach(function (p) { mx += p.x; my += p.y; });
      mx /= n; my /= n;
      pts.forEach(function (p) { sxx += (p.x - mx) * (p.x - mx); sxy += (p.x - mx) * (p.y - my); syy += (p.y - my) * (p.y - my); });
      if (sxx === 0) { return; }
      a = sxy / sxx; b = my - a * mx; r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
      xs = pts.map(function (p) { return p.x; }); x0 = Math.min.apply(null, xs); x1 = Math.max.apply(null, xs);
      ajout.push({ label: 'Droite : y = ' + virg(a) + ' x ' + (b < 0 ? '- ' : '+ ') + virg(Math.abs(b)) + '  (r = ' + virg(r) + ')',
        data: [{ x: x0, y: a * x0 + b }, { x: x1, y: a * x1 + b }], showLine: true, pointRadius: 0, borderWidth: 2,
        borderColor: d.borderColor, backgroundColor: d.borderColor, fill: false });
      ajout.push({ label: 'Point moyen G(' + virg(mx) + ' ; ' + virg(my) + ')', data: [{ x: mx, y: my }], pointStyle: 'rectRot', pointRadius: 7,
        backgroundColor: '#ffffff', borderColor: d.borderColor, borderWidth: 2 });
    });
    cfg.data.datasets = cfg.data.datasets.concat(ajout);
    cfg.options.plugins.legend.display = true;
  }

  function quartileProgramme(tri, p) {   // plus petite valeur dont au moins p % des valeurs sont inférieures ou égales
    return tri[Math.max(0, Math.ceil(tri.length * p - 1e-9) - 1)];
  }
  function configurerBoite(series, titre) {
    var etats = [];
    series.forEach(function (s) {
      var v = s.valeurs.filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; }), n = v.length, med;
      if (!n) { return; }
      med = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
      etats.push({ nom: s.nom, couleur: s.couleur, min: v[0], q1: quartileProgramme(v, 0.25), med: med, q3: quartileProgramme(v, 0.75), max: v[n - 1] });
    });
    if (!etats.length) { return null; }
    var tout = etats.reduce(function (a, e) { return a.concat([e.min, e.max]); }, []),
        pas = (Math.max.apply(null, tout) - Math.min.apply(null, tout)) * 0.006 || 0.05;
    return { type: 'bar',
      data: { labels: etats.map(function (e) { return e.nom; }), datasets: [
        { label: 'Minimum – maximum', data: etats.map(function (e) { return [e.min, e.max]; }), backgroundColor: '#6c757d', barPercentage: 0.08, categoryPercentage: 0.9, grouped: false, order: 2 },
        { label: 'Q1 – Q3', data: etats.map(function (e) { return [e.q1, e.q3]; }), backgroundColor: etats.map(function (e) { return e.couleur + '99'; }),
          borderColor: etats.map(function (e) { return e.couleur; }), borderWidth: 2, barPercentage: 0.5, categoryPercentage: 0.9, grouped: false, order: 1 },
        { label: 'Médiane', data: etats.map(function (e) { return [e.med - pas, e.med + pas]; }), backgroundColor: '#111111', barPercentage: 0.5, categoryPercentage: 0.9, grouped: false, order: 0 }
      ] },
      options: { indexAxis: 'y', plugins: { title: titre, legend: { display: true, position: 'bottom' },
        tooltip: { callbacks: { label: function (c) { var e = etats[c.dataIndex]; return c.dataset.label === 'Médiane' ? 'Médiane = ' + virg(e.med) : c.dataset.label === 'Q1 – Q3' ? 'Q1 = ' + virg(e.q1) + ' ; Q3 = ' + virg(e.q3) : 'min = ' + virg(e.min) + ' ; max = ' + virg(e.max); } } } },
        scales: { x: { beginAtZero: false } } } };
  }

  T.graphiqueEnImage = function (g, largeur, hauteur) {
    try {
      var M = lireMatrice(T.feuilleParId(g.feuille), g.plage), cfg = M && configurer(g, M);
      if (!cfg) { return null; }
      var cv = document.createElement('canvas');
      cv.width = largeur; cv.height = hauteur;
      cfg.options.responsive = false; cfg.options.animation = false; cfg.options.devicePixelRatio = 1;
      var ch = new Chart(cv, cfg), url = cv.toDataURL('image/png');
      ch.destroy();
      return url;
    } catch (e) { return null; }
  };

