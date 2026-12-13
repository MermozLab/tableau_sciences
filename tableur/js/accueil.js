/* Onglet « Accueil » du tableur Mermoz Lab : police, alignement, tri et filtre, formats de nombre, cellules,
 * mise en forme conditionnelle, styles, recherche.
 * Toute la mise en forme est écrite dans le style de la cellule (voir lireStyle / ecrireStyle dans tableur.js) :
 * elle est donc enregistrée et partagée en collaboration comme le gras ou la couleur.
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T || !T.ui) { return; }
  var U = T.util;

  function $(id) { return document.getElementById(id); }
  function clic(id, fn) { $(id).addEventListener('click', function () { fn($(id)); }); }
  function menu(id, items) { clic(id, function (b) { T.ui.ouvrirMenu(b, typeof items === 'function' ? items() : items); }); }
  function dire(m) { T.dire(m, 3500); }
  function feuille() { return T.feuilleActive(); }
  function td(f, x, y) { return f.inst.records[y] && f.inst.records[y][x]; }
  function brut(f, x, y) { var l = f.inst.options.data[y]; return l && l[x] != null ? l[x] : ''; }
  function ecrireValeur(f, x, y, v) { f.inst.setValueFromCoords(x, y, v, true); }
  function fini() { T.emit('modif', feuille()); planifier(); majEtat(); }
  function act(fn) { T.action(fn); fini(); }   // une action = un seul « Annuler »

  /* ---------------- styles de la sélection ---------------- */
  function lireProps(cel) {
    var m = {};
    U.lireStyle(cel).split(';').forEach(function (p) { var i = p.indexOf(':'); if (i > 0) { m[p.slice(0, i)] = p.slice(i + 1); } });
    return m;
  }
  function poser(cel, props) {
    var m = lireProps(cel);
    Object.keys(props).forEach(function (k) { if (props[k] === null || props[k] === '') { delete m[k]; } else { m[k] = props[k]; } });
    U.ecrireStyle(cel, Object.keys(m).map(function (k) { return k + ':' + m[k]; }).join(';'));
  }
  function selection() {
    var s = T.selection();
    if (!s) { dire('Sélectionnez d\'abord des cellules'); }
    return s;
  }
  function parCellule(fn) {
    var f = feuille(), s = selection(), x, y;
    if (!s) { return false; }
    for (y = s.y1; y <= s.y2; y++) { for (x = s.x1; x <= s.x2; x++) { if (td(f, x, y)) { fn(td(f, x, y), x, y, s, f); } } }
    return true;
  }
  function appliquer(props) {
    if (!selection()) { return; }
    act(function () { parCellule(function (c) { poser(c, typeof props === 'function' ? props(lireProps(c)) : props); }); });
  }
  function premiere() { var f = feuille(), s = T.selection(); return f && s && td(f, s.x1, s.y1); }
  function basculer(prop, valeur) {
    var c = premiere(), mise = !c || lireProps(c)[prop] !== valeur, p = {};
    p[prop] = mise ? valeur : null;
    appliquer(p);
  }
  function decoration(mot) {
    var c = premiere(), ajouter = !c || (lireProps(c)['text-decoration-line'] || '').indexOf(mot) < 0;
    appliquer(function (m) {
      var l = (m['text-decoration-line'] || '').split(' ').filter(function (v) { return v && v !== mot; });
      if (ajouter) { l.push(mot); }
      l.sort().reverse();   // « underline line-through »
      return { 'text-decoration-line': l.join(' ') };
    });
  }

  /* ---------------- police ---------------- */
  var PILES = { Calibri: 'Calibri, Carlito, sans-serif' };
  $('accPolice').addEventListener('change', function () {
    var v = this.value;
    appliquer({ 'font-family': v === 'Calibri' ? PILES.Calibri : '"' + v + '"' });
  });
  $('accTaille').addEventListener('change', function () { appliquer({ 'font-size': this.value + 'pt' }); });
  function changerTaille(sens) {
    var l = Array.prototype.map.call($('accTaille').options, function (o) { return +o.value; }),
        c = premiere(), n = c ? parseInt(lireProps(c)['font-size'], 10) || 11 : 11, i;
    var autres = l.filter(function (v) { return sens > 0 ? v > n : v < n; });
    i = sens > 0 ? autres[0] : autres[autres.length - 1];
    if (i) { appliquer({ 'font-size': i + 'pt' }); }
  }
  clic('accGrandir', function () { changerTaille(1); });
  clic('accReduire', function () { changerTaille(-1); });
  function casse(fn) {
    if (!selection()) { return; }
    act(function () {
      parCellule(function (c, x, y, s, f) {
        var v = brut(f, x, y);
        if (typeof v === 'string' && v && !U.estFormule(v)) { ecrireValeur(f, x, y, fn(v)); }
      });
    });
  }
  menu('accCasse', [
    { t: 'MAJUSCULES', fn: function () { casse(function (v) { return v.toLocaleUpperCase('fr'); }); } },
    { t: 'minuscules', fn: function () { casse(function (v) { return v.toLocaleLowerCase('fr'); }); } },
    { t: 'Une Majuscule À Chaque Mot', fn: function () { casse(function (v) { return v.toLocaleLowerCase('fr').replace(/(^|[\s'’-])(\S)/g, function (m, a, b) { return a + b.toLocaleUpperCase('fr'); }); }); } },
    { t: 'Première lettre en majuscule', fn: function () { casse(function (v) { return v.charAt(0).toLocaleUpperCase('fr') + v.slice(1).toLocaleLowerCase('fr'); }); } }
  ]);
  clic('accSouligne', function () { decoration('underline'); });
  clic('accBarre', function () { decoration('line-through'); });
  menu('accIndice', [
    { t: 'Indice (H₂O)', fn: function () { appliquer({ position: 'sub' }); } },
    { t: 'Exposant (m²)', fn: function () { appliquer({ position: 'sup' }); } },
    { t: 'Normal', fn: function () { appliquer({ position: null }); } }
  ]);
  function bordures(mode) {
    if (!selection()) { return; }
    act(function () { parCellule(function (c, x, y, s) {
      var v = '';
      if (mode === 'toutes') { v = 'tblr'; }
      else if (mode === 'contour') { v = (y === s.y1 ? 't' : '') + (y === s.y2 ? 'b' : '') + (x === s.x1 ? 'l' : '') + (x === s.x2 ? 'r' : ''); }
      else if (mode === 'bas') { v = (lireProps(c).bordure || '').replace('b', '') + (y === s.y2 ? 'b' : ''); }
      else if (mode === 'haut') { v = (lireProps(c).bordure || '').replace('t', '') + (y === s.y1 ? 't' : ''); }
      poser(c, { bordure: v });
    }); });
  }
  menu('accBordures', [
    { t: 'Toutes les bordures', fn: function () { bordures('toutes'); } },
    { t: 'Bordures extérieures', fn: function () { bordures('contour'); } },
    { t: 'Bordure inférieure', fn: function () { bordures('bas'); } },
    { t: 'Bordure supérieure', fn: function () { bordures('haut'); } },
    { t: 'Aucune bordure', fn: function () { bordures('aucune'); } }
  ]);

  /* ---------------- alignement ---------------- */
  clic('accHaut', function () { basculer('vertical-align', 'top'); });
  clic('accMilieu', function () { basculer('vertical-align', 'middle'); });
  clic('accBas', function () { basculer('vertical-align', 'bottom'); });
  clic('accRetour', function () { basculer('white-space', 'pre-wrap'); });
  clic('accJustifie', function () { appliquer({ 'text-align': 'justify' }); });
  function orienter(mode, droit) { appliquer({ 'writing-mode': mode, 'text-orientation': droit, angle: null }); }
  function incliner(angle) {
    var f = feuille(), s = selection();
    if (!s) { return; }
    act(function () {
      var mesure = document.createElement('canvas').getContext('2d'), x, y, h;
      parCellule(function (c) { poser(c, { angle: String(angle), 'writing-mode': null, 'text-orientation': null }); });
      for (y = s.y1; y <= s.y2; y++) {   // agrandir la ligne pour que le texte incliné reste lisible
        h = 0;
        for (x = s.x1; x <= s.x2; x++) {
          var c = td(f, x, y), texte = c ? (c.getAttribute('data-affiche') || c.textContent) : '';
          if (!texte) { continue; }
          var st = window.getComputedStyle(c);
          mesure.font = st.fontWeight + ' ' + (c.style.fontSize || '13px') + ' ' + st.fontFamily;
          h = Math.max(h, Math.ceil((mesure.measureText(texte).width + 16) * 0.71) + 10);
        }
        if (h) { T.definirHauteur(f, y, Math.min(300, h)); }
      }
    });
  }
  menu('accOrient', [
    { t: 'Horizontal', fn: function () { orienter(null, null); } },
    { t: 'Faire pivoter vers le haut', fn: function () { orienter('sideways-lr', null); } },
    { t: 'Faire pivoter vers le bas', fn: function () { orienter('vertical-rl', null); } },
    { t: 'Texte vertical', fn: function () { orienter('vertical-rl', 'upright'); } },
    { t: 'Incliner vers le haut (45°)', fn: function () { incliner(45); } },
    { t: 'Incliner vers le bas (45°)', fn: function () { incliner(-45); } }
  ]);
  menu('accSens', [
    { t: 'De gauche à droite', fn: function () { appliquer({ direction: 'ltr' }); } },
    { t: 'De droite à gauche', fn: function () { appliquer({ direction: 'rtl' }); } }
  ]);

  /* ---------------- fusion ---------------- */
  function fusions(f) {
    var res = [];
    Array.prototype.forEach.call(f.el.querySelectorAll('td[data-fusion]'), function (c) {
      var m = /^(\d+)x(\d+)$/.exec(c.getAttribute('data-fusion')), x = +c.getAttribute('data-x'), y = +c.getAttribute('data-y');
      if (m) { res.push({ c: c, x1: x, y1: y, x2: x + +m[1] - 1, y2: y + +m[2] - 1 }); }
    });
    return res;
  }
  function croise(a, b) { return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2); }
  function defusionner(s) {
    var l = fusions(feuille()).filter(function (p) { return croise(p, s); });
    l.forEach(function (p) { poser(p.c, { fusion: null }); });
    return l.length;
  }
  function fusionner(centrer) {
    var f = feuille(), s = selection(), x, y, perdu = [];
    if (!s) { return; }
    if (s.x1 === s.x2 && s.y1 === s.y2) { dire('Sélectionnez au moins deux cellules à fusionner'); return; }
    for (y = s.y1; y <= s.y2; y++) {
      for (x = s.x1; x <= s.x2; x++) { if ((x !== s.x1 || y !== s.y1) && brut(f, x, y) !== '') { perdu.push([x, y]); } }
    }
    if (perdu.length && !window.confirm('Seule la cellule en haut à gauche sera conservée. Fusionner quand même ?')) { return; }
    act(function () {
    defusionner(s);
    perdu.forEach(function (p) { ecrireValeur(f, p[0], p[1], ''); });
    poser(td(f, s.x1, s.y1), { fusion: (s.x2 - s.x1 + 1) + 'x' + (s.y2 - s.y1 + 1) });
    if (centrer) { poser(td(f, s.x1, s.y1), { 'text-align': 'center', 'vertical-align': 'middle' }); }
    });
  }
  menu('accFusion', [
    { t: 'Fusionner et centrer', fn: function () { fusionner(true); } },
    { t: 'Fusionner les cellules', fn: function () { fusionner(false); } },
    { t: 'Annuler la fusion', fn: function () { var s = selection(); if (s) { act(function () { defusionner(s); }); } } }
  ]);

  /* ---------------- somme, recopie, noms, effacer ---------------- */
  function somme(fn) { return function () { T.sommeAuto(fn); }; }
  menu('accSomme', [
    { t: 'Somme', fn: somme('SUM') }, { t: 'Moyenne', fn: somme('AVERAGE') }, { t: 'Nombre de valeurs', fn: somme('COUNT') },
    { t: 'Maximum', fn: somme('MAX') }, { t: 'Minimum', fn: somme('MIN') }
  ]);
  function recopier(dx, dy) {
    var f = feuille(), s = selection(), x, y, sx, sy, v;
    if (!s) { return; }
    if ((dx && s.x1 === s.x2) || (dy && s.y1 === s.y2)) { dire('Sélectionnez la cellule de départ et les cellules à remplir'); return; }
    act(function () { for (y = s.y1; y <= s.y2; y++) {
      for (x = s.x1; x <= s.x2; x++) {
        sx = dx ? (dx > 0 ? s.x1 : s.x2) : x; sy = dy ? (dy > 0 ? s.y1 : s.y2) : y;
        if (sx === x && sy === y) { continue; }
        v = brut(f, sx, sy);
        if (U.estFormule(v) && T.decalerFormule) { v = T.decalerFormule(v, x - sx, y - sy); }
        ecrireValeur(f, x, y, v);
        U.copierStyle(td(f, x, y), U.lireStyle(td(f, sx, sy)));
      }
    } });
  }
  menu('accRemplir', [
    { t: 'En bas', fn: function () { recopier(0, 1); } }, { t: 'À droite', fn: function () { recopier(1, 0); } },
    { t: 'En haut', fn: function () { recopier(0, -1); } }, { t: 'À gauche', fn: function () { recopier(-1, 0); } }
  ]);
  clic('accNoms', function (b) { T.menuNoms(b); });
  function effacer(contenu, format) {
    if (!selection()) { return; }
    act(function () {
      parCellule(function (c, x, y, s, f) {
        if (contenu && brut(f, x, y) !== '') { ecrireValeur(f, x, y, ''); }
        if (format) { U.copierStyle(c, ''); }
      });
    });
  }
  menu('accEffacer', [
    { t: 'Tout', fn: function () { effacer(true, true); } },
    { t: 'Contenu', fn: function () { effacer(true, false); } },
    { t: 'Mise en forme', fn: function () { $('btnEffacerStyle').click(); planifier(); } },
    { t: 'Mise en forme conditionnelle', fn: function () { appliquer({ mfc: null }); } }
  ]);

  /* ---------------- tri ---------------- */
  function region(f, s) {
    if (s.x1 !== s.x2 || s.y1 !== s.y2) { return { x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }; }
    var d = f.inst.options.data, p = { x1: s.x1, y1: s.y1, x2: s.x1, y2: s.y1 }, change = true, x, y;
    function plein(yy, xx) { return d[yy] && d[yy][xx] !== '' && d[yy][xx] != null; }
    function ligne(yy) { for (x = p.x1; x <= p.x2; x++) { if (plein(yy, x)) { return true; } } return false; }
    function colonne(xx) { for (y = p.y1; y <= p.y2; y++) { if (plein(y, xx)) { return true; } } return false; }
    while (change) {
      change = false;
      if (p.y1 > 0 && ligne(p.y1 - 1)) { p.y1--; change = true; }
      if (p.y2 < d.length - 1 && ligne(p.y2 + 1)) { p.y2++; change = true; }
      if (p.x1 > 0 && colonne(p.x1 - 1)) { p.x1--; change = true; }
      if (p.x2 < d[0].length - 1 && colonne(p.x2 + 1)) { p.x2++; change = true; }
    }
    return p;
  }
  // La 1re ligne est un titre si elle est en gras, ou si elle contient du texte au-dessus d'un nombre.
  function aEntete(f, p) {
    if (p.y2 <= p.y1) { return false; }
    for (var x = p.x1; x <= p.x2; x++) {
      var c = td(f, x, p.y1), a = c.textContent, b = td(f, x, p.y1 + 1).textContent;
      if (a !== '' && U.enNombre(a) === null && (U.enNombre(b) !== null || c.style.fontWeight === 'bold')) { return true; }
    }
    return false;
  }
  function trier(sens) {
    var f = feuille(), s = selection(), p, cle, debut, lignes = [], x, y;
    if (!s) { return; }
    p = region(f, s); cle = Math.min(Math.max(s.x1, p.x1), p.x2);
    if (fusions(f).some(function (q) { return croise(q, p); })) { dire('Impossible de trier des cellules fusionnées'); return; }
    debut = p.y1 + (aEntete(f, p) || (lireFiltre(f) || { p: {} }).p.y1 === p.y1 ? 1 : 0);
    for (y = debut; y <= p.y2; y++) {
      var l = { y: y, cle: td(f, cle, y).textContent, v: [], st: [] };
      for (x = p.x1; x <= p.x2; x++) { l.v.push(brut(f, x, y)); l.st.push(U.lireStyle(td(f, x, y))); }
      lignes.push(l);
    }
    lignes.sort(function (a, b) {
      if (a.cle === '' || b.cle === '') { return (a.cle === '') - (b.cle === ''); }   // les vides à la fin
      var n = U.enNombre(a.cle), m = U.enNombre(b.cle);
      if (n !== null && m !== null) { return sens * (n - m); }
      return sens * String(a.cle).localeCompare(String(b.cle), 'fr', { numeric: true });
    });
    act(function () { lignes.forEach(function (l, i) {
      var cible = debut + i;
      l.v.forEach(function (v, k) {
        if (U.estFormule(v) && T.decalerFormule) { v = T.decalerFormule(v, 0, cible - l.y); }
        ecrireValeur(f, p.x1 + k, cible, v);
        U.copierStyle(td(f, p.x1 + k, cible), l.st[k]);
      });
    }); });
  }
  clic('accTriAZ', function () { trier(1); });
  clic('accTriZA', function () { trier(-1); });

  /* ---------------- filtre : rangé dans le style de la 1re cellule de titre (enregistré, partagé, exporté) ---------------- */
  function cleFiltre(f, x, y) { var c = td(f, x, y); return c.getAttribute('data-affiche') || c.textContent || '(vide)'; }
  function coder(o) { return encodeURIComponent(JSON.stringify(o)).replace(/[!'()*~]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }); }
  function lireFiltre(f) {
    var c = f.el.querySelector('td[data-filtre]'), o, x, y, y2, d = f.inst.options.data;
    if (!c) { return null; }
    try { o = JSON.parse(decodeURIComponent(c.getAttribute('data-filtre'))); } catch (e) { return null; }
    x = +c.getAttribute('data-x'); y = +c.getAttribute('data-y'); y2 = y + o.h - 1;
    var remplie = function (yy) { return d[yy] && d[yy].slice(x, x + o.l).some(function (v) { return v !== '' && v != null; }); };
    while (remplie(y2 + 1)) { y2++; }   // lignes ajoutées sous la liste
    return { c: c, l: o.l, h: o.h, e: o.e || {}, p: { x1: x, y1: y, x2: x + o.l - 1, y2: y2 } };
  }
  function ecrireFiltre(a) { poser(a.c, { filtre: coder({ l: a.l, h: a.h, e: a.e }) }); }
  function appliquerFiltre(f) {
    var a = lireFiltre(f), x, y;
    Array.prototype.forEach.call(f.el.querySelectorAll('tr.acc-filtre'), function (tr) { tr.classList.remove('acc-filtre'); });
    Array.prototype.forEach.call(f.el.querySelectorAll('.acc-entete-filtre'), function (c) { c.classList.remove('acc-entete-filtre'); });
    if (!a) { return; }
    for (x = a.p.x1; x <= a.p.x2; x++) { if (td(f, x, a.p.y1)) { td(f, x, a.p.y1).classList.add('acc-entete-filtre'); } }
    for (y = a.p.y1 + 1; y <= a.p.y2; y++) {
      var masquer = Object.keys(a.e).some(function (k) {
        var col = a.p.x1 + +k;
        return td(f, col, y) && a.e[k].indexOf(cleFiltre(f, col, y)) >= 0;
      });
      if (masquer && td(f, 0, y)) { td(f, 0, y).parentNode.classList.add('acc-filtre'); }
    }
  }
  function retirerFiltre() {
    var f = feuille(), a = lireFiltre(f);
    if (a) { poser(a.c, { filtre: null }); fini(); }
  }
  clic('accFiltre', function () {
    var f = feuille(), s;
    if (lireFiltre(f)) { retirerFiltre(); return; }
    s = selection(); if (!s) { return; }
    var p = region(f, s);
    if (p.y2 <= p.y1) { dire('Le filtre a besoin d\'une ligne de titres et de données en dessous'); return; }
    ecrireFiltre({ c: td(f, p.x1, p.y1), l: p.x2 - p.x1 + 1, h: p.y2 - p.y1 + 1, e: {} });
    dessiner(); fini();
    dire('Filtre activé : cliquez sur un titre de colonne pour choisir les valeurs');
  });
  clic('accDefiltre', retirerFiltre);
  function menuFiltre(f, x, cel) {
    var a = lireFiltre(f), valeurs = [], vues = {}, y, v, k;
    if (!a) { return; }
    k = String(x - a.p.x1);
    var exclus = a.e[k] || [];
    function enregistrer(l) { if (l.length) { a.e[k] = l; } else { delete a.e[k]; } ecrireFiltre(a); dessiner(); fini(); }
    for (y = a.p.y1 + 1; y <= a.p.y2; y++) { v = cleFiltre(f, x, y); if (!vues['_' + v]) { vues['_' + v] = 1; valeurs.push(v); } }
    valeurs.sort(function (i, j) { return i.localeCompare(j, 'fr', { numeric: true }); });
    var items = [{ titre: 'Afficher les valeurs' }, { t: 'Tout afficher', fn: function () { enregistrer([]); } }];
    valeurs.slice(0, 200).forEach(function (val) {
      var masquee = exclus.indexOf(val) >= 0;
      items.push({ t: (masquee ? '☐ ' : '☑ ') + val, fn: function () {
        enregistrer(masquee ? exclus.filter(function (w) { return w !== val; }) : exclus.concat(val));
      } });
    });
    T.ui.ouvrirMenu(cel, items);
  }
  $('feuilles').addEventListener('click', function (e) {
    var f = feuille(), c = e.target.closest && e.target.closest('td.acc-entete-filtre');
    if (c) { setTimeout(function () { menuFiltre(f, +c.getAttribute('data-x'), c); }, 0); }
  });

  /* ---------------- formats de nombre ---------------- */
  var DECIMALES = { nombre: 2, monetaire: 2, comptable: 2, pourcent: 0, scient: 2, milliers: 2 };
  function format(code, n) { return code ? (code in DECIMALES ? code + '|' + (n === undefined ? DECIMALES[code] : n) : code) : null; }
  function enDate(v) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v), n = U.enNombre(v);
    if (m) { return new Date(Date.UTC(+m[3], m[2] - 1, +m[1])); }
    if (n !== null) { return new Date(Math.round((n - 25569) * 86400000)); }   // numéro de série Excel
    var d = new Date(v);
    return /^[A-Z][a-z]{2} |^\d{4}-/.test(v) && !isNaN(d) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000) : null;
  }
  function fraction(n) {
    var e = Math.floor(Math.abs(n)), r = Math.abs(n) - e, meilleur = [0, 1], d, num;
    for (d = 1; d <= 99; d++) { num = Math.round(r * d); if (Math.abs(r - num / d) < Math.abs(r - meilleur[0] / meilleur[1]) - 1e-12) { meilleur = [num, d]; } }
    if (meilleur[0] === meilleur[1]) { e++; meilleur = [0, 1]; }
    var txt = meilleur[0] ? ((e ? e + ' ' : '') + meilleur[0] + '/' + meilleur[1]) : String(e);
    return (n < 0 && txt !== '0' ? '-' : '') + txt;
  }
  function formater(code, v) {
    var p = code.split('|'), type = p[0], d = Math.min(10, Math.max(0, parseInt(p[1], 10) || 0)), n = U.enNombre(v), date;
    var fixe = { minimumFractionDigits: d, maximumFractionDigits: d };
    if (type === 'datec' || type === 'datel') {
      date = enDate(v);
      if (!date || isNaN(date)) { return null; }
      return date.toLocaleDateString('fr-FR', type === 'datec' ? { timeZone: 'UTC' } : { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
    if (n === null) { return null; }
    if (type === 'heure') { var s = Math.round((n - Math.floor(n)) * 86400) % 86400; return [s / 3600, (s % 3600) / 60, s % 60].map(function (q) { return ('0' + Math.floor(q)).slice(-2); }).join(':'); }
    if (type === 'monetaire' || type === 'comptable') { return n.toLocaleString('fr-FR', Object.assign({ style: 'currency', currency: 'EUR' }, fixe)); }
    if (type === 'pourcent') { return (n * 100).toLocaleString('fr-FR', fixe) + ' %'; }
    if (type === 'nombre') { return n.toFixed(d).replace('.', ','); }
    if (type === 'milliers') { return n.toLocaleString('fr-FR', fixe); }
    if (type === 'scient') { return n.toExponential(d).replace('.', ',').replace('e', 'E'); }
    if (type === 'fraction') { return fraction(n); }
    return null;
  }
  $('accFormat').addEventListener('change', function () { appliquer({ format: format(this.value) }); });
  clic('accCompta', function () { appliquer({ format: format('comptable') }); });
  clic('accPct', function () { appliquer({ format: format('pourcent') }); });
  clic('accMilliers', function () { appliquer({ format: format('milliers') }); });
  function decimales(pas) {
    if (parCellule(function (c, x, y) {
      var p = (lireProps(c).format || '').split('|'), type = p[0], d = parseInt(p[1], 10);
      if (!type) {
        var n = U.enNombre(c.textContent);
        if (n === null) { return; }
        type = 'nombre'; d = Math.min(10, (String(n).split('.')[1] || '').length);
      }
      if (!(type in DECIMALES)) { return; }
      poser(c, { format: format(type, Math.min(10, Math.max(0, d + pas))) });
    })) { fini(); }
  }
  clic('accDecMoins', function () { decimales(-1); });
  clic('accDecPlus', function () { decimales(1); });

  // correspondance avec les formats Excel (import / export .xlsx)
  T.formatExcel = function (code) {
    var p = code.split('|'), z = +p[1] ? '.' + new Array(+p[1] + 1).join('0') : '';
    return { nombre: '0' + z, milliers: '#,##0' + z, monetaire: '#,##0' + z + ' "€"', comptable: '_-* #,##0' + z + ' "€"_-;-* #,##0' + z + ' "€"_-',
      pourcent: '0' + z + '%', scient: '0' + z + 'E+00', fraction: '# ??/??', datec: 'dd/mm/yyyy', datel: 'dddd d mmmm yyyy', heure: 'hh:mm:ss', texte: '@' }[p[0]];
  };
  T.formatDepuisExcel = function (nf) {
    if (!nf || nf === 'General') { return ''; }
    var dec = (/0\.(0+)/.exec(nf) || [0, ''])[1].length;
    if (nf === '@') { return 'texte'; }
    if (nf.indexOf('%') >= 0) { return 'pourcent|' + dec; }
    if (/E\+/i.test(nf)) { return 'scient|' + dec; }
    if (/\?\//.test(nf)) { return 'fraction'; }
    if (/€/.test(nf)) { return (nf.indexOf('_') >= 0 ? 'comptable|' : 'monetaire|') + dec; }
    if (/dddd/.test(nf)) { return 'datel'; }
    if (/y/i.test(nf)) { return 'datec'; }
    if (/h/i.test(nf)) { return 'heure'; }
    if (/#,##0/.test(nf)) { return 'milliers|' + dec; }
    return /^0(\.0+)?$/.test(nf) ? 'nombre|' + dec : '';
  };

  /* ---------------- mise en forme conditionnelle ---------------- */
  // jeton « mfc » : opérateur|valeur1|valeur2|couleur
  function propre(v) { return encodeURIComponent(v).replace(/[!'()*~]/g, ''); }
  function condition(op, libelle, couleur) {
    return { t: libelle + ' → ' + couleur, fn: function () {
      if (!selection()) { return; }
      var a = window.prompt(libelle + ' :', ''), b = '';
      if (a === null || a.trim() === '') { return; }
      if (op === 'entre') { b = window.prompt('… et :', ''); if (b === null || b.trim() === '') { return; } }
      appliquer({ mfc: [op, propre(a.trim()), propre(b.trim()), couleur].join('|') });
    } };
  }
  menu('accMfc', [
    condition('sup', 'Supérieur à', 'vert'), condition('sup', 'Supérieur à', 'rouge'),
    condition('inf', 'Inférieur à', 'rouge'), condition('inf', 'Inférieur à', 'vert'),
    condition('entre', 'Compris entre', 'jaune'), condition('egal', 'Égal à', 'vert'), condition('contient', 'Texte contenant', 'jaune'),
    { t: 'Effacer les règles de la sélection', fn: function () { appliquer({ mfc: null }); } }
  ]);
  function remplit(regle, v) {
    var p = regle.split('|'), a, b, n = U.enNombre(v), m, k;
    try { a = decodeURIComponent(p[1]); b = decodeURIComponent(p[2]); } catch (e) { return ''; }
    if (v === '') { return ''; }
    m = U.enNombre(a); k = U.enNombre(b);
    var oui = p[0] === 'contient' ? v.toLowerCase().indexOf(a.toLowerCase()) >= 0
      : p[0] === 'egal' ? (n !== null && m !== null ? n === m : v.toLowerCase() === a.toLowerCase())
      : n === null || m === null ? false
      : p[0] === 'sup' ? n > m : p[0] === 'inf' ? n < m : k !== null && n >= Math.min(m, k) && n <= Math.max(m, k);
    return oui ? p[3] : '';
  }

  /* ---------------- insérer / supprimer des cellules, format ---------------- */
  // Plage après insertion (sens +1) ou suppression (-1) des lignes (vertical) ou colonnes a..b, dans la bande lo..hi.
  // Renvoie la plage inchangée, déplacée, ou null si elle a été entièrement supprimée.
  function deplacerPlage(p, op) {
    var v = op.vertical, d1 = v ? p.y1 : p.x1, d2 = v ? p.y2 : p.x2, t1 = v ? p.x1 : p.y1, t2 = v ? p.x2 : p.y2, n = op.b - op.a + 1;
    if (t1 < op.lo || t2 > op.hi) { return p; }   // plage à cheval sur la bande : Excel ne la modifie pas
    if (op.sens > 0) { if (d1 >= op.a) { d1 += n; } if (d2 >= op.a) { d2 += n; } }
    else {
      d1 = d1 < op.a ? d1 : d1 > op.b ? d1 - n : op.a;
      d2 = d2 < op.a ? d2 : d2 > op.b ? d2 - n : op.a - 1;
      if (d2 < d1) { return null; }
    }
    return v ? { x1: p.x1, y1: d1, x2: p.x2, y2: d2 } : { x1: d1, y1: p.y1, x2: d2, y2: p.y2 };
  }
  function lireRef(r) {
    var m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,5})$/.exec(r), c = jspreadsheet.getIdFromColumnName((m[2] + m[4]).toUpperCase(), true);
    return { x: +c[0], y: +c[1], fx: m[1], fy: m[3] };
  }
  function ecrireRef(x, y, modele) { var n = jspreadsheet.getColumnNameFromId([x, 0]).replace(/\d+$/, ''); return modele.fx + n + modele.fy + (y + 1); }
  function ajusterFormule(formule, op) {
    return formule.split('"').map(function (morceau, i) {
      if (i % 2) { return morceau; }
      return morceau.replace(/(^|[^A-Za-z0-9_.$])(\$?[A-Za-z]{1,3}\$?\d{1,5})(?::(\$?[A-Za-z]{1,3}\$?\d{1,5}))?(?![A-Za-z0-9_(])/g, function (m, avant, r1, r2) {
        var a = lireRef(r1), b = r2 ? lireRef(r2) : a;
        var p = deplacerPlage({ x1: Math.min(a.x, b.x), y1: Math.min(a.y, b.y), x2: Math.max(a.x, b.x), y2: Math.max(a.y, b.y) }, op);
        if (!p) { return avant + '#REF!'; }
        return avant + ecrireRef(p.x1, p.y1, a) + (r2 ? ':' + ecrireRef(p.x2, p.y2, b) : '');
      });
    }).join('"');
  }
  function ajusterPlageTexte(texte, op) {
    var f = ajusterFormule(texte, op);
    return f.indexOf('#REF!') >= 0 ? texte : f;
  }
  function decaler(vertical, sens) {
    var f = feuille(), s = selection();
    if (!s) { return; }
    if (fusions(f).length) { dire('Annulez d\'abord les fusions avant de décaler des cellules'); return; }
    var op = { vertical: vertical, sens: sens, a: vertical ? s.y1 : s.x1, b: vertical ? s.y2 : s.x2, lo: vertical ? s.x1 : s.y1, hi: vertical ? s.x2 : s.y2 };
    var d = f.inst.options.data, n = op.b - op.a + 1, max = vertical ? d.length : d[0].length;
    act(function () {
      // 1. nouvelles formules et styles, calculés avant tout déplacement
      var valeurs = d.map(function (l) { return l.map(function (v) { return U.estFormule(v) ? ajusterFormule(v, op) : v; }); });
      var styles = d.map(function (l, y) { return l.map(function (v, x) { return U.lireStyle(td(f, x, y)); }); });
      var x, y;
      for (y = 0; y < d.length; y++) {
        for (x = 0; x < d[0].length; x++) {
          var pos = vertical ? y : x, travers = vertical ? x : y, sx = x, sy = y, vide = false;
          if (travers >= op.lo && travers <= op.hi && pos >= op.a) {
            var source = pos - sens * n;
            vide = sens > 0 ? source < op.a : source >= max;
            if (vertical) { sy = source; } else { sx = source; }
          }
          var v = vide ? '' : valeurs[sy][sx];
          if (v !== d[y][x]) { ecrireValeur(f, x, y, v); }
          U.copierStyle(td(f, x, y), vide ? '' : styles[sy][sx]);
        }
      }
      // 2. graphiques et plages nommées de la feuille
      T.graphiques.forEach(function (g) { if (g.feuille === f.id) { g.plage = ajusterPlageTexte(g.plage, op); } });
      if (T.lireNoms) {
        var noms = JSON.parse(T.lireNoms());
        noms.forEach(function (nom) { var p = nom.fid === f.id && deplacerPlage(nom, op); if (p) { nom.x1 = p.x1; nom.y1 = p.y1; nom.x2 = p.x2; nom.y2 = p.y2; } });
        T.ecrireNoms(JSON.stringify(noms));
      }
      T.recalculer(f);
    });
    T.emit('graphiques');
  }
  function relais(id) { return function () { $(id).click(); planifier(); }; }
  menu('accInserer', [
    { t: 'Décaler les cellules vers la droite', fn: function () { decaler(false, 1); } },
    { t: 'Décaler les cellules vers le bas', fn: function () { decaler(true, 1); } },
    { t: 'Ligne entière', fn: relais('btnAjLigne') }, { t: 'Colonne entière', fn: relais('btnAjColonne') }
  ]);
  menu('accSupprimer', [
    { t: 'Décaler les cellules vers la gauche', fn: function () { decaler(false, -1); } },
    { t: 'Décaler les cellules vers le haut', fn: function () { decaler(true, -1); } },
    { t: 'Ligne entière', fn: relais('btnSupLigne') }, { t: 'Colonne entière', fn: relais('btnSupColonne') }
  ]);
  function largeurs(calcul) {
    var f = feuille(), s = selection();
    if (!s) { return; }
    var mesure = document.createElement('canvas').getContext('2d');
    act(function () {
      for (var x = s.x1; x <= s.x2; x++) {
        if (calcul) { T.definirLargeur(f, x, calcul); continue; }
        var max = 40;
        for (var y = 0; y < f.inst.rows.length; y++) {
          var c = td(f, x, y), t = c && !c.hasAttribute('data-fusion') ? (c.getAttribute('data-affiche') || c.textContent) : '';
          if (t) { var st = window.getComputedStyle(c); mesure.font = st.fontWeight + ' ' + (c.style.fontSize || '13px') + ' ' + st.fontFamily; max = Math.max(max, mesure.measureText(t).width + 16); }
        }
        T.definirLargeur(f, x, Math.min(500, Math.ceil(max)));
      }
    });
  }
  function hauteurs(h) {
    var f = feuille(), s = selection();
    if (!s) { return; }
    act(function () { for (var y = s.y1; y <= s.y2; y++) { T.definirHauteur(f, y, h); } });
  }
  menu('accFormatCel', [
    { t: 'Largeur de colonne…', fn: function () {
      var n = parseInt(window.prompt('Largeur en pixels (30 à 500) :', '110'), 10);
      if (n) { largeurs(Math.min(500, Math.max(30, n))); }
    } },
    { t: 'Ajuster la largeur au contenu', fn: function () { largeurs(0); } },
    { t: 'Hauteur de ligne…', fn: function () {
      var n = parseInt(window.prompt('Hauteur en pixels (18 à 300) :', '40'), 10);
      if (n) { hauteurs(Math.min(300, Math.max(18, n))); }
    } },
    { t: 'Hauteur automatique', fn: function () { hauteurs(0); } },
    { t: 'Renommer la feuille…', fn: function () { var n = window.prompt('Nom de la feuille :', feuille().nom); if (n !== null) { T.renommerFeuille(feuille().id, n); } } },
    { t: 'Nouvelle feuille', fn: function () { T.ajouterFeuille(); } }
  ]);

  /* ---------------- styles de cellule ---------------- */
  var BASE = { 'font-weight': null, 'font-style': null, color: null, 'background-color': null, bordure: null, 'text-decoration-line': null };
  var STYLES = {
    normal: {}, neutre: { color: '#9c5700', 'background-color': '#ffeb9c' }, incorrect: { color: '#9c0006', 'background-color': '#ffc7ce' },
    correct: { color: '#006100', 'background-color': '#c6efce' }, entree: { color: '#3f3f76', 'background-color': '#ffcc99', bordure: 'tblr' },
    sortie: { 'font-weight': 'bold', color: '#3f3f3f', 'background-color': '#f2f2f2', bordure: 'tblr' },
    calcul: { 'font-weight': 'bold', color: '#fa7d00', 'background-color': '#f2f2f2', bordure: 'tblr' },
    verif: { 'font-weight': 'bold', color: '#ffffff', 'background-color': '#a5a5a5', bordure: 'tblr' },
    explic: { 'font-style': 'italic', color: '#7f7f7f' }, remarque: { 'background-color': '#ffffcc', bordure: 'tblr' },
    liee: { color: '#fa7d00', bordure: 'b' }, avert: { color: '#ff0000' }
  };
  Array.prototype.forEach.call(document.querySelectorAll('.acc-style'), function (b) {
    b.addEventListener('click', function () { appliquer(Object.assign({}, BASE, STYLES[b.dataset.style])); });
  });

  /* ---------------- rechercher / remplacer ---------------- */
  var dlg = document.createElement('dialog');
  dlg.innerHTML = '<form method="dialog"><h2>Rechercher et remplacer</h2>' +
    '<label>Rechercher <input id="accCherche" type="text" autocomplete="off"></label>' +
    '<label>Remplacer par <input id="accPar" type="text" autocomplete="off"></label>' +
    '<p class="aide" id="accInfo" role="status"></p><div class="boutons"><button type="button" data-a="fermer">Fermer</button>' +
    '<button type="button" data-a="tout">Tout remplacer</button><button type="button" data-a="un">Remplacer</button>' +
    '<button type="submit" class="principal">Suivant</button></div></form>';
  document.body.appendChild(dlg);
  ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste', 'mousedown', 'touchstart'].forEach(function (e) {
    dlg.addEventListener(e, function (ev) { ev.stopPropagation(); });
  });
  function motif(global) { var q = $('accCherche').value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return q ? new RegExp(q, global ? 'gi' : 'i') : null; }
  function suivant() {
    var f = feuille(), r = motif(), s = T.selection(), d = f.inst.options.data, l = d[0].length, total = d.length * l, i, k;
    if (!r) { return; }
    k = s ? s.y1 * l + s.x1 : -1;
    for (i = 1; i <= total; i++) {
      var n = (k + i + total) % total, x = n % l, y = Math.floor(n / l);
      if (r.test(String(brut(f, x, y)))) {
        f.inst.updateSelectionFromCoords(x, y, x, y);
        td(f, x, y).scrollIntoView({ block: 'nearest', inline: 'nearest' });
        $('accInfo').textContent = 'Trouvé en ' + jspreadsheet.getColumnNameFromId([x, y]);
        return;
      }
    }
    $('accInfo').textContent = 'Aucun résultat';
  }
  function remplacer(tout) {
    var f = feuille(), r = motif(true), s = T.selection(), n = 0, par = $('accPar').value, x, y;
    if (!r) { return; }
    function une(x2, y2) {
      var v = String(brut(f, x2, y2)), w = v.replace(r, function () { return par; });
      if (w !== v) { ecrireValeur(f, x2, y2, w); n++; }
    }
    act(function () { if (tout) { for (y = 0; y < f.inst.options.data.length; y++) { for (x = 0; x < f.inst.options.data[0].length; x++) { une(x, y); } } }
    else if (s) { une(s.x1, s.y1); } });
    if (!tout) { suivant(); } else { $('accInfo').textContent = n + ' cellule(s) modifiée(s)'; }
  }
  dlg.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); suivant(); });
  dlg.querySelector('[data-a="fermer"]').addEventListener('click', function () { dlg.close(); });
  dlg.querySelector('[data-a="tout"]').addEventListener('click', function () { remplacer(true); });
  dlg.querySelector('[data-a="un"]').addEventListener('click', function () { remplacer(false); });
  clic('accRemplacer', function () { $('accInfo').textContent = ''; T.ouvrirDialogue(dlg); $('accCherche').focus(); });
  clic('accTout', function () { var i = feuille().inst; i.updateSelectionFromCoords(0, 0, i.options.data[0].length - 1, i.options.data.length - 1); });

  /* ---------------- boutons relayés vers les autres onglets ---------------- */
  Array.prototype.forEach.call(document.querySelectorAll('#rbP-accueil [data-relais]'), function (b) {
    var cible = $(b.getAttribute('data-relais'));
    b.addEventListener('click', function () { cible.click(); planifier(); });
    if (cible.hasAttribute('aria-pressed')) {
      new MutationObserver(function () { b.setAttribute('aria-pressed', cible.getAttribute('aria-pressed')); })
        .observe(cible, { attributes: true, attributeFilter: ['aria-pressed'] });
    }
  });

  /* ---------------- état des boutons selon la cellule active ---------------- */
  function presse(id, oui) { $(id).setAttribute('aria-pressed', oui ? 'true' : 'false'); }
  function majEtat() {
    var c = premiere(), m = c ? lireProps(c) : {}, deco = m['text-decoration-line'] || '';
    presse('btnGras', m['font-weight']); presse('btnItalique', m['font-style']);
    presse('accSouligne', deco.indexOf('underline') >= 0); presse('accBarre', deco.indexOf('line-through') >= 0);
    presse('accHaut', m['vertical-align'] === 'top'); presse('accMilieu', m['vertical-align'] === 'middle'); presse('accBas', m['vertical-align'] === 'bottom');
    presse('accRetour', m['white-space']); presse('accFiltre', feuille() && feuille().el.querySelector('td[data-filtre]'));
    $('accTaille').value = parseInt(m['font-size'], 10) || 11;
    var police = (m['font-family'] || 'Calibri').split(',')[0].replace(/"/g, '');
    $('accPolice').value = police;
    $('accFormat').value = (m.format || '').split('|')[0];
  }

  /* ---------------- dessin : formats, conditions, fusions ---------------- */
  var attente = false;
  var MOTS = { 'true': 'VRAI', 'false': 'FAUX', '#VALUE!': '#VALEUR!', '#NAME?': '#NOM?', '#NUM!': '#NOMBRE!' };
  function enFrancais(t) {
    if (MOTS.hasOwnProperty(t)) { return MOTS[t]; }
    if (!/^-?\d+\.\d+(e[+-]?\d+)?$/i.test(t)) { return null; }
    return String(Number(Number(t).toPrecision(12))).replace('.', ',');
  }
  function dessiner() {
    attente = false;
    T.feuilles.forEach(function (f) {
      f.inst.rows.forEach(function (tr) {
        var c = tr.querySelector('td[data-haut]');
        if (c) { tr.style.height = parseInt(c.getAttribute('data-haut'), 10) + 'px'; tr.setAttribute('data-acc-h', '1'); }
        else if (tr.hasAttribute('data-acc-h')) { tr.style.height = ''; tr.removeAttribute('data-acc-h'); }
      });
      Array.prototype.forEach.call(f.el.querySelectorAll('td.acc-couvert'), function (c) { c.classList.remove('acc-couvert'); });
      Array.prototype.forEach.call(f.el.querySelectorAll('tbody td[colspan], tbody td[rowspan]'), function (c) { c.removeAttribute('colspan'); c.removeAttribute('rowspan'); });
      Array.prototype.forEach.call(f.el.querySelectorAll('tbody td[data-x]'), function (c) {
        var texte = c.textContent, fmt = c.getAttribute('data-fmt'), aff = null;
        var formuleVisible = texte.charAt(0) === '=';
        if (fmt && texte && !formuleVisible) { aff = formater(fmt, texte); }
        if (aff === null && (c.hasAttribute('data-pos') || c.hasAttribute('data-angle')) && texte) { aff = texte; }
        if (aff === null || c.querySelector('input,textarea')) { c.removeAttribute('data-affiche'); }
        else if (c.getAttribute('data-affiche') !== aff) { c.setAttribute('data-affiche', aff); }
        // affichage français : virgule décimale, VRAI / FAUX, noms des erreurs
        if (!formuleVisible && !c.querySelector('input,textarea')) {
          var fr = aff === null ? enFrancais(texte) : null;
          if (fr !== null) { aff = fr; if (c.getAttribute('data-affiche') !== aff) { c.setAttribute('data-affiche', aff); } }
        }
        var couleur = c.hasAttribute('data-mfc') ? remplit(c.getAttribute('data-mfc'), texte) : '';
        ['rouge', 'jaune', 'vert'].forEach(function (k) { c.classList.toggle('acc-mfc-' + k, k === couleur); });
      });
      fusions(f).forEach(function (p) {
        var x, y;
        p.c.setAttribute('colspan', p.x2 - p.x1 + 1); p.c.setAttribute('rowspan', p.y2 - p.y1 + 1);
        for (y = p.y1; y <= p.y2; y++) {
          for (x = p.x1; x <= p.x2; x++) { if ((x !== p.x1 || y !== p.y1) && td(f, x, y)) { td(f, x, y).classList.add('acc-couvert'); } }
        }
      });
      appliquerFiltre(f);
    });
  }
  function planifier() { if (!attente) { attente = true; window.requestAnimationFrame(dessiner); } }

  // toute modification de la grille (saisie, recalcul, collaboration, ouverture de fichier) relance le dessin
  new MutationObserver(planifier).observe($('feuilles'), {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-fmt', 'data-mfc', 'data-pos', 'data-fusion', 'data-haut', 'data-filtre', 'data-angle']
  });
  $('rbHaut').addEventListener('keydown', function (e) { if (e.target.tagName === 'SELECT') { e.stopPropagation(); } });
  T.on('selection', majEtat);
  T.on('actif', function () { planifier(); majEtat(); });
  T.on('pret', planifier);
})();
