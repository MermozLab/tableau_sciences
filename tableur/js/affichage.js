/* Onglet « Affichage ». Réglages propres à chaque navigateur : ils ne modifient ni le classeur
 * des autres élèves ni le fichier .xlsx. Les macros enregistrent des valeurs et des styles, jamais du code. */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T) { return; }
  var U = T.util, CLE = 'mermozlab-tableur-affichage', racine = document.documentElement;
  function $(id) { return document.getElementById(id); }
  function lire(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  var DEFAUT = { zoom: 100, theme: 'clair', docSombre: false, formule: true, entetes: true, quadrillage: true, zeros: true,
    outils: true, combine: false, gauche: false, droit: true, sauts: false, fige: {}, vues: {}, macros: {} };
  var S = lire(CLE, {});
  Object.keys(DEFAUT).forEach(function (k) { if (S[k] === undefined) { S[k] = JSON.parse(JSON.stringify(DEFAUT[k])); } });
  function sauver() { try { localStorage.setItem(CLE, JSON.stringify(S)); } catch (e) { /* ok */ } }

  var gauche = document.createElement('nav');
  gauche.className = 'aff-gauche'; gauche.setAttribute('aria-label', 'Feuilles');
  var bas = document.createElement('div');

  /* ---------- menus : une simple liste dans un <dialog> ---------- */
  var dlg = document.createElement('dialog');
  function menu(titre, choix) {
    dlg.innerHTML = '';
    var h = document.createElement('h2'); h.textContent = titre; dlg.appendChild(h);
    choix.concat([['Fermer', function () {}]]).forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c[0];
      b.style.cssText = 'display:block;width:100%;margin:4px 0;text-align:left';
      b.addEventListener('click', function () { dlg.close(); c[1](); });
      dlg.appendChild(b);
    });
    T.ouvrirDialogue(dlg);
  }

  /* ---------- dessin sur la grille ---------- */
  function nettoyer(f) {
    Array.prototype.forEach.call(f.el.querySelectorAll('.aff-fl,.aff-fc,.aff-fin-l,.aff-fin-c,.aff-pl,.aff-pc,.aff-zero'), function (c) {
      c.classList.remove('aff-fl', 'aff-fc', 'aff-fin-l', 'aff-fin-c', 'aff-pl', 'aff-pc', 'aff-zero');
    });
  }
  function figer(f) {
    var v = S.fige[f.id], inst = f.inst, y, x, haut, g;
    if (!v) { return; }
    haut = S.entetes ? inst.thead.offsetHeight : 0;
    for (y = 0; y < Math.min(v.l, inst.rows.length); y++) {
      inst.records[y].concat(inst.rows[y].cells[0]).forEach(function (td) {
        td.classList.add('aff-fl'); td.style.setProperty('--aff-haut', haut + 'px');
        if (y === v.l - 1) { td.classList.add('aff-fin-l'); }
      });
      haut += inst.rows[y].offsetHeight;
    }
    g = S.entetes ? inst.rows[0].cells[0].offsetWidth : 0;
    for (x = 0; x < v.c; x++) {
      for (y = 0; y < inst.rows.length; y++) {
        var td = inst.records[y][x]; if (!td) { continue; }
        td.classList.add('aff-fc'); td.style.setProperty('--aff-gauche', g + 'px');
        if (x === v.c - 1) { td.classList.add('aff-fin-c'); }
      }
      g += inst.records[0][x] ? inst.records[0][x].offsetWidth : 0;
    }
  }
  function sauts(f) {   // limites de page d'après le papier et l'orientation de « Mise en page »
    var m = lire('mermozlab-tableur-mep', {}), P = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
    var p = P[m.papier] || P.A4, pays = m.orient === 'paysage', k = 96 / 25.4, inst = f.inst;
    var W = ((pays ? p[1] : p[0]) - 20) * k, H = ((pays ? p[0] : p[1]) - 20) * k, cumul = 0, i, w;
    for (i = 0; i < inst.rows.length; i++) {
      cumul += inst.rows[i].offsetHeight;
      if (cumul > H && i) { inst.records[i - 1].forEach(function (td) { td.classList.add('aff-pl'); }); cumul = inst.rows[i].offsetHeight; }
    }
    cumul = 0;
    for (i = 0; i < inst.records[0].length; i++) {
      w = inst.records[0][i].offsetWidth; cumul += w;
      if (cumul > W && i) { inst.records.forEach(function (l) { l[i - 1].classList.add('aff-pc'); }); cumul = w; }
    }
  }
  var attente = false;
  function planifier() { if (!attente) { attente = true; requestAnimationFrame(dessiner); } }
  function dessiner() {
    attente = false;
    var f = T.feuilleActive(); if (!f || !f.inst) { return; }
    nettoyer(f); figer(f);
    if (S.sauts) { sauts(f); }
    if (!S.zeros) {
      f.inst.records.forEach(function (l) {
        l.forEach(function (td) { if (/^\s*-?0([.,]0+)?\s*(€|%)?\s*$/.test(td.getAttribute('data-affiche') || td.textContent)) { td.classList.add('aff-zero'); } });
      });
    }
  }

  function zoomer() {
    var z = S.zoom / 100, zone = $('feuilles');
    T.feuilles.forEach(function (f) {
      f.el.style.zoom = z;
      if (f.inst && f.inst.content) {
        f.inst.content.style.maxHeight = Math.max(120, zone.clientHeight - 2) / z + 'px';
        f.inst.content.style.width = Math.max(200, zone.clientWidth) / z + 'px';
      }
    });
  }
  function listeFeuilles() {
    gauche.innerHTML = '';
    T.feuilles.forEach(function (f, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = f.nom;
      b.setAttribute('aria-current', i === T.actif ? 'true' : 'false');
      b.addEventListener('click', function () { T.activer(i); });
      gauche.appendChild(b);
    });
  }

  var CASES = { affFormule: 'formule', affEntetes: 'entetes', affQuadrillage: 'quadrillage', affZeros: 'zeros',
    affOutils: 'outils', affCombine: 'combine', affGauche: 'gauche', affDroit: 'droit' };

  function appliquer() {
    [['formule', 'aff-sans-formule'], ['entetes', 'aff-sans-entetes'], ['quadrillage', 'aff-sans-quadrillage'], ['zeros', 'aff-sans-zeros'],
     ['droit', 'aff-sans-droit'], ['outils', 'aff-replie']].forEach(function (p) { racine.classList.toggle(p[1], !S[p[0]]); });
    racine.classList.toggle('aff-sombre', S.theme === 'sombre');
    racine.classList.toggle('aff-doc-sombre', S.docSombre);
    Object.keys(CASES).forEach(function (id) { $(id).checked = S[CASES[id]]; });
    $('affZoom').value = S.zoom;
    $('affNormal').setAttribute('aria-pressed', String(!S.sauts));
    $('affSauts').setAttribute('aria-pressed', String(S.sauts));
    $('affDocSombre').disabled = S.theme !== 'sombre';
    $('affDocSombre').setAttribute('aria-pressed', String(S.docSombre));
    $('affFermer').disabled = !S.vue;
    gauche.hidden = !S.gauche;
    var statut = $('statut');
    if (S.combine) { bas.appendChild(statut); } else { document.querySelector('.rb-droite').prepend(statut); }
    T.ajusterTaille(); zoomer(); listeFeuilles(); planifier(); sauver();
  }

  /* ---------- vues de feuille : réglages d'affichage enregistrés sous un nom ---------- */
  var REGLAGES = ['zoom', 'formule', 'entetes', 'quadrillage', 'zeros', 'sauts', 'fige'];
  function copie(src, dest) { REGLAGES.forEach(function (k) { if (src[k] !== undefined) { dest[k] = JSON.parse(JSON.stringify(src[k])); } }); }
  function nouvelleVue() {
    var n = window.prompt('Nom de la vue :', 'Vue ' + (Object.keys(S.vues).length + 1));
    if (!n) { return; }
    if (!S.vue) { S.avant = {}; copie(S, S.avant); }
    S.vues[n] = {}; copie(S, S.vues[n]); S.vue = n; appliquer(); T.dire('Vue « ' + n + ' » enregistrée', 3000);
  }
  function choisirVue() {
    var noms = Object.keys(S.vues);
    if (!noms.length) { T.dire('Aucune vue : utilisez « Nouveau »', 3000); return; }
    menu('Affichage de feuille', noms.map(function (n) {
      return [(S.vue === n ? '✓ ' : '') + n, function () { if (!S.vue) { S.avant = {}; copie(S, S.avant); } copie(S.vues[n], S); S.vue = n; appliquer(); }];
    }));
  }

  /* ---------- macros : différences de cellules, rejouées à partir de la cellule active ---------- */
  var rec = null;   // { pas, repere, origine, pause }
  function photo() {
    var f = T.feuilleActive(), o = {};
    f.inst.options.data.forEach(function (l, y) {
      l.forEach(function (v, x) { var td = f.inst.records[y][x], s = td ? U.sansStructure(U.lireStyle(td)) : ''; if (v !== '' || s) { o[y + ',' + x] = [v, s]; } });
    });
    return o;
  }
  function relever() {
    var apres = photo(), cles = Object.keys(apres).concat(Object.keys(rec.repere));
    cles.filter(function (k, i) { return cles.indexOf(k) === i; }).forEach(function (k) {
      var a = rec.repere[k] || ['', ''], b = apres[k] || ['', ''], p = k.split(',');
      if (a[0] !== b[0] || a[1] !== b[1]) { rec.pas.push([p[0] - rec.origine.y1, p[1] - rec.origine.x1, b[0], b[1]]); }
    });
  }
  function enregistrer() {
    var b = $('affEnr');
    if (!rec) {
      rec = { pas: [], repere: photo(), origine: T.selection() || { x1: 0, y1: 0 }, feuille: T.feuilleActive().id, pause: false };
      b.querySelector('span').textContent = 'Arrêter l’enregistrement'; $('affPause').disabled = false;
      T.dire('Enregistrement de la macro en cours…'); return;
    }
    if (!rec.pause) {
      if (rec.feuille !== T.feuilleActive().id) { T.dire('Revenez sur la feuille de départ pour arrêter la macro', 4000); return; }
      relever();
    }
    var pas = rec.pas; rec = null;
    b.querySelector('span').textContent = 'Enregistrer une macro'; $('affPause').disabled = true; $('affPause').setAttribute('aria-pressed', 'false');
    if (!pas.length) { T.dire('Macro vide : rien à enregistrer', 3000); return; }
    var n = window.prompt('Nom de la macro :', 'Macro ' + (Object.keys(S.macros).length + 1));
    if (n) { S.macros[n] = pas; sauver(); T.dire('Macro « ' + n + ' » enregistrée', 3000); }
  }
  function pause() {
    if (!rec) { return; }
    if (rec.feuille !== T.feuilleActive().id) { T.dire('Revenez sur la feuille de départ', 4000); return; }
    if (rec.pause) { rec.repere = photo(); } else { relever(); }
    rec.pause = !rec.pause; $('affPause').setAttribute('aria-pressed', String(rec.pause));
    T.dire(rec.pause ? 'Enregistrement en pause' : 'Enregistrement repris', 3000);
  }
  function jouer(n) {
    var s = T.selection(), f = T.feuilleActive(); if (!s) { return; }
    T.action(function () {
      S.macros[n].forEach(function (p) {
        var y = s.y1 + p[0], x = s.x1 + p[1], v = p[2];
        if (y < 0 || x < 0) { return; }
        T.definirCellule(f, y, x, v); T.definirStyle(f, y, x, p[3]);
      });
      T.recalculer(f);
    });
    T.emit('modif', f);
  }
  function macros() {
    var noms = Object.keys(S.macros);
    if (!noms.length) { T.dire('Aucune macro : utilisez « Enregistrer une macro »', 4000); return; }
    menu('Macros (à partir de la cellule active)', noms.map(function (n) { return ['▶ ' + n, function () { jouer(n); }]; })
      .concat(noms.map(function (n) { return ['Supprimer ' + n, function () { delete S.macros[n]; sauver(); }]; })));
  }

  function volets() {
    var f = T.feuilleActive(), s = T.selection() || { x1: 0, y1: 0 };
    function fixer(l, c) { return function () { if (l || c) { S.fige[f.id] = { l: l, c: c }; } else { delete S.fige[f.id]; } appliquer(); }; }
    menu('Figer les volets', [['Figer à la cellule active', fixer(Math.min(s.y1, 20), Math.min(s.x1, 10))],
      ['Figer la ligne supérieure', fixer(1, 0)], ['Figer la première colonne', fixer(0, 1)], ['Libérer les volets', fixer(0, 0)]]);
  }

  function brancher() {
    var main = document.querySelector('main'), onglets = $('onglets');
    main.insertBefore(gauche, main.firstChild);
    bas.className = 'aff-bas'; onglets.parentNode.insertBefore(bas, onglets); bas.appendChild(onglets);
    document.body.appendChild(dlg);
    var clic = function (id, fn) { $(id).addEventListener('click', fn); };
    ['Copier', 'Couper', 'Coller', 'Pinceau'].forEach(function (n) { clic('aff' + n, function () { $('btn' + n).click(); }); });
    clic('affVues', choisirVue); clic('affNouveau', nouvelleVue);
    clic('affFermer', function () { copie(S.avant || DEFAUT, S); S.vue = null; appliquer(); });
    clic('affNormal', function () { S.sauts = false; appliquer(); });
    clic('affSauts', function () { S.sauts = true; appliquer(); });
    clic('affTheme', function () {
      menu('Thème d’interface', [['Clair', function () { S.theme = 'clair'; S.docSombre = false; appliquer(); }],
        ['Sombre', function () { S.theme = 'sombre'; appliquer(); }]]);
    });
    clic('affDocSombre', function () { S.docSombre = !S.docSombre; appliquer(); });
    clic('affVolets', volets); clic('affMacros', macros); clic('affEnr', enregistrer); clic('affPause', pause);
    $('affZoom').addEventListener('change', function () { S.zoom = +this.value; appliquer(); });
    Object.keys(CASES).forEach(function (id) { $(id).addEventListener('change', function () { S[CASES[id]] = this.checked; appliquer(); }); });
    var haut = $('rbHaut');
    haut.querySelector('.rb-onglets').addEventListener('click', function () { haut.classList.add('aff-ouvert'); if (!S.outils) { T.ajusterTaille(); zoomer(); } });
    main.addEventListener('mousedown', function () { if (!S.outils && haut.classList.contains('aff-ouvert')) { haut.classList.remove('aff-ouvert'); T.ajusterTaille(); zoomer(); } });
    new MutationObserver(planifier).observe($('feuilles'), { subtree: true, childList: true, characterData: true });
    window.addEventListener('resize', zoomer);
    T.on('actif', function () { zoomer(); listeFeuilles(); planifier(); });
    T.on('modif', function () { listeFeuilles(); planifier(); });
    appliquer();
  }
  T.on('pret', brancher);
})();
