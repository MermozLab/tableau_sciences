/* Ruban (onglets), zone de nom et barre de formule du tableur.
 * S'appuie sur le noyau (js/tableur.js) sans le modifier : événements « selection », « modif », « actif », « pret ».
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T) { return; }
  var CLE = 'mermozlab-tableur-ruban';

  function $(id) { return document.getElementById(id); }

  /* ---------------- onglets du ruban ---------------- */
  var onglets = Array.prototype.slice.call(document.querySelectorAll('.rb-onglet[role="tab"]'));

  function activer(onglet, donnerFocus) {
    onglets.forEach(function (o) {
      var actif = o === onglet, panneau = $(o.getAttribute('aria-controls'));
      o.setAttribute('aria-selected', actif ? 'true' : 'false');
      o.tabIndex = actif ? 0 : -1;
      if (panneau) { panneau.hidden = !actif; }
    });
    try { sessionStorage.setItem(CLE, onglet.id); } catch (e) { /* ok */ }
    if (donnerFocus) { onglet.focus(); }
  }

  onglets.forEach(function (o, i) {
    o.addEventListener('click', function () { activer(o, false); });
    o.addEventListener('keydown', function (e) {
      var k = e.key, cible = null;
      if (k === 'ArrowRight') { cible = onglets[(i + 1) % onglets.length]; }
      else if (k === 'ArrowLeft') { cible = onglets[(i - 1 + onglets.length) % onglets.length]; }
      else if (k === 'Home') { cible = onglets[0]; }
      else if (k === 'End') { cible = onglets[onglets.length - 1]; }
      if (cible) { e.preventDefault(); activer(cible, true); }
    });
  });

  var memo = null;
  try { memo = sessionStorage.getItem(CLE); } catch (e) { memo = null; }
  activer(onglets.filter(function (o) { return o.id === memo; })[0] || $('rbT-accueil') || onglets[0], false);

  // Entrée, Espace et flèches sur un bouton du ruban ne doivent pas piloter la grille (édition de la cellule, déplacement)
  var TOUCHES = { Enter: 1, ' ': 1, ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Home: 1, End: 1 };
  $('rbHaut').addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'BUTTON' && TOUCHES[e.key] && !e.ctrlKey && !e.metaKey) { e.stopPropagation(); }
  });

  /* ---------------- accès rapide ---------------- */
  $('rbEnregistrer').addEventListener('click', function () { if (T.exporterXlsx) { T.exporterXlsx(); } });

  /* ---------------- zone de nom + barre de formule ---------------- */
  var nom = $('rbNom'), saisie = $('rbFormule');

  function lettres(x) {
    var s = '', r;
    x = x + 1;
    while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); }
    return s;
  }
  function indexColonne(l) {
    var n = 0, i;
    l = l.toUpperCase();
    for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); }
    return n - 1;
  }
  function adresse(x, y) { return lettres(x) + (y + 1); }

  function maj(forcer) {
    var f = T.feuilleActive(), s = T.selection ? T.selection() : null, d, v;
    if (!f || !f.inst || !s) { if (forcer) { nom.value = ''; saisie.value = ''; } return; }
    if (forcer || document.activeElement !== nom) {
      nom.value = adresse(s.x1, s.y1) + ((s.x2 > s.x1 || s.y2 > s.y1) ? ':' + adresse(s.x2, s.y2) : '');
    }
    if (forcer || document.activeElement !== saisie) {
      d = f.inst.options && f.inst.options.data;
      v = d && d[s.y1] ? d[s.y1][s.x1] : '';
      saisie.value = (v === null || v === undefined) ? '' : T.util.versLocal(String(v));
    }
  }

  function valider() {
    var f = T.feuilleActive(), s = T.selection ? T.selection() : null, inst, y;
    if (!f || !s) { return; }
    inst = f.inst;
    inst.setValueFromCoords(s.x1, s.y1, saisie.value, true);
    y = Math.min(s.y1 + 1, inst.rows.length - 1);
    inst.updateSelectionFromCoords(s.x1, y, s.x1, y);
    saisie.blur();
    maj(true);
  }

  function aller() {
    var f = T.feuilleActive(), m = /^\s*([A-Za-z]{1,3})(\d{1,5})(?::([A-Za-z]{1,3})(\d{1,5}))?\s*$/.exec(nom.value), inst, x1, y1, x2, y2, td;
    if (!f || !f.inst) { return; }
    inst = f.inst;
    if (!m) { T.dire('Référence non reconnue : tapez par exemple B3 ou A1:C5', 4000); maj(true); return; }
    x1 = indexColonne(m[1]); y1 = parseInt(m[2], 10) - 1;
    x2 = m[3] ? indexColonne(m[3]) : x1; y2 = m[4] ? parseInt(m[4], 10) - 1 : y1;
    if (Math.max(x1, x2) >= inst.headers.length || Math.max(y1, y2) >= inst.rows.length) {
      T.dire('Cette référence est en dehors du tableau', 4000); maj(true); return;
    }
    inst.updateSelectionFromCoords(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
    td = inst.records[Math.min(y1, y2)] && inst.records[Math.min(y1, y2)][Math.min(x1, x2)];
    if (td && td.scrollIntoView) { td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    nom.blur();
    maj(true);
  }

  // dans ces deux champs, aucune touche ni copier/coller ne doit atteindre la grille
  [nom, saisie].forEach(function (c) {
    ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste'].forEach(function (evt) {
      c.addEventListener(evt, function (e) { e.stopPropagation(); });
    });
    c.addEventListener('focus', function () { c.select(); });
  });
  saisie.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); valider(); }
    else if (e.key === 'Escape') { e.preventDefault(); maj(true); saisie.blur(); }
  });
  nom.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); aller(); }
    else if (e.key === 'Escape') { e.preventDefault(); maj(true); nom.blur(); }
  });

  T.on('selection', function () { maj(true); });
  T.on('modif', function () { maj(false); });
  T.on('modif-distante', function () { maj(false); });
  T.on('actif', function () { maj(true); });
  T.on('pret', function () { maj(true); });
})();