/* Onglet « Stats » du tableur Mermoz Lab : statistiques et probabilités du programme de Bac pro.
 * S'appuie sur le noyau (js/tableur.js), le ruban (js/ruban.js) et les menus de js/formules.js (T.ui) SANS les modifier.
 * Les formules écrites dans les cellules n'utilisent que des fonctions standard (compatibles .xlsx / LibreOffice).
 *
 * Convention de quartiles : celle du programme (et des calculatrices NumWorks / Casio / TI) :
 *   Q1 = plus petite valeur de la série telle qu'au moins 25 % des valeurs lui soient inférieures ou égales
 *   → PETITE.VALEUR(plage ; ARRONDI.SUP(n/4)). La fonction QUARTILE d'Excel interpole et donne parfois un autre résultat.
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T || !T.ui || !document.getElementById('rbP-stats')) { return; }
  var U = T.util, UI = T.ui;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { return UI.creerEl(tag, cls, txt); }
  function dire(m) { T.dire(m, 4500); }

  /* =====================================================================
   * 1. Noms français des fonctions (le moteur ne connaît que les noms anglais)
   * ===================================================================== */
  var ALIAS = {
    'CENTILE': 'PERCENTILE', 'PENTE': 'SLOPE', 'PREVISION': 'FORECAST', 'PERMUTATION': 'PERMUT', 'ECARTYPEP': 'STDEVP',
    'RANG': 'RANK', 'FREQUENCE': 'FREQUENCY', 'SOMMEPROD': 'SUMPRODUCT',
    'ARRONDI.SUP': 'ROUNDUP', 'ARRONDI.INF': 'ROUNDDOWN',
    'MOYENNE.SI': 'AVERAGEIF', 'NB.SI': 'COUNTIF', 'NB.SI.ENS': 'COUNTIFS', 'NB.VIDE': 'COUNTBLANK',
    'SOMME.SI': 'SUMIF', 'SOMME.SI.ENS': 'SUMIFS', 'PETITE.VALEUR': 'SMALL', 'GRANDE.VALEUR': 'LARGE',
    'COEFFICIENT.CORRELATION': 'CORREL', 'COEFFICIENT.DETERMINATION': 'RSQ', 'ORDONNEE.ORIGINE': 'INTERCEPT',
    'ALEA.ENTRE.BORNES': 'RANDBETWEEN', 'CENTREE.REDUITE': 'STANDARDIZE', 'COVARIANCE.PEARSON': 'COVAR',
    'LOI.BINOMIALE': 'BINOMDIST', 'LOI.NORMALE': 'NORMDIST', 'LOI.NORMALE.STANDARD': 'NORMSDIST', 'LOI.NORMALE.INVERSE': 'NORMINV',
    'ECARTYPE.STANDARD': 'STDEV', 'ECARTYPE.PEARSON': 'STDEVP', 'VAR.P.N': 'VARP', 'MODE.SIMPLE': 'MODE',
    'QUARTILE.INCLURE': 'QUARTILE', 'CENTILE.INCLURE': 'PERCENTILE',
    'STDEV.S': 'STDEV', 'STDEV.P': 'STDEVP', 'VAR.S': 'VAR', 'VAR.P': 'VARP', 'MODE.SNGL': 'MODE', 'QUARTILE.INC': 'QUARTILE',
    'PERCENTILE.INC': 'PERCENTILE', 'NORM.DIST': 'NORMDIST', 'NORM.S.DIST': 'NORMSDIST', 'NORM.INV': 'NORMINV',
    'BINOM.DIST': 'BINOMDIST', 'COVARIANCE.P': 'COVAR', 'RANK.EQ': 'RANK'
  };
  var NOMS_ALIAS = Object.keys(ALIAS).sort(function (a, b) { return b.length - a.length; });

  function noeud(parent, nom) {            // fonction « conteneur » : NB reste appelable et reçoit .SI, .VIDE…
    var courant = parent[nom];
    if (typeof courant === 'function' && courant.alias) { return courant; }
    var base = typeof courant === 'function' ? courant : null;
    var w = function () { return base ? base.apply(this, arguments) : new Error('#NAME?'); };
    w.alias = true;
    try { parent[nom] = w; } catch (e) { /* ok */ }
    return w;
  }
  NOMS_ALIAS.slice().sort(function (a, b) { return a.length - b.length; }).forEach(function (alias) {
    var canon = ALIAS[alias], parties = alias.split('.'), n, i, cible;
    if (typeof window[canon] !== 'function') { return; }
    cible = function () { return window[canon].apply(this, arguments); };
    if (parties.length === 1) { if (typeof window[alias] !== 'function') { window[alias] = cible; } return; }
    n = noeud(window, parties[0]);
    for (i = 1; i < parties.length - 1; i++) { n = noeud(n, parties[i]); }
    cible.alias = true;
    n[parties[parties.length - 1]] = cible;
  });
  if (typeof window.VRAI === 'undefined') { window.VRAI = true; }
  if (typeof window.FAUX === 'undefined') { window.FAUX = false; }
  var versExcelOrigine = U.versExcel;      // à l'export .xlsx, les noms français redeviennent des noms Excel classiques
  U.versExcel = function (formule) {
    formule = versExcelOrigine(formule);
    NOMS_ALIAS.forEach(function (a) {
      formule = formule.replace(new RegExp('\\b' + a.replace(/\./g, '\\.') + '(?=\\s*\\()', 'gi'), ALIAS[a]);
    });
    return formule.split('"').map(function (m, i) { return i % 2 ? m : m.replace(/\bVRAI\b(?!\s*\()/gi, 'TRUE').replace(/\bFAUX\b(?!\s*\()/gi, 'FALSE'); }).join('"');
  };

  /* =====================================================================
   * 2. Outils : adresses, lecture et écriture de cellules
   * ===================================================================== */
  function lettres(x) { var s = '', r; x = x + 1; while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; }
  function indexCol(l) { var n = 0, i; l = l.toUpperCase(); for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); } return n - 1; }
  function adr(x, y) { return lettres(x) + (y + 1); }
  function adrAbs(x, y) { return '$' + lettres(x) + '$' + (y + 1); }
  function adrPlage(p, abs) {
    var a = abs ? adrAbs : adr;
    return (p.x1 === p.x2 && p.y1 === p.y2) ? a(p.x1, p.y1) : a(p.x1, p.y1) + ':' + a(p.x2, p.y2);
  }
  function lirePlage(txt) {
    var m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,5})(?::\$?([A-Za-z]{1,3})\$?(\d{1,5}))?\s*$/.exec(txt || '');
    if (!m) { return null; }
    var x1 = indexCol(m[1]), y1 = +m[2] - 1, x2 = m[3] ? indexCol(m[3]) : x1, y2 = m[4] ? +m[4] - 1 : y1;
    return { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
  }
  function brut(f, x, y) { var d = f.inst.options.data; return d[y] && d[y][x] != null ? d[y][x] : ''; }
  function affiche(f, x, y) { var td = f.inst.records[y] && f.inst.records[y][x]; return td ? td.textContent : ''; }
  function valeurs(f, p) {                 // valeurs affichées d'une plage, en lignes
    var res = [], x, y, l;
    for (y = p.y1; y <= p.y2; y++) { l = []; for (x = p.x1; x <= p.x2; x++) { l.push(affiche(f, x, y)); } res.push(l); }
    return res;
  }
  function nombres(f, p) {
    var res = [];
    valeurs(f, p).forEach(function (l) { l.forEach(function (v) { var n = U.enNombre(v); if (n !== null) { res.push(n); } }); });
    return res;
  }
  function dansFeuille(f, p) { return p && p.x2 < f.inst.headers.length && p.y2 < Math.max(f.inst.rows.length, T.MAX_LIGNES); }

  function regionCourante(f, x, y) {       // bloc de cellules non vides autour d'une cellule
    var d = f.inst.options.data, p = { x1: x, y1: y, x2: x, y2: y }, change = true, k;
    function plein(yy, xx) { return d[yy] && d[yy][xx] !== '' && d[yy][xx] != null; }
    while (change) {
      change = false;
      for (k = p.x1; k <= p.x2 && !change; k++) {
        if (p.y1 > 0 && plein(p.y1 - 1, k)) { p.y1--; change = true; } else if (p.y2 < d.length - 1 && plein(p.y2 + 1, k)) { p.y2++; change = true; }
      }
      for (k = p.y1; k <= p.y2 && !change; k++) {
        if (p.x1 > 0 && plein(k, p.x1 - 1)) { p.x1--; change = true; } else if (p.x2 < d[0].length - 1 && plein(k, p.x2 + 1)) { p.x2++; change = true; }
      }
    }
    return p;
  }
  function plageActuelle() {               // sélection, ou bloc autour de la cellule sélectionnée
    var f = T.feuilleActive(), s = T.selection();
    if (!f || !s) { return null; }
    return (s.x1 === s.x2 && s.y1 === s.y2) ? regionCourante(f, s.x1, s.y1) : s;
  }
  function destinationPar(p) {             // cellule libre à droite d'une plage (une colonne d'écart)
    return p.x2 + 2 < 26 ? { x: p.x2 + 2, y: p.y1 } : { x: 0, y: p.y2 + 2 };
  }

  // écrit une liste de cellules {x, y, v} en une seule opération annulable ; demande confirmation avant d'écraser
  function ecrire(f, cellules, sansConfirmer) {
    var inst = f.inst, ymax = 0, xmax = 0, occupees = 0, manque;
    cellules.forEach(function (c) { if (c.y > ymax) { ymax = c.y; } if (c.x > xmax) { xmax = c.x; } });
    if (xmax >= inst.headers.length) { dire('Pas assez de colonnes pour écrire le résultat : choisissez une cellule plus à gauche.'); return false; }
    if (ymax >= T.MAX_LIGNES) { dire('Pas assez de lignes pour écrire le résultat.'); return false; }
    cellules.forEach(function (c) { if (c.y < inst.rows.length && brut(f, c.x, c.y) !== '') { occupees++; } });
    if (occupees && !sansConfirmer && !window.confirm(occupees + ' cellule(s) non vide(s) vont être remplacées. Continuer ?')) { return false; }
    manque = ymax + 1 - inst.rows.length;
    if (manque > 0) { inst.insertRow(manque, inst.rows.length - 1, false); }
    inst.setValue(cellules.map(function (c) { return { x: c.x, y: c.y, value: c.v }; }), true);
    return true;
  }
  function selectionner(f, x, y, x2, y2) { try { f.inst.updateSelectionFromCoords(x, y, x2 == null ? x : x2, y2 == null ? y : y2); } catch (e) { /* ok */ } }
  function arrondi(expr, n) { return (n === '' || n == null || isNaN(+n)) ? expr : 'ROUND(' + expr + ',' + (+n) + ')'; }
  function nombreOuNull(txt) { var n = U.enNombre(String(txt).trim()); return n; }

  /* =====================================================================
   * 3. Boîtes de dialogue (même habillage que l'onglet « Formule »)
   * ===================================================================== */
  function formulaire(titre, champs, intro, ok, libelleOk) {
    var d = UI.boite(titre), form = el('form', 'st-form'), err = el('p', 'fm-err'), lecteurs = {}, pied = el('div', 'fm-boutons'), bAnn, bOk;
    if (intro) { form.appendChild(el('p', 'fm-note', intro)); }
    champs.forEach(function (c) {
      var ligne = el('label', 'st-champ' + (c.type === 'check' ? ' st-case' : '')), inp;
      if (c.type === 'select') {
        inp = el('select'); c.options.forEach(function (o) { inp.appendChild(new Option(o[1], o[0])); }); inp.value = c.valeur;
      } else {
        inp = el('input'); inp.type = c.type === 'check' ? 'checkbox' : 'text'; inp.autocomplete = 'off'; inp.spellcheck = false;
        if (c.type === 'check') { inp.checked = !!c.valeur; } else { inp.value = c.valeur == null ? '' : c.valeur; }
      }
      inp.id = 'st_' + c.id;
      if (c.type === 'check') { ligne.appendChild(inp); ligne.appendChild(el('span', '', c.label)); }
      else { ligne.appendChild(el('span', '', c.label)); ligne.appendChild(inp); }
      if (c.aide) { ligne.title = c.aide; }
      form.appendChild(ligne);
      lecteurs[c.id] = function () { return c.type === 'check' ? inp.checked : inp.value; };
    });
    err.hidden = true; err.setAttribute('role', 'alert');
    bAnn = el('button', '', 'Annuler'); bAnn.type = 'button';
    bOk = el('button', 'fm-principal', libelleOk || 'Valider'); bOk.type = 'submit';
    pied.appendChild(bAnn); pied.appendChild(bOk);
    form.appendChild(err); form.appendChild(pied);
    d.appendChild(form);
    bAnn.addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = {}, msg;
      Object.keys(lecteurs).forEach(function (k) { v[k] = lecteurs[k](); });
      msg = ok(v);
      if (msg) { err.textContent = msg; err.hidden = false; } else { d.close(); }
    });
    T.ouvrirDialogue(d);
    var premier = form.querySelector('input,select'); if (premier) { premier.focus(); }
    return d;
  }
  function plageValide(f, txt) { var p = lirePlage(txt); return p && dansFeuille(f, p) ? p : null; }

  /* =====================================================================
   * 4. Résumé statistique d'une série (une variable)
   * ===================================================================== */
  var Q1 = 'SMALL({r},ROUNDUP(COUNT({r})/4,0))', Q3 = 'SMALL({r},ROUNDUP(3*COUNT({r})/4,0))';
  var INDICATEURS = [
    ['n', 'Effectif total', 'COUNT({r})', false], ['somme', 'Somme', 'SUM({r})', true], ['moy', 'Moyenne', 'AVERAGE({r})', true],
    ['med', 'Médiane', 'MEDIAN({r})', true], ['mode', 'Mode (valeur la plus fréquente)', 'IF(COUNTIF({r},MODE({r}))>1,MODE({r}),"aucun")', false],
    ['min', 'Minimum', 'MIN({r})', false], ['max', 'Maximum', 'MAX({r})', false], ['etendue', 'Étendue', 'MAX({r})-MIN({r})', true],
    ['q1', 'Premier quartile Q1', Q1, true], ['q3', 'Troisième quartile Q3', Q3, true], ['iq', 'Écart interquartile Q3 − Q1', Q3 + '-' + Q1, true],
    ['sigma', 'Écart-type σ (population)', 'STDEVP({r})', true], ['s', 'Écart-type s (échantillon)', 'STDEV({r})', true],
    ['var', 'Variance σ²', 'VARP({r})', true]
  ];
  function remplir(modele, r) { return modele.replace(/\{r\}/g, r); }

  function dialogueResume() {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f) { return; }
    var dest = p ? destinationPar(p) : { x: 0, y: 0 };
    var champs = [
      { id: 'plage', label: 'Plage des données', valeur: p ? adrPlage(p) : '' },
      { id: 'dest', label: 'Écrire les résultats à partir de la cellule', valeur: adr(dest.x, dest.y) },
      { id: 'arr', label: 'Arrondir à (décimales, vide = pas d\'arrondi)', valeur: '2' }
    ];
    INDICATEURS.forEach(function (i) { champs.push({ id: i[0], label: i[1], type: 'check', valeur: true }); });
    formulaire('Résumé statistique', champs, 'Écrit des formules : les résultats se mettent à jour quand les données changent. Quartiles : définition du programme.', function (v) {
      var pl = plageValide(f, v.plage), d = lirePlage(v.dest), r, cel = [], ligne;
      if (!pl) { return 'Plage des données invalide (exemple : A1:A20).'; }
      if (!d) { return 'Cellule de destination invalide (exemple : C1).'; }
      if (v.arr !== '' && (isNaN(+v.arr) || +v.arr < 0 || +v.arr > 10)) { return 'L\'arrondi doit être un nombre de décimales entre 0 et 10.'; }
      r = adrPlage(pl, true); ligne = d.y1;
      cel.push({ x: d.x1, y: ligne, v: 'Statistiques de ' + adrPlage(pl) }); ligne++;
      INDICATEURS.forEach(function (i) {
        if (!v[i[0]]) { return; }
        cel.push({ x: d.x1, y: ligne, v: i[1] });
        cel.push({ x: d.x1 + 1, y: ligne, v: '=' + (i[3] ? arrondi(remplir(i[2], r), v.arr) : remplir(i[2], r)) });
        ligne++;
      });
      if (cel.length < 2) { return 'Cochez au moins un indicateur.'; }
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, d.x1, d.y1, d.x1 + 1, ligne - 1);
    }, 'Calculer');
  }

  /* =====================================================================
   * 5. Tableau d'effectifs et regroupement en classes
   * ===================================================================== */
  function dialogueEffectifs() {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f) { return; }
    var dest = p ? destinationPar(p) : { x: 0, y: 0 };
    formulaire('Tableau d\'effectifs et de fréquences', [
      { id: 'plage', label: 'Plage des données (valeurs brutes)', valeur: p ? adrPlage(p) : '' },
      { id: 'dest', label: 'Écrire le tableau à partir de la cellule', valeur: adr(dest.x, dest.y) },
      { id: 'freq', label: 'Fréquences (en nombre décimal)', type: 'check', valeur: true },
      { id: 'pct', label: 'Fréquences en pourcentage', type: 'check', valeur: true },
      { id: 'ecc', label: 'Effectifs cumulés croissants', type: 'check', valeur: true },
      { id: 'fcc', label: 'Fréquences cumulées croissantes (%)', type: 'check', valeur: false },
      { id: 'arr', label: 'Décimales des fréquences', valeur: '3' }
    ], 'Une ligne par valeur différente de la série (valeurs numériques triées, ou catégories dans l\'ordre d\'apparition).', function (v) {
      var pl = plageValide(f, v.plage), d = lirePlage(v.dest), vals = [], vus = {}, nb = true, cel = [], col, y0, y1, y, i, r, tot, tc, cols = [], dec;
      if (!pl) { return 'Plage des données invalide (exemple : A1:A20).'; }
      if (!d) { return 'Cellule de destination invalide.'; }
      dec = v.arr === '' ? 3 : +v.arr;
      if (isNaN(dec) || dec < 0 || dec > 10) { return 'Nombre de décimales entre 0 et 10.'; }
      valeurs(f, pl).forEach(function (l) { l.forEach(function (c) {
        c = String(c).trim(); if (c === '' || vus[c]) { return; } vus[c] = true;
        var n = U.enNombre(c); if (n === null) { nb = false; } vals.push({ txt: c, n: n });
      }); });
      if (!vals.length) { return 'Aucune donnée dans cette plage.'; }
      if (vals.length > 200) { return 'Plus de 200 valeurs différentes : utilisez plutôt « Classes ».'; }
      if (nb) { vals.sort(function (a, b) { return a.n - b.n; }); }
      r = adrPlage(pl, true); y0 = d.y1 + 1; y1 = y0 + vals.length - 1; tot = y1 + 1;
      col = d.x1;
      cols.push({ t: 'Valeur' }, { t: 'Effectif' });
      if (v.freq) { cols.push({ t: 'Fréquence' }); }
      if (v.pct) { cols.push({ t: 'Fréquence (%)' }); }
      if (v.ecc) { cols.push({ t: 'Effectif cumulé croissant' }); }
      if (v.fcc) { cols.push({ t: 'Fréq. cumulée croissante (%)' }); }
      cols.forEach(function (c, k) { c.x = col + k; cel.push({ x: c.x, y: d.y1, v: c.t }); });
      function X(t) { for (var k = 0; k < cols.length; k++) { if (cols[k].t === t) { return cols[k].x; } } return -1; }
      var xe = X('Effectif'), xf = X('Fréquence'), xp = X('Fréquence (%)'), xc = X('Effectif cumulé croissant'), xfc = X('Fréq. cumulée croissante (%)');
      for (y = y0; y <= y1; y++) {
        i = y - y0;
        cel.push({ x: col, y: y, v: vals[i].n !== null ? String(vals[i].n) : vals[i].txt });
        cel.push({ x: xe, y: y, v: '=COUNTIF(' + r + ',' + adr(col, y) + ')' });
        if (xf >= 0) { cel.push({ x: xf, y: y, v: '=ROUND(' + adr(xe, y) + '/' + adrAbs(xe, tot) + ',' + dec + ')' }); }
        if (xp >= 0) { cel.push({ x: xp, y: y, v: '=ROUND(' + adr(xe, y) + '/' + adrAbs(xe, tot) + '*100,' + Math.max(0, dec - 2) + ')' }); }
        if (xc >= 0) { cel.push({ x: xc, y: y, v: '=SUM(' + adrAbs(xe, y0) + ':' + adr(xe, y) + ')' }); }
        if (xfc >= 0) { cel.push({ x: xfc, y: y, v: '=ROUND(' + adr(xc >= 0 ? xc : xe, y) + '/' + adrAbs(xe, tot) + '*100,' + Math.max(0, dec - 2) + ')' }); }
      }
      if (xfc >= 0 && xc < 0) { for (y = y0; y <= y1; y++) { cel.forEach(function (c) { if (c.x === xfc && c.y === y) { c.v = '=ROUND(SUM(' + adrAbs(xe, y0) + ':' + adr(xe, y) + ')/' + adrAbs(xe, tot) + '*100,' + Math.max(0, dec - 2) + ')'; } }); } }
      cel.push({ x: col, y: tot, v: 'Total' });
      cel.push({ x: xe, y: tot, v: '=SUM(' + adr(xe, y0) + ':' + adr(xe, y1) + ')' });
      if (xf >= 0) { cel.push({ x: xf, y: tot, v: '=SUM(' + adr(xf, y0) + ':' + adr(xf, y1) + ')' }); }
      if (xp >= 0) { cel.push({ x: xp, y: tot, v: '=SUM(' + adr(xp, y0) + ':' + adr(xp, y1) + ')' }); }
      if (nb) {
        cel.push({ x: col, y: tot + 1, v: 'Moyenne' });
        cel.push({ x: xe, y: tot + 1, v: '=SUMPRODUCT(' + adr(col, y0) + ':' + adr(col, y1) + ',' + adr(xe, y0) + ':' + adr(xe, y1) + ')/' + adr(xe, tot) });
      }
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, d.x1, d.y1, cols[cols.length - 1].x, tot);
    }, 'Créer le tableau');
  }

  function pasJoli(brute) {                // amplitude « ronde » : 1, 2, 5 × 10^k
    if (!(brute > 0)) { return 1; }
    var e = Math.pow(10, Math.floor(Math.log(brute) / Math.LN10)), m = brute / e;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e;
  }
  function dialogueClasses() {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f) { return; }
    var dest = p ? destinationPar(p) : { x: 0, y: 0 }, nums = p ? nombres(f, p) : [], a0 = '', amp0 = '';
    if (nums.length) {
      var mn = Math.min.apply(null, nums), mx = Math.max.apply(null, nums);
      amp0 = pasJoli((mx - mn) / 5); a0 = Math.floor(mn / amp0) * amp0;
      a0 = String(Math.round(a0 * 1e9) / 1e9); amp0 = String(Math.round(amp0 * 1e9) / 1e9);
    }
    formulaire('Regroupement en classes', [
      { id: 'plage', label: 'Plage des données (valeurs brutes)', valeur: p ? adrPlage(p) : '' },
      { id: 'a', label: 'Borne inférieure de la première classe', valeur: a0 },
      { id: 'amp', label: 'Amplitude des classes', valeur: amp0 },
      { id: 'dest', label: 'Écrire le tableau à partir de la cellule', valeur: adr(dest.x, dest.y) },
      { id: 'graph', label: 'Créer aussi l\'histogramme (diagramme en barres des effectifs)', type: 'check', valeur: true }
    ], 'Classes de la forme [a ; b[ : la borne de gauche est comprise, celle de droite est exclue. Le nombre de classes est calculé pour couvrir toutes les données.', function (v) {
      var pl = plageValide(f, v.plage), d = lirePlage(v.dest), a = nombreOuNull(v.a), amp = nombreOuNull(v.amp), ns, mx, k, i, y0, tot, r, cel = [], ligne;
      if (!pl) { return 'Plage des données invalide.'; }
      if (!d) { return 'Cellule de destination invalide.'; }
      if (a === null || amp === null || amp <= 0) { return 'Indiquez une borne inférieure et une amplitude (> 0).'; }
      ns = nombres(f, pl);
      if (!ns.length) { return 'Aucune valeur numérique dans la plage.'; }
      if (Math.min.apply(null, ns) < a) { return 'Certaines données sont inférieures à la borne inférieure.'; }
      mx = Math.max.apply(null, ns); k = Math.floor((mx - a) / amp + 1e-9) + 1;
      if (k > 60) { return 'Cela ferait ' + k + ' classes : augmentez l\'amplitude.'; }
      r = adrPlage(pl, true); y0 = d.y1 + 1; tot = y0 + k;
      ['De (inclus)', 'À (exclu)', 'Centre', 'Effectif', 'Fréquence (%)', 'Effectif cumulé croissant'].forEach(function (t, j) { cel.push({ x: d.x1 + j, y: d.y1, v: t }); });
      for (i = 0; i < k; i++) {
        ligne = y0 + i;
        cel.push({ x: d.x1, y: ligne, v: String(Math.round((a + i * amp) * 1e9) / 1e9) });
        cel.push({ x: d.x1 + 1, y: ligne, v: '=' + adr(d.x1, ligne) + '+' + String(amp) });
        cel.push({ x: d.x1 + 2, y: ligne, v: '=(' + adr(d.x1, ligne) + '+' + adr(d.x1 + 1, ligne) + ')/2' });
        cel.push({ x: d.x1 + 3, y: ligne, v: '=COUNTIFS(' + r + ',">="&' + adr(d.x1, ligne) + ',' + r + ',"<"&' + adr(d.x1 + 1, ligne) + ')' });
        cel.push({ x: d.x1 + 4, y: ligne, v: '=ROUND(' + adr(d.x1 + 3, ligne) + '/' + adrAbs(d.x1 + 3, tot) + '*100,1)' });
        cel.push({ x: d.x1 + 5, y: ligne, v: '=SUM(' + adrAbs(d.x1 + 3, y0) + ':' + adr(d.x1 + 3, ligne) + ')' });
      }
      cel.push({ x: d.x1, y: tot, v: 'Total' });
      cel.push({ x: d.x1 + 3, y: tot, v: '=SUM(' + adr(d.x1 + 3, y0) + ':' + adr(d.x1 + 3, tot - 1) + ')' });
      cel.push({ x: d.x1 + 4, y: tot, v: '=SUM(' + adr(d.x1 + 4, y0) + ':' + adr(d.x1 + 4, tot - 1) + ')' });
      cel.push({ x: d.x1, y: tot + 1, v: 'Moyenne (centres des classes)' });
      cel.push({ x: d.x1 + 3, y: tot + 1, v: '=SUMPRODUCT(' + adr(d.x1 + 2, y0) + ':' + adr(d.x1 + 2, tot - 1) + ',' + adr(d.x1 + 3, y0) + ':' + adr(d.x1 + 3, tot - 1) + ')/' + adr(d.x1 + 3, tot) });
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, d.x1, d.y1, d.x1 + 5, tot + 1);
      if (v.graph) {
        // barres : étiquettes = centres des classes (colonne C), valeurs = effectifs (colonne D)
        creerGraphiqueSur(f, { x1: d.x1 + 2, y1: d.y1, x2: d.x1 + 3, y2: tot - 1 }, 'barres', true, true, 'Histogramme des effectifs');
      }
    }, 'Créer le tableau');
  }

  /* =====================================================================
   * 6. Régression linéaire (deux variables)
   * ===================================================================== */
  function dialogueRegression() {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f) { return; }
    var px = '', py = '', dest = { x: 0, y: 0 };
    if (p && p.x2 - p.x1 === 1) {
      var h = U.enNombre(affiche(f, p.x1, p.y1)) === null && affiche(f, p.x1, p.y1) !== '';   // première ligne = en-têtes ?
      var y1 = h ? p.y1 + 1 : p.y1;
      px = adrPlage({ x1: p.x1, y1: y1, x2: p.x1, y2: p.y2 }); py = adrPlage({ x1: p.x2, y1: y1, x2: p.x2, y2: p.y2 });
      dest = destinationPar(p);
    } else if (p) { dest = destinationPar(p); }
    formulaire('Régression linéaire (ajustement affine)', [
      { id: 'x', label: 'Valeurs de x (variable explicative)', valeur: px },
      { id: 'y', label: 'Valeurs de y', valeur: py },
      { id: 'dest', label: 'Écrire les résultats à partir de la cellule', valeur: adr(dest.x, dest.y) },
      { id: 'arr', label: 'Arrondir à (décimales)', valeur: '3' },
      { id: 'est', label: 'Estimer y pour x = (facultatif)', valeur: '' },
      { id: 'graph', label: 'Créer le nuage de points avec la droite d\'ajustement', type: 'check', valeur: true }
    ], 'Sélectionnez avant deux colonnes voisines (x puis y) : les champs sont remplis automatiquement.', function (v) {
      var X = plageValide(f, v.x), Y = plageValide(f, v.y), d = lirePlage(v.dest), cel = [], l, rx, ry, a, b, est;
      if (!X || !Y) { return 'Plages de x et de y invalides (exemple : A2:A9 et B2:B9).'; }
      if (!d) { return 'Cellule de destination invalide.'; }
      if (X.x1 !== X.x2 || Y.x1 !== Y.x2 || (X.y2 - X.y1) !== (Y.y2 - Y.y1)) { return 'x et y doivent être deux colonnes de même longueur.'; }
      if (nombres(f, X).length < 2) { return 'Il faut au moins deux valeurs numériques.'; }
      if (v.arr !== '' && (isNaN(+v.arr) || +v.arr < 0 || +v.arr > 10)) { return 'Arrondi : entre 0 et 10 décimales.'; }
      est = v.est === '' ? null : nombreOuNull(v.est);
      if (v.est !== '' && est === null) { return 'La valeur de x à estimer doit être un nombre.'; }
      rx = adrPlage(X, true); ry = adrPlage(Y, true); l = d.y1;
      var xc = d.x1, xv = d.x1 + 1;
      function ligne(titre, formule) { cel.push({ x: xc, y: l, v: titre }); cel.push({ x: xv, y: l, v: formule }); l++; }
      cel.push({ x: xc, y: l, v: 'Régression de y en x' }); l++;
      ligne('Coefficient de corrélation r', '=' + arrondi('CORREL(' + rx + ',' + ry + ')', v.arr));
      ligne('Coefficient de détermination r²', '=' + arrondi('RSQ(' + ry + ',' + rx + ')', v.arr));
      var la = l; ligne('Coefficient directeur a', '=' + arrondi('SLOPE(' + ry + ',' + rx + ')', v.arr));
      var lb = l; ligne('Ordonnée à l\'origine b', '=' + arrondi('INTERCEPT(' + ry + ',' + rx + ')', v.arr));
      ligne('Équation de la droite', '="y = "&' + adr(xv, la) + '&" x + "&' + adr(xv, lb));
      ligne('Point moyen : x moyen', '=' + arrondi('AVERAGE(' + rx + ')', v.arr));
      ligne('Point moyen : y moyen', '=' + arrondi('AVERAGE(' + ry + ')', v.arr));
      if (est !== null) {
        cel.push({ x: xc, y: l, v: 'x à estimer' }); cel.push({ x: xv, y: l, v: String(est) }); l++;
        ligne('y estimé', '=' + arrondi(adr(xv, la) + '*' + adr(xv, l - 1) + '+' + adr(xv, lb), v.arr));
      }
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, d.x1, d.y1, d.x1 + 1, l - 1);
      if (v.graph) {
        if (X.x2 + 1 === Y.x1 && X.y1 === Y.y1) {
          creerGraphiqueSur(f, { x1: X.x1, y1: X.y1, x2: Y.x2, y2: Y.y2 }, 'nuagedroite', false, true, 'Nuage de points et droite d\'ajustement');
        } else { dire('Résultats écrits. Le nuage n\'a pas été créé : x et y doivent être deux colonnes voisines.'); }
      }
    }, 'Calculer');
  }

  /* ---- ajustement non affine : changement de variable puis régression affine (Terminale) ---- */
  var MODELES = {       // X, Y : changement de variable ; yx : y en fonction de a, b et x
    carre: ['y = a·x² + b', '{x}^2', '{y}', '{a}*{x}^2+{b}'],
    inverse: ['y = a/x + b', '1/{x}', '{y}', '{a}/{x}+{b}'],
    racine: ['y = a·√x + b', 'SQRT({x})', '{y}', '{a}*SQRT({x})+{b}'],
    expo: ['y = e^b × e^(a·x) (exponentiel)', '{x}', 'LN({y})', 'EXP({a}*{x}+{b})'],
    puiss: ['y = e^b × x^a (puissance)', 'LN({x})', 'LN({y})', 'EXP({b})*{x}^{a}']
  };
  function dialogueAjustement() {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f) { return; }
    var px = '', py = '', dest = p ? destinationPar(p) : { x: 0, y: 0 };
    if (p && p.x2 - p.x1 === 1) {
      var y1 = U.enNombre(affiche(f, p.x1, p.y1)) === null ? p.y1 + 1 : p.y1;
      px = adrPlage({ x1: p.x1, y1: y1, x2: p.x1, y2: p.y2 }); py = adrPlage({ x1: p.x2, y1: y1, x2: p.x2, y2: p.y2 });
    }
    formulaire('Ajustement non affine', [
      { id: 'x', label: 'Valeurs de x', valeur: px }, { id: 'y', label: 'Valeurs de y', valeur: py },
      { id: 'm', label: 'Modèle', type: 'select', valeur: 'carre', options: Object.keys(MODELES).map(function (k) { return [k, MODELES[k][0]]; }) },
      { id: 'dest', label: 'Écrire à partir de la cellule', valeur: adr(dest.x, dest.y) }
    ], 'Écrit les variables transformées X et Y, les coefficients a et b, R² et les valeurs du modèle.', function (v) {
      var X = plageValide(f, v.x), Y = plageValide(f, v.y), d = lirePlage(v.dest), m = MODELES[v.m], cel = [], n, i, l, x, y, rX, rY, ca, cb, vx, vy;
      if (!X || !Y || X.x1 !== X.x2 || Y.x1 !== Y.x2 || X.y2 - X.y1 !== Y.y2 - Y.y1) { return 'x et y doivent être deux colonnes de même longueur.'; }
      if (!d) { return 'Cellule de destination invalide.'; }
      n = X.y2 - X.y1 + 1; vx = nombres(f, X); vy = nombres(f, Y);
      if (n < 3 || vx.length !== n || vy.length !== n) { return 'Il faut au moins trois couples de nombres, sans cellule vide.'; }
      if (v.m === 'inverse' && vx.indexOf(0) >= 0) { return 'x ne doit pas être nul pour ce modèle.'; }
      if ((v.m === 'racine' && Math.min.apply(null, vx) < 0) || (v.m === 'puiss' && Math.min.apply(null, vx) <= 0)) { return 'Valeurs de x incompatibles avec ce modèle.'; }
      if ((v.m === 'expo' || v.m === 'puiss') && Math.min.apply(null, vy) <= 0) { return 'y doit être strictement positif pour ce modèle.'; }
      x = d.x1; y = d.y1; ca = adrAbs(x + 1, y + n + 2); cb = adrAbs(x + 1, y + n + 3);
      function r(t, cx, cy) { return t.replace(/\{x\}/g, cx).replace(/\{y\}/g, cy).replace(/\{a\}/g, ca).replace(/\{b\}/g, cb); }
      ['X', 'Y', 'y du modèle'].forEach(function (t, j) { cel.push({ x: x + j, y: y, v: t }); });
      for (i = 0; i < n; i++) {
        l = y + 1 + i;
        cel.push({ x: x, y: l, v: '=' + r(m[1], adr(X.x1, X.y1 + i), '') });
        cel.push({ x: x + 1, y: l, v: '=' + r(m[2], '', adr(Y.x1, Y.y1 + i)) });
        cel.push({ x: x + 2, y: l, v: '=ROUND(' + r(m[3], adr(X.x1, X.y1 + i), '') + ',3)' });
      }
      rX = adr(x, y + 1) + ':' + adr(x, y + n); rY = adr(x + 1, y + 1) + ':' + adr(x + 1, y + n);
      [['Modèle', m[0]], ['a', '=SLOPE(' + rY + ',' + rX + ')'], ['b', '=INTERCEPT(' + rY + ',' + rX + ')'], ['R²', '=ROUND(RSQ(' + rY + ',' + rX + '),4)']].forEach(function (c, k) {
        cel.push({ x: x, y: y + n + 1 + k, v: c[0] }, { x: x + 1, y: y + n + 1 + k, v: c[1] });
      });
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, x, y, x + 2, y + n + 4);
    }, 'Ajuster');
  }

  /* ---- tableau croisé 2 × 2 et probabilités conditionnelles ---- */
  function dialogueCroise() {
    var f = T.feuilleActive(), s = T.selection();
    if (!f) { return; }
    var d0 = s ? { x: s.x1, y: s.y1 } : { x: 0, y: 0 };
    formulaire('Tableau croisé et probabilités conditionnelles', [
      { id: 'ab', label: 'Effectif de A et B', valeur: '' }, { id: 'anb', label: 'Effectif de A et non B', valeur: '' },
      { id: 'nab', label: 'Effectif de non A et B', valeur: '' }, { id: 'nanb', label: 'Effectif de non A et non B', valeur: '' },
      { id: 'dest', label: 'Écrire à partir de la cellule', valeur: adr(d0.x, d0.y) }
    ], 'Les effectifs restent modifiables dans la feuille : tout est recalculé.', function (v) {
      var d = lirePlage(v.dest), n = [v.ab, v.anb, v.nab, v.nanb].map(nombreOuNull), cel = [], x, y;
      if (!d) { return 'Cellule de destination invalide.'; }
      if (n.some(function (k) { return k === null || k < 0 || Math.floor(k) !== k; })) { return 'Les quatre effectifs sont des entiers positifs ou nuls.'; }
      if (n[0] + n[1] === 0 || n[2] + n[3] === 0 || n[0] + n[2] === 0) { return 'Les totaux de A, non A et B doivent être non nuls.'; }
      x = d.x1; y = d.y1;
      function c(i, j) { return adr(x + i, y + j); }
      function ligne(j, vals) { vals.forEach(function (val, i) { cel.push({ x: x + i, y: y + j, v: String(val) }); }); }
      ligne(0, ['', 'B', 'non B', 'Total']);
      ligne(1, ['A', n[0], n[1], '=' + c(1, 1) + '+' + c(2, 1)]);
      ligne(2, ['non A', n[2], n[3], '=' + c(1, 2) + '+' + c(2, 2)]);
      ligne(3, ['Total', '=' + c(1, 1) + '+' + c(1, 2), '=' + c(2, 1) + '+' + c(2, 2), '=' + c(3, 1) + '+' + c(3, 2)]);
      [['P(A)', c(3, 1) + '/' + c(3, 3)], ['P(B)', c(1, 3) + '/' + c(3, 3)], ['P(A ∩ B)', c(1, 1) + '/' + c(3, 3)],
       ['P(A ∪ B)', '(' + c(3, 1) + '+' + c(1, 3) + '-' + c(1, 1) + ')/' + c(3, 3)],
       ['P de B sachant A', c(1, 1) + '/' + c(3, 1)], ['P de B sachant non A', c(1, 2) + '/' + c(3, 2)], ['P de A sachant B', c(1, 1) + '/' + c(1, 3)]
      ].forEach(function (p, k) { ligne(4 + k, [p[0], '=ROUND(' + p[1] + ',4)']); });
      ligne(11, ['A et B indépendants ?', '=IF(' + c(1, 1) + '*' + c(3, 3) + '=' + c(3, 1) + '*' + c(1, 3) + ',"oui","non")']);
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, x, y, x + 3, y + 11);
    }, 'Créer le tableau');
  }

  /* =====================================================================
   * 7. Fluctuation, confiance et simulation
   * ===================================================================== */
  function dialogueIntervalle() {
    var f = T.feuilleActive(), s = T.selection();
    if (!f) { return; }
    var d = s ? { x: s.x1, y: s.y1 } : { x: 0, y: 0 };
    formulaire('Intervalle de fluctuation / de confiance', [
      { id: 'type', label: 'Type d\'intervalle', type: 'select', valeur: 'fluc', options: [
        ['fluc', 'Intervalle de fluctuation à 95 % : [p − 1/√n ; p + 1/√n]'],
        ['fluc2', 'Intervalle de fluctuation à 95 % : p ± 1,96·√(p(1−p)/n)'],
        ['conf', 'Intervalle de confiance à 95 % : [f − 1/√n ; f + 1/√n]'] ] },
      { id: 'p', label: 'Proportion p (ou fréquence observée f), entre 0 et 1', valeur: '0.5' },
      { id: 'n', label: 'Taille n de l\'échantillon', valeur: '100' },
      { id: 'dest', label: 'Écrire à partir de la cellule', valeur: adr(d.x, d.y) },
      { id: 'arr', label: 'Arrondir à (décimales)', valeur: '3' }
    ], 'p et n sont écrits dans la feuille : changez-les et l\'intervalle est recalculé.', function (v) {
      var p = nombreOuNull(v.p), n = nombreOuNull(v.n), dd = lirePlage(v.dest), cel = [], x = dd && dd.x1, y = dd && dd.y1, nom, lo, hi, cond;
      if (!dd) { return 'Cellule de destination invalide.'; }
      if (p === null || p < 0 || p > 1) { return 'p doit être un nombre entre 0 et 1 (exemple : 0.35).'; }
      if (n === null || n < 1 || Math.floor(n) !== n) { return 'n doit être un entier positif.'; }
      nom = v.type === 'conf' ? 'f' : 'p';
      var cp = adr(x + 1, y), cn = adr(x + 1, y + 1);
      if (v.type === 'fluc2') { lo = cp + '-1.96*SQRT(' + cp + '*(1-' + cp + ')/' + cn + ')'; hi = cp + '+1.96*SQRT(' + cp + '*(1-' + cp + ')/' + cn + ')'; }
      else { lo = cp + '-1/SQRT(' + cn + ')'; hi = cp + '+1/SQRT(' + cn + ')'; }
      cond = v.type === 'conf' ? 'IF(AND(' + cn + '>=30,' + cn + '*' + cp + '>=5,' + cn + '*(1-' + cp + ')>=5),"vérifiées","non vérifiées")'
                               : 'IF(AND(' + cn + '>=25,' + cp + '>=0.2,' + cp + '<=0.8),"vérifiées","non vérifiées")';
      cel.push({ x: x, y: y, v: nom === 'f' ? 'Fréquence observée f' : 'Proportion p' }, { x: x + 1, y: y, v: String(p) },
               { x: x, y: y + 1, v: 'Taille n' }, { x: x + 1, y: y + 1, v: String(n) },
               { x: x, y: y + 2, v: 'Borne inférieure' }, { x: x + 1, y: y + 2, v: '=' + arrondi(lo, v.arr) },
               { x: x, y: y + 3, v: 'Borne supérieure' }, { x: x + 1, y: y + 3, v: '=' + arrondi(hi, v.arr) },
               { x: x, y: y + 4, v: 'Conditions de validité' }, { x: x + 1, y: y + 4, v: '=' + cond });
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, x, y, x + 1, y + 4);
    }, 'Calculer');
  }

  function dialogueSimulation() {
    var f = T.feuilleActive(), s = T.selection();
    if (!f) { return; }
    var d = s ? { x: s.x1, y: s.y1 } : { x: 0, y: 0 };
    formulaire('Simulation d\'une expérience aléatoire', [
      { id: 'type', label: 'Expérience', type: 'select', valeur: 'piece', options: [
        ['piece', 'Pièce équilibrée (0 ou 1)'], ['de', 'Dé équilibré (1 à 6)'], ['bern', 'Épreuve de Bernoulli de probabilité p (1 = succès)'] ] },
      { id: 'p', label: 'Probabilité p du succès (si Bernoulli)', valeur: '0.3' },
      { id: 'n', label: 'Nombre de répétitions (1 à 1000)', valeur: '100' },
      { id: 'val', label: 'Valeur dont on veut la fréquence', valeur: '1' },
      { id: 'dest', label: 'Écrire à partir de la cellule', valeur: adr(d.x, d.y) }
    ], 'Chaque cellule contient une formule aléatoire. Appuyez sur F9 (bouton « Calcul » de l\'onglet Formule) pour relancer la simulation.', function (v) {
      var n = nombreOuNull(v.n), p = nombreOuNull(v.p), val = nombreOuNull(v.val), dd = lirePlage(v.dest), cel = [], i, form, plage;
      if (!dd) { return 'Cellule de destination invalide.'; }
      if (n === null || n < 1 || n > 1000 || Math.floor(n) !== n) { return 'Le nombre de répétitions est un entier entre 1 et 1000.'; }
      if (v.type === 'bern' && (p === null || p < 0 || p > 1)) { return 'p doit être un nombre entre 0 et 1.'; }
      if (val === null) { return 'La valeur suivie doit être un nombre.'; }
      form = v.type === 'piece' ? '=RANDBETWEEN(0,1)' : v.type === 'de' ? '=RANDBETWEEN(1,6)' : '=IF(RAND()<' + p + ',1,0)';
      cel.push({ x: dd.x1, y: dd.y1, v: 'Résultat' });
      for (i = 0; i < n; i++) { cel.push({ x: dd.x1, y: dd.y1 + 1 + i, v: form }); }
      plage = adrAbs(dd.x1, dd.y1 + 1) + ':' + adrAbs(dd.x1, dd.y1 + n);
      cel.push({ x: dd.x1 + 2, y: dd.y1, v: 'Nombre d\'essais' }, { x: dd.x1 + 3, y: dd.y1, v: '=COUNT(' + plage + ')' },
               { x: dd.x1 + 2, y: dd.y1 + 1, v: 'Effectif de ' + val }, { x: dd.x1 + 3, y: dd.y1 + 1, v: '=COUNTIF(' + plage + ',' + val + ')' },
               { x: dd.x1 + 2, y: dd.y1 + 2, v: 'Fréquence de ' + val }, { x: dd.x1 + 3, y: dd.y1 + 2, v: '=' + adr(dd.x1 + 3, dd.y1 + 1) + '/' + adr(dd.x1 + 3, dd.y1) });
      if (!ecrire(f, cel)) { return 'Rien n\'a été écrit.'; }
      selectionner(f, dd.x1 + 2, dd.y1, dd.x1 + 3, dd.y1 + 2);
    }, 'Simuler');
  }

  /* =====================================================================
   * 8. Graphiques statistiques
   * ===================================================================== */
  function creerGraphiqueSur(f, p, type, entetes, etiquettes, titre) {
    var g = { id: U.nouvelId(), feuille: f.id, type: type, plage: adrPlage(p), titre: titre || '', entetes: !!entetes, etiquettes: !!etiquettes };
    if (!T.graphiqueEnImage || !T.graphiqueEnImage(g, 40, 30)) { dire('Graphique impossible : il faut des valeurs numériques dans la plage ' + g.plage + '.'); return false; }
    T.graphiques.push(g); T.emit('graphiques'); T.emit('modif');
    return true;
  }
  function estTexte(v) { return v !== '' && U.enNombre(v) === null; }
  function graphique(type, titre) {
    var f = T.feuilleActive(), p = plageActuelle();
    if (!f || !p) { dire('Sélectionnez d\'abord vos données.'); return; }
    var M = valeurs(f, p), ent = M.length > 1 && M[0].some(estTexte) && M[1].some(function (v) { return U.enNombre(v) !== null; }),
        corps = M.slice(ent ? 1 : 0), etq;
    if (type === 'nuagedroite') { etq = true; if (p.x2 === p.x1) { dire('Sélectionnez deux colonnes : x puis y.'); return; } }
    else if (type === 'boite') { etq = false; }
    else { etq = corps.length > 0 && corps.filter(function (r) { return estTexte(r[0]); }).length >= corps.length / 2; }
    creerGraphiqueSur(f, p, type, ent, etq, titre);
  }

  /* =====================================================================
   * 9. Menus de formules (insertion ou écriture directe)
   *    {r} = plage sélectionnée ; {x} {y} = deux colonnes sélectionnées ; {?} = emplacement du curseur
   * ===================================================================== */
  var MENUS = {
    position: [
      { t: 'Moyenne', h: 'MOYENNE', f: 'AVERAGE({r})' }, { t: 'Médiane', h: 'MEDIANE', f: 'MEDIAN({r})' },
      { t: 'Mode', h: 'MODE', f: 'IF(COUNTIF({r},MODE({r}))>1,MODE({r}),"aucun")', info: 'Valeur la plus fréquente (la plus petite s\'il y en a plusieurs)' },
      { t: 'Somme', h: 'SOMME', f: 'SUM({r})' },
      { t: 'Moyenne pondérée (valeurs | effectifs)', h: 'SOMMEPROD', f: 'SUMPRODUCT({x},{y})/SUM({y})', deux: true, info: 'Sélectionnez deux colonnes : valeurs puis effectifs' }
    ],
    dispersion: [
      { t: 'Minimum', h: 'MIN', f: 'MIN({r})' }, { t: 'Maximum', h: 'MAX', f: 'MAX({r})' }, { t: 'Étendue', h: 'MAX − MIN', f: 'MAX({r})-MIN({r})' },
      { t: 'Q1 — définition du programme', h: 'PETITE.VALEUR', f: Q1, info: 'Plus petite valeur telle qu\'au moins 25 % des données lui soient inférieures ou égales' },
      { t: 'Q3 — définition du programme', h: 'PETITE.VALEUR', f: Q3 },
      { t: 'Écart interquartile Q3 − Q1', h: '', f: Q3 + '-' + Q1 },
      { sep: true },
      { t: 'Écart-type σ (population)', h: 'ECARTYPEP', f: 'STDEVP({r})', info: 'σ des calculatrices et du programme' },
      { t: 'Écart-type s (échantillon)', h: 'ECARTYPE', f: 'STDEV({r})' },
      { t: 'Variance σ² (population)', h: 'VAR.P.N', f: 'VARP({r})' }, { t: 'Variance s² (échantillon)', h: 'VAR', f: 'VAR({r})' },
      { sep: true },
      { t: 'Quartile du tableur (interpolé)', h: 'QUARTILE', f: 'QUARTILE({r},{?})', info: 'Peut différer de la définition du programme. Tapez 1, 2 ou 3.' },
      { t: 'Centile', h: 'CENTILE', f: 'PERCENTILE({r},{?})', info: 'Tapez un nombre entre 0 et 1 (0,9 pour le 9e décile)' }
    ],
    comptage: [
      { t: 'Effectif total (nombres)', h: 'NB', f: 'COUNT({r})' }, { t: 'Cellules non vides', h: 'NBVAL', f: 'COUNTA({r})' },
      { t: 'Effectif d\'une valeur', h: 'NB.SI', f: 'COUNTIF({r},{?})', info: 'Tapez la valeur cherchée, ou un critère comme ">=10"' },
      { t: 'Effectif cumulé : valeurs ≤ …', h: 'NB.SI', f: 'COUNTIF({r},"<="&{?})' },
      { t: 'Fréquence d\'une valeur', h: 'NB.SI / NB', f: 'COUNTIF({r},{?})/COUNT({r})' },
      { t: 'Pourcentage d\'une valeur', h: '', f: 'COUNTIF({r},{?})/COUNT({r})*100' },
      { sep: true },
      { t: 'k-ième plus grande valeur', h: 'GRANDE.VALEUR', f: 'LARGE({r},{?})' }, { t: 'k-ième plus petite valeur', h: 'PETITE.VALEUR', f: 'SMALL({r},{?})' },
      { t: 'Rang d\'une valeur', h: 'RANG', f: 'RANK({?},{r})' }
    ],
    deuxvar: [
      { t: 'Coefficient de corrélation r', h: 'COEFFICIENT.CORRELATION', f: 'CORREL({x},{y})', deux: true },
      { t: 'Coefficient de détermination r²', h: 'COEFFICIENT.DETERMINATION', f: 'RSQ({y},{x})', deux: true },
      { t: 'Coefficient directeur a', h: 'PENTE', f: 'SLOPE({y},{x})', deux: true },
      { t: 'Ordonnée à l\'origine b', h: 'ORDONNEE.ORIGINE', f: 'INTERCEPT({y},{x})', deux: true },
      { t: 'Estimer y pour une valeur de x', h: 'PREVISION', f: 'FORECAST({?},{y},{x})', deux: true },
      { t: 'Covariance', h: 'COVARIANCE.PEARSON', f: 'COVAR({x},{y})', deux: true },
      { sep: true },
      { t: 'Moyenne de x', h: 'MOYENNE', f: 'AVERAGE({x})', deux: true }, { t: 'Moyenne de y', h: 'MOYENNE', f: 'AVERAGE({y})', deux: true, ycol: true }
    ],
    denombr: [
      { t: 'Factorielle n!', h: 'FACT', f: 'FACT({?})' },
      { t: 'Combinaisons C(n ; k)', h: 'COMBIN', f: 'COMBIN({?},k)', info: 'Remplacez n et k par des nombres ou des cellules' },
      { t: 'Arrangements A(n ; k)', h: 'PERMUTATION', f: 'PERMUT({?},k)' }
    ],
    binom: [
      { t: 'P(X = k)', h: 'LOI.BINOMIALE', f: 'BINOMDIST({?},n,p,FALSE)', info: 'Remplacez k, n et p' },
      { t: 'P(X ≤ k)', h: 'LOI.BINOMIALE', f: 'BINOMDIST({?},n,p,TRUE)' },
      { t: 'P(X ≥ k)', h: '', f: '1-BINOMDIST(k-1,n,p,TRUE)' },
      { sep: true },
      { t: 'Espérance E(X) = n × p', h: '', f: '{?}n*p' }, { t: 'Écart-type σ(X) = √(n p (1 − p))', h: '', f: 'SQRT({?}n*p*(1-p))' }
    ],
    normale: [
      { t: 'P(X ≤ x)', h: 'LOI.NORMALE', f: 'NORMDIST({?},m,sigma,TRUE)', info: 'Remplacez x, m (moyenne) et sigma' },
      { t: 'Densité en x', h: 'LOI.NORMALE', f: 'NORMDIST({?},m,sigma,FALSE)' },
      { t: 'P(Z ≤ z), loi normale centrée réduite', h: 'LOI.NORMALE.STANDARD', f: 'NORMSDIST({?})' },
      { t: 'Valeur x telle que P(X ≤ x) = p', h: 'LOI.NORMALE.INVERSE', f: 'NORMINV({?},m,sigma)' },
      { t: 'Variable centrée réduite z = (x − m)/σ', h: 'CENTREE.REDUITE', f: 'STANDARDIZE({?},m,sigma)' }
    ]
  };

  function versBarre(formule) {            // met la formule dans la barre de formule (sans valider), curseur sur {?}
    var s = $('rbFormule'), i = formule.indexOf('{?}'), pos;
    if (i >= 0) { formule = formule.replace('{?}', ''); pos = i + 1; }
    else { i = formule.indexOf('('); pos = i >= 0 ? i + 2 : formule.length + 1; }
    s.value = '=' + formule;
    s.focus(); s.setSelectionRange(pos, pos);
  }

  function appliquer(item) {
    var f = T.feuilleActive(), s = T.selection(), multi, nbc, cel = [], modele, dest, r, col;
    if (!f || !s) { dire('Sélectionnez d\'abord une cellule ou une plage de données.'); return; }
    multi = s.x1 !== s.x2 || s.y1 !== s.y2; nbc = s.x2 - s.x1 + 1;
    var sansPlage = !/\{[rxy]\}/.test(item.f);
    if (!multi || sansPlage) {
      versBarre(item.f.replace(/\{[rxy]\}/g, ''));
      if (!sansPlage) { dire('Sélectionnez les données (plage de cellules) pour que la plage soit remplie automatiquement.'); }
      else if (multi) { dire('Cliquez sur une cellule vide, puis choisissez à nouveau la fonction.'); }
      return;
    }
    if (item.deux) {
      if (nbc !== 2) { dire('Sélectionnez deux colonnes : x puis y.'); return; }
      var cx = adrPlage({ x1: s.x1, y1: s.y1, x2: s.x1, y2: s.y2 }), cy = adrPlage({ x1: s.x2, y1: s.y1, x2: s.x2, y2: s.y2 });
      modele = item.f.replace(/\{x\}/g, cx).replace(/\{y\}/g, cy);
      dest = { x: s.x2, y: s.y2 + 1 };
      cel.push({ x: dest.x, y: dest.y, m: modele });
    } else if (s.y1 === s.y2 && nbc > 1) {            // une ligne : résultat à droite
      cel.push({ x: s.x2 + 1, y: s.y1, m: remplir(item.f, adrPlage(s)) });
    } else {                                           // une ou plusieurs colonnes : un résultat sous chaque colonne
      for (col = s.x1; col <= s.x2; col++) {
        r = adrPlage({ x1: col, y1: s.y1, x2: col, y2: s.y2 });
        cel.push({ x: col, y: s.y2 + 1, m: remplir(item.f, r) });
      }
    }
    var avecParam = item.f.indexOf('{?}') >= 0;
    if (cel.some(function (c) { return c.x >= f.inst.headers.length; })) { dire('Pas de place à droite de la sélection pour le résultat.'); return; }
    if (cel.some(function (c) { return c.y < f.inst.rows.length && brut(f, c.x, c.y) !== ''; })) {
      dire('La cellule prévue pour le résultat (' + adr(cel[0].x, cel[0].y) + ') n\'est pas vide : déplacez la sélection ou videz-la.'); return;
    }
    if (avecParam) {
      selectionner(f, cel[0].x, cel[0].y);
      versBarre(cel[0].m);
      dire('Complétez la formule dans la barre de formule, puis validez avec Entrée.');
      return;
    }
    if (ecrire(f, cel.map(function (c) { return { x: c.x, y: c.y, v: '=' + c.m }; }), true)) { selectionner(f, cel[0].x, cel[0].y); }
  }

  function menu(bouton, cle) {
    UI.ouvrirMenu(bouton, MENUS[cle].map(function (it) {
      if (it.sep) { return { sep: true }; }
      return { t: it.t, h: it.h, info: (it.info ? it.info + ' — ' : '') + '=' + it.f.replace(/\{\?\}/g, '').replace(/\{[rxy]\}/g, '…'), fn: function () { appliquer(it); } };
    }));
  }

  /* =====================================================================
   * 10. Rappels de cours
   * ===================================================================== */
  var RAPPELS = [
    ['Moyenne', 'x̄ = (somme des valeurs) / effectif total. Avec des effectifs nᵢ : x̄ = Σ nᵢ·xᵢ / N.'],
    ['Médiane', 'Valeur qui partage la série ordonnée en deux groupes de même effectif (moyenne des deux valeurs centrales si N est pair).'],
    ['Quartiles', 'Q1 : plus petite valeur de la série telle qu\'au moins 25 % des données lui soient inférieures ou égales (rang ⌈N/4⌉). Q3 : idem avec 75 % (rang ⌈3N/4⌉). Cette définition est celle du programme et des calculatrices ; la fonction QUARTILE du tableur interpole et peut donner un autre résultat.'],
    ['Étendue, écart interquartile', 'Étendue = maximum − minimum. Écart interquartile = Q3 − Q1.'],
    ['Écart-type', 'σ = √(variance), variance = moyenne des carrés des écarts à la moyenne. Dans le tableur : ECARTYPEP (σ, population, celui des calculatrices) et ECARTYPE (s, échantillon, diviseur N − 1).'],
    ['Fréquence', 'f = effectif / effectif total (en % : × 100).'],
    ['Droite d\'ajustement', 'Droite de régression de y en x : y = a·x + b, passe par le point moyen G(x̄ ; ȳ). r proche de 1 ou de −1 : ajustement affine pertinent.'],
    ['Intervalle de fluctuation à 95 %', '[p − 1/√n ; p + 1/√n] pour n ≥ 25 et 0,2 ≤ p ≤ 0,8 : environ 95 % des fréquences d\'échantillons de taille n y sont comprises.'],
    ['Intervalle de confiance à 95 %', '[f − 1/√n ; f + 1/√n] pour estimer une proportion inconnue à partir d\'une fréquence observée f (n ≥ 30, n·f ≥ 5, n(1 − f) ≥ 5).'],
    ['Loi binomiale B(n ; p)', 'P(X = k) = C(n ; k) · pᵏ · (1 − p)ⁿ⁻ᵏ ; E(X) = n·p ; σ(X) = √(n·p·(1 − p)).']
  ];
  function rappels() {
    var d = UI.boite('Rappels : statistiques et probabilités'), liste = el('div', 'st-rappels'), pied = el('div', 'fm-boutons'), b = el('button', 'fm-principal', 'Fermer');
    RAPPELS.forEach(function (r) { var bloc = el('div', 'st-rappel'); bloc.appendChild(el('strong', '', r[0])); bloc.appendChild(el('p', '', r[1])); liste.appendChild(bloc); });
    b.type = 'button'; pied.appendChild(b); d.appendChild(liste); d.appendChild(pied);
    b.addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    T.ouvrirDialogue(d);
  }

  /* =====================================================================
   * 11. Branchement des boutons
   * ===================================================================== */
  function cliquer(id, fn) { var b = $(id); if (b) { b.addEventListener('click', function () { fn(b); }); } }
  cliquer('btnStResume', dialogueResume);
  cliquer('btnStPosition', function (b) { menu(b, 'position'); });
  cliquer('btnStDispersion', function (b) { menu(b, 'dispersion'); });
  cliquer('btnStComptage', function (b) { menu(b, 'comptage'); });
  cliquer('btnStEffectifs', dialogueEffectifs);
  cliquer('btnStClasses', dialogueClasses);
  cliquer('btnStRegression', dialogueRegression);
  cliquer('btnStDeuxVar', function (b) { menu(b, 'deuxvar'); });
  cliquer('btnStDenombr', function (b) { menu(b, 'denombr'); });
  cliquer('btnStBinom', function (b) { menu(b, 'binom'); });
  cliquer('btnStNormale', function (b) { menu(b, 'normale'); });
  cliquer('btnStInterval', dialogueIntervalle);
  cliquer('btnStSimul', dialogueSimulation);
  cliquer('btnStAjust', dialogueAjustement);
  cliquer('btnStCroise', dialogueCroise);
  cliquer('btnStHisto', function () { graphique('barres', 'Histogramme'); });
  cliquer('btnStSecteurs', function () { graphique('secteurs', 'Diagramme circulaire'); });
  cliquer('btnStNuage', function () { graphique('nuagedroite', 'Nuage de points et droite d\'ajustement'); });
  cliquer('btnStBoite', function () { graphique('boite', 'Boîte à moustaches'); });
  cliquer('btnStRappels', rappels);
  ['btnStPosition', 'btnStDispersion', 'btnStComptage', 'btnStDeuxVar', 'btnStDenombr', 'btnStBinom', 'btnStNormale'].forEach(function (id) {
    if ($(id)) { $(id).setAttribute('aria-haspopup', 'menu'); $(id).setAttribute('aria-expanded', 'false'); }
  });

  T.stats = { ALIAS: ALIAS, MENUS: MENUS };
})();
