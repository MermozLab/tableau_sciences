/* Onglet « Insertion » du tableur Mermoz Lab.
 * Branche tous les boutons de l'onglet : presse-papiers, tableau croisé dynamique, tableau, image, forme, SmartArt,
 * graphiques (recommandé, standard, sparkline), commentaire, lien, segment, zone de texte, Text Art,
 * en-tête / pied de page, équation (KaTeX), symboles.
 * S'appuie sur window.Tableur sans modifier les autres fichiers : il écoute les évènements et enveloppe
 * T.instantane, T.chargerClasseur et T.ajusterGraphiques. Les données propres à l'onglet sont rangées dans
 * l'instantané du classeur sous la clé « insertion » (donc enregistrées automatiquement).
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T) { return; }
  var U = T.util;
  var CLE_AUTEUR = 'mermozlab-tableur-auteur';
  var TYPES = ['image', 'forme', 'texte', 'texteart', 'smartart', 'equation', 'segment'];
  var AUTO = { equation: 1, texteart: 1, segment: 1 };      // objets dont la taille suit le contenu
  var MAX_JSON = 3200000;                                    // garde-fou pour l'enregistrement local

  var E = vide(), interne = 0, selId = null, timerRendu = null, pinceau = null, presse = null, menuOuvert = null;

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
  function vide() {
    return { objets: [], commentaires: {}, liens: {}, tableaux: [], sparklines: [], entetePied: { entete: ['', '', ''], pied: ['', '', ''] } };
  }
  function couleurOk(c, def) { return /^#[0-9a-f]{6}$/i.test(c || '') ? c : def; }
  function nombre(v, def) { v = +v; return isFinite(v) ? v : def; }
  function feuille() { return T.feuilleActive(); }
  function dire(m, d) { T.dire(m, d || 3000); }
  function changer() { interne++; try { T.emit('modif'); } finally { interne--; } }
  function urlSure(u) {
    u = String(u || '').trim();
    if (!u) { return ''; }
    if (/^(https?:|mailto:|tel:)/i.test(u)) { return u; }
    if (/^[\w.-]+\.[a-z]{2,}([\/?#]|$)/i.test(u)) { return 'https://' + u; }
    return '';
  }
  function srcImage(s) {
    s = String(s || '');
    if (/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+$/.test(s)) { return s; }
    if (/^https?:\/\//i.test(s)) { return s; }
    return '';
  }

  /* ---------------- adresses ---------------- */
  function lettres(x) {
    var s = '', r;
    x = x + 1;
    while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); }
    return s;
  }
  function colIdx(l) {
    var n = 0, i;
    l = l.toUpperCase();
    for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); }
    return n - 1;
  }
  function adr(x, y) { return lettres(x) + (y + 1); }
  function analyser(txt) {
    var m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,5})\s*(?::\s*\$?([A-Za-z]{1,3})\$?(\d{1,5}))?\s*$/.exec(txt || '');
    if (!m) { return null; }
    var a = colIdx(m[1]), b = parseInt(m[2], 10) - 1, c = m[3] ? colIdx(m[3]) : a, d = m[4] ? parseInt(m[4], 10) - 1 : b;
    return { x1: Math.min(a, c), y1: Math.min(b, d), x2: Math.max(a, c), y2: Math.max(b, d) };
  }
  function nomPlage(p) {
    return p.x1 === p.x2 && p.y1 === p.y2 ? adr(p.x1, p.y1) : adr(p.x1, p.y1) + ':' + adr(p.x2, p.y2);
  }
  function dansPlage(p, x, y) { return x >= p.x1 && x <= p.x2 && y >= p.y1 && y <= p.y2; }

  function cellule(f, x, y) { return f.inst.records[y] && f.inst.records[y][x]; }
  function texteCellule(f, x, y) { var td = cellule(f, x, y); return td ? td.textContent : ''; }
  function valeursPlage(f, p) {
    var M = [], x, y, l;
    for (y = p.y1; y <= p.y2; y++) {
      l = [];
      for (x = p.x1; x <= p.x2; x++) { l.push(texteCellule(f, x, y)); }
      M.push(l);
    }
    return M;
  }
  function plein(d, y, x) { return d[y] && d[y][x] !== '' && d[y][x] != null; }
  function lignePleine(d, y, a, b) { for (var i = Math.max(0, a); i <= b; i++) { if (plein(d, y, i)) { return true; } } return false; }
  function colPleine(d, x, a, b) { for (var j = Math.max(0, a); j <= b; j++) { if (plein(d, j, x)) { return true; } } return false; }
  function regionCourante(f, x, y) {
    var d = f.inst.options.data, p = { x1: x, y1: y, x2: x, y2: y }, ch = true, largeur = (d[0] || []).length;
    if (!plein(d, y, x)) { return p; }
    while (ch) {
      ch = false;
      if (p.y1 > 0 && lignePleine(d, p.y1 - 1, p.x1 - 1, p.x2 + 1)) { p.y1--; ch = true; }
      if (p.y2 < d.length - 1 && lignePleine(d, p.y2 + 1, p.x1 - 1, p.x2 + 1)) { p.y2++; ch = true; }
      if (p.x1 > 0 && colPleine(d, p.x1 - 1, p.y1 - 1, p.y2 + 1)) { p.x1--; ch = true; }
      if (p.x2 < largeur - 1 && colPleine(d, p.x2 + 1, p.y1 - 1, p.y2 + 1)) { p.x2++; ch = true; }
    }
    return p;
  }
  function selOuRegion(f) {
    var s = T.selection();
    if (!s) { return null; }
    return (s.x1 === s.x2 && s.y1 === s.y2) ? regionCourante(f, s.x1, s.y1) : s;
  }

  /* ---------------- état : validation, sauvegarde, rechargement ---------------- */
  function nettoyer(raw) {
    var n = vide(), ep;
    if (!raw || typeof raw !== 'object') { return n; }
    if (Array.isArray(raw.objets)) {
      n.objets = raw.objets.filter(function (o) {
        return o && typeof o === 'object' && typeof o.id === 'string' && typeof o.feuille === 'string' &&
               TYPES.indexOf(o.type) >= 0 && isFinite(o.x) && isFinite(o.y);
      });
    }
    ['commentaires', 'liens'].forEach(function (c) { if (raw[c] && typeof raw[c] === 'object' && !Array.isArray(raw[c])) { n[c] = raw[c]; } });
    if (Array.isArray(raw.tableaux)) {
      n.tableaux = raw.tableaux.filter(function (t) { return t && typeof t.id === 'string' && typeof t.feuille === 'string' && isFinite(t.x1) && isFinite(t.y1) && isFinite(t.x2) && isFinite(t.y2); });
    }
    if (Array.isArray(raw.sparklines)) {
      n.sparklines = raw.sparklines.filter(function (s) { return s && typeof s.id === 'string' && typeof s.feuille === 'string' && isFinite(s.x) && isFinite(s.y) && analyser(s.src); });
    }
    ep = raw.entetePied;
    if (ep && Array.isArray(ep.entete) && Array.isArray(ep.pied) && ep.entete.length === 3 && ep.pied.length === 3) {
      n.entetePied = { entete: ep.entete.map(function (s) { return String(s).slice(0, 120); }), pied: ep.pied.map(function (s) { return String(s).slice(0, 120); }) };
    }
    return n;
  }

  var instOrig = T.instantane;
  T.instantane = function () {
    var s = instOrig.apply(T, arguments);
    s.insertion = JSON.parse(JSON.stringify(E));
    return s;
  };
  var chargerOrig = T.chargerClasseur;
  T.chargerClasseur = function (snap, options) {
    fermerMenu();
    // un instantané sans clé « insertion » (réception d'une salle de collaboration, ancienne sauvegarde, CSV) ne doit pas
    // effacer nos objets ; ceux dont la feuille a disparu sont retirés par purger()
    if (!(snap && snap.feuilles && snap.insertion === undefined)) { E = nettoyer(snap && snap.insertion); selId = null; }
    var r = chargerOrig.call(T, snap, options);
    planifierRendu(0);
    return r;
  };

  /* purge : retire ce qui se rapporte à une feuille ou à un tableau disparus */
  function purger() {
    E.objets = E.objets.filter(function (o) { return T.feuilleParId(o.feuille) && (o.type !== 'segment' || tableauParId(o.tableau)); });
    E.tableaux = E.tableaux.filter(function (t) { return T.feuilleParId(t.feuille); });
    E.sparklines = E.sparklines.filter(function (s) { return T.feuilleParId(s.feuille); });
    [E.commentaires, E.liens].forEach(function (m) { Object.keys(m).forEach(function (k) { if (!T.feuilleParId(k)) { delete m[k]; } }); });
    if (selId && !objetSel()) { selId = null; }
  }
  function tableauParId(id) { return E.tableaux.filter(function (t) { return t.id === id; })[0] || null; }
  function objetSel() { return selId ? (E.objets.filter(function (o) { return o.id === selId; })[0] || null) : null; }
  function tableauSous(f, x, y) {
    return E.tableaux.filter(function (t) { return t.feuille === f.id && dansPlage(t, x, y); })[0] || null;
  }

  /* les insertions / suppressions de lignes et de colonnes déplacent aussi nos ancrages */
  function ajusterInsertion(f, evenement, position, nombreL, inutile, avant) {
    var ligne = /row/.test(evenement), ins = /insert/.test(evenement), fid = f.id, idx;
    position = parseInt(position, 10); nombreL = parseInt(nombreL, 10) || 1;
    if (isNaN(position)) { return; }
    idx = ins ? (avant ? position : position + 1) : position;
    function dec1(v) {
      if (ins) { return v >= idx ? v + nombreL : v; }
      if (v < position) { return v; }
      if (v >= position + nombreL) { return v - nombreL; }
      return -1;
    }
    function decPlage(a, b) {
      if (ins) {
        if (idx <= a) { a += nombreL; b += nombreL; } else if (idx <= b) { b += nombreL; }
        return [a, b];
      }
      if (a >= position && b <= position + nombreL - 1) { return null; }
      var av = function (v) { return Math.max(0, Math.min(nombreL, v - position)); };
      return [a - av(a), b - av(b + 1)];
    }
    [E.commentaires, E.liens].forEach(function (m) {
      var src = m[fid], res = {};
      if (!src) { return; }
      Object.keys(src).forEach(function (k) {
        var p = k.split(','), y = +p[0], x = +p[1], v = dec1(ligne ? y : x);
        if (v < 0) { return; }
        res[(ligne ? v : y) + ',' + (ligne ? x : v)] = src[k];
      });
      m[fid] = res;
    });
    E.tableaux = E.tableaux.filter(function (t) {
      if (t.feuille !== fid) { return true; }
      var r = ligne ? decPlage(t.y1, t.y2) : decPlage(t.x1, t.x2);
      if (!r) { return false; }
      if (ligne) { t.y1 = r[0]; t.y2 = r[1]; } else { t.x1 = r[0]; t.x2 = r[1]; }
      return true;
    });
    E.sparklines = E.sparklines.filter(function (s) {
      if (s.feuille !== fid) { return true; }
      var v = dec1(ligne ? s.y : s.x), p = analyser(s.src), r;
      if (v < 0 || !p) { return false; }
      r = ligne ? decPlage(p.y1, p.y2) : decPlage(p.x1, p.x2);
      if (!r) { return false; }
      if (ligne) { s.y = v; p.y1 = r[0]; p.y2 = r[1]; } else { s.x = v; p.x1 = r[0]; p.x2 = r[1]; }
      s.src = nomPlage(p);
      return true;
    });
    planifierRendu(30);
  }

  /* ---------------- menus déroulants ---------------- */
  function fermerMenu() {
    if (!menuOuvert) { return; }
    var m = menuOuvert;
    menuOuvert = null;
    document.removeEventListener('mousedown', m.hors, true);
    document.removeEventListener('keydown', m.clavier, true);
    if (m.bouton) { m.bouton.setAttribute('aria-expanded', 'false'); }
    if (m.noeud.parentNode) { m.noeud.parentNode.removeChild(m.noeud); }
  }
  function popover(bouton, noeud) {
    fermerMenu();
    noeud.classList.add('ins-menu');
    ['mousedown', 'touchstart', 'contextmenu'].forEach(function (evt) { noeud.addEventListener(evt, function (e) { e.stopPropagation(); }); });
    noeud.addEventListener('mousedown', function (e) { if (!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); } });
    document.body.appendChild(noeud);
    var r = bouton.getBoundingClientRect(), w = noeud.offsetWidth, h = noeud.offsetHeight;
    var left = Math.max(4, Math.min(r.left, window.innerWidth - w - 6));
    var top = r.bottom + 2;
    if (top + h > window.innerHeight - 4 && r.top - h - 2 > 0) { top = r.top - h - 2; }
    noeud.style.left = left + 'px'; noeud.style.top = top + 'px';
    var m = { noeud: noeud, bouton: bouton };
    m.hors = function (e) { if (!noeud.contains(e.target) && !bouton.contains(e.target)) { fermerMenu(); } };
    m.clavier = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); fermerMenu(); bouton.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') { return; }
      var b = Array.prototype.slice.call(noeud.querySelectorAll('button:not(:disabled)')), i = b.indexOf(document.activeElement);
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
    }, 0);
  }
  function menu(bouton, items) {
    if (menuOuvert && menuOuvert.bouton === bouton) { fermerMenu(); return; }
    var n = el('div'); n.setAttribute('role', 'menu');
    items.forEach(function (it) {
      if (it.sep) { n.appendChild(el('hr')); return; }
      if (it.titre) { n.appendChild(el('div', 'ins-menu-titre', esc(it.titre))); return; }
      var b = el('button', 'ins-menu-item', (it.icone ? '<span class="ins-menu-ico">' + it.icone + '</span>' : '') + '<span>' + esc(it.label) + '</span>');
      b.type = 'button'; b.setAttribute('role', 'menuitem');
      if (it.style) { b.lastChild.style.cssText = it.style; }
      b.addEventListener('click', function () { fermerMenu(); it.action(); });
      n.appendChild(b);
    });
    popover(bouton, n);
  }

  /* ---------------- boîtes de dialogue ---------------- */
  function dialogue(id, titre, corps, okLabel, classe) {
    var d = el('dialog', 'ins-dlg ' + (classe || ''));
    d.id = id;
    d.innerHTML = '<form method="dialog"><h2>' + esc(titre) + '</h2>' + corps +
      '<p class="erreur" role="alert" hidden></p>' +
      '<div class="boutons"><button type="button" data-fermer>Annuler</button>' +
      (okLabel ? '<button type="submit" class="principal">' + esc(okLabel) + '</button>' : '') + '</div></form>';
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
  function inserer(champ, texte, curseur) {
    var a = champ.selectionStart, b = champ.selectionEnd;
    champ.setRangeText(texte, a, b, 'end');
    if (curseur != null) { champ.selectionStart = champ.selectionEnd = a + curseur; }
    champ.focus();
    champ.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /* ================================================================
   * 1. Presse-papiers : copier, couper, coller, copier la mise en forme
   * ============================================================== */
  function champTsv(v) { v = String(v == null ? '' : v); return /[\t\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function parseTsv(txt) {
    var lignes = [], ligne = [], c = '', i, q = false, ch;
    txt = String(txt).replace(/\r\n?/g, '\n');
    for (i = 0; i < txt.length; i++) {
      ch = txt.charAt(i);
      if (q) {
        if (ch === '"') { if (txt.charAt(i + 1) === '"') { c += '"'; i++; } else { q = false; } } else { c += ch; }
      } else if (ch === '"' && c === '') { q = true; }
      else if (ch === '\t') { ligne.push(c); c = ''; }
      else if (ch === '\n') { ligne.push(c); lignes.push(ligne); ligne = []; c = ''; }
      else { c += ch; }
    }
    if (c !== '' || ligne.length) { ligne.push(c); lignes.push(ligne); }
    return lignes;
  }
  function ecrirePresse(txt) {
    var ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).catch(function () { /* ok */ }); ok = true; }
    } catch (e) { /* ok */ }
    if (ok) { return; }
    var t = el('textarea'); t.value = txt; t.style.cssText = 'position:fixed;left:-999px;top:0';
    document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); } catch (e2) { /* ok */ }
    document.body.removeChild(t);
  }
  function decalerFormule(formule, dx, dy) {
    if (!dx && !dy) { return formule; }
    return formule.split('"').map(function (p, i) {
      if (i % 2) { return p; }
      return p.replace(/(^|[^A-Za-z0-9_.])(\$?)([A-Za-z]{1,3})(\$?)(\d{1,5})(?![A-Za-z0-9_(])/g, function (m, pre, d1, col, d2, row) {
        var c = colIdx(col), r = parseInt(row, 10);
        if (!d1) { c += dx; }
        if (!d2) { r += dy; }
        if (c < 0 || r < 1) { return pre + '#REF!'; }
        return pre + d1 + lettres(c) + d2 + r;
      });
    }).join('"');
  }
  T.decalerFormule = decalerFormule;   // réutilisé par le tri et la recopie (js/accueil.js)
  function copier(couper) {
    var f = feuille(), s = T.selection(), d, brut = [], aff = [], st = [], x, y, rb, ra, rs, td, v;
    if (!f || !s) { dire('Sélectionnez d\'abord des cellules'); return; }
    d = f.inst.options.data;
    for (y = s.y1; y <= s.y2; y++) {
      rb = []; ra = []; rs = [];
      for (x = s.x1; x <= s.x2; x++) {
        v = d[y] && d[y][x]; td = cellule(f, x, y);
        rb.push(v == null ? '' : String(v));
        ra.push(td ? td.textContent : '');
        rs.push(td ? U.lireStyle(td) : '');
      }
      brut.push(rb); aff.push(ra); st.push(rs);
    }
    var sys = aff.map(function (r) { return r.map(champTsv).join('\t'); }).join('\n');
    presse = { x: s.x1, y: s.y1, brut: brut, styles: st, sys: sys, coupe: !!couper, feuille: f.id, plage: s };
    ecrirePresse(sys);
    dire(couper ? 'Cellules coupées : placez-vous à destination puis « Coller »' : 'Cellules copiées', 2500);
  }
  function coller() {
    var f = feuille(), s = T.selection();
    if (!f || !s) { dire('Sélectionnez d\'abord une cellule'); return; }
    var fin = function (txt) { appliquerColle(f, s, txt); };
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(fin, function () { fin(null); });
    } else { fin(null); }
  }
  function appliquerColle(f, s, txt) { T.action(function () { collerDans(f, s, txt); }); }
  function collerDans(f, s, txt) {
    var inst = f.inst, interneP = presse && (txt == null || txt === '' || txt === presse.sys), src, st = null, ligneY, X, Y, v, td, trop = false, mmFeuille;
    if (interneP) { src = presse.brut; st = presse.styles; }
    else if (txt) { src = parseTsv(txt); }
    else { dire('Rien à coller (autorisez le presse-papiers du navigateur, ou utilisez Ctrl+V)', 4500); return; }
    mmFeuille = interneP && presse.feuille === f.id;
    src.forEach(function (ligne, dy) {
      ligne.forEach(function (val, dx) {
        X = s.x1 + dx; Y = s.y1 + dy;
        if (Y >= inst.rows.length || X >= inst.headers.length) { trop = true; return; }
        v = val;
        if (interneP && mmFeuille && !presse.coupe && typeof v === 'string' && v.charAt(0) === '=') { v = decalerFormule(v, X - presse.x, Y - presse.y); }
        inst.setValueFromCoords(X, Y, v, true);
        td = cellule(f, X, Y);
        if (st && td) { U.copierStyle(td, st[dy][dx]); }
      });
    });
    if (interneP && presse.coupe) {
      var dest = { x1: s.x1, y1: s.y1, x2: s.x1 + (src[0] || []).length - 1, y2: s.y1 + src.length - 1 }, p = presse.plage, sf = T.feuilleParId(presse.feuille), xx, yy;
      if (sf) {
        for (yy = p.y1; yy <= p.y2; yy++) {
          for (xx = p.x1; xx <= p.x2; xx++) {
            if (!(sf.id === f.id && dansPlage(dest, xx, yy))) { sf.inst.setValueFromCoords(xx, yy, '', true); }
          }
        }
      }
      presse.coupe = false;
    }
    changer();
    if (trop) { dire('Une partie des données dépasse le tableau et n\'a pas été collée', 4000); }
  }
  function annulerPinceau() {
    pinceau = null;
    var b = $('btnPinceau');
    if (b) { b.classList.remove('actif'); b.setAttribute('aria-pressed', 'false'); }
    document.body.classList.remove('ins-pinceau');
    document.removeEventListener('mouseup', apresPinceau, true);
  }
  function apresPinceau(e) {
    var f = feuille();
    if (!pinceau || !f) { return; }
    if (!f.el.contains(e.target)) { annulerPinceau(); return; }
    setTimeout(function () {
      var s = T.selection(), x, y, td;
      if (!pinceau || !s) { annulerPinceau(); return; }
      T.action(function () {
        for (y = s.y1; y <= s.y2; y++) {
          for (x = s.x1; x <= s.x2; x++) { td = cellule(f, x, y); if (td) { U.copierStyle(td, pinceau.style); } }
        }
      });
      annulerPinceau();
      changer();
      dire('Mise en forme appliquée', 2000);
    }, 0);
  }
  function activerPinceau(btn) {
    if (pinceau) { annulerPinceau(); return; }
    var f = feuille(), s = T.selection(), td = f && s && cellule(f, s.x1, s.y1);
    if (!td) { dire('Sélectionnez la cellule dont vous voulez copier la mise en forme'); return; }
    pinceau = { style: U.lireStyle(td) };
    btn.classList.add('actif'); btn.setAttribute('aria-pressed', 'true');
    document.body.classList.add('ins-pinceau');
    document.addEventListener('mouseup', apresPinceau, true);
    dire('Mise en forme copiée : sélectionnez les cellules à modifier (Échap pour annuler)', 5000);
  }

  /* ================================================================
   * 2. Tableau croisé dynamique
   * ============================================================== */
  var dTcd, ctxTcd = null;
  function fmtNombre(n) { return String(Math.round(n * 1e10) / 1e10).replace('.', ','); }
  function acc() { return { n: 0, s: 0, c: 0, mn: Infinity, mx: -Infinity }; }
  function ajouterAcc(a, v) {
    var x;
    if (v !== '' && v != null) { a.n++; }
    x = U.enNombre(v);
    if (x !== null) { a.s += x; a.c++; if (x < a.mn) { a.mn = x; } if (x > a.mx) { a.mx = x; } }
  }
  function fusionAcc(a, b) { a.n += b.n; a.s += b.s; a.c += b.c; a.mn = Math.min(a.mn, b.mn); a.mx = Math.max(a.mx, b.mx); }
  function resultatAcc(fn, a) {
    if (fn === 'nb') { return a.n; }
    if (fn === 'somme') { return a.s; }
    if (!a.c) { return ''; }
    if (fn === 'moyenne') { return a.s / a.c; }
    return fn === 'min' ? a.mn : a.mx;
  }
  var NOMS_FN = { somme: 'Somme', moyenne: 'Moyenne', nb: 'Nombre', min: 'Minimum', max: 'Maximum' };
  function triNat(a, b) { return String(a).localeCompare(String(b), 'fr', { numeric: true }); }

  function calculerTcd(M, iL, iC, iV, fn) {
    var corps = M.slice(1), lk = [], ck = [], vuL = {}, vuC = {}, cel = {}, totL = {}, totC = {}, tot = acc(), l, c, k, mat = [], ligne, i, j, a;
    function cle(v) { return v === '' ? '(vide)' : v; }
    corps.forEach(function (r) {
      l = cle(r[iL]); c = iC >= 0 ? cle(r[iC]) : '';
      if (!Object.prototype.hasOwnProperty.call(vuL, l)) { vuL[l] = 1; lk.push(l); totL[l] = acc(); }
      if (iC >= 0 && !Object.prototype.hasOwnProperty.call(vuC, c)) { vuC[c] = 1; ck.push(c); totC[c] = acc(); }
      k = l + '\u0001' + c;
      if (!Object.prototype.hasOwnProperty.call(cel, k)) { cel[k] = acc(); }
      ajouterAcc(cel[k], r[iV]); ajouterAcc(totL[l], r[iV]); if (iC >= 0) { ajouterAcc(totC[c], r[iV]); } ajouterAcc(tot, r[iV]);
    });
    lk.sort(triNat); ck.sort(triNat);
    var fmt = function (v) { return typeof v === 'number' ? fmtNombre(v) : v; };
    if (iC >= 0) {
      ligne = [M[0][iL] + ' / ' + M[0][iC] + ' (' + NOMS_FN[fn] + ' de ' + M[0][iV] + ')'];
      for (j = 0; j < ck.length; j++) { ligne.push(ck[j]); }
      ligne.push('Total général'); mat.push(ligne);
      for (i = 0; i < lk.length; i++) {
        ligne = [lk[i]];
        for (j = 0; j < ck.length; j++) { a = cel[lk[i] + '\u0001' + ck[j]]; ligne.push(a ? fmt(resultatAcc(fn, a)) : ''); }
        ligne.push(fmt(resultatAcc(fn, totL[lk[i]]))); mat.push(ligne);
      }
      ligne = ['Total général'];
      for (j = 0; j < ck.length; j++) { ligne.push(fmt(resultatAcc(fn, totC[ck[j]]))); }
      ligne.push(fmt(resultatAcc(fn, tot))); mat.push(ligne);
    } else {
      mat.push([M[0][iL], NOMS_FN[fn] + ' de ' + M[0][iV]]);
      for (i = 0; i < lk.length; i++) { mat.push([lk[i], fmt(resultatAcc(fn, totL[lk[i]]))]); }
      mat.push(['Total général', fmt(resultatAcc(fn, tot))]);
    }
    return mat;
  }
  function remplirChampsTcd() {
    var p = analyser($('tcdPlage').value), f = ctxTcd.f, M, ids = ['tcdLigne', 'tcdCol', 'tcdVal'], mem = ids.map(function (i) { return $(i).value; });
    ids.forEach(function (i) { $(i).innerHTML = ''; });
    $('tcdCol').appendChild(new Option('(aucun)', ''));
    if (!p) { return; }
    M = valeursPlage(f, { x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y1 });
    M[0].forEach(function (t, i) {
      var nom = t || ('Colonne ' + lettres(p.x1 + i));
      $('tcdLigne').appendChild(new Option(nom, i));
      $('tcdCol').appendChild(new Option(nom, i));
      $('tcdVal').appendChild(new Option(nom, i));
    });
    ids.forEach(function (id, k) { if (mem[k] !== '' && $(id).querySelector('option[value="' + mem[k] + '"]')) { $(id).value = mem[k]; } });
    if (!mem[0] && M[0].length) {
      $('tcdLigne').value = '0';
      $('tcdVal').value = String(M[0].length > 1 ? 1 : 0);
    }
  }
  function ouvrirTcd() {
    var f = feuille(), p = f && selOuRegion(f);
    if (!p) { dire('Sélectionnez d\'abord vos données'); return; }
    ctxTcd = { f: f };
    $('tcdPlage').value = nomPlage(p);
    ['tcdLigne', 'tcdCol', 'tcdVal'].forEach(function (i) { $(i).innerHTML = ''; });
    remplirChampsTcd();
    ouvrir(dTcd);
    $('tcdPlage').focus();
  }
  function creerTcd() {
    var f = ctxTcd.f, p = analyser($('tcdPlage').value), M, iL, iC, iV, fn, mat, nf, y, x, ligneFin;
    if (!p) { erreur(dTcd, 'Plage invalide : écrivez par exemple A1:D20.'); return; }
    if (p.y2 - p.y1 < 1) { erreur(dTcd, 'Il faut une ligne d\'en-têtes suivie d\'au moins une ligne de données.'); return; }
    iL = parseInt($('tcdLigne').value, 10); iV = parseInt($('tcdVal').value, 10);
    iC = $('tcdCol').value === '' ? -1 : parseInt($('tcdCol').value, 10);
    fn = $('tcdFn').value;
    if (isNaN(iL) || isNaN(iV)) { erreur(dTcd, 'Choisissez le champ en lignes et le champ à calculer.'); return; }
    if (iC === iL) { erreur(dTcd, 'Le champ en colonnes doit être différent du champ en lignes.'); return; }
    M = valeursPlage(f, p);
    mat = calculerTcd(M, iL, iC, iV, fn);
    if (mat.length > 2000 || mat[0].length > 200) { erreur(dTcd, 'Trop de valeurs distinctes : choisissez un autre champ.'); return; }
    nf = T.ajouterFeuille('Tableau croisé');
    if (!nf) { erreur(dTcd, 'Nombre maximal de feuilles atteint.'); return; }
    mat.forEach(function (ligne, yy) { ligne.forEach(function (v, xx) { if (v !== '') { T.definirCellule(nf, yy, xx, v); } }); });
    ligneFin = mat.length - 1;
    for (x = 0; x < mat[0].length; x++) {
      T.definirStyle(nf, 0, x, 'font-weight:bold;color:#ffffff;background-color:#2e7d32' + (x ? ';text-align:center' : ''));
      T.definirStyle(nf, ligneFin, x, 'font-weight:bold;background-color:#e8f5e9' + (x ? ';text-align:right' : ''));
    }
    for (y = 1; y < ligneFin; y++) { T.definirStyle(nf, y, 0, 'font-weight:bold'); }
    if (iC >= 0) { for (y = 1; y < ligneFin; y++) { T.definirStyle(nf, y, mat[0].length - 1, 'font-weight:bold;background-color:#e8f5e9;text-align:right'); } }
    T.definirLargeur(nf, 0, 200);
    for (x = 1; x < mat[0].length; x++) { T.definirLargeur(nf, x, 110); }
    dTcd.close();
    T.emit('modif');
    dire('Tableau croisé créé dans la feuille « ' + nf.nom + ' » (résultat figé : recréez-le si les données changent)', 6000);
  }

  /* ================================================================
   * 3. Tableau (mise en forme + filtre par segments)
   * ============================================================== */
  var STYLES_TAB = {
    vert: { tete: '#2e7d32', bande: '#e8f5e9' }, bleu: { tete: '#1565c0', bande: '#e3f2fd' },
    gris: { tete: '#455a64', bande: '#eceff1' }, orange: { tete: '#e65100', bande: '#fff3e0' }
  };
  var dTab, ctxTab = null;
  function fusionnerStyle(td, props) {
    var m = {}, canon = U.lireStyle(td);
    canon.split(';').forEach(function (p) { var i = p.indexOf(':'); if (i > 0) { m[p.slice(0, i)] = p.slice(i + 1); } });
    Object.keys(props).forEach(function (k) { if (props[k] === null) { delete m[k]; } else { m[k] = props[k]; } });
    U.ecrireStyle(td, Object.keys(m).map(function (k) { return k + ':' + m[k]; }).join(';'));
  }
  function ouvrirTableau() {
    var f = feuille(), s = T.selection(), p = f && selOuRegion(f), ex;
    if (!p) { dire('Sélectionnez d\'abord les cellules du tableau'); return; }
    ex = tableauSous(f, s.x1, s.y1);
    ctxTab = { f: f, existant: ex };
    $('tabPlage').value = nomPlage(ex ? ex : p);
    $('tabEntetes').checked = true;
    $('tabStyle').value = ex ? ex.style : 'vert';
    $('tabDissocier').hidden = !ex;
    ouvrir(dTab);
    $('tabPlage').focus();
  }
  function creerTableau() {
    var f = ctxTab.f, p = analyser($('tabPlage').value), st, x, y, td, id;
    if (!p) { erreur(dTab, 'Plage invalide : écrivez par exemple A1:D10.'); return; }
    if (p.y2 === p.y1 && $('tabEntetes').checked) { erreur(dTab, 'Un tableau avec en-têtes a besoin d\'au moins deux lignes.'); return; }
    st = STYLES_TAB[$('tabStyle').value] || STYLES_TAB.vert;
    E.tableaux = E.tableaux.filter(function (t) {
      return !(t.feuille === f.id && !(t.x2 < p.x1 || t.x1 > p.x2 || t.y2 < p.y1 || t.y1 > p.y2));
    });
    id = U.nouvelId();
    E.tableaux.push({ id: id, feuille: f.id, x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, entetes: $('tabEntetes').checked, style: $('tabStyle').value });
    T.action(function () { for (y = p.y1; y <= p.y2; y++) {
      for (x = p.x1; x <= p.x2; x++) {
        td = cellule(f, x, y); if (!td) { continue; }
        if ($('tabEntetes').checked && y === p.y1) { fusionnerStyle(td, { 'font-weight': 'bold', color: '#ffffff', 'background-color': st.tete }); }
        else { fusionnerStyle(td, { 'font-weight': null, color: null, 'background-color': ((y - p.y1) % 2 === ($('tabEntetes').checked ? 0 : 1)) ? st.bande : null }); }
      }
    } });
    dTab.close(); changer(); rendre();
    dire('Tableau créé : sélectionnez une de ses cellules puis « Segment » pour le filtrer', 5000);
  }
  function dissocierTableau() {
    var ex = ctxTab && ctxTab.existant;
    if (!ex) { return; }
    E.tableaux = E.tableaux.filter(function (t) { return t.id !== ex.id; });
    purger(); dTab.close(); changer(); rendre();
    dire('Tableau dissocié (la mise en forme des cellules est conservée)', 4000);
  }

  /* ---------------- filtres par segments ---------------- */
  function nomColonne(f, tb, x) {
    var t = tb.entetes ? texteCellule(f, x, tb.y1) : '';
    return t || ('Colonne ' + lettres(x));
  }
  function valeursColonne(f, tb, x) {
    var vus = {}, res = [], y, v;
    for (y = tb.y1 + (tb.entetes ? 1 : 0); y <= tb.y2; y++) {
      v = texteCellule(f, x, y); if (v === '') { v = '(vide)'; }
      if (!Object.prototype.hasOwnProperty.call(vus, v)) { vus[v] = 1; res.push(v); }
    }
    return res.sort(triNat);
  }
  function appliquerFiltres(f) {
    var inst = f.inst, segs, y, v;
    (f.masques || []).forEach(function (yy) { if (inst.rows[yy]) { inst.rows[yy].style.display = ''; } });
    f.masques = [];
    segs = E.objets.filter(function (o) { return o.type === 'segment' && o.feuille === f.id; });
    segs.forEach(function (sg) {
      var tb = tableauParId(sg.tableau), m = sg.masque || [];
      if (!tb || !m.length) { return; }
      for (y = tb.y1 + (tb.entetes ? 1 : 0); y <= tb.y2; y++) {
        v = texteCellule(f, sg.col, y); if (v === '') { v = '(vide)'; }
        if (m.indexOf(v) >= 0 && inst.rows[y]) { inst.rows[y].style.display = 'none'; f.masques.push(y); }
      }
    });
  }

  /* ================================================================
   * 4. Couche d'objets flottants (images, formes, zones de texte, SmartArt, équations, segments)
   * ============================================================== */
  function couche(f) {
    if (!f || !f.inst || !f.inst.content) { return null; }
    var ct = f.inst.content;
    if (f.couche && f.couche.parentNode === ct) { return f.couche; }
    if (window.getComputedStyle(ct).position === 'static') { ct.style.position = 'relative'; }
    var c = el('div', 'ins-couche');
    ct.appendChild(c);
    f.couche = c;
    return c;
  }
  function rectCellule(f, x, y) {
    var td = cellule(f, x, y), ct = f.inst.content;
    if (!td) { return null; }
    var cr = ct.getBoundingClientRect(), r = td.getBoundingClientRect();
    return { left: r.left - cr.left - ct.clientLeft + ct.scrollLeft, top: r.top - cr.top - ct.clientTop + ct.scrollTop, w: r.width, h: r.height };
  }
  function posDefaut(f) {
    var s = T.selection(), r = s && rectCellule(f, s.x1, s.y1);
    return r && r.w ? { x: Math.round(r.left + 6), y: Math.round(r.top + 6) } : { x: 90, y: 70 };
  }
  function domObjet(c, id) {
    var i;
    for (i = 0; i < c.children.length; i++) { if (c.children[i].dataset && c.children[i].dataset.id === id) { return c.children[i]; } }
    return null;
  }
  function planifierRendu(ms) { clearTimeout(timerRendu); timerRendu = setTimeout(rendre, ms == null ? 60 : ms); }

  function rendre() {
    var f = feuille(), c, a;
    if (!f || !f.inst) { return; }
    purger();
    c = couche(f);
    if (!c) { return; }
    appliquerFiltres(f);
    a = document.activeElement;
    if (!(a && c.contains(a) && a.isContentEditable)) {
      c.innerHTML = '';
      E.objets.forEach(function (o) { if (o.feuille === f.id) { c.appendChild(construireObjet(f, o)); } });
    }
    rendreSparklines(f, c);
    marquerCellules(f);
    var r0 = rectCellule(f, 0, 0);
    if (r0 && r0.w) { f.geo = { x0: Math.round(r0.left), y0: Math.round(r0.top), rh: Math.round(r0.h) }; }
    barre();
    majBoutons();
  }

  /* ---------------- formes ---------------- */
  var FORMES = {
    rect: ['Rectangle', '<rect x="2" y="2" width="96" height="96"/>'],
    arrondi: ['Rectangle arrondi', '<rect x="2" y="2" width="96" height="96" rx="18"/>'],
    ellipse: ['Ellipse', '<ellipse cx="50" cy="50" rx="48" ry="48"/>'],
    triangle: ['Triangle', '<polygon points="50,3 97,97 3,97"/>'],
    losange: ['Losange', '<polygon points="50,3 97,50 50,97 3,50"/>'],
    hexagone: ['Hexagone', '<polygon points="25,5 75,5 98,50 75,95 25,95 2,50"/>'],
    fleche: ['Flèche', '<polygon points="2,32 58,32 58,8 98,50 58,92 58,68 2,68"/>'],
    etoile: ['Étoile', '<polygon points="50,3 61,37 97,37 68,58 79,93 50,72 21,93 32,58 3,37 39,37"/>'],
    ligne: ['Ligne', '<line x1="2" y1="50" x2="98" y2="50"/>']
  };
  function svgForme(nom, fond, trait, petit) {
    var f = FORMES[nom] || FORMES.rect;
    return '<svg viewBox="0 0 100 100" ' + (petit ? 'width="22" height="22"' : 'width="100%" height="100%" preserveAspectRatio="none"') +
      ' fill="' + (nom === 'ligne' ? 'none' : fond) + '" stroke="' + trait + '" stroke-width="' + (petit ? 6 : 3) + '" stroke-linejoin="round" aria-hidden="true">' + f[1] + '</svg>';
  }

  /* ---------------- Text Art ---------------- */
  var ARTS = [
    ['Dégradé bleu', 'background:linear-gradient(90deg,#1565c0,#26c6da);-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:800;'],
    ['Contour vert', 'color:transparent;-webkit-text-stroke:2px #2e7d32;font-weight:800;'],
    ['Ombre portée', 'color:#c62828;font-weight:800;text-shadow:3px 3px 0 #ffcdd2,6px 6px 0 rgba(0,0,0,.18);'],
    ['Néon', 'color:#fff;font-weight:700;text-shadow:0 0 6px #fff,0 0 12px #00e5ff,0 0 24px #00e5ff;background:#111;padding:6px 14px;border-radius:6px;'],
    ['Relief', 'color:#eceff1;font-weight:800;text-shadow:1px 1px 0 #90a4ae,2px 2px 0 #78909c,3px 3px 0 #607d8b,4px 4px 4px rgba(0,0,0,.35);'],
    ['Arc-en-ciel', 'background:linear-gradient(90deg,#e53935,#fb8c00,#fdd835,#43a047,#1e88e5,#8e24aa);-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:800;'],
    ['Rétro', 'color:#ffb300;font-weight:900;font-style:italic;text-shadow:2px 2px 0 #6d4c41,4px 4px 0 #3e2723;letter-spacing:2px;']
  ];

  /* ---------------- SmartArt ---------------- */
  var COULEURS_SMART = [['Vert', '#2e7d32'], ['Bleu', '#1565c0'], ['Orange', '#e65100'], ['Violet', '#6a1b9a'], ['Gris', '#455a64']];
  var MODELES_SMART = [['processus', 'Processus'], ['liste', 'Liste verticale'], ['cycle', 'Cycle'], ['hierarchie', 'Hiérarchie'], ['pyramide', 'Pyramide']];
  function lignesTxt(t, max) {
    var mots = String(t).split(/\s+/), L = [], cur = '';
    mots.forEach(function (m) {
      m = m.slice(0, max + 6);
      if (cur && (cur + ' ' + m).length > max) { L.push(cur); cur = m; } else { cur = cur ? cur + ' ' + m : m; }
    });
    if (cur) { L.push(cur); }
    return L.slice(0, 4);
  }
  function texteSvg(cx, cy, t, max, fill, taille) {
    var L = lignesTxt(t, max), h = taille * 1.2, y0 = cy - (L.length - 1) * h / 2,
        s = '<text text-anchor="middle" dominant-baseline="central" font-family="system-ui,Arial,sans-serif" font-size="' + taille + '" fill="' + fill + '">';
    L.forEach(function (l, i) { s += '<tspan x="' + cx + '" y="' + (y0 + i * h) + '">' + esc(l) + '</tspan>'; });
    return s + '</text>';
  }
  function svgSmart(modele, items, col) {
    var n = items.length, W, H, s = '', i, x, y, bw, bh, g, R, r, cx, cy, ang, kids, cols, dec, lh, hw0, hw1, y0, y1, a2, tx, ty;
    col = couleurOk(col, '#2e7d32');
    if (!n) { items = ['…']; n = 1; }
    if (modele === 'liste') {
      bw = 320; bh = 44; g = 10; W = bw + 20; H = n * (bh + g) + g;
      for (i = 0; i < n; i++) {
        y = g + i * (bh + g);
        s += '<rect x="10" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="8" fill="' + col + '" fill-opacity="' + Math.max(0.55, 1 - i * 0.08) + '"/>' + texteSvg(10 + bw / 2, y + bh / 2, items[i], 38, '#fff', 15);
      }
    } else if (modele === 'cycle') {
      R = Math.max(80, n * 24); r = 44; W = H = 2 * (R + r) + 20; cx = cy = W / 2;
      for (i = 0; i < n; i++) {
        ang = -Math.PI / 2 + 2 * Math.PI * i / n;
        x = cx + R * Math.cos(ang); y = cy + R * Math.sin(ang);
        s += '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + col + '"/>' + texteSvg(x, y, items[i], 9, '#fff', 12);
        if (n > 1) {
          a2 = ang + Math.PI / n; tx = cx + R * Math.cos(a2); ty = cy + R * Math.sin(a2);
          var d = a2 + Math.PI / 2;
          s += '<polygon fill="#9e9e9e" points="' + (tx + 9 * Math.cos(d)) + ',' + (ty + 9 * Math.sin(d)) + ' ' + (tx + 7 * Math.cos(d + 2.4)) + ',' + (ty + 7 * Math.sin(d + 2.4)) + ' ' + (tx + 7 * Math.cos(d - 2.4)) + ',' + (ty + 7 * Math.sin(d - 2.4)) + '"/>';
        }
      }
    } else if (modele === 'hierarchie') {
      kids = items.slice(1); bw = 130; bh = 50; g = 20; cols = Math.max(1, kids.length);
      W = Math.max(cols * (bw + g) - g, bw) + 20; cx = W / 2;
      s += '<rect x="' + (cx - bw / 2) + '" y="10" width="' + bw + '" height="' + bh + '" rx="8" fill="' + col + '"/>' + texteSvg(cx, 10 + bh / 2, items[0], 15, '#fff', 14);
      H = bh + 20;
      if (kids.length) {
        y = 10 + bh + 50; H = y + bh + 10;
        dec = (W - 20 - (cols * (bw + g) - g)) / 2;
        s += '<path fill="none" stroke="#9e9e9e" stroke-width="2" d="M' + cx + ' ' + (10 + bh) + 'V' + (10 + bh + 25);
        kids.forEach(function (k, j) {
          var kx = 10 + dec + bw / 2 + j * (bw + g);
          s += 'M' + kx + ' ' + (10 + bh + 25) + 'V' + y;
        });
        s += 'M' + (10 + dec + bw / 2) + ' ' + (10 + bh + 25) + 'H' + (10 + dec + bw / 2 + (kids.length - 1) * (bw + g)) + '"/>';
        kids.forEach(function (k, j) {
          var kx = 10 + dec + j * (bw + g);
          s += '<rect x="' + kx + '" y="' + y + '" width="' + bw + '" height="' + bh + '" rx="8" fill="' + col + '" fill-opacity=".75"/>' + texteSvg(kx + bw / 2, y + bh / 2, k, 15, '#fff', 14);
        });
      }
    } else if (modele === 'pyramide') {
      W = 360; lh = 56; H = n * lh + 20; cx = W / 2;
      for (i = 0; i < n; i++) {
        y0 = 10 + i * lh; y1 = y0 + lh;
        hw0 = (W / 2 - 10) * (y0 - 10) / (n * lh); hw1 = (W / 2 - 10) * (y1 - 10) / (n * lh);
        s += '<polygon fill="' + col + '" fill-opacity="' + (n === 1 ? 1 : 0.5 + 0.5 * i / (n - 1)) + '" stroke="#fff" stroke-width="2" points="' +
          (cx - hw0) + ',' + y0 + ' ' + (cx + hw0) + ',' + y0 + ' ' + (cx + hw1) + ',' + y1 + ' ' + (cx - hw1) + ',' + y1 + '"/>' +
          texteSvg(cx, y0 + lh * 0.58, items[i], Math.max(6, Math.round((hw0 + hw1) / 7)), '#fff', 13);
      }
    } else {
      bw = 140; bh = 70; g = 44; W = n * bw + (n - 1) * g + 20; H = bh + 20;
      for (i = 0; i < n; i++) {
        x = 10 + i * (bw + g);
        s += '<rect x="' + x + '" y="10" width="' + bw + '" height="' + bh + '" rx="10" fill="' + col + '"/>' + texteSvg(x + bw / 2, 10 + bh / 2, items[i], 15, '#fff', 14);
        if (i < n - 1) {
          var ax = x + bw + 7, ay = 10 + bh / 2;
          s += '<polygon fill="#9e9e9e" points="' + ax + ',' + (ay - 9) + ' ' + (ax + 14) + ',' + (ay - 9) + ' ' + (ax + 14) + ',' + (ay - 16) + ' ' + (ax + 30) + ',' + ay + ' ' + (ax + 14) + ',' + (ay + 16) + ' ' + (ax + 14) + ',' + (ay + 9) + ' ' + ax + ',' + (ay + 9) + '"/>';
        }
      }
    }
    return { w: W, h: H, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Diagramme SmartArt">' + s + '</svg>' };
  }

  /* ---------------- équations ---------------- */
  function rendreEquation(cible, latex) {
    if (window.katex) {
      try { window.katex.render(latex, cible, { throwOnError: false, displayMode: true, strict: 'ignore', trust: false }); return; } catch (e) { /* repli */ }
    }
    cible.textContent = latex;
  }

  /* ---------------- construction d'un objet ---------------- */
  function construireObjet(f, o) {
    var d = el('div', 'ob ob-' + o.type + (o.id === selId ? ' sel' : '')), t, q;
    d.dataset.id = o.id;
    d.style.left = Math.max(0, nombre(o.x, 0)) + 'px';
    d.style.top = Math.max(0, nombre(o.y, 0)) + 'px';
    if (!AUTO[o.type]) { d.style.width = Math.max(24, nombre(o.w, 120)) + 'px'; d.style.height = Math.max(24, nombre(o.h, 80)) + 'px'; }
    if (o.type === 'segment') { d.style.width = Math.max(120, nombre(o.w, 190)) + 'px'; }
    switch (o.type) {
      case 'image':
        q = el('img'); q.alt = o.alt || ''; q.draggable = false;
        if (srcImage(o.src)) { q.src = srcImage(o.src); }
        d.appendChild(q);
        break;
      case 'forme':
        d.innerHTML = svgForme(o.forme, couleurOk(o.fond, '#4caf50'), couleurOk(o.trait, '#2e7d32'), false);
        if (o.forme !== 'ligne') {
          t = el('div', 'ob-txt'); t.textContent = o.texte || '';
          t.style.color = couleurOk(o.couleur, '#ffffff'); t.style.fontSize = nombre(o.taille, 16) + 'px';
          d.appendChild(t);
        }
        break;
      case 'texte':
        t = el('div', 'ob-txt'); t.textContent = o.texte || '';
        t.style.color = couleurOk(o.couleur, '#1b2540'); t.style.fontSize = nombre(o.taille, 16) + 'px';
        if (o.vertical) { t.style.writingMode = 'vertical-rl'; }
        d.style.background = couleurOk(o.fond, 'transparent');
        d.style.border = '1px solid ' + couleurOk(o.trait, '#9e9e9e');
        d.appendChild(t);
        break;
      case 'texteart':
        t = el('div', 'ob-txt'); t.textContent = o.texte || '';
        t.style.cssText = (ARTS[o.art] || ARTS[0])[1] + 'font-size:' + nombre(o.taille, 36) + 'px;';
        d.appendChild(t);
        break;
      case 'smartart':
        d.innerHTML = svgSmart(o.modele, Array.isArray(o.items) ? o.items.map(String) : [], o.couleur).svg;
        break;
      case 'equation':
        q = el('div', 'ob-eq'); rendreEquation(q, String(o.latex || '')); d.appendChild(q);
        break;
      case 'segment':
        construireSegment(f, o, d);
        break;
    }
    if (!AUTO[o.type]) { d.appendChild(el('span', 'poign')); }
    ['mousedown', 'touchstart', 'contextmenu'].forEach(function (evt) { d.addEventListener(evt, function (e) { e.stopPropagation(); }); });
    d.addEventListener('pointerdown', function (e) { demarrerDeplacement(e, o, d); });
    d.addEventListener('dblclick', function (e) { e.stopPropagation(); editerObjet(f, o, d); });
    return d;
  }
  function construireSegment(f, o, d) {
    var tb = tableauParId(o.tableau), m = o.masque || [], l = el('div', 'seg-liste'), r;
    d.appendChild(el('div', 'seg-tete', esc(tb ? nomColonne(f, tb, o.col) : 'Segment')));
    if (tb) {
      valeursColonne(f, tb, o.col).forEach(function (v) {
        var b = el('button', 'seg-btn'); b.type = 'button'; b.textContent = v;
        b.setAttribute('aria-pressed', m.indexOf(v) < 0 ? 'true' : 'false');
        b.addEventListener('click', function () {
          var i = (o.masque = o.masque || []).indexOf(v);
          if (i >= 0) { o.masque.splice(i, 1); } else { o.masque.push(v); }
          appliquerFiltres(f); remplacer(o); changer();
        });
        l.appendChild(b);
      });
    }
    d.appendChild(l);
    r = el('button', 'seg-raz', 'Tout afficher'); r.type = 'button';
    r.addEventListener('click', function () { o.masque = []; appliquerFiltres(f); remplacer(o); changer(); });
    d.appendChild(r);
  }
  function remplacer(o) {
    var f = feuille(), c = f && f.couche, d = c && domObjet(c, o.id);
    if (!d) { return; }
    c.replaceChild(construireObjet(f, o), d);
    placerBarre();
  }

  /* ---------------- sélection, déplacement, redimensionnement ---------------- */
  function selectionner(id) {
    var f = feuille(), c = f && f.couche, i;
    selId = id;
    if (c) { for (i = 0; i < c.children.length; i++) { if (c.children[i].classList.contains('ob')) { c.children[i].classList.toggle('sel', c.children[i].dataset.id === id); } } }
    barre();
  }
  function demarrerDeplacement(e, o, d) {
    if (e.button !== 0) { return; }
    selectionner(o.id);
    if (e.target.isContentEditable || (e.target.closest && e.target.closest('button,input,select,a'))) { return; }
    e.preventDefault();
    var x0 = e.clientX, y0 = e.clientY, ox = nombre(o.x, 0), oy = nombre(o.y, 0), ow = nombre(o.w, 100), oh = nombre(o.h, 100), bouge = false,
        redim = !!(e.target.classList && e.target.classList.contains('poign'));
    try { d.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    function mv(ev) {
      var dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!bouge && Math.abs(dx) + Math.abs(dy) < 3) { return; }
      bouge = true;
      if (redim) {
        o.w = Math.max(24, Math.round(ow + dx)); o.h = Math.max(24, Math.round(oh + dy));
        d.style.width = o.w + 'px'; d.style.height = o.h + 'px';
      } else {
        o.x = Math.max(0, Math.round(ox + dx)); o.y = Math.max(0, Math.round(oy + dy));
        d.style.left = o.x + 'px'; d.style.top = o.y + 'px';
      }
      placerBarre();
    }
    function fin() {
      d.removeEventListener('pointermove', mv); d.removeEventListener('pointerup', fin); d.removeEventListener('pointercancel', fin);
      if (bouge) { changer(); }
    }
    d.addEventListener('pointermove', mv); d.addEventListener('pointerup', fin); d.addEventListener('pointercancel', fin);
  }
  function editerObjet(f, o, d) {
    var t, r, s;
    if (o.type === 'smartart') { ouvrirSmart(o); return; }
    if (o.type === 'equation') { ouvrirEquation(o); return; }
    if (o.type === 'image') {
      var a = window.prompt('Texte alternatif de l\'image (pour les lecteurs d\'écran) :', o.alt || '');
      if (a !== null) { o.alt = a.slice(0, 200); remplacer(o); changer(); }
      return;
    }
    t = d.querySelector('.ob-txt');
    if (!t) { return; }
    t.contentEditable = 'plaintext-only';
    if (t.contentEditable !== 'plaintext-only') { t.contentEditable = 'true'; }
    t.classList.add('edition'); t.focus();
    r = document.createRange(); r.selectNodeContents(t); s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    ['keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste', 'mousedown'].forEach(function (evt) {
      t.addEventListener(evt, function (e) { e.stopPropagation(); if (evt === 'keydown' && e.key === 'Escape') { t.blur(); } });
    });
    t.addEventListener('blur', function () {
      o.texte = (t.innerText || '').replace(/\n+$/, '').slice(0, 500);
      changer(); planifierRendu(0);
    }, { once: true });
  }
  function supprimerObjet(id) {
    var o = E.objets.filter(function (x) { return x.id === id; })[0];
    E.objets = E.objets.filter(function (x) { return x.id !== id; });
    if (selId === id) { selId = null; }
    changer(); rendre();
    return o;
  }
  function ajouterObjet(o) {
    var f = feuille(), p;
    if (!f) { return null; }
    p = posDefaut(f);
    o.id = U.nouvelId(); o.feuille = f.id; o.x = p.x; o.y = p.y;
    if (JSON.stringify(E).length + JSON.stringify(o).length > MAX_JSON) {
      dire('Trop d\'objets ou d\'images : le classeur dépasserait la capacité de l\'enregistrement automatique', 5000);
      return null;
    }
    E.objets.push(o); selId = o.id;
    changer(); rendre();
    return o;
  }

  /* barre d'outils contextuelle de l'objet sélectionné */
  function barre() {
    var f = feuille(), c = f && couche(f), o = objetSel(), b, anc;
    if (!c) { return; }
    anc = c.querySelector('.ins-barre');
    if (anc) { c.removeChild(anc); }
    if (!o || o.feuille !== f.id) { return; }
    b = el('div', 'ins-barre'); b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Outils de l\'objet sélectionné');
    ['mousedown', 'touchstart', 'pointerdown', 'dblclick', 'contextmenu'].forEach(function (evt) { b.addEventListener(evt, function (e) { e.stopPropagation(); }); });
    function bouton(txt, titre, fn) {
      var x = el('button', null, esc(txt)); x.type = 'button'; x.title = titre; x.setAttribute('aria-label', titre);
      x.addEventListener('click', fn); b.appendChild(x); return x;
    }
    function couleurBarre(titre, prop, def) {
      var l = el('label', 'ins-b-col', esc(titre)), i = el('input');
      i.type = 'color'; i.value = couleurOk(o[prop], def);
      i.addEventListener('input', function () { o[prop] = i.value; remplacer(o); });
      i.addEventListener('change', changer);
      l.appendChild(i); b.appendChild(l);
    }
    function taille(delta, def) {
      o.taille = Math.max(8, Math.min(120, nombre(o.taille, def) + delta)); remplacer(o); changer();
    }
    if (o.type === 'forme') {
      couleurBarre('Remplissage', 'fond', '#4caf50'); couleurBarre('Contour', 'trait', '#2e7d32');
      if (o.forme !== 'ligne') { bouton('A−', 'Réduire le texte', function () { taille(-2, 16); }); bouton('A+', 'Agrandir le texte', function () { taille(2, 16); }); }
    } else if (o.type === 'texte') {
      couleurBarre('Fond', 'fond', '#ffffff');
      bouton('Sans fond', 'Supprimer la couleur de fond', function () { o.fond = ''; remplacer(o); changer(); });
      couleurBarre('Texte', 'couleur', '#1b2540'); couleurBarre('Bordure', 'trait', '#9e9e9e');
      bouton('A−', 'Réduire le texte', function () { taille(-2, 16); }); bouton('A+', 'Agrandir le texte', function () { taille(2, 16); });
    } else if (o.type === 'texteart') {
      bouton('A−', 'Réduire le texte', function () { taille(-4, 36); }); bouton('A+', 'Agrandir le texte', function () { taille(4, 36); });
    }
    if (o.type === 'image' || o.type === 'smartart' || o.type === 'equation' || o.type === 'forme' || o.type === 'texte' || o.type === 'texteart') {
      bouton(o.type === 'image' ? 'Texte alt.' : (o.type === 'smartart' || o.type === 'equation') ? 'Modifier' : 'Modifier le texte', 'Modifier l\'objet', function () {
        var d = domObjet(c, o.id); if (d) { editerObjet(f, o, d); }
      });
    }
    bouton('Avant-plan', 'Amener au premier plan', function () {
      E.objets = E.objets.filter(function (x) { return x.id !== o.id; }); E.objets.push(o); changer(); rendre();
    });
    bouton('Arrière-plan', 'Envoyer à l\'arrière-plan', function () {
      E.objets = E.objets.filter(function (x) { return x.id !== o.id; }); E.objets.unshift(o); changer(); rendre();
    });
    if (o.type !== 'segment') {
      bouton('Dupliquer', 'Dupliquer l\'objet', function () {
        var n = JSON.parse(JSON.stringify(o)); n.id = U.nouvelId(); n.x += 20; n.y += 20;
        E.objets.push(n); selId = n.id; changer(); rendre();
      });
    }
    bouton('Supprimer', 'Supprimer l\'objet (touche Suppr)', function () { supprimerObjet(o.id); });
    c.appendChild(b);
    placerBarre();
  }
  function placerBarre() {
    var f = feuille(), c = f && f.couche, b = c && c.querySelector('.ins-barre'), o = objetSel(), d, h, top;
    if (!b || !o) { return; }
    d = domObjet(c, o.id);
    h = d ? d.offsetHeight : nombre(o.h, 40);
    top = nombre(o.y, 0) - 40;
    if (top < 2) { top = nombre(o.y, 0) + h + 6; }
    b.style.left = Math.max(0, nombre(o.x, 0)) + 'px'; b.style.top = top + 'px';
  }

  /* ---------------- sparklines (mini-graphiques dans les cellules) ---------------- */
  function svgSpark(vals, type, couleur, w, h) {
    var v = vals.filter(function (x) { return x !== null; }), n = vals.length, s = '', mn, mx, i, x, y, pas, pts = [], z, bw;
    if (!v.length || w < 6 || h < 6) { return ''; }
    couleur = couleurOk(couleur, '#2e7d32');
    mn = Math.min.apply(null, v); mx = Math.max.apply(null, v);
    if (type === 'ligne') {
      pas = n > 1 ? (w - 6) / (n - 1) : 0;
      for (i = 0; i < n; i++) {
        if (vals[i] === null) { continue; }
        y = mx === mn ? h / 2 : h - 3 - (vals[i] - mn) / (mx - mn) * (h - 6);
        pts.push([3 + i * pas, y]);
      }
      s = '<polyline fill="none" stroke="' + couleur + '" stroke-width="1.6" stroke-linejoin="round" points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '"/>';
      s += '<circle cx="' + pts[pts.length - 1][0].toFixed(1) + '" cy="' + pts[pts.length - 1][1].toFixed(1) + '" r="2" fill="#d32f2f"/>';
    } else {
      bw = Math.max(1, (w - 4) / n * 0.7); pas = (w - 4) / n;
      if (type === 'colonne') {
        var bas = Math.min(0, mn), haut = Math.max(0, mx), ech = haut === bas ? 1 : (h - 6) / (haut - bas);
        z = h - 3 - (0 - bas) * ech;
        for (i = 0; i < n; i++) {
          if (vals[i] === null) { continue; }
          y = h - 3 - (vals[i] - bas) * ech;
          s += '<rect x="' + (2 + i * pas + (pas - bw) / 2).toFixed(1) + '" y="' + Math.min(y, z).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(z - y)).toFixed(1) + '" fill="' + (vals[i] < 0 ? '#d32f2f' : couleur) + '"/>';
        }
      } else {
        z = h / 2;
        for (i = 0; i < n; i++) {
          if (vals[i] === null || vals[i] === 0) { s += '<rect x="' + (2 + i * pas + (pas - bw) / 2).toFixed(1) + '" y="' + (z - 0.5) + '" width="' + bw.toFixed(1) + '" height="1" fill="#9e9e9e"/>'; continue; }
          s += '<rect x="' + (2 + i * pas + (pas - bw) / 2).toFixed(1) + '" y="' + (vals[i] > 0 ? 3 : z + 1) + '" width="' + bw.toFixed(1) + '" height="' + (z - 4) + '" fill="' + (vals[i] > 0 ? couleur : '#d32f2f') + '"/>';
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' + s + '</svg>';
  }
  function rendreSparklines(f, c) {
    var anciens = c.querySelectorAll('.ins-spark'), i;
    for (i = 0; i < anciens.length; i++) { c.removeChild(anciens[i]); }
    E.sparklines.forEach(function (sp) {
      if (sp.feuille !== f.id) { return; }
      var p = analyser(sp.src), r = rectCellule(f, sp.x, sp.y), vals = [], x, y, n, d;
      if (!p || !r || !r.w) { return; }
      for (y = p.y1; y <= p.y2; y++) { for (x = p.x1; x <= p.x2; x++) { vals.push(U.enNombre(texteCellule(f, x, y))); } }
      n = svgSpark(vals, sp.type, sp.couleur, Math.max(0, Math.round(r.w) - 6), Math.max(0, Math.round(r.h) - 4));
      if (!n) { return; }
      d = el('div', 'ins-spark', n);
      d.style.left = Math.round(r.left + 3) + 'px'; d.style.top = Math.round(r.top + 2) + 'px';
      d.title = 'Sparkline de ' + sp.src;
      c.appendChild(d);
    });
  }

  /* ---------------- commentaires et liens : repères dans les cellules ---------------- */
  function marquerCellules(f) {
    var vieux = f.el.querySelectorAll('td[data-ins]'), i, coms = E.commentaires[f.id] || {}, liens = E.liens[f.id] || {}, cles = {}, k;
    for (i = 0; i < vieux.length; i++) {
      vieux[i].classList.remove('ins-com', 'ins-lien'); vieux[i].removeAttribute('data-ins'); vieux[i].removeAttribute('title');
    }
    Object.keys(coms).forEach(function (k2) { cles[k2] = 1; });
    Object.keys(liens).forEach(function (k2) { cles[k2] = 1; });
    Object.keys(cles).forEach(function (cle) {
      var p = cle.split(','), td = cellule(f, +p[1], +p[0]), tip = [], c = coms[cle], l = liens[cle];
      if (!td) { return; }
      if (c) { td.classList.add('ins-com'); tip.push((c.a ? c.a + ' : ' : 'Commentaire : ') + c.t); }
      if (l) {
        td.classList.add('ins-lien');
        tip.push(l.info || (l.type === 'url' ? l.cible : 'Aller à ' + l.cible) + ' (Ctrl+clic pour suivre le lien)');
      }
      td.setAttribute('data-ins', '1'); td.title = tip.join('\n');
    });
    if (!f.lienOK) {
      f.lienOK = true;
      f.el.addEventListener('click', function (e) {
        var td = e.target.closest && e.target.closest('td.ins-lien'), l;
        if (!td || !(e.ctrlKey || e.metaKey)) { return; }
        l = (E.liens[f.id] || {})[td.getAttribute('data-y') + ',' + td.getAttribute('data-x')];
        if (l) { suivreLien(l); }
      });
    }
  }
  function suivreLien(l) {
    var i, cible, p, nom, ref;
    if (l.type === 'url') {
      var u = urlSure(l.cible);
      if (u) { window.open(u, '_blank', 'noopener,noreferrer'); } else { dire('Adresse non valide', 3000); }
      return;
    }
    nom = String(l.feuille || ''); ref = analyser(l.cible);
    for (i = 0; i < T.feuilles.length; i++) { if (T.feuilles[i].id === l.fid || (!l.fid && T.feuilles[i].nom === nom)) { cible = i; } }
    if (cible === undefined || !ref) { dire('Destination introuvable : ' + l.cible, 3500); return; }
    T.activer(cible, true);
    p = T.feuilles[cible];
    p.inst.updateSelectionFromCoords(ref.x1, ref.y1, ref.x2, ref.y2);
    var td = cellule(p, ref.x1, ref.y1);
    if (td && td.scrollIntoView) { td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }

  /* ================================================================
   * 5. Image
   * ============================================================== */
  var champFichier;
  function insererImageFichier(fichier) {
    if (!fichier) { return; }
    if (!/^image\//.test(fichier.type)) { dire('Ce fichier n\'est pas une image', 4000); return; }
    var lecteur = new FileReader();
    lecteur.onload = function () {
      var im = new Image();
      im.onload = function () {
        var W0 = im.naturalWidth || 300, H0 = im.naturalHeight || 200, r = Math.min(1, 1000 / Math.max(W0, H0)),
            cv = document.createElement('canvas'), cx, url, w, h;
        cv.width = Math.max(1, Math.round(W0 * r)); cv.height = Math.max(1, Math.round(H0 * r));
        cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, cv.width, cv.height);
        url = cv.toDataURL('image/png');
        if (url.length > 700000) {
          cx.globalCompositeOperation = 'destination-over'; cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
          url = cv.toDataURL('image/jpeg', 0.82);
        }
        w = Math.min(360, cv.width); h = Math.max(24, Math.round(w * cv.height / cv.width));
        ajouterObjet({ type: 'image', src: url, alt: fichier.name.replace(/\.[^.]+$/, '').slice(0, 100), w: w, h: h });
      };
      im.onerror = function () { dire('Image illisible', 4000); };
      im.src = lecteur.result;
    };
    lecteur.onerror = function () { dire('Lecture du fichier impossible', 4000); };
    lecteur.readAsDataURL(fichier);
  }
  function insererImageUrl() {
    var u = window.prompt('Adresse de l\'image (https://…) :', 'https://');
    if (u === null) { return; }
    u = urlSure(u);
    if (!/^https?:\/\//i.test(u)) { dire('Adresse non valide (http ou https)', 4000); return; }
    var im = new Image();
    im.onload = function () {
      var w = Math.min(360, im.naturalWidth || 300), h = Math.max(24, Math.round(w * (im.naturalHeight || 200) / (im.naturalWidth || 300)));
      ajouterObjet({ type: 'image', src: u, alt: '', w: w, h: h });
    };
    im.onerror = function () { dire('Impossible de charger cette image', 4000); };
    im.src = u;
  }

  /* ================================================================
   * 6. SmartArt
   * ============================================================== */
  var dSmart, ctxSmart = null;
  var DEFAUT_SMART = {
    processus: 'Étape 1\nÉtape 2\nÉtape 3', liste: 'Premier élément\nDeuxième élément\nTroisième élément',
    cycle: 'Observer\nAnalyser\nConclure\nRecommencer', hierarchie: 'Direction\nService A\nService B\nService C', pyramide: 'Sommet\nMilieu\nBase'
  };
  function ouvrirSmart(o, modele) {
    ctxSmart = { o: o || null };
    $('smModele').value = o ? o.modele : (modele || 'processus');
    $('smItems').value = o ? o.items.join('\n') : DEFAUT_SMART[$('smModele').value];
    $('smCouleur').value = o ? couleurOk(o.couleur, '#2e7d32') : '#2e7d32';
    dSmart.querySelector('h2').textContent = o ? 'Modifier le SmartArt' : 'Insérer un SmartArt';
    ouvrir(dSmart);
    $('smItems').focus();
  }
  function validerSmart() {
    var items = $('smItems').value.split('\n').map(function (s) { return s.trim().slice(0, 60); }).filter(Boolean).slice(0, 12), o = ctxSmart.o, g, w, h;
    if (!items.length) { erreur(dSmart, 'Écrivez au moins un élément.'); return; }
    if (o) {
      o.modele = $('smModele').value; o.items = items; o.couleur = $('smCouleur').value;
      dSmart.close(); remplacer(o); changer(); return;
    }
    g = svgSmart($('smModele').value, items, $('smCouleur').value);
    w = Math.min(520, g.w); h = Math.round(w * g.h / g.w);
    dSmart.close();
    ajouterObjet({ type: 'smartart', modele: $('smModele').value, items: items, couleur: $('smCouleur').value, w: w, h: h });
  }

  /* ================================================================
   * 7. Équation (KaTeX)
   * ============================================================== */
  var dEq, ctxEq = null;
  var SNIPPETS_EQ = [
    ['Fraction', '\\frac{}{}', 6], ['Racine', '\\sqrt{}', 6], ['Exposant', '^{}', 2], ['Indice', '_{}', 2],
    ['Somme', '\\sum_{i=1}^{n} ', 17], ['Intégrale', '\\int_{a}^{b} f(x)\\,dx', 21], ['Δ', '\\Delta ', 7], ['π', '\\pi ', 4],
    ['→', '\\rightarrow ', 12], ['±', '\\pm ', 4], ['Chimie', '\\ce{}', 4]
  ];
  var PRESETS_EQ = [
    ['Fraction', '\\dfrac{a}{b}'], ['Racine carrée', '\\sqrt{x}'], ['Théorème de Pythagore', 'a^2 + b^2 = c^2'],
    ['Loi d\'Ohm', 'U = R \\times I'], ['Vitesse moyenne', 'v = \\dfrac{d}{t}'], ['Équation-bilan (chimie)', '\\ce{2H2 + O2 -> 2H2O}'],
    ['Équation du second degré', 'x = \\dfrac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'], ['Somme', '\\sum_{i=1}^{n} x_i'], ['Intégrale', '\\int_{a}^{b} f(x)\\,dx']
  ];
  function ouvrirEquation(o) {
    ctxEq = { o: o || null };
    $('eqTexte').value = o ? o.latex : '';
    dEq.querySelector('h2').textContent = o ? 'Modifier l\'équation' : 'Insérer une équation';
    majApercuEq();
    ouvrir(dEq);
    $('eqTexte').focus();
  }
  function majApercuEq() {
    var v = $('eqTexte').value.trim(), a = $('eqApercu');
    a.innerHTML = '';
    if (!v) { a.textContent = 'Aperçu'; a.classList.add('vide'); return; }
    a.classList.remove('vide');
    rendreEquation(a, v);
  }
  function validerEq() {
    var v = $('eqTexte').value.trim().slice(0, 600), o = ctxEq.o;
    if (!v) { erreur(dEq, 'Écrivez une équation (syntaxe LaTeX, par exemple \\frac{a}{b}).'); return; }
    dEq.close();
    if (o) { o.latex = v; remplacer(o); changer(); } else { ajouterObjet({ type: 'equation', latex: v }); }
  }

  /* ================================================================
   * 8. Graphiques : recommandé, standard (menu), sparkline
   * ============================================================== */
  var dReco, dSpark, ctxSpark = null;
  function estTexte(v) { return v !== '' && v != null && U.enNombre(v) === null; }
  function detecter(M) {
    var ent = M.length > 1 && M[0].some(estTexte) && M[1].some(function (v) { return U.enNombre(v) !== null; }),
        corps = M.slice(ent ? 1 : 0),
        etq = corps.length > 0 && corps.filter(function (r) { return estTexte(r[0]); }).length >= corps.length / 2;
    return { entetes: ent, etiquettes: etq };
  }
  function ouvrirReco() {
    var f = feuille(), p = f && selOuRegion(f), M, det, c0, nbS, nl, cands = [], liste = $('recoListe'), nb = 0, positifs = true, premNum, i, g, url;
    if (!p) { dire('Sélectionnez d\'abord vos données'); return; }
    if (!T.graphiqueEnImage) { dire('Le module « Graphiques » n\'est pas chargé', 4000); return; }
    M = valeursPlage(f, p); det = detecter(M);
    c0 = det.etiquettes ? 1 : 0; nbS = (M[0] || []).length - c0; nl = M.length - (det.entetes ? 1 : 0);
    premNum = nl > 0 && (M[0] || []).length >= 2 && U.enNombre(M[det.entetes ? 1 : 0][0]) !== null;
    M.slice(det.entetes ? 1 : 0).forEach(function (r) { var v = U.enNombre(r[c0]); if (v !== null && v < 0) { positifs = false; } });
    if (premNum) { cands.push({ type: 'nuage', nom: 'Nuage de points', etiquettes: true }); }
    cands.push({ type: 'barres', nom: 'Histogramme', etiquettes: det.etiquettes });
    if (nl >= 3) { cands.push({ type: 'lignes', nom: 'Courbes', etiquettes: det.etiquettes }); }
    if (nbS === 1 && nl <= 12 && positifs && nl >= 2) { cands.push({ type: 'secteurs', nom: 'Secteurs', etiquettes: det.etiquettes }); }
    cands.push({ type: 'barresH', nom: 'Barres horizontales', etiquettes: det.etiquettes });
    liste.innerHTML = '';
    for (i = 0; i < cands.length && nb < 4; i++) {
      g = { id: U.nouvelId(), feuille: f.id, type: cands[i].type, plage: nomPlage(p), titre: '', entetes: det.entetes, etiquettes: cands[i].etiquettes };
      url = T.graphiqueEnImage(g, 240, 150);
      if (!url) { continue; }
      nb++;
      (function (gg, nom, u) {
        var b = el('button', 'reco-carte'), im = el('img');
        b.type = 'button'; im.src = u; im.alt = '';
        b.appendChild(im); b.appendChild(el('span', null, esc(nom)));
        b.addEventListener('click', function () {
          T.graphiques.push(gg); dReco.close(); T.emit('graphiques'); T.emit('modif');
        });
        liste.appendChild(b);
      })(g, cands[i].nom, url);
    }
    if (!nb) { dire('Aucun graphique adapté : il faut au moins une colonne de valeurs numériques', 4500); return; }
    ouvrir(dReco);
  }
  function menuGraphique(btn) {
    var types = [['barres', 'Histogramme (barres verticales)'], ['barresH', 'Barres horizontales'], ['lignes', 'Courbes'], ['nuage', 'Nuage de points'], ['secteurs', 'Secteurs (camembert)']];
    menu(btn, types.map(function (t) {
      return { label: t[1], action: function () {
        btn.setAttribute('data-passer', '1'); btn.click(); btn.removeAttribute('data-passer');
        var s = $('grType'); if (s) { s.value = t[0]; }
      } };
    }));
  }
  function ouvrirSpark(type) {
    var f = feuille(), p = f && selOuRegion(f), dest;
    if (!p) { dire('Sélectionnez d\'abord les cellules de données'); return; }
    ctxSpark = { f: f };
    dest = adr(p.x2 + 1, p.y1) + (p.y2 > p.y1 ? ':' + adr(p.x2 + 1, p.y2) : '');
    $('spSrc').value = nomPlage(p); $('spDest').value = dest; $('spType').value = type; $('spCouleur').value = '#2e7d32';
    ouvrir(dSpark);
    $('spDest').focus();
  }
  function creerSparks() {
    var f = ctxSpark.f, src = analyser($('spSrc').value), dst = analyser($('spDest').value), nl, nc, dl, dc, items = [], i;
    if (!src || !dst) { erreur(dSpark, 'Plage invalide : écrivez par exemple B2:G2 puis H2.'); return; }
    nl = src.y2 - src.y1 + 1; nc = src.x2 - src.x1 + 1; dl = dst.y2 - dst.y1 + 1; dc = dst.x2 - dst.x1 + 1;
    if (dl === 1 && dc === 1) { items.push({ src: src, x: dst.x1, y: dst.y1 }); }
    else if (dc === 1 && dl === nl) { for (i = 0; i < nl; i++) { items.push({ src: { x1: src.x1, x2: src.x2, y1: src.y1 + i, y2: src.y1 + i }, x: dst.x1, y: dst.y1 + i }); } }
    else if (dl === 1 && dc === nc) { for (i = 0; i < nc; i++) { items.push({ src: { x1: src.x1 + i, x2: src.x1 + i, y1: src.y1, y2: src.y2 }, x: dst.x1 + i, y: dst.y1 }); } }
    else { erreur(dSpark, 'L\'emplacement doit être une seule cellule, ou avoir autant de cellules que les données ont de lignes (ou de colonnes).'); return; }
    E.sparklines = E.sparklines.filter(function (s) {
      return !(s.feuille === f.id && items.some(function (it) { return it.x === s.x && it.y === s.y; }));
    });
    items.forEach(function (it) {
      E.sparklines.push({ id: U.nouvelId(), feuille: f.id, src: nomPlage(it.src), x: it.x, y: it.y, type: $('spType').value, couleur: $('spCouleur').value });
    });
    dSpark.close(); changer(); rendre();
  }
  function supprimerSparks(btn) {
    var f = feuille(), s = T.selection(), n;
    if (!f || !s) { return; }
    n = E.sparklines.length;
    E.sparklines = E.sparklines.filter(function (sp) { return !(sp.feuille === f.id && dansPlage(s, sp.x, sp.y)); });
    if (E.sparklines.length === n) { dire('Aucune sparkline dans la sélection'); return; }
    changer(); rendre();
  }

  /* ================================================================
   * 9. Commentaire et lien
   * ============================================================== */
  var dCom, ctxCom = null, dLien, ctxLien = null;
  function ouvrirCommentaire() {
    var f = feuille(), s = T.selection(), cle, ex, a = '';
    if (!f || !s) { dire('Sélectionnez d\'abord une cellule'); return; }
    cle = s.y1 + ',' + s.x1;
    ex = (E.commentaires[f.id] || {})[cle];
    ctxCom = { f: f, x: s.x1, y: s.y1, cle: cle };
    try { a = localStorage.getItem(CLE_AUTEUR) || ''; } catch (e) { a = ''; }
    $('comAuteur').value = ex ? (ex.a || '') : a;
    $('comTexte').value = ex ? ex.t : '';
    $('comSup').hidden = !ex;
    dCom.querySelector('h2').textContent = (ex ? 'Commentaire de la cellule ' : 'Nouveau commentaire sur la cellule ') + adr(s.x1, s.y1);
    ouvrir(dCom);
    $('comTexte').focus();
  }
  function validerCommentaire() {
    var t = $('comTexte').value.trim().slice(0, 1000), a = $('comAuteur').value.trim().slice(0, 40), c = ctxCom;
    if (!t) { erreur(dCom, 'Écrivez le commentaire.'); return; }
    try { localStorage.setItem(CLE_AUTEUR, a); } catch (e) { /* ok */ }
    (E.commentaires[c.f.id] = E.commentaires[c.f.id] || {})[c.cle] = { t: t, a: a, d: new Date().toISOString().slice(0, 10) };
    dCom.close(); marquerCellules(c.f); changer();
  }
  function supprimerCommentaire() {
    var c = ctxCom;
    if (E.commentaires[c.f.id]) { delete E.commentaires[c.f.id][c.cle]; }
    dCom.close(); marquerCellules(c.f); changer();
  }
  function basculerPaneLien() {
    var url = dLien.querySelector('input[name="lienType"]:checked').value === 'url';
    $('lienPaneUrl').hidden = !url; $('lienPaneCell').hidden = url;
  }
  function ouvrirLien() {
    var f = feuille(), s = T.selection(), cle, ex, sel = $('lienFeuille');
    if (!f || !s) { dire('Sélectionnez d\'abord une cellule'); return; }
    cle = s.y1 + ',' + s.x1;
    ex = (E.liens[f.id] || {})[cle];
    ctxLien = { f: f, x: s.x1, y: s.y1, cle: cle };
    sel.innerHTML = '';
    T.feuilles.forEach(function (ff) { sel.appendChild(new Option(ff.nom, ff.id)); });
    sel.value = ex && ex.fid ? ex.fid : f.id;
    dLien.querySelector('input[value="' + (ex && ex.type === 'cellule' ? 'cellule' : 'url') + '"]').checked = true;
    $('lienUrl').value = ex && ex.type === 'url' ? ex.cible : 'https://';
    $('lienRef').value = ex && ex.type === 'cellule' ? ex.cible : 'A1';
    $('lienTexte').value = ex ? ex.texte || '' : texteCellule(f, s.x1, s.y1);
    $('lienInfo').value = ex ? ex.info || '' : '';
    $('lienSup').hidden = !ex;
    basculerPaneLien();
    ouvrir(dLien);
    ($('lienPaneUrl').hidden ? $('lienRef') : $('lienUrl')).focus();
  }
  function validerLien() {
    var c = ctxLien, f = c.f, type = dLien.querySelector('input[name="lienType"]:checked').value, l, texte = $('lienTexte').value.trim().slice(0, 200), ff, ref, cell;
    if (type === 'url') {
      var u = urlSure($('lienUrl').value);
      if (!u) { erreur(dLien, 'Adresse non valide : utilisez http://, https://, mailto: ou tel:'); return; }
      l = { type: 'url', cible: u };
    } else {
      ref = analyser($('lienRef').value); ff = T.feuilleParId($('lienFeuille').value);
      if (!ref || !ff) { erreur(dLien, 'Référence non reconnue : écrivez par exemple B3.'); return; }
      l = { type: 'cellule', cible: nomPlage(ref), fid: ff.id, feuille: ff.nom };
    }
    l.texte = texte; l.info = $('lienInfo').value.trim().slice(0, 150);
    (E.liens[f.id] = E.liens[f.id] || {})[c.cle] = l;
    cell = f.inst.options.data[c.y] && f.inst.options.data[c.y][c.x];
    if (!(typeof cell === 'string' && cell.charAt(0) === '=')) {
      var voulu = texte || (cell == null || cell === '' ? (type === 'url' ? l.cible : l.cible) : String(cell));
      if (String(cell == null ? '' : cell) !== voulu) { f.inst.setValueFromCoords(c.x, c.y, voulu, true); }
    }
    dLien.close(); marquerCellules(f); changer();
  }
  function supprimerLien() {
    var c = ctxLien;
    if (E.liens[c.f.id]) { delete E.liens[c.f.id][c.cle]; }
    dLien.close(); marquerCellules(c.f); changer();
  }

  /* ================================================================
   * 10. Segment
   * ============================================================== */
  function majBoutons() {
    var b = $('btnSegment'), f = feuille(), s = f && f.inst && T.selection(), ok;
    if (!b) { return; }
    ok = !!(f && s && tableauSous(f, s.x1, s.y1));
    b.disabled = !ok;
    b.title = ok ? 'Insérer un segment : boutons de filtre pour le tableau' : 'Segment : sélectionnez d\'abord une cellule d\'un tableau (Insertion > Tableau)';
  }
  function menuSegment(btn) {
    var f = feuille(), s = T.selection(), tb = f && s && tableauSous(f, s.x1, s.y1), items = [], x;
    if (!tb) { dire('Sélectionnez d\'abord une cellule d\'un tableau (Insertion > Tableau)', 4000); return; }
    items.push({ titre: 'Filtrer le tableau par :' });
    for (x = tb.x1; x <= tb.x2; x++) {
      (function (xx) {
        items.push({ label: nomColonne(f, tb, xx), action: function () { ajouterObjet({ type: 'segment', tableau: tb.id, col: xx, masque: [], w: 190 }); } });
      })(x);
    }
    menu(btn, items);
  }

  /* ================================================================
   * 11. Zone de texte, Text Art
   * ============================================================== */
  function insererTexte(vertical) {
    var o = ajouterObjet({ type: 'texte', texte: 'Texte', w: vertical ? 60 : 170, h: vertical ? 150 : 56, taille: 16, couleur: '#1b2540', fond: '', trait: '#9e9e9e', vertical: !!vertical });
    demarrerEdition(o);
  }
  function insererArt(i) {
    var o = ajouterObjet({ type: 'texteart', art: i, texte: 'Votre texte', taille: 36 });
    demarrerEdition(o);
  }
  function demarrerEdition(o) {
    if (!o) { return; }
    setTimeout(function () {
      var f = feuille(), c = f && f.couche, d = c && domObjet(c, o.id);
      if (d) { editerObjet(f, o, d); }
    }, 30);
  }

  /* ================================================================
   * 12. En-tête et pied de page (impression)
   * ============================================================== */
  var dEnt, dernierChamp = null, CHAMPS_EP = ['hfEG', 'hfEC', 'hfED', 'hfPG', 'hfPC', 'hfPD'];
  var PAGE_OK = (function () { var m = /(?:Chrome|Chromium|Edg)\/(\d+)/.exec(navigator.userAgent || ''); return !!m && +m[1] >= 131; })();
  function cssChaine(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\n\r]/g, ' ') + '"'; }
  function contenuMarge(txt, f) {
    var re = /&\[(Page|Pages|Date|Heure|Feuille)\]/g, out = [], last = 0, m;
    if (!txt) { return 'none'; }
    while ((m = re.exec(txt))) {
      if (m.index > last) { out.push(cssChaine(txt.slice(last, m.index))); }
      if (m[1] === 'Page') { out.push('counter(page)'); }
      else if (m[1] === 'Pages') { out.push('counter(pages)'); }
      else if (m[1] === 'Date') { out.push(cssChaine(new Date().toLocaleDateString('fr-FR'))); }
      else if (m[1] === 'Heure') { out.push(cssChaine(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))); }
      else { out.push(cssChaine(f ? f.nom : '')); }
      last = re.lastIndex;
    }
    if (last < txt.length) { out.push(cssChaine(txt.slice(last))); }
    return out.length ? out.join(' ') : 'none';
  }
  function majImpression() {
    var st = $('insPageStyle'), h = E.entetePied, f = feuille(), pos = ['left', 'center', 'right'], css;
    if (!st) { st = el('style'); st.id = 'insPageStyle'; document.head.appendChild(st); }
    if (!PAGE_OK || !h.entete.concat(h.pied).some(Boolean)) { st.textContent = ''; return; }
    css = '@page{margin:18mm 12mm;';
    h.entete.forEach(function (t, i) { css += '@top-' + pos[i] + '{content:' + contenuMarge(t, f) + ';font:9pt sans-serif;color:#444;}'; });
    h.pied.forEach(function (t, i) { css += '@bottom-' + pos[i] + '{content:' + contenuMarge(t, f) + ';font:9pt sans-serif;color:#444;}'; });
    st.textContent = css + '}';
  }
  function apercuEP() {
    var f = feuille(), r = function (t) {
      return t.replace(/&\[Page\]/g, '1').replace(/&\[Pages\]/g, '3').replace(/&\[Date\]/g, new Date().toLocaleDateString('fr-FR'))
        .replace(/&\[Heure\]/g, new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })).replace(/&\[Feuille\]/g, f ? f.nom : '');
    };
    $('hfApercu').textContent = 'En-tête : ' + (['hfEG', 'hfEC', 'hfED'].map(function (i) { return r($(i).value); }).join('  |  ')) +
      '\nPied de page : ' + (['hfPG', 'hfPC', 'hfPD'].map(function (i) { return r($(i).value); }).join('  |  '));
  }
  function ouvrirEntete() {
    var h = E.entetePied;
    CHAMPS_EP.forEach(function (id, i) { $(id).value = i < 3 ? h.entete[i] : h.pied[i - 3]; });
    $('hfNote').hidden = PAGE_OK;
    apercuEP();
    ouvrir(dEnt);
    $('hfEG').focus();
  }
  function enregistrerEntete() {
    E.entetePied = {
      entete: CHAMPS_EP.slice(0, 3).map(function (i) { return $(i).value.slice(0, 120); }),
      pied: CHAMPS_EP.slice(3).map(function (i) { return $(i).value.slice(0, 120); })
    };
    majImpression(); changer();
  }
  function avantImpression() {
    var f = feuille(), d, maxL = 0, maxC = 0, x, y, inst, tr;
    majImpression();
    if (!f || !f.inst) { return; }
    inst = f.inst; d = inst.options.data;
    if (E.objets.some(function (o) { return o.feuille === f.id; })) { return; }
    for (y = 0; y < d.length; y++) { for (x = 0; x < (d[y] || []).length; x++) { if (plein(d, y, x)) { if (y > maxL) { maxL = y; } if (x > maxC) { maxC = x; } } } }
    E.sparklines.forEach(function (s) { if (s.feuille === f.id) { maxL = Math.max(maxL, s.y); maxC = Math.max(maxC, s.x); } });
    f.impr = { rows: [], cols: [] };
    for (y = maxL + 1; y < inst.rows.length; y++) {
      if (inst.rows[y].style.display !== 'none') { inst.rows[y].style.display = 'none'; f.impr.rows.push(y); }
    }
    for (x = maxC + 1; x < inst.headers.length; x++) {
      if (inst.headers[x]) { inst.headers[x].style.display = 'none'; }
      if (inst.colgroup[x]) { inst.colgroup[x].style.display = 'none'; }
      for (y = 0; y < inst.rows.length; y++) { tr = inst.rows[y]; if (tr.children[x + 1]) { tr.children[x + 1].style.display = 'none'; } }
      f.impr.cols.push(x);
    }
  }
  function apresImpression() {
    T.feuilles.forEach(function (f) {
      if (!f.impr || !f.inst) { return; }
      f.impr.rows.forEach(function (y) { if (f.inst.rows[y]) { f.inst.rows[y].style.display = ''; } });
      f.impr.cols.forEach(function (x) {
        var y, tr;
        if (f.inst.headers[x]) { f.inst.headers[x].style.display = ''; }
        if (f.inst.colgroup[x]) { f.inst.colgroup[x].style.display = ''; }
        for (y = 0; y < f.inst.rows.length; y++) { tr = f.inst.rows[y]; if (tr.children[x + 1]) { tr.children[x + 1].style.display = ''; } }
      });
      f.impr = null;
    });
  }

  /* ================================================================
   * 13. Symboles
   * ============================================================== */
  var SYMBOLES = [
    ['Grec', 'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'],
    ['Maths', '±×÷=≠≈≡<>≤≥∞√∛∑∏∫∂∇∈∉⊂⊃∩∪∅∀∃¬∧∨∝∠⟂∥'],
    ['Flèches', '←→↑↓↔↕⇐⇒⇔⇌⇄↗↘↙↖⟶⟵⟷'],
    ['Sciences', '°℃℉µΩÅ‰′″⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉₊₋⁼₌ₐₑₓ'],
    ['Divers', '©®™§¶†‡•…«»“”‘’€£¥¢½¼¾★☆✓✗']
  ];
  function insererSymbole(s) {
    var f = feuille(), inst = f && f.inst, a = document.activeElement, ed = null, x, y, v, d;
    if (a && a.id === 'rbFormule') { ed = a; }
    else if (inst && inst.edition && inst.edition[0] && inst.edition[0].querySelector) { ed = inst.edition[0].querySelector('input,textarea'); }
    if (ed) { inserer(ed, s); return; }
    var sel = T.selection();
    if (!f || !sel) { return; }
    x = sel.x1; y = sel.y1; d = inst.options.data;
    v = d[y] && d[y][x] != null ? String(d[y][x]) : '';
    if (v.charAt(0) === '=') { dire('Double-cliquez dans la cellule pour insérer un symbole dans la formule', 3500); return; }
    inst.setValueFromCoords(x, y, v + s, true);
  }
  function popoverSymboles(btn) {
    if (menuOuvert && menuOuvert.bouton === btn) { fermerMenu(); return; }
    var n = el('div', 'ins-symboles'), onglets = el('div', 'sym-onglets'), grille = el('div', 'sym-grille');
    function afficher(k) {
      grille.innerHTML = '';
      Array.prototype.forEach.call(onglets.children, function (b, i) { b.setAttribute('aria-pressed', i === k ? 'true' : 'false'); });
      Array.from(SYMBOLES[k][1]).forEach(function (c) {
        var b = el('button', 'sym', esc(c)); b.type = 'button'; b.title = c + ' (U+' + c.codePointAt(0).toString(16).toUpperCase() + ')';
        b.addEventListener('click', function () { insererSymbole(c); });
        grille.appendChild(b);
      });
    }
    SYMBOLES.forEach(function (cat, k) {
      var b = el('button', 'sym-onglet', esc(cat[0])); b.type = 'button';
      b.addEventListener('click', function () { afficher(k); });
      onglets.appendChild(b);
    });
    n.appendChild(onglets); n.appendChild(grille);
    afficher(0);
    popover(btn, n);
  }

  /* ================================================================
   * 14. Construction des dialogues, câblage des boutons
   * ============================================================== */
  function options(liste) { return liste.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); }

  function construireDialogues() {
    dTcd = dialogue('insTcd', 'Tableau croisé dynamique',
      '<label>Plage de données (la première ligne contient les en-têtes)<input id="tcdPlage" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<label>Champ en lignes<select id="tcdLigne"></select></label>' +
      '<label>Champ en colonnes (facultatif)<select id="tcdCol"></select></label>' +
      '<label>Champ à calculer<select id="tcdVal"></select></label>' +
      '<label>Calcul<select id="tcdFn">' + options([['somme', 'Somme'], ['moyenne', 'Moyenne'], ['nb', 'Nombre'], ['min', 'Minimum'], ['max', 'Maximum']]) + '</select></label>' +
      '<p class="aide">Le résultat est écrit dans une nouvelle feuille.</p>', 'Créer');
    $('tcdPlage').addEventListener('change', remplirChampsTcd);
    soumettre(dTcd, creerTcd);

    dTab = dialogue('insTab', 'Mettre sous forme de tableau',
      '<label>Plage du tableau<input id="tabPlage" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<label class="case"><input type="checkbox" id="tabEntetes" checked> La première ligne contient les en-têtes</label>' +
      '<label>Style<select id="tabStyle">' + options([['vert', 'Vert'], ['bleu', 'Bleu'], ['gris', 'Gris'], ['orange', 'Orange']]) + '</select></label>' +
      '<p class="aide">Un tableau peut ensuite être filtré avec des segments (bouton « Segment »).</p>', 'Appliquer');
    var bd = el('button', null, 'Dissocier le tableau'); bd.type = 'button'; bd.id = 'tabDissocier'; bd.hidden = true;
    bd.addEventListener('click', dissocierTableau);
    dTab.querySelector('.boutons').insertBefore(bd, dTab.querySelector('.boutons').firstChild);
    soumettre(dTab, creerTableau);

    dReco = dialogue('insReco', 'Graphiques recommandés', '<p class="aide">Cliquez sur le graphique à créer.</p><div id="recoListe" class="reco-liste"></div>', null, 'large');

    dSpark = dialogue('insSpark', 'Graphique sparkline',
      '<label>Plage de données<input id="spSrc" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<label>Emplacement (cellule ou plage)<input id="spDest" type="text" autocomplete="off" spellcheck="false"></label>' +
      '<label>Type<select id="spType">' + options([['ligne', 'Ligne'], ['colonne', 'Colonne'], ['gp', 'Gain / perte']]) + '</select></label>' +
      '<label>Couleur<input id="spCouleur" type="color" value="#2e7d32"></label>', 'Créer');
    soumettre(dSpark, creerSparks);

    dSmart = dialogue('insSmart', 'Insérer un SmartArt',
      '<label>Modèle<select id="smModele">' + options(MODELES_SMART) + '</select></label>' +
      '<label>Éléments (un par ligne ; pour une hiérarchie, la 1re ligne est le responsable)<textarea id="smItems" rows="6"></textarea></label>' +
      '<label>Couleur<select id="smCouleur">' + options(COULEURS_SMART.map(function (c) { return [c[1], c[0]]; })) + '</select></label>', 'Insérer');
    $('smModele').addEventListener('change', function () { if (!ctxSmart.o) { $('smItems').value = DEFAUT_SMART[$('smModele').value]; } });
    soumettre(dSmart, validerSmart);

    dEq = dialogue('insEq', 'Insérer une équation',
      '<div class="eq-outils" id="eqOutils"></div>' +
      '<label>Équation (syntaxe LaTeX ; <code>\\ce{…}</code> pour la chimie)<textarea id="eqTexte" rows="3" spellcheck="false"></textarea></label>' +
      '<div class="eq-apercu" id="eqApercu" aria-live="polite"></div>', 'Insérer', 'large');
    SNIPPETS_EQ.forEach(function (s) {
      var b = el('button', null, esc(s[0])); b.type = 'button'; b.title = s[1];
      b.addEventListener('click', function () { inserer($('eqTexte'), s[1], s[2]); });
      $('eqOutils').appendChild(b);
    });
    $('eqTexte').addEventListener('input', majApercuEq);
    soumettre(dEq, validerEq);

    dCom = dialogue('insCom', 'Commentaire',
      '<label>Auteur<input id="comAuteur" type="text" maxlength="40" autocomplete="name"></label>' +
      '<label>Commentaire<textarea id="comTexte" rows="4" maxlength="1000"></textarea></label>', 'Enregistrer');
    var bs = el('button', null, 'Supprimer'); bs.type = 'button'; bs.id = 'comSup'; bs.hidden = true;
    bs.addEventListener('click', supprimerCommentaire);
    dCom.querySelector('.boutons').insertBefore(bs, dCom.querySelector('.boutons').firstChild);
    soumettre(dCom, validerCommentaire);

    dLien = dialogue('insLien', 'Lien',
      '<fieldset class="lien-type"><legend>Lier à</legend>' +
      '<label class="case"><input type="radio" name="lienType" value="url" checked> Une adresse web ou un e-mail</label>' +
      '<label class="case"><input type="radio" name="lienType" value="cellule"> Une cellule de ce classeur</label></fieldset>' +
      '<div id="lienPaneUrl"><label>Adresse<input id="lienUrl" type="text" autocomplete="url" spellcheck="false"></label></div>' +
      '<div id="lienPaneCell" hidden><label>Feuille<select id="lienFeuille"></select></label><label>Cellule<input id="lienRef" type="text" autocomplete="off" spellcheck="false"></label></div>' +
      '<label>Texte à afficher<input id="lienTexte" type="text" maxlength="200"></label>' +
      '<label>Info-bulle (facultatif)<input id="lienInfo" type="text" maxlength="150"></label>' +
      '<p class="aide">Pour suivre un lien : Ctrl+clic sur la cellule.</p>', 'OK');
    var bl = el('button', null, 'Supprimer le lien'); bl.type = 'button'; bl.id = 'lienSup'; bl.hidden = true;
    bl.addEventListener('click', supprimerLien);
    dLien.querySelector('.boutons').insertBefore(bl, dLien.querySelector('.boutons').firstChild);
    Array.prototype.forEach.call(dLien.querySelectorAll('input[name="lienType"]'), function (r) { r.addEventListener('change', basculerPaneLien); });
    soumettre(dLien, validerLien);

    dEnt = dialogue('insEnt', 'En-tête et pied de page',
      '<p class="aide">Utilisés à l\'impression. Insérez des champs : <span id="hfJetons"></span></p>' +
      '<fieldset class="hf"><legend>En-tête</legend><input id="hfEG" placeholder="Gauche"><input id="hfEC" placeholder="Centre"><input id="hfED" placeholder="Droite"></fieldset>' +
      '<fieldset class="hf"><legend>Pied de page</legend><input id="hfPG" placeholder="Gauche"><input id="hfPC" placeholder="Centre"><input id="hfPD" placeholder="Droite"></fieldset>' +
      '<pre class="hf-apercu" id="hfApercu" aria-live="polite"></pre>' +
      '<p class="aide" id="hfNote" hidden>Les numéros de page ne sont imprimés que par Chrome ou Edge (version 131 ou plus). Avec un autre navigateur, activez « En-têtes et pieds de page » dans la fenêtre d\'impression.</p>', 'Enregistrer');
    [['Page', 'Numéro de page'], ['Pages', 'Nombre de pages'], ['Date', 'Date'], ['Heure', 'Heure'], ['Feuille', 'Nom de la feuille']].forEach(function (j) {
      var b = el('button', 'hf-jeton', esc(j[1])); b.type = 'button';
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { if (dernierChamp) { inserer(dernierChamp, '&[' + j[0] + ']'); } else { dire('Cliquez d\'abord dans un des champs', 2500); } });
      $('hfJetons').appendChild(b);
    });
    CHAMPS_EP.forEach(function (id) {
      $(id).maxLength = 120;
      $(id).addEventListener('focus', function () { dernierChamp = $(id); });
      $(id).addEventListener('input', apercuEP);
    });
    var bi = el('button', null, 'Imprimer…'); bi.type = 'button';
    bi.addEventListener('click', function () { enregistrerEntete(); dEnt.close(); setTimeout(function () { window.print(); }, 150); });
    dEnt.querySelector('.boutons').insertBefore(bi, dEnt.querySelector('.boutons').firstChild);
    soumettre(dEnt, function () { enregistrerEntete(); dEnt.close(); });
  }

  function lier(id, fn) {
    var b = $(id);
    if (b) { b.addEventListener('click', function (e) { fn(b, e); }); }
  }

  function brancher() {
    construireDialogues();
    champFichier = el('input'); champFichier.type = 'file'; champFichier.accept = 'image/*'; champFichier.hidden = true;
    champFichier.addEventListener('change', function () { insererImageFichier(champFichier.files[0]); champFichier.value = ''; });
    document.body.appendChild(champFichier);

    // les boutons de l'onglet ne doivent pas retirer le focus à la cellule en cours d'édition
    var panneau = $('rbP-insertion');
    if (panneau) { panneau.addEventListener('mousedown', function (e) { if (e.target.closest('button')) { e.preventDefault(); } }); }

    lier('btnCopier', function () { copier(false); });
    lier('btnCouper', function () { copier(true); });
    lier('btnColler', coller);
    lier('btnPinceau', function (b) { activerPinceau(b); });
    lier('btnTcd', ouvrirTcd);
    lier('btnTableau', ouvrirTableau);
    lier('btnImage', function (b) {
      menu(b, [{ label: 'Image à partir d\'un fichier…', action: function () { champFichier.click(); } },
               { label: 'Image à partir d\'une adresse web…', action: insererImageUrl }]);
    });
    lier('btnForme', function (b) {
      menu(b, Object.keys(FORMES).map(function (k) {
        return { label: FORMES[k][0], icone: svgForme(k, '#4caf50', '#2e7d32', true), action: function () {
          var l = k === 'ligne';
          ajouterObjet({ type: 'forme', forme: k, w: l ? 160 : 120, h: l ? 24 : 90, fond: '#4caf50', trait: '#2e7d32', texte: '', couleur: '#ffffff', taille: 16 });
        } };
      }));
    });
    lier('btnSmartArt', function (b) {
      menu(b, MODELES_SMART.map(function (m) { return { label: m[1], action: function () { ouvrirSmart(null, m[0]); } }; }));
    });
    lier('btnReco', ouvrirReco);
    var bg = $('btnGraphique');
    if (bg) {
      bg.addEventListener('click', function (e) {
        if (bg.getAttribute('data-passer')) { return; }
        e.stopImmediatePropagation(); e.preventDefault();
        menuGraphique(bg);
      }, true);
    }
    lier('btnSparkline', function (b) {
      menu(b, [{ label: 'Ligne', action: function () { ouvrirSpark('ligne'); } }, { label: 'Colonne', action: function () { ouvrirSpark('colonne'); } },
               { label: 'Gain / perte', action: function () { ouvrirSpark('gp'); } }, { sep: true },
               { label: 'Supprimer les sparklines de la sélection', action: supprimerSparks }]);
    });
    lier('btnCommentaire', ouvrirCommentaire);
    lier('btnLien', ouvrirLien);
    lier('btnSegment', menuSegment);
    lier('btnZoneTexte', function (b) {
      menu(b, [{ label: 'Zone de texte horizontale', action: function () { insererTexte(false); } },
               { label: 'Zone de texte verticale', action: function () { insererTexte(true); } }]);
    });
    lier('btnTextArt', function (b) {
      menu(b, ARTS.map(function (a, i) { return { label: a[0], style: a[1] + 'font-size:17px;', action: function () { insererArt(i); } }; }));
    });
    lier('btnEntete', ouvrirEntete);
    lier('btnEquation', function (b) {
      var items = PRESETS_EQ.map(function (p) { return { label: p[0], action: function () { ajouterObjet({ type: 'equation', latex: p[1] }); } }; });
      items.push({ sep: true });
      items.push({ label: 'Équation personnalisée…', action: function () { ouvrirEquation(null); } });
      menu(b, items);
    });
    lier('btnSymbole', popoverSymboles);

    // aide
    var aide = $('aide');
    if (aide && aide.querySelector('form')) {
      aide.insertBefore(el('p', null, '<b>Insertion</b> : onglet « Insertion » du ruban. Images, formes, zones de texte, SmartArt et équations sont des objets flottants : glissez-les, redimensionnez-les avec le carré en bas à droite, double-clic pour les modifier, Suppr pour les retirer. Les liens se suivent par Ctrl+clic.'), aide.querySelector('form'));
    }
  }

  /* ================================================================
   * 15. Export / import .xlsx (appelé par js/xlsx-io.js)
   * ============================================================== */
  var COULEUR_ART = ['#1565c0', '#2e7d32', '#c62828', '#00b8d4', '#607d8b', '#e53935', '#ffb300'];
  function hauteurLigne(f, y) {
    var tr = f.inst.rows[y], g = f.geo || { rh: 25 }, h = tr && parseInt(tr.style.height, 10);
    return h || g.rh || 25;
  }
  // position en pixels dans la grille -> { col, row } fractionnaires pour ExcelJS
  function versCellule(snap, f, px, py) {
    var g = f.geo || { x0: 50, y0: 26, rh: 25 }, x = Math.max(0, px - g.x0), y = Math.max(0, py - g.y0), L = snap.largeurs || [], col = 0, row = 0, w, h;
    for (;; col++) { w = L[col] || T.LARGEUR_COL; if (x < w || col > T.MAX_COLS + 5) { break; } x -= w; }
    for (;; row++) { h = hauteurLigne(f, row); if (y < h || row > T.MAX_LIGNES + 5) { break; } y -= h; }
    return { col: col + x / (w || 1), row: row + y / (h || 1) };
  }
  function rasteriser(svg, w, h) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () {
        try {
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(w * 2)); cv.height = Math.max(1, Math.round(h * 2));
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/png'));
        } catch (e) { resolve(null); }
      };
      im.onerror = function () { resolve(null); };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function svgEnveloppe(w, h, interieur) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' + interieur + '</svg>';
  }
  function svgObjet(f, o) {
    var w = Math.max(24, nombre(o.w, 120)), h = Math.max(24, nombre(o.h, 80)), s, t, taille, d, L, i;
    if (o.type === 'forme') {
      taille = nombre(o.taille, 16);
      s = '<svg x="0" y="0" width="' + w + '" height="' + h + '" viewBox="0 0 100 100" preserveAspectRatio="none" fill="' + (o.forme === 'ligne' ? 'none' : couleurOk(o.fond, '#4caf50')) +
        '" stroke="' + couleurOk(o.trait, '#2e7d32') + '" stroke-width="3" stroke-linejoin="round">' + (FORMES[o.forme] || FORMES.rect)[1] + '</svg>';
      if (o.forme !== 'ligne' && o.texte) { s += texteSvg(w / 2, h / 2, o.texte, Math.max(4, Math.floor(w / (taille * 0.55))), couleurOk(o.couleur, '#ffffff'), taille); }
      return { w: w, h: h, svg: svgEnveloppe(w, h, s) };
    }
    if (o.type === 'texte') {
      taille = nombre(o.taille, 16);
      s = '<rect x="0.5" y="0.5" width="' + (w - 1) + '" height="' + (h - 1) + '" fill="' + couleurOk(o.fond, 'none') + '" stroke="' + couleurOk(o.trait, '#9e9e9e') + '"/>';
      L = lignesTxt(o.texte || '', Math.max(4, Math.floor((w - 12) / (taille * 0.55))));
      for (i = 0; i < L.length; i++) {
        s += '<text x="6" y="' + (6 + taille + i * taille * 1.25) + '" font-family="system-ui,Arial,sans-serif" font-size="' + taille + '" fill="' + couleurOk(o.couleur, '#1b2540') + '">' + esc(L[i]) + '</text>';
      }
      return { w: w, h: h, svg: svgEnveloppe(w, h, s) };
    }
    if (o.type === 'texteart') {
      taille = nombre(o.taille, 36);
      d = f.couche && domObjet(f.couche, o.id);
      w = (d && d.offsetWidth) || Math.round(String(o.texte || '').length * taille * 0.62 + 20);
      h = (d && d.offsetHeight) || Math.round(taille * 1.4);
      t = COULEUR_ART[o.art] || COULEUR_ART[0];
      s = '<text x="10" y="' + Math.round(taille * 1.05) + '" font-family="system-ui,Arial,sans-serif" font-weight="800" font-size="' + taille + '" fill="' + t + '">' + esc(o.texte || '') + '</text>';
      return { w: w, h: h, svg: svgEnveloppe(w, h, s) };
    }
    if (o.type === 'smartart') {
      s = svgSmart(o.modele, Array.isArray(o.items) ? o.items.map(String) : [], o.couleur).svg.replace('width="100%" height="100%"', 'width="' + w + '" height="' + h + '"');
      return { w: w, h: h, svg: s };
    }
    return null;
  }
  function formatEntete(g, c, dr) {
    var jet = function (t) {
      return String(t).replace(/&/g, '&&').replace(/&&\[Page\]/g, '&P').replace(/&&\[Pages\]/g, '&N').replace(/&&\[Date\]/g, '&D')
        .replace(/&&\[Heure\]/g, '&T').replace(/&&\[Feuille\]/g, '&A');
    };
    return (g ? '&L' + jet(g) : '') + (c ? '&C' + jet(c) : '') + (dr ? '&R' + jet(dr) : '');
  }
  T.exporterInsertion = function (wb, ws, f, snap, maxC) {
    var res = { images: 0, promesses: [] }, g = f.geo, coms = E.commentaires[f.id] || {}, liens = E.liens[f.id] || {}, ep = E.entetePied, eq = [];

    // lignes masquées par un segment
    (f.masques || []).forEach(function (y) { ws.getRow(y + 1).hidden = true; });

    // en-tête et pied de page
    var eh = formatEntete(ep.entete[0], ep.entete[1], ep.entete[2]), pp = formatEntete(ep.pied[0], ep.pied[1], ep.pied[2]);
    if (eh || pp) { ws.headerFooter = { oddHeader: eh, oddFooter: pp }; }

    // liens hypertextes
    Object.keys(liens).forEach(function (k) {
      var p = k.split(','), l = liens[k], cell = ws.getCell(+p[0] + 1, +p[1] + 1), aff = f.inst.records[+p[0]] && f.inst.records[+p[0]][+p[1]], texte, cible, ft;
      texte = l.texte || (aff ? aff.textContent : '') || l.cible;
      if (l.type === 'url') { cible = urlSure(l.cible); }
      else { ft = T.feuilleParId(l.fid) || null; cible = "#'" + String(ft ? ft.nom : l.feuille || '').replace(/'/g, "''") + "'!" + l.cible; }
      if (!cible) { return; }
      cell.value = { text: String(texte), hyperlink: cible, tooltip: l.info || undefined };
      cell.font = Object.assign({ color: { argb: 'FF0563C1' }, underline: true }, cell.font && cell.font.color ? cell.font : {});
    });

    // commentaires -> notes Excel
    Object.keys(coms).forEach(function (k) {
      var p = k.split(','), c = coms[k], cell = ws.getCell(+p[0] + 1, +p[1] + 1);
      cell.note = { texts: (c.a ? [{ font: { bold: true, size: 9 }, text: c.a + ':\n' }] : []).concat([{ font: { size: 9 }, text: c.t }]) };
    });

    // images, formes, zones de texte, Text Art, SmartArt
    E.objets.forEach(function (o) {
      if (o.feuille !== f.id) { return; }
      var m, pos, w = Math.max(24, nombre(o.w, 120)), h = Math.max(24, nombre(o.h, 80)), tl, svg, ajout;
      if (o.type === 'equation') { eq.push(o); return; }
      if (o.type === 'segment') { return; }
      pos = versCellule(snap, f, nombre(o.x, 0), nombre(o.y, 0));
      ajout = function (url, ext, largeur, hauteur) {
        var id = wb.addImage({ base64: url.replace(/^data:image\/[a-z+]+;base64,/, ''), extension: ext });
        ws.addImage(id, { tl: { col: pos.col, row: pos.row }, ext: { width: largeur, height: hauteur } });
        res.images++;
      };
      if (o.type === 'image') {
        m = /^data:image\/(png|jpeg|gif);base64,/.exec(String(o.src || ''));
        if (m) { ajout(o.src, m[1], w, h); }
        else if (/^data:image\//.test(String(o.src || ''))) {
          res.promesses.push(new Promise(function (resolve) {
            var im = new Image();
            im.onload = function () {
              try { var cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0); ajout(cv.toDataURL('image/png'), 'png', w, h); } catch (e) { /* ok */ }
              resolve();
            };
            im.onerror = function () { resolve(); };
            im.src = o.src;
          }));
        }
        return;
      }
      svg = svgObjet(f, o);
      if (!svg) { return; }
      res.promesses.push(rasteriser(svg.svg, svg.w, svg.h).then(function (url) { if (url) { ajout(url, 'png', svg.w, svg.h); } }));
    });

    // équations : le texte LaTeX est conservé dans une note de la cellule la plus proche
    eq.forEach(function (o) {
      var pos = versCellule(snap, f, nombre(o.x, 0), nombre(o.y, 0)), cell = ws.getCell(Math.floor(pos.row) + 1, Math.floor(pos.col) + 1), ancien = cell.note && cell.note.texts ? cell.note.texts : [];
      cell.note = { texts: ancien.concat([{ font: { size: 9 }, text: (ancien.length ? '\n' : '') + 'Équation : ' + o.latex }]) };
    });

    // sparklines -> petites images dans la cellule
    E.sparklines.forEach(function (sp) {
      if (sp.feuille !== f.id) { return; }
      var p = analyser(sp.src), vals = [], x, y, w = (snap.largeurs && snap.largeurs[sp.x]) || T.LARGEUR_COL, h = hauteurLigne(f, sp.y), svg;
      if (!p) { return; }
      for (y = p.y1; y <= p.y2; y++) { for (x = p.x1; x <= p.x2; x++) { vals.push(U.enNombre(texteCellule(f, x, y))); } }
      svg = svgSpark(vals, sp.type, sp.couleur, Math.max(8, Math.round(w) - 6), Math.max(8, Math.round(h) - 4));
      if (!svg) { return; }
      res.promesses.push(rasteriser(svg, Math.round(w) - 6, Math.round(h) - 4).then(function (url) {
        if (!url) { return; }
        var id = wb.addImage({ base64: url.replace(/^data:image\/png;base64,/, ''), extension: 'png' });
        ws.addImage(id, { tl: { col: sp.x + 3 / w, row: sp.y + 2 / h }, ext: { width: Math.round(w) - 6, height: Math.round(h) - 4 } });
        res.images++;
      }));
    });
    return res;
  };

  // import : commentaires (notes) et liens hypertextes de la feuille ExcelJS « ws »
  T.importerInsertionFeuille = function (ws, fid, ins) {
    var coms = {}, liens = {};
    ws.eachRow({ includeEmpty: false }, function (row, rn) {
      if (rn > T.MAX_LIGNES) { return; }
      row.eachCell({ includeEmpty: false }, function (cell, cn) {
        if (cn > T.MAX_COLS) { return; }
        var cle = (rn - 1) + ',' + (cn - 1), n = cell.note, txt, a = '', m, v = cell.value, h, cible, l;
        if (n) {
          txt = typeof n === 'string' ? n : (n.texts || []).map(function (t) { return t.text; }).join('');
          m = /^([^\n:]{1,40}):\n([\s\S]*)$/.exec(txt);
          if (m) { a = m[1]; txt = m[2]; }
          txt = txt.trim().slice(0, 1000);
          if (txt) { coms[cle] = { t: txt, a: a, d: '' }; }
        }
        if (v && typeof v === 'object' && v.hyperlink) {
          h = String(v.hyperlink);
          l = { texte: v.text !== undefined ? String(v.text && v.text.richText ? v.text.richText.map(function (r) { return r.text; }).join('') : v.text) : '', info: v.tooltip ? String(v.tooltip).slice(0, 150) : '' };
          if (h.charAt(0) === '#') {
            m = /^#(?:'((?:[^']|'')+)'|([^!']+))!(.+)$/.exec(h);
            if (m && analyser(m[3])) { l.type = 'cellule'; l.feuille = (m[1] || m[2]).replace(/''/g, "'"); l.cible = nomPlage(analyser(m[3])); liens[cle] = l; }
          } else {
            cible = urlSure(h);
            if (cible) { l.type = 'url'; l.cible = cible; liens[cle] = l; }
          }
        }
      });
    });
    if (Object.keys(coms).length) { ins.commentaires[fid] = coms; }
    if (Object.keys(liens).length) { ins.liens[fid] = liens; }
  };

  /* ---------------- API pour l'onglet « Mise en page » (js/miseenpage.js) : ordre et alignement de l'objet sélectionné ---------------- */
  T.objetsApi = {
    selection: function () { var o = objetSel(); return o ? { id: o.id, type: o.type } : null; },
    ordre: function (mode) {
      var o = objetSel(), a = E.objets, i, j;
      if (!o) { return false; }
      i = a.indexOf(o);
      a.splice(i, 1);
      if (mode === 'premier') { a.push(o); }
      else if (mode === 'arriere-plan') { a.unshift(o); }
      else if (mode === 'avant') {
        j = i;
        while (j < a.length && a[j].feuille !== o.feuille) { j++; }
        if (j < a.length) { a.splice(j + 1, 0, o); } else { a.push(o); }
      } else {
        j = i - 1;
        while (j >= 0 && a[j].feuille !== o.feuille) { j--; }
        if (j >= 0) { a.splice(j, 0, o); } else { a.unshift(o); }
      }
      changer(); rendre();
      return true;
    },
    aligner: function (mode) {
      var o = objetSel(), f = feuille(), c = f && f.couche, d = c && o && domObjet(c, o.id), ct = f && f.inst && f.inst.content, g = f && f.geo, w, h, x0, y0, x1, y1;
      if (!o || !d || !ct) { return false; }
      w = d.offsetWidth; h = d.offsetHeight;
      x0 = ct.scrollLeft + (g ? g.x0 : 0); y0 = ct.scrollTop + (g ? g.y0 : 0);
      x1 = ct.scrollLeft + ct.clientWidth; y1 = ct.scrollTop + ct.clientHeight;
      if (mode === 'gauche') { o.x = x0; }
      else if (mode === 'centre') { o.x = x0 + (x1 - x0 - w) / 2; }
      else if (mode === 'droite') { o.x = x1 - w; }
      else if (mode === 'haut') { o.y = y0; }
      else if (mode === 'milieu') { o.y = y0 + (y1 - y0 - h) / 2; }
      else if (mode === 'bas') { o.y = y1 - h; }
      o.x = Math.max(0, Math.round(o.x)); o.y = Math.max(0, Math.round(o.y));
      changer(); rendre();
      return true;
    }
  };

  /* ---------------- évènements globaux ---------------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && pinceau) { annulerPinceau(); return; }
    if (!selId) { return; }
    var a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) { return; }
    if (document.querySelector('dialog[open]')) { return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); supprimerObjet(selId); }
    else if (e.key === 'Escape') { selId = null; barre(); var f = feuille(), c = f && f.couche; if (c) { Array.prototype.forEach.call(c.querySelectorAll('.ob.sel'), function (n) { n.classList.remove('sel'); }); } }
  }, true);
  document.addEventListener('mousedown', function (e) {
    if (!selId) { return; }
    if (e.target.closest && e.target.closest('.ob,.ins-barre,.ins-menu,.ins-dlg,.rb-haut')) { return; }
    selId = null;
    var f = feuille(), c = f && f.couche, b;
    if (c) {
      Array.prototype.forEach.call(c.querySelectorAll('.ob.sel'), function (n) { n.classList.remove('sel'); });
      b = c.querySelector('.ins-barre'); if (b) { c.removeChild(b); }
    }
  }, true);
  window.addEventListener('beforeprint', avantImpression);
  window.addEventListener('afterprint', apresImpression);

  T.on('selection', majBoutons);
  T.on('actif', function () { planifierRendu(0); majImpression(); });
  T.on('modif', function () { if (!interne) { planifierRendu(60); } });
  T.on('modif-distante', function () { planifierRendu(60); });
  T.on('pret', function () {
    // à ce stade tous les modules sont chargés : on se place devant T.ajusterGraphiques sans le remplacer
    var orig = T.ajusterGraphiques;
    T.ajusterGraphiques = function (f, evenement) {
      try { ajusterInsertion.apply(null, arguments); } catch (e) { if (window.console) { console.error(e); } }
      if (orig) { return orig.apply(T, arguments); }
    };
    brancher();
    planifierRendu(0);
    majImpression();
  });
})();
