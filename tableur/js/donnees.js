/* Onglet « Données » : import, tri, outils de données, validation, valeur cible, solveur, plan. */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T || !T.ui) { return; }
  var U = T.util, $ = function (id) { return document.getElementById(id); };
  var F = function () { return T.feuilleActive(); };
  var td = function (x, y) { var r = F().inst.records[y]; return r && r[x]; };
  var brut = function (x, y) { var l = F().inst.options.data[y]; var v = l && l[x]; return v == null ? '' : v; };
  var mettre = function (x, y, v) { F().inst.setValueFromCoords(x, y, v, true); };
  var dire = function (m) { T.dire(m, 5000); };
  var fini = function () { T.emit('modif', F()); };
  var act = function (fn) { T.action(fn); fini(); };
  var rempli = function (x, y) { return brut(x, y) !== ''; };
  function col(x) { var s = ''; for (x++; x > 0; x = Math.floor((x - 1) / 26)) { s = String.fromCharCode(65 + (x - 1) % 26) + s; } return s; }
  function ref(x, y) { return col(x) + (y + 1); }
  function lire(a) {
    var m = /^\s*\$?([A-Za-z]{1,2})\$?(\d{1,4})\s*$/.exec(a), x = 0;
    if (!m) { throw new Error('Référence non reconnue : ' + a); }
    m[1].toUpperCase().split('').forEach(function (c) { x = x * 26 + c.charCodeAt(0) - 64; });
    if (!td(x - 1, m[2] - 1)) { throw new Error(a + ' est hors du tableau'); }
    return { x: x - 1, y: m[2] - 1 };
  }
  function num(s) { var n = parseFloat(String(s).replace(/[\s€]/g, '').replace(',', '.')); return isNaN(n) ? null : n; }
  // plage de travail : la sélection, étendue au bloc rempli si une seule cellule
  function plage() {
    var s = T.selection();
    if (!s || s.x1 !== s.x2 || s.y1 !== s.y2) { return s; }
    var p = { x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 }, change = true, x, y;
    function ligne(yy) { for (x = p.x1; x <= p.x2; x++) { if (rempli(x, yy)) { return true; } } }
    function colonne(xx) { for (y = p.y1; y <= p.y2; y++) { if (rempli(xx, y)) { return true; } } }
    while (change) {
      change = false;
      if (p.y1 > 0 && ligne(p.y1 - 1)) { p.y1--; change = true; }
      if (ligne(p.y2 + 1)) { p.y2++; change = true; }
      if (p.x1 > 0 && colonne(p.x1 - 1)) { p.x1--; change = true; }
      if (colonne(p.x2 + 1)) { p.x2++; change = true; }
    }
    return p;
  }

  /* ---------- boîte de dialogue générique ---------- */
  var dlg = document.createElement('dialog');
  document.body.appendChild(dlg);
  ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste'].forEach(function (e) { dlg.addEventListener(e, function (v) { v.stopPropagation(); }); });
  // champs : [clé, libellé, valeur ou liste de [valeur, texte]]
  function boite(titre, champs, valider, aide) {
    dlg.textContent = '';
    var form = document.createElement('form'), h = document.createElement('h2'), saisies = {};
    h.textContent = titre; form.appendChild(h);
    if (aide) { var a = document.createElement('p'); a.className = 'aide'; a.textContent = aide; form.appendChild(a); }
    champs.forEach(function (c) {
      var l = document.createElement('label'), e;
      l.textContent = c[1];
      if (Array.isArray(c[2])) {
        e = document.createElement('select');
        c[2].forEach(function (o) { e.add(new Option(o[1], o[0])); });
      } else { e = document.createElement('input'); e.type = c[0] === 'fichier' ? 'file' : 'text'; if (c[0] !== 'fichier') { e.value = c[2]; } }
      saisies[c[0]] = e; l.appendChild(e); form.appendChild(l);
    });
    var err = document.createElement('p'); err.className = 'erreur'; err.hidden = true;
    var bas = document.createElement('div'); bas.className = 'boutons';
    bas.innerHTML = '<button type="button">Annuler</button><button type="submit" class="principal">OK</button>';
    bas.firstChild.onclick = function () { dlg.close(); };
    form.appendChild(err); form.appendChild(bas); dlg.appendChild(form);
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var v = {};
      Object.keys(saisies).forEach(function (k) { v[k] = k === 'fichier' ? saisies[k].files[0] : saisies[k].value; });
      try { valider(v); dlg.close(); } catch (e) { err.textContent = e.message; err.hidden = false; }
    };
    T.ouvrirDialogue(dlg);
  }

  /* ---------- import CSV / texte et source liée ---------- */
  function decouper(ligne, sep) {
    var r = [''], g = false, i, c;
    for (i = 0; i < ligne.length; i++) {
      c = ligne[i];
      if (c === '"') { if (g && ligne[i + 1] === '"') { r[r.length - 1] += c; i++; } else { g = !g; } }
      else if (!g && c === sep) { r.push(''); }
      else { r[r.length - 1] += c; }
    }
    return r;
  }
  function importer(texte, x0, y0) {
    var lignes = texte.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/\n+$/, '').split('\n');
    var sep = [';', '\t', ','].filter(function (s) { return lignes[0].indexOf(s) >= 0; })[0] || ';';
    var t = lignes.map(function (l) { return decouper(l, sep); });
    var large = Math.max.apply(null, t.map(function (l) { return l.length; }));
    if (t.length + y0 > T.MAX_LIGNES || large + x0 > T.MAX_COLS) { throw new Error('Fichier trop grand pour le tableur'); }
    T.definirCellule(F(), y0 + t.length - 1, x0 + large - 1, brut(x0 + large - 1, y0 + t.length - 1));
    act(function () { t.forEach(function (l, j) { l.forEach(function (v, i) { mettre(x0 + i, y0 + j, v); }); }); });
  }
  var CLE_SOURCE = 'mermozlab-tableur-source';
  function telecharger(url, x, y, feuille) {
    dire('Téléchargement…');
    fetch(url).then(function (r) { if (!r.ok) { throw new Error('erreur ' + r.status); } return r.text(); })
      .then(function (t) {
        if (F().id !== feuille) { throw new Error('feuille changée pendant le téléchargement'); }
        importer(t, x, y); dire('Données importées');
      })
      .catch(function (e) { dire('Import impossible (' + e.message + '). Le site doit autoriser la lecture (CORS).'); });
  }
  function obtenir() {
    var s = T.selection() || { x1: 0, y1: 0 };
    boite('Obtenir les données', [['fichier', 'Fichier CSV ou texte (UTF-8)']], function (v) {
      if (!v.fichier) { throw new Error('Choisissez un fichier'); }
      var lecteur = new FileReader(), id = F().id;
      lecteur.onload = function () { try { if (F().id === id) { importer(lecteur.result, s.x1, s.y1); } } catch (e) { dire(e.message); } };
      lecteur.readAsText(v.fichier);
    }, 'Les données sont placées à partir de ' + ref(s.x1, s.y1) + ' et remplacent le contenu présent.');
  }
  function liens() {
    var o = {}, s = T.selection() || { x1: 0, y1: 0 };
    try { o = JSON.parse(localStorage.getItem(CLE_SOURCE)) || {}; } catch (e) { o = {}; }
    boite('Lien externe (CSV en ligne)', [['url', 'Adresse https du fichier', o.url || ''], ['cel', 'Cellule de départ', o.cel || ref(s.x1, s.y1)]], function (v) {
      var c = lire(v.cel);
      if (!/^https:\/\//i.test(v.url)) { throw new Error('L\'adresse doit commencer par https://'); }
      try { localStorage.setItem(CLE_SOURCE, JSON.stringify(v)); } catch (e) { /* sans mémorisation */ }
      telecharger(v.url, c.x, c.y, F().id);
    }, 'L\'adresse est mémorisée : rouvrez cette fenêtre et validez pour actualiser.');
  }

  /* ---------- tri personnalisé, colonnes, doublons ---------- */
  function lignesDe(p, debut) {
    var r = [], x, y;
    for (y = debut; y <= p.y2; y++) {
      var l = { y: y, v: [], a: [], s: [] };
      for (x = p.x1; x <= p.x2; x++) { l.v.push(brut(x, y)); l.a.push(td(x, y).textContent); l.s.push(U.lireStyle(td(x, y))); }
      r.push(l);
    }
    return r;
  }
  function reecrire(p, debut, lignes) {
    act(function () {
      for (var y = debut; y <= p.y2; y++) {
        var l = lignes[y - debut];
        for (var k = 0; k <= p.x2 - p.x1; k++) {
          var v = l ? l.v[k] : '';
          if (l && U.estFormule(v) && T.decalerFormule) { v = T.decalerFormule(v, 0, y - l.y); }
          mettre(p.x1 + k, y, v);
          U.copierStyle(td(p.x1 + k, y), l ? l.s[k] : '');
        }
      }
    });
  }
  function fusion(p) { for (var y = p.y1; y <= p.y2; y++) { for (var x = p.x1; x <= p.x2; x++) { if (td(x, y).hasAttribute('data-fusion')) { return true; } } } }
  function preparer() {
    var p = plage();
    if (!p || p.y2 <= p.y1) { dire('Sélectionnez un tableau d\'au moins deux lignes'); return null; }
    if (fusion(p)) { dire('Impossible avec des cellules fusionnées'); return null; }
    return p;
  }
  var OUI_NON = [['1', 'Oui'], ['0', 'Non']];
  function triPerso() {
    var p = preparer(), cols = [], x;
    if (!p) { return; }
    for (x = p.x1; x <= p.x2; x++) { cols.push([x - p.x1, col(x) + ' – ' + (td(x, p.y1).textContent || '(vide)')]); }
    var sens = [[1, 'Croissant'], [-1, 'Décroissant']], c2 = [['', '(aucun)']].concat(cols);
    boite('Tri personnalisé', [['t', 'La 1re ligne contient les titres', OUI_NON], ['c1', 'Trier par', cols], ['s1', 'Ordre', sens], ['c2', 'Puis par', c2], ['s2', 'Ordre', sens]], function (v) {
      var debut = p.y1 + +v.t, l = lignesDe(p, debut);
      function cmp(a, b) {
        if (a === '' || b === '') { return 0; }
        var n = U.enNombre(a), m = U.enNombre(b);
        return n !== null && m !== null ? n - m : a.localeCompare(b, 'fr', { numeric: true });
      }
      l.sort(function (a, b) {
        return +v.s1 * cmp(a.a[v.c1], b.a[v.c1]) || (v.c2 === '' ? 0 : +v.s2 * cmp(a.a[v.c2], b.a[v.c2]));
      });
      reecrire(p, debut, l);
    });
  }
  function colonnes() {
    var s = T.selection();
    if (!s || s.x1 !== s.x2) { dire('Sélectionnez des cellules d\'une seule colonne'); return; }
    boite('Texte en colonnes', [['sep', 'Séparateur', [[';', 'Point-virgule'], [',', 'Virgule'], [' ', 'Espace'], ['\t', 'Tabulation']]]], function (v) {
      var t = [], y, large = 1;
      for (y = s.y1; y <= s.y2; y++) { var m = decouper(String(brut(s.x1, y)), v.sep); t.push(m); large = Math.max(large, m.length); }
      for (y = s.y1; y <= s.y2; y++) {
        for (var i = 1; i < t[y - s.y1].length; i++) {
          if (td(s.x1 + i, y) && rempli(s.x1 + i, y)) { throw new Error('Les colonnes à droite ne sont pas vides'); }
        }
      }
      T.definirCellule(F(), s.y2, s.x1 + large - 1, brut(s.x1 + large - 1, s.y2));
      act(function () { t.forEach(function (m, j) { m.forEach(function (c, i) { mettre(s.x1 + i, s.y1 + j, c); }); }); });
    });
  }
  function doublons() {
    var p = preparer();
    if (!p) { return; }
    boite('Supprimer les doublons', [['t', 'La 1re ligne contient les titres', OUI_NON]], function (v) {
      var debut = p.y1 + +v.t, vus = {}, l = lignesDe(p, debut);
      var garde = l.filter(function (x) { var k = JSON.stringify(x.a); if (vus[k]) { return false; } vus[k] = 1; return true; });
      reecrire(p, debut, garde);
      dire((l.length - garde.length) + ' doublon(s) supprimé(s)');
    }, 'Plage ' + ref(p.x1, p.y1) + ':' + ref(p.x2, p.y2) + ' : les lignes entièrement identiques sont retirées.');
  }

  /* ---------- validation (rangée dans le style : enregistrée et partagée) ---------- */
  function poser(c, cle, val) {
    var p = U.lireStyle(c).split(';').filter(function (j) { return j && j.indexOf(cle + ':') !== 0; });
    if (val) { p.push(cle + ':' + val); }
    U.ecrireStyle(c, p.join(';'));
  }
  function regle(c) { try { return JSON.parse(decodeURIComponent(c.getAttribute('data-valid'))); } catch (e) { return null; } }
  function valide(r, v) {
    if (v === '') { return true; }
    if (r.t === 'liste') { return r.l.indexOf(v.trim()) >= 0; }
    if (r.t === 'texte') { return v.length >= r.a && v.length <= r.b; }
    var n = num(v);
    return U.enNombre(v.trim()) !== null && n >= r.a && n <= r.b && (r.t !== 'entier' || n % 1 === 0);
  }
  function validation() {
    var s = T.selection();
    if (!s) { return; }
    boite('Validation des données', [['t', 'Autoriser', [['entier', 'Nombre entier'], ['decimal', 'Nombre décimal'], ['liste', 'Liste de valeurs'], ['texte', 'Longueur de texte'], ['', 'Tout (supprimer la règle)']]],
      ['a', 'Minimum', '0'], ['b', 'Maximum', '20'], ['l', 'Liste (séparée par ;)', '']], function (v) {
      var r = { t: v.t };
      if (v.t === 'liste') { r.l = v.l.split(';').map(function (i) { return i.trim(); }).filter(Boolean); if (!r.l.length) { throw new Error('Liste vide'); } }
      else if (v.t) { r.a = num(v.a); r.b = num(v.b); if (r.a === null || r.b === null || r.a > r.b) { throw new Error('Bornes incorrectes'); } }
      var code = v.t ? encodeURIComponent(JSON.stringify(r)).replace(/[!'()*~]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); }) : '';
      act(function () { for (var y = s.y1; y <= s.y2; y++) { for (var x = s.x1; x <= s.x2; x++) { poser(td(x, y), 'valid', code); } } });
    }, 'Les saisies non conformes sont encadrées en rouge.');
  }

  /* ---------- valeur cible et solveur ---------- */
  function valeur(c) { var n = num(td(c.x, c.y).textContent); return n === null ? NaN : n; }
  // recherche par essais successifs, puis pas divisé par deux
  function optimiser(vars, cout, mini, maxi) {
    var x = vars.map(function (c) { var n = num(brut(c.x, c.y)); return Math.min(maxi, Math.max(mini, n === null ? 0 : n)); });
    function essai(i, v) { mettre(vars[i].x, vars[i].y, v); }
    x.forEach(function (v, i) { essai(i, v); });
    var meilleur = cout(), pas = Math.max(1, Math.abs(x[0]) / 4), tour = 0;
    while (pas > 1e-9 && tour++ < 1500) {
      var mieux = false;
      x.forEach(function (v, i) {
        [pas, -pas].some(function (d) {
          var n = Math.min(maxi, Math.max(mini, x[i] + d));
          essai(i, n);
          var c = cout();
          if (c < meilleur) { meilleur = c; x[i] = n; mieux = true; return true; }
          essai(i, x[i]);
        });
      });
      if (mieux) { pas *= 2; if (pas > 1e9) { break; } } else { pas /= 2; }
    }
    x.forEach(function (v, i) { essai(i, Math.round(v * 1e6) / 1e6); });
  }
  function chercher(solveur) {
    var s = T.selection() || { x1: 0, y1: 0 };
    var champs = [['obj', 'Cellule à définir (formule)', ref(s.x1, s.y1)]];
    if (solveur) { champs.push(['but', 'Objectif', [['max', 'Maximiser'], ['min', 'Minimiser'], ['val', 'Atteindre la valeur']]]); }
    champs.push(['v', 'Valeur à atteindre', '0'], ['var', solveur ? 'Cellules variables (ex. B1;B2)' : 'Cellule à modifier', '']);
    if (solveur) { champs.push(['mn', 'Variables : minimum', '0'], ['mx', 'Variables : maximum', '1000'], ['cc', 'Contrainte : cellule (facultatif)', ''], ['op', 'Condition', [['<', '≤'], ['>', '≥']]], ['cv', 'Limite', '']); }
    boite(solveur ? 'Solveur' : 'Valeur cible', champs, function (v) {
      var obj = lire(v.obj), vars = v['var'].split(';').map(lire), but = solveur ? v.but : 'val', cible = num(v.v);
      var mn = solveur ? num(v.mn) : -1e12, mx = solveur ? num(v.mx) : 1e12;
      var cc = solveur && v.cc ? lire(v.cc) : null, lim = cc ? num(v.cv) : 0;
      if (!U.estFormule(brut(obj.x, obj.y))) { throw new Error(v.obj + ' doit contenir une formule'); }
      if (vars.some(function (c) { return U.estFormule(brut(c.x, c.y)); })) { throw new Error('Une cellule variable ne doit pas contenir de formule'); }
      if (!solveur && vars.length > 1) { throw new Error('Une seule cellule à modifier'); }
      if (cible === null || mn === null || mx === null || mn > mx || lim === null) { throw new Error('Valeur numérique manquante ou incorrecte'); }
      var cout = function () {
        var o = valeur(obj), c = but === 'max' ? -o : but === 'min' ? o : Math.abs(o - cible);
        if (cc) { c += 1e6 * Math.max(0, (v.op === '<' ? 1 : -1) * (valeur(cc) - lim)); }
        return isNaN(c) ? Infinity : c;
      };
      act(function () { optimiser(vars, cout, mn, mx); });
      var res = valeur(obj);
      var rate = (but === 'val' && !(Math.abs(res - cible) < 1e-3)) || (cc && (v.op === '<' ? 1 : -1) * (valeur(cc) - lim) > 1e-3);
      dire((rate ? 'Pas de solution exacte : ' : 'Solution trouvée : ') + v.obj.toUpperCase() + ' = ' + Math.round(res * 1e4) / 1e4 + ' (Ctrl+Z pour annuler)');
    });
  }

  /* ---------- plan : groupes de lignes ---------- */
  function lignesGroupe(val) {
    var s = T.selection();
    if (!s) { return; }
    act(function () { for (var y = s.y1; y <= s.y2; y++) { poser(td(0, y), 'groupe', val); } });
  }
  function basculer(val) {
    act(function () { F().inst.records.forEach(function (r) { if (r[0].hasAttribute('data-groupe')) { poser(r[0], 'groupe', val); } }); });
  }
  function affichage() {
    var f = F();
    if (!f) { return; }
    f.inst.records.forEach(function (r) {
      var g = r[0].getAttribute('data-groupe');
      r[0].parentNode.classList.toggle('dn-groupe', !!g);
      r[0].parentNode.classList.toggle('dn-replie', g === '0');
      r.forEach(function (c) {
        if (!c.hasAttribute('data-valid') && !c.classList.contains('dn-invalide')) { return; }
        var rg = regle(c), ko = !!rg && !valide(rg, String(brut(+c.getAttribute('data-x'), +c.getAttribute('data-y'))));
        if (ko && !c.classList.contains('dn-invalide')) { dire('Valeur non autorisée en ' + ref(+c.getAttribute('data-x'), +c.getAttribute('data-y'))); }
        c.classList.toggle('dn-invalide', ko);
      });
    });
  }
  ['modif', 'modif-distante', 'actif', 'pret'].forEach(function (e) { T.on(e, function () { setTimeout(affichage, 0); }); });

  var ACTIONS = {
    obtenir: obtenir, liens: liens, tri: triPerso, colonnes: colonnes, doublons: doublons, validation: validation,
    cible: function () { chercher(false); }, solveur: function () { chercher(true); },
    az: function () { $('accTriAZ').click(); }, za: function () { $('accTriZA').click(); },
    filtre: function () { $('accFiltre').click(); }, defiltre: function () { $('accDefiltre').click(); },
    grouper: function (b) { T.ui.ouvrirMenu(b, [{ t: 'Grouper les lignes', fn: function () { lignesGroupe('1'); } }, { t: 'Réduire les groupes', fn: function () { basculer('0'); } }, { t: 'Développer les groupes', fn: function () { basculer('1'); } }]); },
    dissocier: function () { lignesGroupe(''); }
  };
  $('rbP-donnees').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-d]');
    if (b && F()) { ACTIONS[b.getAttribute('data-d')](b); }
  });
})();
