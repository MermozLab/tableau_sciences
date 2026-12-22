/* Tableur Mermoz Lab – noyau : classeur multi-feuilles, formules, styles, sauvegarde.
 * Moteur : Jspreadsheet CE (MIT). Les modules xlsx-io.js, graphiques.js et collab.js
 * s'appuient sur l'objet global window.Tableur défini ici.
 */
(function () {
  'use strict';

  var CLE = 'mermozlab-tableur-v2';
  var LIGNES = 100, COLONNES = 26, LARGEUR_COL = 110;
  var MAX_LIGNES = 2000, MAX_COLS = 100;
  var REGEX_EVT = /^on(afterchanges|insertrow|deleterow|insertcolumn|deletecolumn|moverow|movecolumn|resizecolumn|resizerow|changestyle|changeheader|undo|redo|paste|merge)$/;

  var T = {
    feuilles: [],          // { id, nom, el, inst, sel }
    actif: 0,
    graphiques: [],        // { id, feuille, type, plage, titre, entetes, etiquettes }
    config: window.TABLEUR_CONFIG || {},
    MAX_LIGNES: MAX_LIGNES, MAX_COLS: MAX_COLS, LARGEUR_COL: LARGEUR_COL
  };
  window.Tableur = T;

  var zoneFeuilles, statut, onglets;
  var timerSauvegarde = null, derniereSauvegarde = null, silencieux = 0, numZoneCopie = 0;

  /* ------------------------------------------------------------------
   * Petit bus d'évènements
   * ---------------------------------------------------------------- */
  var ecouteurs = {};
  T.on = function (nom, fn) { (ecouteurs[nom] = ecouteurs[nom] || []).push(fn); };
  T.emit = function (nom, a, b) {
    (ecouteurs[nom] || []).slice().forEach(function (fn) {
      try { fn(a, b); } catch (e) { if (window.console) { console.error(e); } }
    });
  };

  /* ------------------------------------------------------------------
   * Formules : noms français → moteur anglais
   * ---------------------------------------------------------------- */
  var FR_EN = {
    SOMME: 'SUM', MOYENNE: 'AVERAGE', NB: 'COUNT', NBVAL: 'COUNTA', SI: 'IF',
    ET: 'AND', OU: 'OR', NON: 'NOT', RACINE: 'SQRT', PUISSANCE: 'POWER',
    ARRONDI: 'ROUND', ENT: 'INT', MEDIANE: 'MEDIAN', ECARTYPE: 'STDEV',
    PRODUIT: 'PRODUCT', SIERREUR: 'IFERROR', ALEA: 'RAND', AUJOURDHUI: 'TODAY',
    MAINTENANT: 'NOW', SIGNE: 'SIGN'
  };
  Object.keys(FR_EN).forEach(function (fr) {
    var en = FR_EN[fr];
    if (typeof window[en] === 'function') { window[fr] = window[en]; }
  });

  /* Francisation : le classeur garde la forme Excel interne (=SUM(A1,1.5)), l'élève lit et écrit =SOMME(A1;1,5) */
  var FR = {}, EN = {};
  T.ajouterNom = function (fr, en) { FR[fr] = en; EN[en] = fr; };
  Object.keys(FR_EN).forEach(function (fr) { T.ajouterNom(fr, FR_EN[fr]); });
  // fonctions statistiques absentes des menus « Formule » : noms français pour l'affichage et le PDF
  [['COEFFICIENT.DETERMINATION', 'RSQ'], ['ECARTYPE.PEARSON', 'STDEVP'], ['VAR.P.N', 'VARP'],
    ['COVARIANCE.PEARSON', 'COVAR'], ['LOI.BINOMIALE', 'BINOMDIST'], ['LOI.NORMALE', 'NORMDIST'],
    ['LOI.NORMALE.STANDARD', 'NORMSDIST'], ['LOI.NORMALE.INVERSE', 'NORMINV'], ['CENTREE.REDUITE', 'STANDARDIZE'],
    ['PERMUTATION', 'PERMUT'], ['FREQUENCE', 'FREQUENCY']
  ].forEach(function (p) { T.ajouterNom(p[0], p[1]); });
  var NOM_FN = /[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*(?=\s*\()/g;
  function horsTexte(s, fn) { return s.split(/("[^"]*")/).map(function (p, i) { return i % 2 ? p : fn(p); }).join(''); }
  function nomsFrancais(s) {
    var trouve = false;
    horsTexte(s, function (p) {
      (p.match(NOM_FN) || []).forEach(function (n) { n = n.toUpperCase(); if (FR[n] && FR[n] !== n) { trouve = true; } });
      return p;
    });
    return trouve;
  }
  function traduire(s) {
    return horsTexte(s, function (p) {
      return p.replace(NOM_FN, function (n) { return FR[n.toUpperCase()] || n; })
        .replace(/\bVRAI\b(?!\s*\()/gi, 'TRUE()').replace(/\bFAUX\b(?!\s*\()/gi, 'FALSE()');
    });
  }
  function versLocal(f) {
    if (typeof f !== 'string' || f.charAt(0) !== '=') { return f; }
    return horsTexte(f, function (p) {
      return p.replace(/,/g, ';').replace(/(\d)\.(\d)/g, '$1,$2')
        .replace(NOM_FN, function (n) { return EN[n.toUpperCase()] || n; })
        .replace(/\b(TRUE|FALSE|VRAI|FAUX)\(\)/gi, '$1')
        .replace(/\bTRUE\b(?!\s*\()/gi, 'VRAI').replace(/\bFALSE\b(?!\s*\()/gi, 'FAUX');
    });
  }

  // fonctions à un seul argument : une virgule entre deux nombres y est forcément décimale
  var UN_ARG = /^(RACINE|SQRT|ABS|ENT|INT|EXP|LN|LOG10|SIN|COS|TAN|ASIN|ACOS|ATAN|RADIANS|DEGREES|SIGNE|SIGN|FACT)$/i;
  function versMoteur(saisie) {
    // « ; » = séparateur d'arguments, « , » ou « . » = décimale
    // Sans « ; », la virgule reste un séparateur dans une fonction : =SUM(1,2)
    if (typeof saisie !== 'string' || saisie.charAt(0) !== '=') { return saisie; }
    var francais = /;/.test(saisie.replace(/"[^"]*"/g, '')) || nomsFrancais(saisie);
    var sortie = '', dansTexte = false, pile = [], i, c, avant, fn;
    for (i = 0; i < saisie.length; i++) {
      c = saisie.charAt(i);
      if (c === '"') { dansTexte = !dansTexte; }
      else if (!dansTexte) {
        if (c === '(') {
          fn = /[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*\s*$/.exec(sortie);
          // une parenthèse de calcul hérite du contexte ; une fonction le définit
          pile.push(fn ? !UN_ARG.test(fn[0].trim()) : pile[pile.length - 1] === true);
        } else if (c === ')') { pile.pop(); }
        else if (c === ';') { c = ','; }
        else if (c === ',' && /\d/.test(saisie.charAt(i + 1))) {
          avant = /[A-Za-z_$.]*\d+$/.exec(sortie);
          // entre deux nombres (pas après une référence comme A1, ni après 3.5)
          if (avant && /^\d+$/.test(avant[0]) && (francais || !pile[pile.length - 1])) { c = '.'; }
        }
      }
      sortie += c;
    }
    return traduire(sortie);
  }

  function versExcel(formule) {
    Object.keys(FR_EN).forEach(function (fr) {
      if (fr !== FR_EN[fr]) {
        formule = formule.replace(new RegExp('\\b' + fr + '(?=\\s*\\()', 'g'), FR_EN[fr]);
      }
    });
    return formule;
  }

  /* ------------------------------------------------------------------
   * Utilitaires
   * ---------------------------------------------------------------- */
  function estFormule(v) { return typeof v === 'string' && v.charAt(0) === '='; }

  function enNombre(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : null; }
    if (typeof v !== 'string') { return null; }
    var s = v.trim();
    if (!/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) { return null; }
    if (/^-?0\d/.test(s)) { return null; }
    var n = parseFloat(s.replace(',', '.'));
    return isFinite(n) ? n : null;
  }

  function nouvelId() {
    var a = new Uint8Array(6);
    (window.crypto || window.msCrypto).getRandomValues(a);
    return 's' + Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join('');
  }

  function $(id) { return document.getElementById(id); }

  var messageTemporaire = false;
  function dire(message, dureeMs) {
    if (!statut) { return; }
    statut.textContent = message;
    clearTimeout(dire.t);
    messageTemporaire = !!dureeMs;
    if (dureeMs) {
      dire.t = setTimeout(function () { messageTemporaire = false; statut.textContent = etatSauvegarde(); }, dureeMs);
    }
  }
  T.dire = dire;

  function etatSauvegarde() {
    if (T.etatCollab) { var e = T.etatCollab(); if (e) { return e; } }
    if (!derniereSauvegarde) { return 'Enregistrement automatique dans ce navigateur'; }
    var h = derniereSauvegarde, p = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'Enregistré automatiquement à ' + p(h.getHours()) + ':' + p(h.getMinutes());
  }
  T.rafraichirStatut = function () { if (statut && !messageTemporaire) { statut.textContent = etatSauvegarde(); } };

  /* ------------------------------------------------------------------
   * Styles de cellule (forme canonique : "font-weight:bold;color:#aabbcc;…")
   * ---------------------------------------------------------------- */
  function hex(c) {
    if (!c) { return ''; }
    var m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(c);
    if (m) {
      if (m[4] !== undefined && parseFloat(m[4]) === 0) { return ''; }
      return '#' + [m[1], m[2], m[3]].map(function (n) {
        var h = parseInt(n, 10).toString(16); return h.length < 2 ? '0' + h : h;
      }).join('');
    }
    if (/^#[0-9a-f]{6}$/i.test(c)) { return c.toLowerCase(); }
    if (/^#[0-9a-f]{3}$/i.test(c)) { return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toLowerCase(); }
    return '';
  }

  // Propriétés CSS simples, et propriétés rangées dans des attributs data-* (dessinées par js/accueil.js)
  var CSS_LIBRES = {
    'font-family': /^[\w ",'-]+$/, 'font-size': /^\d{1,2}pt$/, 'text-decoration-line': /^(underline|line-through|underline line-through)$/,
    'vertical-align': /^(top|middle|bottom)$/, 'white-space': /^pre-wrap$/, 'writing-mode': /^(vertical-rl|sideways-lr)$/,
    'text-orientation': /^upright$/, 'direction': /^(rtl|ltr)$/
  };
  var ATTRIBUTS = { bordure: 'bord', position: 'pos', format: 'fmt', mfc: 'mfc', fusion: 'fusion', hauteur: 'haut', filtre: 'filtre', angle: 'angle', valid: 'valid', groupe: 'groupe' };
  var BORDS = { t: '--bt', b: '--bb', l: '--bg', r: '--bd' };

  function lireStyle(td) {
    var s = td.style, p = [];
    if (s.fontWeight === 'bold' || parseInt(s.fontWeight, 10) >= 600) { p.push('font-weight:bold'); }
    if (s.fontStyle === 'italic') { p.push('font-style:italic'); }
    var c = hex(s.color); if (c) { p.push('color:' + c); }
    var b = hex(s.backgroundColor); if (b) { p.push('background-color:' + b); }
    if (s.textAlign && s.textAlign !== 'left') { p.push('text-align:' + s.textAlign); }
    Object.keys(CSS_LIBRES).forEach(function (k) { var v = s.getPropertyValue(k); if (v && CSS_LIBRES[k].test(v)) { p.push(k + ':' + v); } });
    Object.keys(ATTRIBUTS).forEach(function (k) { var v = td.getAttribute('data-' + ATTRIBUTS[k]); if (v) { p.push(k + ':' + v); } });
    return p.join(';');
  }

  function ecrireStyle(td, canon) {
    var s = td.style, voulu = {};
    s.fontWeight = ''; s.fontStyle = ''; s.color = ''; s.backgroundColor = ''; s.textAlign = 'left';
    Object.keys(CSS_LIBRES).forEach(function (k) { s.removeProperty(k); });
    s.removeProperty('--acc-taille');
    Object.keys(BORDS).forEach(function (k) { s.removeProperty(BORDS[k]); });
    (canon || '').split(';').forEach(function (paire) {
      var i = paire.indexOf(':'); if (i < 0) { return; }
      var k = paire.slice(0, i).trim(), v = paire.slice(i + 1).trim();
      if (k === 'font-weight' && v === 'bold') { s.fontWeight = 'bold'; }
      else if (k === 'font-style' && v === 'italic') { s.fontStyle = 'italic'; }
      else if (k === 'color' && /^#[0-9a-f]{6}$/i.test(v)) { s.color = v; }
      else if (k === 'background-color' && /^#[0-9a-f]{6}$/i.test(v)) { s.backgroundColor = v; }
      else if (k === 'text-align' && /^(left|center|right|justify)$/.test(v)) { s.textAlign = v; }
      else if (CSS_LIBRES[k] && CSS_LIBRES[k].test(v)) {
        s.setProperty(k, v);
        if (k === 'font-size') { s.setProperty('--acc-taille', v); }
      } else if (ATTRIBUTS[k] && /^[\w.,|%-]+$/.test(v)) { voulu[k] = v; }
    });
    Object.keys(ATTRIBUTS).forEach(function (k) {
      var a = 'data-' + ATTRIBUTS[k];
      if (voulu[k]) { if (td.getAttribute(a) !== voulu[k]) { td.setAttribute(a, voulu[k]); } }
      else if (td.hasAttribute(a)) { td.removeAttribute(a); }
    });
    (voulu.bordure || '').split('').forEach(function (c) { if (BORDS[c]) { s.setProperty(BORDS[c], '1.5px'); } });
  }

  // Jetons qui décrivent la feuille (hauteur de ligne, filtre, fusion) : ils ne suivent pas une cellule copiée ou triée
  var STRUCTURE = /^(hauteur|filtre|fusion|groupe):/;
  function sansStructure(canon) { return (canon || '').split(';').filter(function (p) { return p && !STRUCTURE.test(p); }).join(';'); }
  function copierStyle(td, canon) {   // colle la mise en forme sans toucher à la structure de la cellule d'arrivée
    ecrireStyle(td, [sansStructure(canon)].concat(lireStyle(td).split(';').filter(function (p) { return STRUCTURE.test(p); })).filter(Boolean).join(';'));
  }

  /* ------------------------------------------------------------------
   * Annuler / rétablir : une action = un seul pas dans l'historique de la grille
   * ---------------------------------------------------------------- */
  function sansFiltre(canon) { return canon.split(';').filter(function (p) { return p && p.indexOf('filtre:') !== 0; }).join(';'); }
  function photo(f) {
    var inst = f.inst;
    return {
      cellules: inst.options.data.map(function (l, y) {
        return l.map(function (v, x) { var td = inst.records[y] && inst.records[y][x]; return [v, td ? sansFiltre(lireStyle(td)) : '']; });
      }),
      largeurs: inst.getWidth().map(function (w) { return parseInt(w, 10) || LARGEUR_COL; }),
      graphiques: T.graphiques.filter(function (g) { return g.feuille === f.id; }).map(function (g) { return [g.id, g.plage]; }),
      noms: T.lireNoms ? T.lireNoms() : ''
    };
  }
  function restituer(f, pas, sens) {
    var inst = f.inst, valeurs = [], ih = inst.ignoreHistory;
    inst.ignoreHistory = true;
    try {
      pas.cellules.forEach(function (c) {
        var etat = c[sens], td = inst.records[c.y] && inst.records[c.y][c.x];
        if (!td) { return; }
        if (inst.options.data[c.y][c.x] !== etat[0]) { valeurs.push({ x: c.x, y: c.y, newValue: etat[0] }); }
        var filtre = lireStyle(td).split(';').filter(function (p) { return p.indexOf('filtre:') === 0; });
        ecrireStyle(td, [etat[1]].concat(filtre).filter(Boolean).join(';'));
      });
      if (valeurs.length) { inst.setValue(valeurs); }
    } finally { inst.ignoreHistory = ih; }
    pas.largeurs.forEach(function (l) { T.definirLargeur(f, l.x, l[sens]); });
    if (pas.graphiques) {
      pas.graphiques[sens].forEach(function (p) { T.graphiques.forEach(function (g) { if (g.id === p[0]) { g.plage = p[1]; } }); });
      T.emit('graphiques');
    }
    if (pas.noms && T.ecrireNoms) { T.ecrireNoms(pas.noms[sens]); }
    recalculer(f);
    T.emit('modif', f);
  }
  var actionEnCours = false;
  T.action = function (fn) {
    var f = T.feuilleActive();
    if (actionEnCours || !f) { return fn(); }
    var avant = photo(f), inst = f.inst, ih = inst.ignoreHistory, pas = { action: 'acc', cellules: [], largeurs: [] };
    actionEnCours = true; inst.ignoreHistory = true;
    try { return fn(); }
    finally {
      actionEnCours = false; inst.ignoreHistory = ih;
      var apres = photo(f);
      apres.cellules.forEach(function (l, y) {
        l.forEach(function (c, x) {
          var a = (avant.cellules[y] && avant.cellules[y][x]) || ['', ''];
          if (a[0] !== c[0] || a[1] !== c[1]) { pas.cellules.push({ x: x, y: y, 0: a, 1: c }); }
        });
      });
      apres.largeurs.forEach(function (w, x) { if (avant.largeurs[x] !== w) { pas.largeurs.push({ x: x, 0: avant.largeurs[x], 1: w }); } });
      if (JSON.stringify(avant.graphiques) !== JSON.stringify(apres.graphiques)) { pas.graphiques = [avant.graphiques, apres.graphiques]; }
      if (avant.noms !== apres.noms) { pas.noms = [avant.noms, apres.noms]; }
      if (pas.cellules.length || pas.largeurs.length || pas.graphiques || pas.noms) { inst.setHistory(pas); }
    }
  };
  function brancherHistorique(f) {
    var inst = f.inst, annuler = inst.undo, retablir = inst.redo;
    inst.undo = function () {
      var pas = inst.history[inst.historyIndex];
      if (inst.historyIndex >= 0 && pas.action === 'acc') { inst.historyIndex--; restituer(f, pas, 0); }
      else { annuler.apply(inst, arguments); }
    };
    inst.redo = function () {
      var pas = inst.history[inst.historyIndex + 1];
      if (pas && pas.action === 'acc') { inst.historyIndex++; restituer(f, pas, 1); }
      else { retablir.apply(inst, arguments); }
    };
  }
  // hauteur de ligne : rangée dans le style d'une cellule de la ligne, donc enregistrée et partagée
  T.definirHauteur = function (f, y, h) {
    (f.inst.records[y] || []).forEach(function (td, x) {
      var p = lireStyle(td).split(';').filter(function (j) { return j && j.indexOf('hauteur:') !== 0; });
      if (x === 0 && h) { p.push('hauteur:' + Math.round(h)); }
      ecrireStyle(td, p.join(';'));
    });
    var tr = f.inst.rows[y];
    if (tr) { tr.style.height = h ? Math.round(h) + 'px' : ''; }
  };
  // ligne agrandie à la souris : remplacer le pas d'historique de la grille par le nôtre
  function hauteurTiree(f, y, h, ancienne) {
    var inst = f.inst, tr = inst.rows[y], dernier = inst.history[inst.historyIndex];
    if (dernier && dernier.action === 'setHeight') { inst.historyIndex--; inst.history.length = inst.historyIndex + 1; }
    T.action(function () { T.definirHauteur(f, y, h); });
    if (tr) { tr.style.height = h + 'px'; }
    T.emit('modif', f);
  }

  /* ------------------------------------------------------------------
   * Instances Jspreadsheet (une par feuille)
   * ---------------------------------------------------------------- */
  function colonnes(n) {
    var cols = [];
    for (var i = 0; i < n; i++) { cols.push({ type: 'text', decimal: ',', width: LARGEUR_COL, align: 'left' }); }
    return cols;
  }

  function dimensionsZone() {
    return { w: Math.max(200, zoneFeuilles.clientWidth), h: Math.max(120, zoneFeuilles.clientHeight - 2) };
  }

  function recalculer(f) {
    var inst = f.inst, data = inst.options.data, y, x;
    var ie = inst.ignoreEvents, ih = inst.ignoreHistory;
    inst.ignoreEvents = true; inst.ignoreHistory = true;
    try {
      for (y = 0; y < data.length; y++) {
        for (x = 0; x < data[y].length; x++) {
          if (estFormule(data[y][x])) { inst.updateCell(x, y, data[y][x], true); }
        }
      }
    } finally { inst.ignoreEvents = ie; inst.ignoreHistory = ih; }
  }
  T.recalculer = recalculer;

  function creerInstance(f, data, styles, largeurs) {
    data = data || []; styles = styles || {};
    var nbCols = COLONNES, nbLignes = Math.max(LIGNES, data.length + 20), i;
    for (i = 0; i < data.length; i++) { if (data[i].length + 2 > nbCols) { nbCols = data[i].length + 2; } }
    Object.keys(styles).forEach(function (k) {
      var p = k.split(',');
      nbLignes = Math.max(nbLignes, parseInt(p[0], 10) + 1);
      nbCols = Math.max(nbCols, parseInt(p[1], 10) + 1);
    });
    nbLignes = Math.min(nbLignes, MAX_LIGNES + 20); nbCols = Math.min(nbCols, MAX_COLS + 2);

    f.el.innerHTML = '';
    var cols = colonnes(nbCols);
    (largeurs || []).forEach(function (w, k) { if (cols[k] && w) { cols[k].width = w; } });
    var dim = dimensionsZone();

    f.inst = jspreadsheet(f.el, {
      data: data,
      columns: cols,
      minDimensions: [nbCols, nbLignes],
      defaultColWidth: LARGEUR_COL,
      defaultColAlign: 'left',
      tableOverflow: true,
      tableWidth: dim.w + 'px',
      tableHeight: dim.h + 'px',
      columnSorting: false, columnDrag: false, rowDrag: false,
      columnResize: true, rowResize: true,
      allowExport: false, about: false, allowComments: false, selectionCopy: true,
      text: {
        insertANewColumnBefore: 'Insérer une colonne avant',
        insertANewColumnAfter: 'Insérer une colonne après',
        deleteSelectedColumns: 'Supprimer les colonnes sélectionnées',
        renameThisColumn: 'Renommer cette colonne',
        insertANewRowBefore: 'Insérer une ligne avant',
        insertANewRowAfter: 'Insérer une ligne après',
        deleteSelectedRows: 'Supprimer les lignes sélectionnées',
        copy: 'Copier…', paste: 'Coller…', columnName: 'Nom de la colonne',
        areYouSureToDeleteTheSelectedRows: 'Supprimer les lignes sélectionnées ?',
        areYouSureToDeleteTheSelectedColumns: 'Supprimer les colonnes sélectionnées ?'
      },
      onbeforechange: function (el, cellule, x, y, valeur) { return versMoteur(valeur); },
      onevent: function (nom, el, a, b, c, d) {
        if (nom === 'onselection') { f.sel = [a, b, c, d]; T.emit('selection', f); return; }
        if (!silencieux && /^on(insertrow|deleterow|insertcolumn|deletecolumn)$/.test(nom) && T.ajusterGraphiques) {
          T.ajusterGraphiques(f, nom, a, b, c, d);
        }
        if (nom === 'onresizerow' && !silencieux) { hauteurTiree(f, +a, parseInt(b, 10), c); return; }
        if (nom === 'oneditionstart') {   // éditeur de cellule : formule présentée en français
          setTimeout(function () {
            var champ = f.el.querySelector('td.editor input, td.editor textarea');
            if (champ && champ.value.charAt(0) === '=') { champ.value = versLocal(champ.value); }
          }, 0);
        }
        if (REGEX_EVT.test(nom) && !silencieux) { T.emit('modif', f); }
      }
    });

    // jspreadsheet crée pour chaque feuille <textarea id="jexcel_textarea"> : avec
    // plusieurs feuilles l'id est en double (alerte « Duplicate form field id »).
    // La bibliothèque n'utilise que la référence obj.textarea, jamais l'id : on le rend unique.
    if (f.inst.textarea) { f.inst.textarea.id = 'jexcel_textarea_' + (++numZoneCopie); }

    brancherHistorique(f);

    // La bibliothèque lit mal « 1,5 » en colonne A : conversion texte → nombre remplacée.
    f.inst.parseNumber = function (valeur) { return enNombre(valeur); };

    Object.keys(styles).forEach(function (k) {
      var p = k.split(','), ligne = f.inst.records[p[0]], td = ligne && ligne[p[1]];
      if (td) { ecrireStyle(td, styles[k]); }
    });
    recalculer(f);
  }

  function ajusterTaille() {
    var dim = dimensionsZone();
    T.feuilles.forEach(function (f) {
      if (!f.inst || !f.inst.content) { return; }
      f.inst.content.style.maxHeight = dim.h + 'px';
      f.inst.content.style.width = dim.w + 'px';
      if (f.inst.updateCornerPosition) { f.inst.updateCornerPosition(); }
    });
  }
  T.ajusterTaille = ajusterTaille;

  /* ------------------------------------------------------------------
   * Classeur : lecture / construction
   * ---------------------------------------------------------------- */
  function lireFeuille(f) {
    var inst = f.inst, data = inst.options.data, styles = {}, y, x, maxL = -1, maxC = -1;
    for (y = 0; y < data.length; y++) {
      for (x = 0; x < data[y].length; x++) {
        var v = data[y][x], td = inst.records[y] && inst.records[y][x], s = td ? lireStyle(td) : '';
        if (s) { styles[y + ',' + x] = s; }
        if ((v !== '' && v != null && v !== false) || s) {
          if (y > maxL) { maxL = y; }
          if (x > maxC) { maxC = x; }
        }
      }
    }
    var rognees = [];
    for (y = 0; y <= maxL; y++) {
      var ligne = [];
      for (x = 0; x <= maxC; x++) {
        var val = data[y][x];
        ligne.push(val == null || val === false ? '' : (typeof val === 'number' ? val : String(val)));
      }
      rognees.push(ligne);
    }
    var largeurs = inst.getWidth().map(function (w) { return parseInt(w, 10) || LARGEUR_COL; });
    return { id: f.id, nom: f.nom, data: rognees, styles: styles, largeurs: largeurs };
  }
  T.lireFeuille = lireFeuille;

  T.instantane = function () {
    return {
      v: 2,
      actif: T.feuilles[T.actif] ? T.feuilles[T.actif].id : null,
      feuilles: T.feuilles.map(lireFeuille),
      graphiques: JSON.parse(JSON.stringify(T.graphiques))
    };
  };

  function creerFeuille(snap) {
    var f = { id: snap.id || nouvelId(), nom: snap.nom || 'Feuille', sel: null };
    f.el = document.createElement('div');
    f.el.className = 'feuille';
    f.el.style.display = 'none';
    zoneFeuilles.appendChild(f.el);
    T.feuilles.push(f);
    creerInstance(f, snap.data, snap.styles, snap.largeurs);
    return f;
  }

  function detruireFeuille(f) {
    try { jspreadsheet.destroy(f.el); } catch (e) { /* déjà détruite */ }
    if (f.el.parentNode) { f.el.parentNode.removeChild(f.el); }
  }

  T.chargerClasseur = function (snap, options) {
    options = options || {};
    silencieux++;
    try {
      T.feuilles.slice().forEach(detruireFeuille);
      T.feuilles = [];
      var liste = snap && snap.feuilles && snap.feuilles.length ? snap.feuilles : [{ nom: 'Feuille1' }];
      liste.forEach(creerFeuille);
      T.graphiques = (snap && snap.graphiques ? snap.graphiques : []).filter(function (g) {
        return T.feuilleParId(g.feuille);
      });
      var idx = 0;
      if (snap && snap.actif) {
        T.feuilles.forEach(function (f, i) { if (f.id === snap.actif) { idx = i; } });
      }
      T.actif = idx;
    } finally { silencieux--; }
    activer(T.actif, true);
    T.emit('graphiques');
    if (!options.silencieux) { T.emit('modif'); }
  };

  T.feuilleParId = function (id) {
    for (var i = 0; i < T.feuilles.length; i++) { if (T.feuilles[i].id === id) { return T.feuilles[i]; } }
    return null;
  };
  T.feuilleActive = function () { return T.feuilles[T.actif]; };

  /* ------------------------------------------------------------------
   * Modifications « silencieuses » (appliquées par la collaboration)
   * ---------------------------------------------------------------- */
  function assurerTaille(f, nbLignes, nbCols) {
    var inst = f.inst, ie = inst.ignoreEvents, ih = inst.ignoreHistory, r;
    inst.ignoreEvents = true; inst.ignoreHistory = true;
    silencieux++;
    try {
      r = nbLignes - inst.options.data.length;
      if (r > 0) { inst.insertRow(r); }
      r = nbCols - inst.options.data[0].length;
      if (r > 0) { inst.insertColumn(r); }
    } finally { inst.ignoreEvents = ie; inst.ignoreHistory = ih; silencieux--; }
  }

  T.definirCellule = function (f, y, x, brut) {
    if (isNaN(y) || isNaN(x) || y < 0 || x < 0 || y >= MAX_LIGNES + 20 || x >= MAX_COLS + 2) { return; }
    assurerTaille(f, y + 1, x + 1);
    var inst = f.inst, ie = inst.ignoreEvents, ih = inst.ignoreHistory;
    inst.ignoreEvents = true; inst.ignoreHistory = true;
    try { inst.updateCell(x, y, brut == null ? '' : brut, true); }
    finally { inst.ignoreEvents = ie; inst.ignoreHistory = ih; }
  };

  T.definirStyle = function (f, y, x, canon) {
    if (isNaN(y) || isNaN(x) || y < 0 || x < 0 || y >= MAX_LIGNES + 20 || x >= MAX_COLS + 2) { return; }
    assurerTaille(f, y + 1, x + 1);
    var td = f.inst.records[y] && f.inst.records[y][x];
    if (td) { ecrireStyle(td, canon || ''); }
  };

  T.definirLargeur = function (f, x, w) {
    var inst = f.inst;
    if (!inst.colgroup[x]) { return; }
    inst.colgroup[x].setAttribute('width', w);
    inst.options.columns[x].width = w;
    if (inst.updateCornerPosition) { inst.updateCornerPosition(); }
  };

  /* ------------------------------------------------------------------
   * Feuilles : onglets
   * ---------------------------------------------------------------- */
  function nomValide(nom, exceptId) {
    nom = String(nom || '').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31);
    if (!nom) { nom = 'Feuille'; }
    var base = nom, n = 2;
    while (T.feuilles.some(function (f) { return f.id !== exceptId && f.nom.toLowerCase() === nom.toLowerCase(); })) {
      var suffixe = ' (' + n++ + ')';
      nom = base.slice(0, 31 - suffixe.length) + suffixe;
    }
    return nom;
  }
  T.nomValide = nomValide;

  function activer(i, forcer) {
    if (i < 0 || i >= T.feuilles.length) { return; }
    T.actif = i;
    T.feuilles.forEach(function (f, k) { f.el.style.display = k === i ? '' : 'none'; });
    var f = T.feuilles[i];
    ajusterTaille();
    jspreadsheet.current = f.inst;
    if (!f.inst.selectedCell) { f.inst.updateSelectionFromCoords(0, 0, 0, 0); }
    rendreOnglets();
    if (!forcer) { planifierSauvegarde(); }
    T.emit('actif', f);
  }
  T.activer = activer;

  function rendreOnglets() {
    onglets.innerHTML = '';
    T.feuilles.forEach(function (f, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'onglet' + (i === T.actif ? ' actif' : '');
      b.textContent = f.nom;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === T.actif ? 'true' : 'FALSE()');
      b.title = 'Double-clic pour renommer';
      b.addEventListener('click', function () { activer(i); });
      b.addEventListener('dblclick', function () { renommerInteractif(f); });
      onglets.appendChild(b);
    });
    var plus = document.createElement('button');
    plus.type = 'button'; plus.className = 'onglet-action'; plus.textContent = '+';
    plus.title = 'Ajouter une feuille'; plus.setAttribute('aria-label', 'Ajouter une feuille');
    plus.addEventListener('click', function () { T.ajouterFeuille(); });
    onglets.appendChild(plus);

    var moins = document.createElement('button');
    moins.type = 'button'; moins.className = 'onglet-action'; moins.textContent = '×';
    moins.title = 'Supprimer la feuille active'; moins.setAttribute('aria-label', 'Supprimer la feuille active');
    moins.addEventListener('click', function () { T.supprimerFeuille(T.feuilleActive().id, true); });
    onglets.appendChild(moins);
  }
  T.rendreOnglets = rendreOnglets;

  function renommerInteractif(f) {
    var n = window.prompt('Nom de la feuille :', f.nom);
    if (n === null) { return; }
    T.renommerFeuille(f.id, n);
  }

  T.MAX_FEUILLES = 50;
  T.ajouterFeuille = function (nom, id, opts) {
    if (T.feuilles.length >= T.MAX_FEUILLES) { dire('Nombre maximal de feuilles atteint (' + T.MAX_FEUILLES + ')', 4000); return null; }
    var f = creerFeuille({ id: id, nom: nomValide(nom || 'Feuille' + (T.feuilles.length + 1)), data: [] });
    if (opts && opts.sansActiver) { rendreOnglets(); return f; }
    activer(T.feuilles.length - 1, true);
    T.emit('modif');
    planifierSauvegarde();
    return f;
  };

  /* Nom de feuille tiré d'un titre d'onglet d'activité : même règles que nomValide (31 caractères max, comme Excel),
     mais un titre trop long est coupé à un mot entier et terminé par « … ». */
  function nomActivite(titre) {
    var n = String(titre || '').replace(/[\[\]:*?\/\\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (n.length > 31) {
      var coupe = n.slice(0, 30), i = coupe.lastIndexOf(' ');
      n = (i > 12 ? coupe.slice(0, i) : coupe).replace(/[\s,;:.\-–]+$/, '') + '…';
    }
    return n;
  }

  /* Pré-remplissage depuis un module (js/navigation.js → js/choix-chapitre.js) : la feuille porte le nom de l'onglet
     d'activité d'où l'élève a ouvert le tableur. Classeur vide à une feuille → elle est renommée ; feuille de ce nom
     déjà présente → elle est activée ; sinon une nouvelle feuille est ajoutée. Jamais dans une salle collaborative. */
  T.ouvrirFeuilleActivite = function (titre) {
    var nom = nomActivite(titre);
    if (!nom || !T.feuilles.length || (T.enSalle && T.enSalle())) { return; }
    var existante = T.feuilles.filter(function (f) { return f.nom.toLowerCase() === nom.toLowerCase(); })[0];
    if (existante) { activer(T.feuilles.indexOf(existante), true); return; }
    if (T.feuilles.length === 1 && T.classeurVide()) { T.renommerFeuille(T.feuilles[0].id, nom); return; }
    T.ajouterFeuille(nom);
  };

  T.reordonner = function (ids) {
    var courante = T.feuilleActive(), nouvelle = [];
    ids.forEach(function (id) { var f = T.feuilleParId(id); if (f) { nouvelle.push(f); } });
    T.feuilles.forEach(function (f) { if (nouvelle.indexOf(f) < 0) { nouvelle.push(f); } });
    T.feuilles = nouvelle;
    T.actif = Math.max(0, T.feuilles.indexOf(courante));
    rendreOnglets();
  };

  T.supprimerFeuille = function (id, confirmer) {
    if (T.feuilles.length <= 1) { dire('Un classeur doit garder au moins une feuille', 4000); return; }
    var f = T.feuilleParId(id); if (!f) { return; }
    if (confirmer && !window.confirm('Supprimer la feuille « ' + f.nom + ' » et ses graphiques ?')) { return; }
    var idx = T.feuilles.indexOf(f);
    detruireFeuille(f);
    T.feuilles.splice(idx, 1);
    T.graphiques = T.graphiques.filter(function (g) { return g.feuille !== id; });
    activer(Math.min(T.actif >= idx && T.actif > 0 ? T.actif - 1 : T.actif, T.feuilles.length - 1), true);
    T.emit('graphiques');
    T.emit('modif');
    planifierSauvegarde();
  };

  T.renommerFeuille = function (id, nom, silence) {
    var f = T.feuilleParId(id); if (!f) { return; }
    f.nom = nomValide(nom, id);
    rendreOnglets();
    if (!silence) { T.emit('modif'); planifierSauvegarde(); }
  };

  /* ------------------------------------------------------------------
   * Sauvegarde locale
   * ---------------------------------------------------------------- */
  function planifierSauvegarde() {
    clearTimeout(timerSauvegarde);
    timerSauvegarde = setTimeout(sauvegarder, 400);
  }

  var CLE_SECOURS = CLE + '-secours';

  function classeurVideSnap(o) {
    return !o || !Array.isArray(o.feuilles) || o.feuilles.every(function (f) {
      return (!f.data || f.data.every(function (l) { return l.every(function (c) { return c === '' || c == null; }); })) &&
             (!f.styles || Object.keys(f.styles).length === 0);
    }) && (!o.graphiques || !o.graphiques.length);
  }

  // depuisSortie = true quand on quitte la page / l'onglet / l'iframe : dans ce cas on n'écrase
  // JAMAIS un classeur déjà enregistré par un classeur vide (page en cours de démontage,
  // feuilles pas encore recréées…).
  function sauvegarder(depuisSortie) {
    if (window.__antiTricheDeconnexion) { return; } // déconnexion 3/3 : le classeur est effacé, on ne le réenregistre pas
    if (!T.feuilles.length) { return; }
    try {
      var snap = T.instantane(), vide = classeurVideSnap(snap), json = JSON.stringify(snap);
      if (vide && depuisSortie === true) {
        var avant = localStorage.getItem(CLE);
        if (avant && !classeurVideSnap(JSON.parse(avant))) { return; }
      }
      localStorage.setItem(CLE, json);
      if (!vide && json.length < 1500000) { try { localStorage.setItem(CLE_SECOURS, json); } catch (e2) { /* ok */ } }
      derniereSauvegarde = new Date();
      T.rafraichirStatut();
    } catch (e) {
      statut.textContent = 'Enregistrement automatique indisponible (pensez à télécharger votre classeur)';
    }
  }
  T.sauvegarder = function () { sauvegarder(); };

  function restaurer() {
    try {
      var brut = localStorage.getItem(CLE);
      // clé disparue (effacée par un autre script) : on reprend la copie de secours
      if (!brut) { brut = localStorage.getItem(CLE_SECOURS); }
      if (!brut) { return false; }
      var o = JSON.parse(brut);
      if (!o || o.v !== 2 || !Array.isArray(o.feuilles) || !o.feuilles.length) { return false; }
      T.chargerClasseur(o, { silencieux: true });
      return true;
    } catch (e) { return false; }
  }

  T.classeurVide = function () {
    return !T.feuilles.length || (T.feuilles.length === 1 && !T.graphiques.length &&
      T.feuilles[0].inst.options.data.every(function (l) { return l.every(function (c) { return c === '' || c == null; }); }) &&
      Object.keys(lireFeuille(T.feuilles[0]).styles).length === 0);
  };

  /* ------------------------------------------------------------------
   * Mise en forme et structure (feuille active)
   * ---------------------------------------------------------------- */
  function selection() {
    var f = T.feuilleActive(), s = f && f.inst.selectedCell;
    if (!s) { return null; }
    return { x1: Math.min(s[0], s[2]), y1: Math.min(s[1], s[3]), x2: Math.max(s[0], s[2]), y2: Math.max(s[1], s[3]) };
  }
  T.selection = selection;

  function style(propriete, valeur, forcer) {
    var inst = T.feuilleActive().inst, cellules = inst.highlighted.slice();
    if (!cellules.length) { dire('Sélectionnez d\'abord des cellules', 3000); return; }
    function props(td) {
      var m = {};
      lireStyle(td).split(';').forEach(function (p) { var i = p.indexOf(':'); if (i > 0) { m[p.slice(0, i)] = p.slice(i + 1); } });
      return m;
    }
    var retirer = !forcer && props(cellules[0])[propriete] === valeur;
    T.action(function () {
      cellules.forEach(function (td) {
        var m = props(td);
        if (retirer) { delete m[propriete]; } else { m[propriete] = valeur; }
        ecrireStyle(td, Object.keys(m).map(function (k) { return k + ':' + m[k]; }).join(';'));
      });
    });
    T.emit('modif', T.feuilleActive());
    T.emit('selection', T.feuilleActive());
  }

  function effacerStyle() {
    var inst = T.feuilleActive().inst;
    if (!inst.highlighted.length) { dire('Sélectionnez d\'abord des cellules', 3000); return; }
    T.action(function () {
      inst.highlighted.forEach(function (td) { copierStyle(td, ''); });
    });
    T.emit('modif', T.feuilleActive());
  }

  function insererLigne() {
    var inst = T.feuilleActive().inst, s = selection();
    inst.insertRow(1, s ? s.y2 : inst.rows.length - 1, false);
  }
  function insererColonne() {
    var inst = T.feuilleActive().inst, s = selection();
    inst.insertColumn(1, s ? s.x2 : inst.headers.length - 1, false,
      [{ type: 'text', decimal: ',', width: LARGEUR_COL, align: 'left', source: [], options: [] }]);
  }
  function supprimerLignes() {
    var s = selection();
    if (!s) { dire('Sélectionnez d\'abord une cellule de la ligne à supprimer', 3000); return; }
    T.feuilleActive().inst.deleteRow(s.y1, s.y2 - s.y1 + 1);
  }
  function supprimerColonnes() {
    var s = selection();
    if (!s) { dire('Sélectionnez d\'abord une cellule de la colonne à supprimer', 3000); return; }
    T.feuilleActive().inst.deleteColumn(s.x1, s.x2 - s.x1 + 1);
  }

  /* ------------------------------------------------------------------
   * Interface
   * ---------------------------------------------------------------- */
  function brancherInterface() {
    $('btnNouveau').addEventListener('click', function () {
      if (T.classeurVide() || confirm('Créer un nouveau classeur ? Le contenu actuel sera effacé (pensez à le télécharger).')) {
        T.chargerClasseur(null);
        sauvegarder();
        T.emit('nouveau');
        try { localStorage.removeItem(CLE_SECOURS); } catch (e) { /* ok */ }
      }
    });
    $('btnOuvrir').addEventListener('click', function () { $('fichier').click(); });
    $('fichier').addEventListener('change', function (e) {
      var fichier = e.target.files && e.target.files[0];
      e.target.value = '';
      if (fichier) { T.importer(fichier); }
    });
    $('btnXlsx').addEventListener('click', function () { T.exporterXlsx(); });
    $('btnCsv').addEventListener('click', function () { T.exporterCsv(); });

    $('btnAnnuler').addEventListener('click', function () { T.feuilleActive().inst.undo(); });
    $('btnRetablir').addEventListener('click', function () { T.feuilleActive().inst.redo(); });

    $('btnGras').addEventListener('click', function () { style('font-weight', 'bold'); });
    $('btnItalique').addEventListener('click', function () { style('font-style', 'italic'); });
    $('btnGauche').addEventListener('click', function () { style('text-align', 'left', true); });
    $('btnCentre').addEventListener('click', function () { style('text-align', 'center', true); });
    $('btnDroite').addEventListener('click', function () { style('text-align', 'right', true); });
    $('btnEffacerStyle').addEventListener('click', effacerStyle);

    $('couleurTexte').addEventListener('input', function (e) { $('echTexte').style.setProperty('--c', e.target.value); });
    $('couleurTexte').addEventListener('change', function (e) { style('color', e.target.value, true); });
    $('couleurFond').addEventListener('input', function (e) { $('echFond').style.setProperty('--c', e.target.value); });
    $('couleurFond').addEventListener('change', function (e) { style('background-color', e.target.value, true); });

    $('btnAjLigne').addEventListener('click', insererLigne);
    $('btnAjColonne').addEventListener('click', insererColonne);
    $('btnSupLigne').addEventListener('click', supprimerLignes);
    $('btnSupColonne').addEventListener('click', supprimerColonnes);

    $('btnAide').addEventListener('click', function () { ouvrirDialogue($('aide')); });

    // Cliquer dans la barre d'outils ne doit pas désélectionner les cellules
    ['mousedown', 'touchstart'].forEach(function (evt) {
      document.querySelector('.rb-haut').addEventListener(evt, function (e) { e.stopPropagation(); });
      onglets.addEventListener(evt, function (e) { e.stopPropagation(); });
    });

    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key && e.key.toLowerCase() === 's') {
        e.preventDefault(); e.stopPropagation(); T.exporterXlsx();
      }
    }, true);

    window.addEventListener('resize', ajusterTaille);
    window.addEventListener('beforeunload', function () { sauvegarder(true); });
    window.addEventListener('pagehide', function () { sauvegarder(true); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { sauvegarder(true); } });

    T.on('modif', planifierSauvegarde);
    T.on('graphiques', planifierSauvegarde);
  }

  function ouvrirDialogue(d) {
    if (typeof d.showModal === 'function') { if (!d.open) { d.showModal(); } } else { d.setAttribute('open', ''); }
  }
  T.ouvrirDialogue = ouvrirDialogue;

  /* ------------------------------------------------------------------
   * Démarrage (appelé en fin de page, après chargement de tous les modules)
   * ---------------------------------------------------------------- */
  T.util = { estFormule: estFormule, enNombre: enNombre, versExcel: versExcel, versMoteur: versMoteur, versLocal: versLocal,
             lireStyle: lireStyle, ecrireStyle: ecrireStyle, nouvelId: nouvelId, hex: hex,
             sansStructure: sansStructure, copierStyle: copierStyle };

  T.demarrer = function () {
    zoneFeuilles = $('feuilles'); statut = $('statut'); onglets = $('onglets');
    brancherInterface();
    if (!restaurer()) { T.chargerClasseur(null, { silencieux: true }); }
    T.rafraichirStatut();
    T.emit('pret');
    /* Ouvert depuis un module : la feuille prend le nom de l'onglet d'activité (puis à chaque nouveau clic dans le module) */
    var demande = window.MermozChapitre && window.MermozChapitre.demande && window.MermozChapitre.demande();
    if (demande && demande.onglet) { T.ouvrirFeuilleActivite(demande.onglet); }
    window.addEventListener('mermoz-chapitre-demande', function (e) {
      if (e.detail && e.detail.onglet) { T.ouvrirFeuilleActivite(e.detail.onglet); }
    });
  };
})();