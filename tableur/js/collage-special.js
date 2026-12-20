/* Collage spécial du tableur Mermoz Lab : coller les VALEURS ou coller les FORMULES.
 * S'appuie sur window.Tableur (js/tableur.js) sans le modifier.
 * À charger après js/tableur.js et js/ruban.js, avant T.demarrer().
 *
 *   Ctrl+C / Ctrl+X   mémorise la sélection (formules ET valeurs calculées)
 *   Ctrl+V            collage normal, inchangé
 *   Ctrl+Maj+V        petit menu : « Coller les formules » / « Coller les valeurs »
 *   Ctrl+Alt+V        colle directement les valeurs
 *
 * API pour un bouton du ruban (ex. « Coller ▾ » de l'onglet Accueil) :
 *   Tableur.collageSpecial.coller('valeurs' | 'formules')
 *   Tableur.collageSpecial.menu(x, y)
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T) { return; }

  var presse = null; // { formules, valeurs, x1, y1 }

  function lettres(x) {
    var s = '', r;
    x = x + 1;
    while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); }
    return s;
  }
  function indexColonne(l) {
    var n = 0, i;
    for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); }
    return n - 1;
  }

  /* Décale les références relatives (A1 → B2), les $ restent fixes, les textes entre guillemets sont intacts. */
  var REF = /(^|[^A-Za-z0-9_.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g;
  function decaler(formule, dx, dy) {
    return formule.split(/("[^"]*")/).map(function (p, i) {
      if (i % 2) { return p; }
      return p.replace(REF, function (_, avant, d1, col, d2, lig) {
        var c = d1 ? indexColonne(col) : indexColonne(col) + dx;
        var l = d2 ? parseInt(lig, 10) : parseInt(lig, 10) + dy;
        if (c < 0 || l < 1) { return avant + '#REF!'; }
        return avant + d1 + lettres(c) + d2 + l;
      });
    }).join('');
  }

  function memoriser() {
    var f = T.feuilleActive(), s = T.selection && T.selection(), inst, x, y, lf, lv, brut, calc;
    if (!f || !f.inst || !s) { return; }
    inst = f.inst;
    presse = { formules: [], valeurs: [], x1: s.x1, y1: s.y1 };
    for (y = s.y1; y <= s.y2; y++) {
      lf = []; lv = [];
      for (x = s.x1; x <= s.x2; x++) {
        brut = inst.options.data[y] ? inst.options.data[y][x] : '';
        try { calc = inst.getValueFromCoords(x, y, true); } catch (e) { calc = brut; }
        lf.push(brut == null ? '' : brut);
        lv.push(calc == null ? '' : calc);
      }
      presse.formules.push(lf); presse.valeurs.push(lv);
    }
  }

  function coller(mode) {
    var f = T.feuilleActive(), s = T.selection && T.selection(), inst;
    if (!presse) { T.dire('Copiez d\'abord des cellules (Ctrl+C)', 3000); return; }
    if (!f || !f.inst || !s) { T.dire('Sélectionnez la cellule de destination', 3000); return; }
    inst = f.inst;
    var dx = s.x1 - presse.x1, dy = s.y1 - presse.y1;
    T.action(function () {
      presse.formules.forEach(function (ligne, j) {
        ligne.forEach(function (brut, i) {
          var v = mode === 'valeurs' ? presse.valeurs[j][i] : brut, n;
          if (mode !== 'valeurs' && T.util.estFormule(v)) { v = decaler(v, dx, dy); }
          // valeur collée : un vrai nombre (pas le texte « 10,25 ») pour que les calculs restent justes
          if (mode === 'valeurs' && typeof v === 'string') { n = T.util.enNombre(v); if (n !== null) { v = n; } }
          T.definirCellule(f, s.y1 + j, s.x1 + i, v);
        });
      });
    });
    inst.updateSelectionFromCoords(s.x1, s.y1, s.x1 + presse.formules[0].length - 1, s.y1 + presse.formules.length - 1);
    T.recalculer(f);
    T.emit('modif', f);
    T.dire(mode === 'valeurs' ? 'Valeurs collées' : 'Formules collées', 2500);
  }

  function fermerMenu() { var m = document.getElementById('collageSpecialMenu'); if (m) { m.remove(); } }

  function menu(x, y) {
    fermerMenu();
    if (!presse) { T.dire('Copiez d\'abord des cellules (Ctrl+C)', 3000); return; }
    var m = document.createElement('div');
    m.id = 'collageSpecialMenu';
    m.setAttribute('role', 'menu');
    m.style.cssText = 'position:fixed;z-index:99999;background:#fff;color:#111;border:1px solid #888;border-radius:6px;' +
      'box-shadow:0 4px 14px rgba(0,0,0,.25);font:14px sans-serif;min-width:200px;overflow:hidden;left:' + x + 'px;top:' + y + 'px';
    [['formules', 'Coller les formules'], ['valeurs', 'Coller les valeurs']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = o[1];
      b.style.cssText = 'display:block;width:100%;text-align:left;padding:9px 14px;border:0;background:#fff;color:#111;cursor:pointer;font:inherit';
      b.onmouseenter = b.onfocus = function () { b.style.background = '#e6f0ff'; };
      b.onmouseleave = b.onblur = function () { b.style.background = '#fff'; };
      b.addEventListener('mousedown', function (e) { e.stopPropagation(); });
      b.addEventListener('click', function () { fermerMenu(); coller(o[0]); });
      m.appendChild(b);
    });
    m.addEventListener('keydown', function (e) { if (e.key === 'Escape') { fermerMenu(); } e.stopPropagation(); });
    document.body.appendChild(m);
    m.firstChild.focus();
    setTimeout(function () { document.addEventListener('mousedown', fermerMenu, { once: true }); }, 0);
  }

  function posCellule() {
    var f = T.feuilleActive(), s = T.selection(), td = f && f.inst.records[s.y1] && f.inst.records[s.y1][s.x1], r;
    if (!td) { return { x: 200, y: 200 }; }
    r = td.getBoundingClientRect();
    return { x: Math.max(0, r.left), y: r.bottom + 2 };
  }

  function dansChampHorsGrille(e) {
    var t = e.target;
    return t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/^jexcel_textarea/.test(t.id);
  }

  // copie / coupe (clavier, menu contextuel ou bouton du ruban) : on mémorise avant que la grille ne change
  ['copy', 'cut'].forEach(function (evt) {
    document.addEventListener(evt, function (e) { if (!dansChampHorsGrille(e)) { memoriser(); } }, true);
  });

  document.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase(), p;
    if (!(e.ctrlKey || e.metaKey) || k !== 'v' || dansChampHorsGrille(e)) { return; }
    if (e.shiftKey) { e.preventDefault(); e.stopPropagation(); p = posCellule(); menu(p.x, p.y); }
    else if (e.altKey) { e.preventDefault(); e.stopPropagation(); coller('valeurs'); }
  }, true);


  /* Boutons « Coller » du ruban : petite flèche ▾ dans l'angle du bouton (aucun changement de mise en page)
   * pour Accueil et Insertion, + clic droit sur les quatre boutons Coller */
  function brancherBoutons() {
    ['btnColler', 'accColler'].forEach(function (id) {
      var b = document.getElementById(id), fl;
      if (!b || b.querySelector('.collage-fleche')) { return; }
      b.style.position = 'relative';
      fl = document.createElement('span');
      fl.className = 'collage-fleche';
      fl.textContent = '\u25BE';
      fl.title = 'Collage spécial : formules ou valeurs';
      fl.style.cssText = 'position:absolute;right:0;bottom:0;width:13px;height:13px;font-size:10px;line-height:13px;' +
        'text-align:center;border-radius:3px;color:#383838;cursor:pointer';
      fl.addEventListener('mouseenter', function () { fl.style.background = '#cfd8ea'; });
      fl.addEventListener('mouseleave', function () { fl.style.background = ''; });
      fl.addEventListener('click', function (e) {
        e.stopPropagation(); e.preventDefault();   // ne déclenche pas le collage normal
        var r = b.getBoundingClientRect(); menu(r.left, r.bottom + 2);
      });
      b.appendChild(fl);
    });
    ['btnColler', 'accColler', 'mepRColler', 'affColler'].forEach(function (id) {
      var b = document.getElementById(id);
      if (!b) { return; }
      b.title = 'Coller (Ctrl+V) \u2014 clic droit : formules ou valeurs';
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); menu(e.clientX, e.clientY); });
    });
  }
  T.on('pret', brancherBoutons);

  T.collageSpecial = { memoriser: memoriser, coller: coller, menu: menu, decaler: decaler };
})();
