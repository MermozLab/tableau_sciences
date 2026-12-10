/* Onglet « Mise en page » du tableur Mermoz Lab : marges, orientation, taille du papier, zone d'impression,
 * sauts de page, mise à l'échelle, titres à imprimer, quadrillage, en-têtes, feuille de droite à gauche,
 * ordre et alignement des objets, couleurs des graphiques.
 * S'appuie sur window.Tableur sans modifier le noyau : évènements « actif », « modif », « pret » et impression.
 * Les réglages sont gardés dans ce navigateur (localStorage) ; ils sont aussi écrits dans le fichier .xlsx exporté.
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T) { return; }

  var CLE = 'mermozlab-tableur-mep';
  var CLE_PAL = 'mermozlab-tableur-palette';
  var PAPIERS = {
    A4: { nom: 'A4', w: 210, h: 297, css: 'A4', xl: 9 },
    A3: { nom: 'A3', w: 297, h: 420, css: 'A3', xl: 8 },
    A5: { nom: 'A5', w: 148, h: 210, css: 'A5', xl: 11 },
    Letter: { nom: 'Lettre (US)', w: 215.9, h: 279.4, css: 'letter', xl: 1 },
    Legal: { nom: 'Légal (US)', w: 215.9, h: 355.6, css: 'legal', xl: 5 }
  };
  var MARGES = {
    normal: { nom: 'Normales', t: 19.1, b: 19.1, l: 17.8, r: 17.8 },
    etroit: { nom: 'Étroites', t: 19.1, b: 19.1, l: 6.4, r: 6.4 },
    large: { nom: 'Larges', t: 25.4, b: 25.4, l: 25.4, r: 25.4 }
  };
  var PALETTES = {
    access: { nom: 'Accessible (daltonisme)', c: ['#0072B2', '#E69F00', '#009E73', '#D55E00', '#CC79A7', '#56B4E9', '#F0E442', '#6c757d'] },
    mermoz: { nom: 'Mermoz Lab (bleu et vert)', c: ['#446eca', '#3a8056', '#E69F00', '#D55E00', '#56B4E9', '#CC79A7', '#F0E442', '#6c757d'] },
    vif: { nom: 'Vives', c: ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#46a8a8', '#f032e6', '#808000'] },
    pastel: { nom: 'Pastel', c: ['#7fb2d6', '#8fcf8f', '#f2b97c', '#c3a6d9', '#f1a3a3', '#a9d8c8', '#f0dc7a', '#c4c4c4'] },
    gris: { nom: 'Niveaux de gris', c: ['#111111', '#4d4d4d', '#808080', '#a6a6a6', '#c8c8c8', '#2b2b2b', '#6b6b6b', '#e0e0e0'] }
  };

  /* ---------------- état ---------------- */
  var S = lire();
  function defaut() {
    return { marges: null, perso: { t: 19.1, b: 19.1, l: 17.8, r: 17.8 }, orient: 'portrait', papier: 'A4',
      echelle: { mode: 'pct', pct: 100 }, quadrillage: true, entetes: true, feuilles: {} };
  }
  function lire() {
    var d = defaut(), o = null;
    try { o = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (e) { o = null; }
    if (o && typeof o === 'object') {
      Object.keys(d).forEach(function (k) { if (o[k] !== undefined && o[k] !== null) { d[k] = o[k]; } });
      if (!PAPIERS[d.papier]) { d.papier = 'A4'; }
      if (d.orient !== 'paysage') { d.orient = 'portrait'; }
    }
    if (!d.feuilles || typeof d.feuilles !== 'object') { d.feuilles = {}; }
    return d;
  }
  function sauver() { try { localStorage.setItem(CLE, JSON.stringify(S)); } catch (e) { /* ok */ } }
  function fiche(f) {
    var k = f ? f.id : '_';
    if (!S.feuilles[k]) { S.feuilles[k] = { zone: null, sauts: [], titres: 0, rtl: false }; }
    return S.feuilles[k];
  }

  /* ---------------- utilitaires ---------------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (html !== undefined) { e.innerHTML = html; }
    return e;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function dire(msg, ms) { if (T.dire) { T.dire(msg, ms || 3500); } }
  function lettres(x) {
    var s = '', r;
    x = x + 1;
    while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); }
    return s;
  }
  function adr(x, y) { return lettres(x) + (y + 1); }
  function nombre(v, def) { v = parseFloat(String(v).replace(',', '.')); return isFinite(v) ? v : def; }
  function feuille() { return T.feuilleActive ? T.feuilleActive() : null; }
  function marges() { return S.marges === 'perso' ? S.perso : (MARGES[S.marges] || null); }
  function dimsPage() {
    var p = PAPIERS[S.papier] || PAPIERS.A4;
    return S.orient === 'paysage' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
  }

  /* ---------------- menus déroulants ---------------- */
  var menuOuvert = null;
  function fermerMenu() {
    var m = menuOuvert;
    if (!m) { return; }
    menuOuvert = null;
    document.removeEventListener('mousedown', m.hors, true);
    document.removeEventListener('keydown', m.clavier, true);
    if (m.noeud.parentNode) { m.noeud.parentNode.removeChild(m.noeud); }
    m.bouton.setAttribute('aria-expanded', 'false');
  }
  function menu(bouton, items) {
    if (menuOuvert && menuOuvert.bouton === bouton) { fermerMenu(); return; }
    fermerMenu();
    var n = el('div', 'ins-menu mep-menu'), r, m;
    n.setAttribute('role', 'menu');
    items.forEach(function (it) {
      if (it.sep) { n.appendChild(el('hr')); return; }
      if (it.titre) { n.appendChild(el('div', 'ins-menu-titre', esc(it.titre))); return; }
      var b = el('button', 'ins-menu-item',
        '<span class="mep-coche" aria-hidden="true">' + (it.coche ? '✓' : '') + '</span>' +
        (it.icone ? '<span class="ins-menu-ico">' + it.icone + '</span>' : '') + '<span>' + esc(it.label) + '</span>');
      b.type = 'button'; b.setAttribute('role', 'menuitem');
      if (it.coche) { b.setAttribute('aria-current', 'true'); }
      if (it.inactif) { b.disabled = true; }
      b.addEventListener('click', function () { fermerMenu(); it.action(); });
      n.appendChild(b);
    });
    document.body.appendChild(n);
    r = bouton.getBoundingClientRect();
    n.style.left = Math.max(4, Math.min(r.left, window.innerWidth - n.offsetWidth - 6)) + 'px';
    n.style.top = (r.bottom + 2) + 'px';
    m = { noeud: n, bouton: bouton };
    m.hors = function (e) { if (!n.contains(e.target) && !bouton.contains(e.target)) { fermerMenu(); } };
    m.clavier = function (e) {
      var b, i;
      if (e.key === 'Escape') { e.preventDefault(); fermerMenu(); bouton.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { return; }
      b = Array.prototype.slice.call(n.querySelectorAll('button:not(:disabled)'));
      i = b.indexOf(document.activeElement);
      if (!b.length) { return; }
      e.preventDefault();
      i = e.key === 'ArrowDown' ? (i + 1) % b.length : (i - 1 + b.length) % b.length;
      b[i].focus();
    };
    bouton.setAttribute('aria-expanded', 'true');
    menuOuvert = m;
    setTimeout(function () {
      if (menuOuvert !== m) { return; }
      document.addEventListener('mousedown', m.hors, true);
      document.addEventListener('keydown', m.clavier, true);
      var p = n.querySelector('button:not(:disabled)');
      if (p) { p.focus(); }
    }, 0);
  }

  /* ---------------- boîtes de dialogue ---------------- */
  function dialogue(id, titre, corps, ok) {
    var d = el('dialog', 'ins-dlg');
    d.id = id;
    d.innerHTML = '<form method="dialog"><h2>' + esc(titre) + '</h2>' + corps +
      '<p class="erreur" role="alert" hidden></p>' +
      '<div class="boutons"><button type="button" data-fermer>Annuler</button><button type="submit" class="principal">' + esc(ok) + '</button></div></form>';
    ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste', 'mousedown', 'touchstart'].forEach(function (evt) {
      d.addEventListener(evt, function (e) { e.stopPropagation(); });
    });
    d.querySelector('[data-fermer]').addEventListener('click', function () { d.close(); });
    document.body.appendChild(d);
    return d;
  }
  function erreur(d, msg) {
    var p = d.querySelector('.erreur');
    if (!msg) { p.hidden = true; return; }
    p.textContent = msg; p.hidden = false;
  }
  function ouvrir(d) { erreur(d, ''); T.ouvrirDialogue(d); }
  function soumettre(d, fn) { d.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); fn(); }); }

  var dMarges = null, dEchelle = null, dTitres = null;

  function ouvrirMargesPerso() {
    if (!dMarges) {
      dMarges = dialogue('mepDlgMarges', 'Marges personnalisées',
        '<p class="aide">Valeurs en millimètres (de 0 à 100).</p>' +
        '<label>Haut <input type="text" id="mepMt" inputmode="decimal" autocomplete="off"></label>' +
        '<label>Bas <input type="text" id="mepMb" inputmode="decimal" autocomplete="off"></label>' +
        '<label>Gauche <input type="text" id="mepMl" inputmode="decimal" autocomplete="off"></label>' +
        '<label>Droite <input type="text" id="mepMr" inputmode="decimal" autocomplete="off"></label>', 'Valider');
      soumettre(dMarges, function () {
        var v = { t: nombre($('mepMt').value, NaN), b: nombre($('mepMb').value, NaN), l: nombre($('mepMl').value, NaN), r: nombre($('mepMr').value, NaN) };
        if (['t', 'b', 'l', 'r'].some(function (k) { return !isFinite(v[k]) || v[k] < 0 || v[k] > 100; })) {
          erreur(dMarges, 'Chaque marge doit être un nombre entre 0 et 100 mm.'); return;
        }
        S.perso = v; S.marges = 'perso'; sauver(); dMarges.close(); majPage();
      });
    }
    var m = marges() || MARGES.normal;
    $('mepMt').value = String(m.t).replace('.', ','); $('mepMb').value = String(m.b).replace('.', ',');
    $('mepMl').value = String(m.l).replace('.', ','); $('mepMr').value = String(m.r).replace('.', ',');
    ouvrir(dMarges);
    $('mepMt').focus();
  }

  function ouvrirEchellePerso() {
    if (!dEchelle) {
      dEchelle = dialogue('mepDlgEchelle', 'Échelle personnalisée',
        '<label>Pourcentage de la taille réelle (10 à 400) <input type="text" id="mepPct" inputmode="numeric" autocomplete="off"></label>', 'Valider');
      soumettre(dEchelle, function () {
        var p = Math.round(nombre($('mepPct').value, NaN));
        if (!isFinite(p) || p < 10 || p > 400) { erreur(dEchelle, 'Tapez un nombre entre 10 et 400.'); return; }
        S.echelle = { mode: 'pct', pct: p }; sauver(); dEchelle.close(); majPage();
      });
    }
    $('mepPct').value = String(S.echelle.mode === 'pct' ? S.echelle.pct : 100);
    ouvrir(dEchelle);
    $('mepPct').focus();
  }

  function ouvrirTitres() {
    if (!dTitres) {
      dTitres = dialogue('mepDlgTitres', 'Titres à imprimer',
        '<label>Nombre de lignes du haut à répéter sur chaque page (0 pour aucune) <input type="text" id="mepNbTitres" inputmode="numeric" autocomplete="off"></label>' +
        '<p class="aide">Les lignes sont reprises depuis la ligne 1, en haut de chaque page imprimée.</p>', 'Valider');
      soumettre(dTitres, function () {
        var n = Math.round(nombre($('mepNbTitres').value, NaN)), f = feuille();
        if (!isFinite(n) || n < 0 || n > 20) { erreur(dTitres, 'Tapez un nombre entre 0 et 20.'); return; }
        if (f) { fiche(f).titres = n; sauver(); }
        dTitres.close(); majBoutons();
      });
    }
    $('mepNbTitres').value = String(fiche(feuille()).titres || 0);
    ouvrir(dTitres);
    $('mepNbTitres').focus();
  }

  /* ---------------- actions de l'onglet ---------------- */
  function actionMarges(btn) {
    var cle = S.marges, items = Object.keys(MARGES).map(function (k) {
      var m = MARGES[k];
      return { label: m.nom + '  (haut/bas ' + m.t + ' mm, côtés ' + m.l + ' mm)', coche: cle === k, action: function () { S.marges = k; sauver(); majPage(); } };
    });
    items.unshift({ label: 'Réglage du navigateur', coche: !cle, action: function () { S.marges = null; sauver(); majPage(); } });
    items.push({ sep: true });
    items.push({ label: 'Marges personnalisées…', coche: cle === 'perso', action: ouvrirMargesPerso });
    menu(btn, items);
  }
  function actionOrientation(btn) {
    menu(btn, [
      { label: 'Portrait', coche: S.orient === 'portrait', action: function () { S.orient = 'portrait'; sauver(); majPage(); } },
      { label: 'Paysage', coche: S.orient === 'paysage', action: function () { S.orient = 'paysage'; sauver(); majPage(); } }
    ]);
  }
  function actionTaille(btn) {
    menu(btn, Object.keys(PAPIERS).map(function (k) {
      var p = PAPIERS[k];
      return { label: p.nom + '  (' + p.w + ' × ' + p.h + ' mm)', coche: S.papier === k, action: function () { S.papier = k; sauver(); majPage(); } };
    }));
  }
  function actionZone(btn) {
    var f = feuille(), z = f && fiche(f).zone;
    menu(btn, [
      { label: 'Définir la zone d\'impression', action: function () {
        var s = T.selection ? T.selection() : null;
        if (!f || !s) { dire('Sélectionnez d\'abord les cellules à imprimer'); return; }
        fiche(f).zone = { x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }; sauver(); majPage();
        dire('Zone d\'impression : ' + adr(s.x1, s.y1) + ':' + adr(s.x2, s.y2));
      } },
      { label: 'Effacer la zone d\'impression' + (z ? ' (' + adr(z.x1, z.y1) + ':' + adr(z.x2, z.y2) + ')' : ''), inactif: !z, action: function () {
        fiche(f).zone = null; sauver(); majPage(); dire('Zone d\'impression effacée');
      } }
    ]);
  }
  function actionSauts(btn) {
    var f = feuille(), fi = f && fiche(f), s = T.selection ? T.selection() : null, y = s ? s.y1 : -1;
    menu(btn, [
      { label: 'Insérer un saut de page au-dessus de la ligne sélectionnée', action: function () {
        if (!f || y < 1) { dire('Sélectionnez une cellule sous la ligne 1 : le saut se place au-dessus de la ligne choisie'); return; }
        if (fi.sauts.indexOf(y) < 0) { fi.sauts.push(y); fi.sauts.sort(function (a, b) { return a - b; }); }
        sauver(); marquerSauts();
      } },
      { label: 'Supprimer le saut de page de cette ligne', inactif: !fi || fi.sauts.indexOf(y) < 0, action: function () {
        fi.sauts = fi.sauts.filter(function (v) { return v !== y; }); sauver(); marquerSauts();
      } },
      { label: 'Réinitialiser tous les sauts de page', inactif: !fi || !fi.sauts.length, action: function () {
        fi.sauts = []; sauver(); marquerSauts();
      } }
    ]);
  }
  function actionEchelle(btn) {
    var e = S.echelle;
    function pct(p) { return { label: p + ' %', coche: e.mode === 'pct' && e.pct === p, action: function () { S.echelle = { mode: 'pct', pct: p }; sauver(); majPage(); } }; }
    menu(btn, [
      { label: 'Taille réelle (100 %)', coche: e.mode === 'pct' && e.pct === 100, action: function () { S.echelle = { mode: 'pct', pct: 100 }; sauver(); majPage(); } },
      { label: 'Ajuster toutes les colonnes sur une page', coche: e.mode === 'largeur', action: function () { S.echelle = { mode: 'largeur', pct: 100 }; sauver(); majPage(); } },
      { label: 'Ajuster la feuille sur une seule page', coche: e.mode === 'page', action: function () { S.echelle = { mode: 'page', pct: 100 }; sauver(); majPage(); } },
      { sep: true }, pct(90), pct(80), pct(70), pct(60), pct(50),
      { sep: true },
      { label: 'Échelle personnalisée…', coche: e.mode === 'pct' && [100, 90, 80, 70, 60, 50].indexOf(e.pct) < 0, action: ouvrirEchellePerso }
    ]);
  }
  function actionCouleurs(btn) {
    var cle = null;
    try { cle = localStorage.getItem(CLE_PAL); } catch (e) { cle = null; }
    cle = PALETTES[cle] ? cle : 'access';
    menu(btn, [{ titre: 'Couleurs des graphiques' }].concat(Object.keys(PALETTES).map(function (k) {
      var p = PALETTES[k];
      return {
        label: p.nom, coche: cle === k,
        icone: p.c.slice(0, 4).map(function (c) { return '<span style="display:inline-block;width:10px;height:14px;background:' + c + '"></span>'; }).join(''),
        action: function () { appliquerPalette(k, true); }
      };
    })));
  }
  function appliquerPalette(k, sauvegarder) {
    if (!PALETTES[k]) { return; }
    T.palette = PALETTES[k].c.slice();
    if (sauvegarder) { try { localStorage.setItem(CLE_PAL, k); } catch (e) { /* ok */ } }
    if (T.emit && sauvegarder) { T.emit('graphiques'); T.emit('modif'); }
  }

  /* ---------------- objets flottants (ordre, alignement) ---------------- */
  function api() { return T.objetsApi || null; }
  function objetSelectionne() { var a = api(); return !!(a && a.selection()); }
  function actionAvant(btn) {
    menu(btn, [
      { label: 'Mettre au premier plan', action: function () { api().ordre('premier'); } },
      { label: 'Déplacer vers l\'avant', action: function () { api().ordre('avant'); } }
    ]);
  }
  function actionArriere(btn) {
    menu(btn, [
      { label: 'Mettre en arrière-plan', action: function () { api().ordre('arriere-plan'); } },
      { label: 'Envoyer vers l\'arrière', action: function () { api().ordre('arriere'); } }
    ]);
  }
  function actionAligner(btn) {
    var A = function (m) { return function () { api().aligner(m); }; };
    menu(btn, [
      { titre: 'Alignement sur la zone visible de la feuille' },
      { label: 'Aligner à gauche', action: A('gauche') }, { label: 'Centrer horizontalement', action: A('centre') },
      { label: 'Aligner à droite', action: A('droite') }, { sep: true },
      { label: 'Aligner en haut', action: A('haut') }, { label: 'Centrer verticalement', action: A('milieu') },
      { label: 'Aligner en bas', action: A('bas') }
    ]);
  }

  /* ---------------- état visuel des boutons ---------------- */
  function majBoutons() {
    var f = feuille(), fi = f ? fiche(f) : null, sel = objetSelectionne(), b;
    ['mepAvant', 'mepArriere', 'mepAligner'].forEach(function (id) { b = $(id); if (b) { b.disabled = !sel; } });
    b = $('mepRtl'); if (b) { b.setAttribute('aria-pressed', fi && fi.rtl ? 'true' : 'false'); }
    b = $('mepZone'); if (b) { b.setAttribute('aria-pressed', fi && fi.zone ? 'true' : 'false'); }
    b = $('mepTitres'); if (b) { b.setAttribute('aria-pressed', fi && fi.titres ? 'true' : 'false'); }
    b = $('mepSauts'); if (b) { b.setAttribute('aria-pressed', fi && fi.sauts.length ? 'true' : 'false'); }
    if ($('mepQuadrillage')) { $('mepQuadrillage').checked = !!S.quadrillage; }
    if ($('mepEntetes')) { $('mepEntetes').checked = !!S.entetes; }
  }
  function planifierBoutons() { setTimeout(majBoutons, 0); }

  /* ---------------- sauts de page et sens de lecture à l'écran ---------------- */
  function marquerSauts() {
    T.feuilles.forEach(function (f) {
      if (!f.inst || !f.inst.rows) { return; }
      var fi = fiche(f);
      f.inst.rows.forEach(function (tr, y) { if (tr) { tr.classList.toggle('mep-saut', fi.sauts.indexOf(y) >= 0); } });
    });
    majBoutons();
  }
  function appliquerSens() {
    T.feuilles.forEach(function (f) {
      if (f.inst && f.inst.el) { f.inst.el.classList.toggle('mep-rtl', !!fiche(f).rtl); }
    });
    majBoutons();
  }
  var timerMarques = null;
  function planifierMarques() {
    clearTimeout(timerMarques);
    timerMarques = setTimeout(function () { marquerSauts(); appliquerSens(); }, 80);
  }

  /* ---------------- impression ---------------- */
  var styleP = null, restes = [];

  function styleMarges() {
    var m = marges();
    return m ? 'margin:' + m.t + 'mm ' + m.r + 'mm ' + m.b + 'mm ' + m.l + 'mm;' : '';
  }
  function majPage() {
    var p = PAPIERS[S.papier] || PAPIERS.A4, css = '@page{size:' + p.css + ' ' + (S.orient === 'paysage' ? 'landscape' : 'portrait') + ';' + styleMarges() + '}';
    if (!styleP) { styleP = el('style'); styleP.id = 'mepPageStyle'; }
    styleP.textContent = css;
    document.head.appendChild(styleP);           // toujours en dernier : ses réglages priment sur ceux d'En-tête/Pied de page
    majBoutons();
  }

  function zoomPour(f) {
    var e = S.echelle, d = dimsPage(), m = marges() || { t: 10, b: 10, l: 10, r: 10 }, tw, th, k = 96 / 25.4, z = 1;
    if (e.mode === 'pct') { return Math.max(0.1, Math.min(4, e.pct / 100)); }
    if (!f || !f.inst || !f.inst.table) { return 1; }
    tw = f.inst.table.getBoundingClientRect().width; th = f.inst.table.getBoundingClientRect().height;
    if (tw > 0) { z = Math.min(z, ((d.w - m.l - m.r) * k) / tw); }
    if (e.mode === 'page' && th > 0) { z = Math.min(z, ((d.h - m.t - m.b) * k) / th); }
    return Math.max(0.1, z * 0.98);
  }

  function avantImpression() {
    var f = feuille(), fi, root = document.documentElement, z, i, y, x, tr, thead, c, zone, inst;
    apresImpression();
    majPage();
    if (!f || !f.inst) { return; }
    inst = f.inst; fi = fiche(f);
    if (!S.quadrillage) { root.classList.add('mep-p-sans-quadrillage'); }
    if (!S.entetes) { root.classList.add('mep-p-sans-entetes'); }

    // titres à imprimer : les premières lignes sont recopiées dans l'en-tête du tableau, que le navigateur répète à chaque page
    if (fi.titres > 0 && inst.thead) {
      thead = inst.thead;
      for (i = 0; i < Math.min(fi.titres, inst.rows.length); i++) {
        tr = inst.rows[i];
        if (!tr || tr.style.display === 'none') { continue; }
        c = tr.cloneNode(true);
        c.classList.add('mep-titre'); c.classList.remove('mep-saut', 'selected');
        Array.prototype.forEach.call(c.querySelectorAll('.highlight, .highlight-selected'), function (n) { n.classList.remove('highlight', 'highlight-selected'); });
        thead.appendChild(c);
        tr.classList.add('mep-titre-orig');
        restes.push(function (cl, orig) { return function () { if (cl.parentNode) { cl.parentNode.removeChild(cl); } orig.classList.remove('mep-titre-orig'); }; }(c, tr));
      }
    }

    // zone d'impression : tout ce qui est hors zone est masqué pendant l'impression
    zone = fi.zone;
    if (zone) {
      for (y = 0; y < inst.rows.length; y++) {
        if ((y < zone.y1 || y > zone.y2) && inst.rows[y] && inst.rows[y].style.display !== 'none') { inst.rows[y].style.display = 'none'; restes.push(function (r) { return function () { r.style.display = ''; }; }(inst.rows[y])); }
      }
      for (x = 0; x < inst.headers.length; x++) {
        if (x >= zone.x1 && x <= zone.x2) { continue; }
        if (inst.headers[x] && inst.headers[x].style.display !== 'none') {
          (function (xx) {
            var cols = [inst.headers[xx], inst.colgroup[xx]], r;
            for (r = 0; r < inst.rows.length; r++) { if (inst.records[r] && inst.records[r][xx]) { cols.push(inst.records[r][xx]); } }
            cols.forEach(function (n) { if (n) { n.style.display = 'none'; } });
            restes.push(function () { cols.forEach(function (n) { if (n) { n.style.display = ''; } }); });
          }(x));
        }
      }
    }

    // mise à l'échelle
    z = zoomPour(f);
    if (z !== 1 && inst.content) {
      inst.content.style.zoom = String(z);
      restes.push(function () { inst.content.style.zoom = ''; });
    }
    restes.push(function () { root.classList.remove('mep-p-sans-quadrillage', 'mep-p-sans-entetes'); });
  }
  function apresImpression() {
    var r;
    while (restes.length) { r = restes.pop(); try { r(); } catch (e) { /* ok */ } }
    document.documentElement.classList.remove('mep-p-sans-quadrillage', 'mep-p-sans-entetes');
  }

  /* ---------------- export .xlsx : réglages de page de chaque feuille ---------------- */
  function brancherExport() {
    var orig = T.exporterInsertion;
    if (!orig || orig.mep) { return; }
    T.exporterInsertion = function (wb, ws, f) {
      var res = orig.apply(T, arguments), fi, m = marges() || MARGES.normal, e = S.echelle, ps;
      try {
        fi = fiche(f);
        ps = {
          orientation: S.orient === 'paysage' ? 'landscape' : 'portrait',
          paperSize: (PAPIERS[S.papier] || PAPIERS.A4).xl,
          margins: { left: m.l / 25.4, right: m.r / 25.4, top: m.t / 25.4, bottom: m.b / 25.4, header: 0.3, footer: 0.3 },
          showGridLines: !!S.quadrillage, showRowColHeaders: !!S.entetes
        };
        if (e.mode === 'largeur') { ps.fitToPage = true; ps.fitToWidth = 1; ps.fitToHeight = 0; }
        else if (e.mode === 'page') { ps.fitToPage = true; ps.fitToWidth = 1; ps.fitToHeight = 1; }
        else { ps.scale = e.pct; }
        if (fi.zone) { ps.printArea = adr(fi.zone.x1, fi.zone.y1) + ':' + adr(fi.zone.x2, fi.zone.y2); }
        if (fi.titres > 0) { ps.printTitlesRow = '1:' + fi.titres; }
        ws.pageSetup = ps;
        if (fi.sauts.length) { fi.sauts.forEach(function (y) { if (ws.getRow(y)) { ws.getRow(y).addPageBreak(); } }); }
        if (fi.rtl) { ws.views = ws.views && ws.views.length ? ws.views : [{}]; ws.views[0].rightToLeft = true; }
      } catch (err) { if (window.console) { console.error(err); } }
      return res;
    };
    T.exporterInsertion.mep = true;
  }

  /* ---------------- branchement ---------------- */
  function lier(id, fn) { var b = $(id); if (b) { b.addEventListener('click', function () { fn(b); }); } }

  function brancher() {
    // boutons qui relaient vers ceux des autres onglets (presse-papiers, en-tête et pied de page)
    Array.prototype.forEach.call(document.querySelectorAll('[data-relais]'), function (b) {
      b.addEventListener('click', function () { var o = $(b.getAttribute('data-relais')); if (o && !o.disabled) { o.click(); } });
    });
    var pinceau = $('btnPinceau'), copie = $('mepRPinceau');
    if (pinceau && copie && window.MutationObserver) {
      new MutationObserver(function () { copie.setAttribute('aria-pressed', pinceau.getAttribute('aria-pressed') || 'false'); })
        .observe(pinceau, { attributes: true, attributeFilter: ['aria-pressed'] });
    }

    lier('mepMarges', actionMarges);
    lier('mepOrientation', actionOrientation);
    lier('mepTaille', actionTaille);
    lier('mepZone', actionZone);
    lier('mepSauts', actionSauts);
    lier('mepEchelle', actionEchelle);
    lier('mepTitres', ouvrirTitres);
    lier('mepCouleurs', actionCouleurs);
    lier('mepAvant', actionAvant);
    lier('mepArriere', actionArriere);
    lier('mepAligner', actionAligner);
    lier('mepRtl', function () {
      var f = feuille(), fi;
      if (!f) { return; }
      fi = fiche(f); fi.rtl = !fi.rtl; sauver(); appliquerSens();
      if (fi.rtl && f.inst && f.inst.content) { f.inst.content.scrollLeft = f.inst.content.scrollWidth; }
      else if (f.inst && f.inst.content) { f.inst.content.scrollLeft = 0; }
    });
    if ($('mepQuadrillage')) { $('mepQuadrillage').addEventListener('change', function () { S.quadrillage = this.checked; sauver(); }); }
    if ($('mepEntetes')) { $('mepEntetes').addEventListener('change', function () { S.entetes = this.checked; sauver(); }); }

    // aucun clic dans l'onglet ne doit piloter la grille
    ['mepGroupe', 'mepCombiner'].forEach(function (id) { var b = $(id); if (b) { b.disabled = true; } });

    document.addEventListener('pointerup', planifierBoutons, true);
    document.addEventListener('keyup', planifierBoutons, true);
    T.on('selection', majBoutons);
    T.on('actif', function () { planifierMarques(); majBoutons(); });
    T.on('modif', planifierMarques);
    T.on('modif-distante', planifierMarques);
  }

  window.addEventListener('beforeprint', avantImpression);
  window.addEventListener('afterprint', apresImpression);

  // palette de couleurs mémorisée
  (function () {
    var k = null;
    try { k = localStorage.getItem(CLE_PAL); } catch (e) { k = null; }
    if (k && PALETTES[k] && k !== 'access') { appliquerPalette(k, false); }
  }());

  brancherExport();
  T.on('pret', function () {
    brancherExport();
    brancher();
    majPage();
    planifierMarques();
  });
})();
