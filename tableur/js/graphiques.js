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

  /* ---------------- les plages suivent les insertions / suppressions ---------------- */
  T.ajusterGraphiques = function (f, evenement, position, nombre, inutile, avant) {
    var ligne = /row/.test(evenement), insertion = /insert/.test(evenement);
    position = parseInt(position, 10); nombre = parseInt(nombre, 10) || 1;
    if (isNaN(position)) { return; }
    var idx = insertion ? (avant ? position : position + 1) : position, change = false, retirer = {};

    T.graphiques.forEach(function (g) {
      if (g.feuille !== f.id) { return; }
      var p = analyserPlage(g.plage); if (!p) { return; }
      var a = ligne ? p.y1 : p.x1, b = ligne ? p.y2 : p.x2;
      if (insertion) {
        if (idx <= a) { a += nombre; b += nombre; }
        else if (idx <= b) { b += nombre; }
      } else {
        var avantRetires = function (v) { return Math.max(0, Math.min(nombre, v - position)); };
        if (a >= position && b <= position + nombre - 1) { retirer[g.id] = true; change = true; return; }
        var na = a - avantRetires(a), nb = b - avantRetires(b + 1);
        a = na; b = nb;
      }
      if (ligne) { p.y1 = a; p.y2 = b; } else { p.x1 = a; p.x2 = b; }
      var nouveau = nomPlage(p);
      if (nouveau !== g.plage) { g.plage = nouveau; change = true; }
    });
    if (Object.keys(retirer).length) {
      T.graphiques = T.graphiques.filter(function (g) { return !retirer[g.id]; });
    }
    if (change) { T.emit('graphiques'); }
  };

  /* ---------------- panneau latéral ---------------- */
  function detruireInstances() {
    instances.forEach(function (c) { try { c.destroy(); } catch (e) { /* ok */ } });
    instances = [];
  }

  function rendre() {
    var f = T.feuilleActive(), panneau = $('panneauGraphiques'), liste = $('listeGraphiques');
    if (!f) { return; }
    detruireInstances();
    liste.innerHTML = '';
    var mine = T.graphiques.filter(function (g) { return g.feuille === f.id; });
    var etaitCache = panneau.hidden;
    panneau.hidden = mine.length === 0;
    if (etaitCache !== panneau.hidden) { requestAnimationFrame(T.ajusterTaille); }

    mine.forEach(function (g) {
      var carte = document.createElement('article');
      carte.className = 'carte-graph';

      var entete = document.createElement('header');
      var h = document.createElement('h3');
      h.textContent = g.titre || 'Graphique ' + g.plage;
      entete.appendChild(h);
      [['Modifier', function () { ouvrirDialogue(g); }],
       ['PNG', function () { telechargerPng(g); }],
       ['Supprimer', function () { supprimer(g); }]].forEach(function (b) {
        var bt = document.createElement('button');
        bt.type = 'button'; bt.textContent = b[0]; bt.addEventListener('click', b[1]);
        entete.appendChild(bt);
      });
      carte.appendChild(entete);

      var M = lireMatrice(f, g.plage), cfg = M && configurer(g, M), boite = document.createElement('div');
      boite.className = 'zone-graph';
      if (cfg) {
        var cv = document.createElement('canvas');
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', 'Graphique : ' + (g.titre || g.plage));
        boite.appendChild(cv);
        carte.appendChild(boite);
        liste.appendChild(carte);
        cfg.options.animation = false;
        cfg.options.responsive = true;
        instances.push(new Chart(cv, cfg));
      } else {
        boite.className = 'zone-graph vide';
        boite.textContent = 'Aucune valeur numérique dans ' + g.plage;
        carte.appendChild(boite);
        liste.appendChild(carte);
      }
    });
  }

  function planifier() { clearTimeout(timer); timer = setTimeout(rendre, 200); }

  function telechargerPng(g) {
    var url = T.graphiqueEnImage(g, 1000, 560);
    if (!url) { T.dire('Graphique vide : rien à télécharger', 3000); return; }
    var a = document.createElement('a');
    a.href = url; a.download = 'graphique-' + (g.titre || g.plage).replace(/[^\w-]+/g, '_') + '.png';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function supprimer(g) {
    if (!window.confirm('Supprimer ce graphique ?')) { return; }
    T.graphiques = T.graphiques.filter(function (x) { return x.id !== g.id; });
    T.emit('graphiques'); T.emit('modif');
  }

  /* ---------------- boîte de dialogue ---------------- */
  function estTexte(v) { return v !== '' && v != null && U.enNombre(v) === null; }

  function detecter(M) {
    var ent = M.length > 1 && M[0].some(estTexte) && M[1].some(function (v) { return U.enNombre(v) !== null; });
    var corps = M.slice(ent ? 1 : 0);
    var etq = corps.length > 0 && corps.filter(function (r) { return estTexte(r[0]); }).length >= corps.length / 2;
    return { entetes: ent, etiquettes: etq };
  }

  function ouvrirDialogue(g) {
    var f = T.feuilleActive(), dlg = $('dlgGraph');
    enEdition = g || null;
    $('grErreur').hidden = true;
    $('titreDlgGraph').textContent = g ? 'Modifier le graphique' : 'Nouveau graphique';
    $('grValider').textContent = g ? 'Enregistrer' : 'Créer';
    if (g) {
      $('grType').value = g.type; $('grPlage').value = g.plage; $('grTitre').value = g.titre || '';
      $('grEntetes').checked = !!g.entetes; $('grEtiquettes').checked = !!g.etiquettes;
    } else {
      var s = T.selection(), plage = '';
      if (s) {
        var p = (s.x1 === s.x2 && s.y1 === s.y2) ? regionCourante(f, s.x1, s.y1) : s;
        plage = nomPlage(p);
        var M = lireMatrice(f, plage), d = M ? detecter(M) : { entetes: true, etiquettes: true };
        $('grEntetes').checked = d.entetes; $('grEtiquettes').checked = d.etiquettes;
      } else { $('grEntetes').checked = true; $('grEtiquettes').checked = true; }
      $('grType').value = 'barres'; $('grPlage').value = plage; $('grTitre').value = '';
    }
    T.ouvrirDialogue(dlg);
    $('grPlage').focus();
  }

  function valider(e) {
    e.preventDefault();
    var f = T.feuilleActive(), plage = $('grPlage').value.trim().toUpperCase(), p = analyserPlage(plage), err = $('grErreur');
    err.hidden = true;
    if (!p) { err.textContent = 'Plage invalide : écrivez par exemple A1:C6.'; err.hidden = false; return; }
    var g = { id: enEdition ? enEdition.id : U.nouvelId(), feuille: f.id, type: $('grType').value,
              plage: nomPlage(p), titre: $('grTitre').value.trim().slice(0, 80),
              entetes: $('grEntetes').checked, etiquettes: $('grEtiquettes').checked };
    var M = lireMatrice(f, g.plage);
    if (!configurer(g, M)) {
      err.textContent = 'Aucune valeur numérique à tracer dans cette plage (vérifiez les cases « première ligne / première colonne »).';
      err.hidden = false; return;
    }
    if (enEdition) {
      T.graphiques = T.graphiques.map(function (x) { return x.id === g.id ? g : x; });
    } else { T.graphiques.push(g); }
    $('dlgGraph').close();
    T.emit('graphiques'); T.emit('modif');
  }

  $('formGraph').addEventListener('submit', valider);
  $('grAnnuler').addEventListener('click', function () { $('dlgGraph').close(); });
  $('btnGraphique').addEventListener('click', function () { ouvrirDialogue(null); });

  T.on('modif', planifier);
  T.on('graphiques', planifier);
  T.on('actif', planifier);
  T.on('pret', rendre);
})();