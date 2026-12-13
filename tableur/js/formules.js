/* Onglet « Formule » du tableur Mermoz Lab (façon OnlyOffice).
 * S'appuie sur le noyau (js/tableur.js) et le ruban (js/ruban.js) SANS les modifier :
 * fonctions, somme automatique, plages nommées, audit (précédents / dépendants), afficher les formules,
 * fenêtre Espions, recalcul. Le HTML des boutons est dans index.html (panneau #rbP-formule).
 * Les noms de fonctions insérés sont les noms anglais (compatibles .xlsx) ; le français est affiché à côté.
 */
(function () {
  'use strict';
  var T = window.Tableur;
  if (!T || !document.getElementById('rbP-formule')) { return; }

  var CLE_REC = 'mermozlab-tableur-recents', CLE_NOMS = 'mermozlab-tableur-noms';
  var NS = 'http://www.w3.org/2000/svg';
  function $(id) { return document.getElementById(id); }
  function estF(v) { return typeof v === 'string' && v.charAt(0) === '='; }
  function num(v) { return T.util.enNombre(v); }

  /* ---------------- adresses ---------------- */
  function lettres(x) { var s = '', r; x = x + 1; while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; }
  function indexCol(l) { var n = 0, i; l = l.toUpperCase(); for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); } return n - 1; }
  function adr(x, y) { return lettres(x) + (y + 1); }
  function adrPlage(p) { return (p.x1 === p.x2 && p.y1 === p.y2) ? adr(p.x1, p.y1) : adr(p.x1, p.y1) + ':' + adr(p.x2, p.y2); }
  function lirePlage(txt) {
    var m = /^\s*\$?([A-Za-z]{1,3})\$?(\d{1,5})(?::\$?([A-Za-z]{1,3})\$?(\d{1,5}))?\s*$/.exec(txt || '');
    if (!m) { return null; }
    var x1 = indexCol(m[1]), y1 = +m[2] - 1, x2 = m[3] ? indexCol(m[3]) : x1, y2 = m[4] ? +m[4] - 1 : y1;
    return { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
  }

  /* ---------------- accès cellules ---------------- */
  var afficherF = false;
  function tdDe(f, x, y) { return f.inst.records[y] && f.inst.records[y][x]; }
  function valAff(f, x, y) {
    var td = tdDe(f, x, y);
    if (!td) { return ''; }
    return (td.dataset && td.dataset.fmVal !== undefined && afficherF) ? td.dataset.fmVal : td.textContent;
  }
  function brut(f, x, y) { var d = f.inst.options.data; return d[y] && d[y][x] != null ? d[y][x] : ''; }
  function prevenir(m) { T.dire(m, 3500); }

  /* ---------------- catalogue des fonctions ---------------- */
  var CAT = {
    fin: ['Financier', [
      'PMT|VPM|taux;npm;va;[vc];[type]|Mensualité d\'un emprunt à taux constant',
      'PV|VA|taux;npm;vpm;[vc];[type]|Valeur actuelle d\'un investissement',
      'FV|VC|taux;npm;vpm;[va];[type]|Valeur future d\'un investissement',
      'NPER|NPM|taux;vpm;va;[vc];[type]|Nombre de périodes de paiement',
      'RATE|TAUX|npm;vpm;va;[vc];[type];[estim]|Taux d\'intérêt par période',
      'NPV|VAN|taux;valeur1;[valeur2]|Valeur actuelle nette',
      'IRR|TRI|valeurs;[estim]|Taux de rentabilité interne',
      'IPMT|INTPER|taux;pér;npm;va;[vc];[type]|Part d\'intérêts d\'une mensualité',
      'PPMT|PRINCPER|taux;pér;npm;va;[vc];[type]|Part de capital d\'une mensualité',
      'SLN|AMORLIN|coût;valeur_résiduelle;durée|Amortissement linéaire']],
    log: ['Logique', [
      'IF|SI|test;valeur_si_vrai;[valeur_si_faux]|Renvoie une valeur selon un test',
      'IFS|SI.CONDITIONS|test1;valeur1;[test2;valeur2]|Plusieurs tests successifs',
      'AND|ET|logique1;[logique2]|VRAI si tous les arguments sont vrais',
      'OR|OU|logique1;[logique2]|VRAI si au moins un argument est vrai',
      'NOT|NON|logique|Inverse la valeur logique',
      'XOR|OUX|logique1;[logique2]|OU exclusif',
      'IFERROR|SIERREUR|valeur;valeur_si_erreur|Remplace une erreur par une valeur',
      'IFNA|SI.NON.DISP|valeur;valeur_si_nd|Remplace l\'erreur #N/A',
      'SWITCH|SI.MULTIPLE|expr;val1;résultat1;[défaut]|Compare une valeur à une liste',
      'TRUE|VRAI||Valeur logique VRAI', 'FALSE|FAUX||Valeur logique FAUX']],
    txt: ['Texte et données', [
      'CONCATENATE|CONCATENER|texte1;[texte2]|Assemble des textes',
      'CONCAT|CONCAT|texte1;[texte2]|Assemble des textes ou des plages',
      'TEXTJOIN|JOINDRE.TEXTE|séparateur;ignorer_vides;texte1|Assemble avec un séparateur',
      'LEFT|GAUCHE|texte;[nb_car]|Premiers caractères d\'un texte',
      'RIGHT|DROITE|texte;[nb_car]|Derniers caractères d\'un texte',
      'MID|STXT|texte;début;nb_car|Extrait des caractères au milieu',
      'LEN|NBCAR|texte|Nombre de caractères',
      'UPPER|MAJUSCULE|texte|Convertit en majuscules',
      'LOWER|MINUSCULE|texte|Convertit en minuscules',
      'PROPER|NOMPROPRE|texte|Première lettre de chaque mot en majuscule',
      'TRIM|SUPPRESPACE|texte|Supprime les espaces superflus',
      'SUBSTITUTE|SUBSTITUE|texte;ancien;nouveau|Remplace du texte',
      'FIND|TROUVE|cherché;texte;[début]|Position d\'un texte (sensible à la casse)',
      'SEARCH|CHERCHE|cherché;texte;[début]|Position d\'un texte',
      'TEXT|TEXTE|valeur;format|Convertit un nombre en texte formaté',
      'VALUE|CNUM|texte|Convertit un texte en nombre',
      'REPT|REPT|texte;nombre|Répète un texte', 'EXACT|EXACT|texte1;texte2|Compare deux textes']],
    dat: ['Date et heure', [
      'TODAY|AUJOURDHUI||Date du jour', 'NOW|MAINTENANT||Date et heure actuelles',
      'DATE|DATE|année;mois;jour|Construit une date',
      'TIME|TEMPS|heure;minute;seconde|Construit une heure',
      'YEAR|ANNEE|date|Année d\'une date', 'MONTH|MOIS|date|Mois d\'une date', 'DAY|JOUR|date|Jour d\'une date',
      'WEEKDAY|JOURSEM|date;[type]|Jour de la semaine',
      'HOUR|HEURE|heure|Heure d\'une valeur', 'MINUTE|MINUTE|heure|Minutes', 'SECOND|SECONDE|heure|Secondes',
      'DAYS|JOURS|date_fin;date_début|Nombre de jours entre deux dates',
      'DATEDIF|DATEDIF|début;fin;unité|Écart entre deux dates',
      'EDATE|MOIS.DECALER|date;mois|Date décalée de n mois',
      'EOMONTH|FIN.MOIS|date;mois|Dernier jour du mois',
      'NETWORKDAYS|NB.JOURS.OUVRES|début;fin;[fériés]|Jours ouvrés entre deux dates']],
    rec: ['Recherche et référence', [
      'VLOOKUP|RECHERCHEV|valeur;table;n°_col;[approx]|Recherche verticale',
      'HLOOKUP|RECHERCHEH|valeur;table;n°_ligne;[approx]|Recherche horizontale',
      'LOOKUP|RECHERCHE|valeur;vecteur;[résultat]|Recherche dans un vecteur',
      'XLOOKUP|RECHERCHEX|valeur;tableau;retour|Recherche moderne',
      'INDEX|INDEX|plage;ligne;[colonne]|Valeur à une position donnée',
      'MATCH|EQUIV|valeur;plage;[type]|Position d\'une valeur',
      'OFFSET|DECALER|réf;lignes;colonnes|Plage décalée',
      'CHOOSE|CHOISIR|n°;valeur1;[valeur2]|Choisit dans une liste',
      'ROW|LIGNE|[réf]|Numéro de ligne', 'COLUMN|COLONNE|[réf]|Numéro de colonne',
      'ROWS|LIGNES|plage|Nombre de lignes', 'COLUMNS|COLONNES|plage|Nombre de colonnes',
      'TRANSPOSE|TRANSPOSE|plage|Transpose une plage']],
    mat: ['Maths et trigonométrie', [
      'SUM|SOMME|nombre1;[nombre2]|Additionne', 'SUMIF|SOMME.SI|plage;critère;[plage_somme]|Somme conditionnelle',
      'SUMIFS|SOMME.SI.ENS|plage_somme;plage1;critère1|Somme à plusieurs critères',
      'SUMPRODUCT|SOMMEPROD|matrice1;[matrice2]|Somme des produits',
      'PRODUCT|PRODUIT|nombre1;[nombre2]|Multiplie',
      'ROUND|ARRONDI|nombre;décimales|Arrondit', 'ROUNDUP|ARRONDI.SUP|nombre;décimales|Arrondit vers le haut',
      'ROUNDDOWN|ARRONDI.INF|nombre;décimales|Arrondit vers le bas', 'TRUNC|TRONQUE|nombre;[décimales]|Tronque',
      'INT|ENT|nombre|Partie entière', 'ABS|ABS|nombre|Valeur absolue', 'SIGN|SIGNE|nombre|Signe',
      'SQRT|RACINE|nombre|Racine carrée', 'POWER|PUISSANCE|nombre;puissance|Élève à une puissance',
      'MOD|MOD|nombre;diviseur|Reste de la division', 'FACT|FACT|nombre|Factorielle', 'PI|PI||Nombre pi',
      'EXP|EXP|nombre|Exponentielle', 'LN|LN|nombre|Logarithme népérien', 'LOG10|LOG10|nombre|Logarithme décimal',
      'LOG|LOG|nombre;[base]|Logarithme', 'SIN|SIN|angle_rad|Sinus', 'COS|COS|angle_rad|Cosinus', 'TAN|TAN|angle_rad|Tangente',
      'ASIN|ASIN|nombre|Arc sinus', 'ACOS|ACOS|nombre|Arc cosinus', 'ATAN|ATAN|nombre|Arc tangente',
      'RADIANS|RADIANS|degrés|Degrés en radians', 'DEGREES|DEGRES|radians|Radians en degrés',
      'RAND|ALEA||Nombre aléatoire entre 0 et 1', 'RANDBETWEEN|ALEA.ENTRE.BORNES|min;max|Entier aléatoire']],
    sta: ['Statistiques', [
      'AVERAGE|MOYENNE|nombre1;[nombre2]|Moyenne', 'AVERAGEIF|MOYENNE.SI|plage;critère;[plage_moy]|Moyenne conditionnelle',
      'COUNT|NB|valeur1;[valeur2]|Compte les nombres', 'COUNTA|NBVAL|valeur1;[valeur2]|Compte les cellules non vides',
      'COUNTBLANK|NB.VIDE|plage|Compte les cellules vides', 'COUNTIF|NB.SI|plage;critère|Compte selon un critère',
      'COUNTIFS|NB.SI.ENS|plage1;critère1|Compte selon plusieurs critères',
      'MAX|MAX|nombre1;[nombre2]|Plus grande valeur', 'MIN|MIN|nombre1;[nombre2]|Plus petite valeur',
      'MEDIAN|MEDIANE|nombre1;[nombre2]|Médiane', 'MODE|MODE|nombre1;[nombre2]|Valeur la plus fréquente',
      'STDEV|ECARTYPE|nombre1;[nombre2]|Écart type', 'VAR|VAR|nombre1;[nombre2]|Variance',
      'LARGE|GRANDE.VALEUR|plage;k|k-ième plus grande valeur', 'SMALL|PETITE.VALEUR|plage;k|k-ième plus petite valeur',
      'RANK|RANG|nombre;plage;[ordre]|Rang d\'une valeur', 'QUARTILE|QUARTILE|plage;quart|Quartile',
      'PERCENTILE|CENTILE|plage;k|Centile', 'CORREL|COEFFICIENT.CORRELATION|plage1;plage2|Coefficient de corrélation',
      'SLOPE|PENTE|y_connus;x_connus|Pente de la droite de régression',
      'INTERCEPT|ORDONNEE.ORIGINE|y_connus;x_connus|Ordonnée à l\'origine', 'FORECAST|PREVISION|x;y_connus;x_connus|Valeur prévue']],
    ing: ['Ingénierie', [
      'CONVERT|CONVERT|nombre;de_unité;à_unité|Convertit une unité', 'DEC2BIN|DECBIN|nombre|Décimal en binaire',
      'BIN2DEC|BINDEC|nombre|Binaire en décimal', 'DEC2HEX|DECHEX|nombre|Décimal en hexadécimal',
      'HEX2DEC|HEXDEC|nombre|Hexadécimal en décimal', 'DELTA|DELTA|nombre1;[nombre2]|Teste l\'égalité de deux nombres',
      'ERF|ERF|limite|Fonction d\'erreur']],
    inf: ['Information', [
      'ISBLANK|ESTVIDE|valeur|Cellule vide ?', 'ISNUMBER|ESTNUM|valeur|Nombre ?', 'ISTEXT|ESTTEXTE|valeur|Texte ?',
      'ISERROR|ESTERREUR|valeur|Erreur ?', 'ISNA|ESTNA|valeur|Erreur #N/A ?', 'ISLOGICAL|ESTLOGIQUE|valeur|Valeur logique ?',
      'ISEVEN|EST.PAIR|nombre|Nombre pair ?', 'ISODD|EST.IMPAIR|nombre|Nombre impair ?', 'NA|NA||Renvoie #N/A', 'N|N|valeur|Convertit en nombre']]
  };
  var cacheCat = {}, TOUT = null;
  function fonctions(c) {
    if (cacheCat[c]) { return cacheCat[c]; }
    var liste = CAT[c][1].map(function (l) { var p = l.split('|'); return { en: p[0], fr: p[1], args: p[2], desc: p[3], cat: c }; });
    var dispo = liste.filter(function (f) { return typeof window[f.en] === 'function'; });
    return (cacheCat[c] = dispo.length ? dispo : []);
  }
  function toutes() {
    if (TOUT) { return TOUT; }
    TOUT = [];
    Object.keys(CAT).forEach(function (c) { TOUT = TOUT.concat(fonctions(c)); });
    if (!TOUT.length) { // détection impossible : on montre tout
      Object.keys(CAT).forEach(function (c) {
        cacheCat[c] = CAT[c][1].map(function (l) { var p = l.split('|'); return { en: p[0], fr: p[1], args: p[2], desc: p[3], cat: c }; });
        TOUT = TOUT.concat(cacheCat[c]);
      });
    }
    return TOUT;
  }
  function trouver(en) { var l = toutes(), i; for (i = 0; i < l.length; i++) { if (l[i].en === en) { return l[i]; } } return null; }

  Object.keys(CAT).forEach(function (c) { CAT[c][1].forEach(function (l) { var p = l.split('|'); T.ajouterNom(p[1], p[0]); }); });

  /* ---------------- récemment utilisées ---------------- */
  function lireRec() { try { return JSON.parse(localStorage.getItem(CLE_REC)) || []; } catch (e) { return []; } }
  function noterRec(en) {
    var l = lireRec().filter(function (x) { return x !== en; });
    l.unshift(en);
    try { localStorage.setItem(CLE_REC, JSON.stringify(l.slice(0, 10))); } catch (e) { /* ok */ }
  }

  /* ---------------- insertion dans la barre de formule ---------------- */
  function inserer(texte, positionDansTexte) {
    var s = $('rbFormule'), v = s.value, a, b, pos;
    if (!T.feuilleActive() || !T.selection()) { prevenir('Sélectionnez d\'abord une cellule'); return; }
    if (v.charAt(0) !== '=') { v = '='; a = b = 1; }
    else if (document.activeElement === s) { a = s.selectionStart; b = s.selectionEnd; }
    else { a = b = v.length; }
    s.value = v.slice(0, a) + texte + v.slice(b);
    pos = a + (positionDansTexte == null ? texte.length : positionDansTexte);
    s.focus();
    s.setSelectionRange(pos, pos);
  }
  function insererFonction(en) { var f = trouver(en), n = f ? f.fr : en; noterRec(en); inserer(n + '()', n.length + 1); }

  /* ---------------- menus déroulants ---------------- */
  var menu = null, boutonMenu = null;
  function fermerMenu(rendreFocus) {
    if (menu) { menu.remove(); menu = null; }
    if (boutonMenu) { boutonMenu.setAttribute('aria-expanded', 'false'); if (rendreFocus) { boutonMenu.focus(); } boutonMenu = null; }
  }
  function isoler(el) {
    ['mousedown', 'touchstart', 'keydown', 'keyup', 'keypress', 'copy', 'cut', 'paste'].forEach(function (e) {
      el.addEventListener(e, function (ev) { ev.stopPropagation(); });
    });
  }
  function ouvrirMenu(bouton, items) {
    var rebrancher = boutonMenu === bouton;
    fermerMenu(false);
    if (rebrancher) { return; }
    menu = document.createElement('div');
    menu.className = 'fm-menu'; menu.setAttribute('role', 'menu');
    var cibles = [];
    items.forEach(function (it) {
      var d;
      if (it.sep) { d = document.createElement('div'); d.className = 'fm-sep'; menu.appendChild(d); return; }
      if (it.titre) { d = document.createElement('div'); d.className = 'fm-titre'; d.textContent = it.titre; menu.appendChild(d); return; }
      d = document.createElement('div');
      d.className = 'fm-item'; d.setAttribute('role', 'menuitem'); d.tabIndex = -1;
      var a = document.createElement('span'); a.textContent = it.t; d.appendChild(a);
      if (it.h) { var h = document.createElement('small'); h.textContent = it.h; d.appendChild(h); }
      if (it.info) { d.title = it.info; }
      d.addEventListener('click', function () { var enc = it.fn; fermerMenu(!it.garder); if (enc) { enc(); } });
      menu.appendChild(d); cibles.push(d);
    });
    if (!cibles.length) { var vide = document.createElement('div'); vide.className = 'fm-titre'; vide.textContent = 'Aucun élément'; menu.appendChild(vide); }
    isoler(menu);
    menu.addEventListener('keydown', function (e) {
      var i = cibles.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (cibles[i + 1] || cibles[0]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (cibles[i - 1] || cibles[cibles.length - 1]).focus(); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (i >= 0) { cibles[i].click(); } }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); fermerMenu(true); }
    });
    document.body.appendChild(menu);
    var r = bouton.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(r.left, window.innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.min(r.bottom + 2, Math.max(4, window.innerHeight - menu.offsetHeight - 4)) + 'px';
    boutonMenu = bouton; bouton.setAttribute('aria-expanded', 'true');
    if (cibles[0]) { cibles[0].focus(); }
  }
  document.addEventListener('mousedown', function (e) {
    if (menu && !menu.contains(e.target) && !(boutonMenu && boutonMenu.contains(e.target))) { fermerMenu(false); }
  }, true);
  window.addEventListener('resize', function () { fermerMenu(false); });

  function menuCategorie(bouton, c) {
    ouvrirMenu(bouton, fonctions(c).length || toutes().length ? fonctions(c).map(function (f) {
      return { t: f.fr, info: f.fr + '(' + f.args.replace(/;/g, '; ') + ') — ' + f.desc, fn: function () { insererFonction(f.en); } };
    }) : []);
  }

  /* ---------------- somme automatique ---------------- */
  function estNum(f, x, y) { var v = valAff(f, x, y); return v !== '' && num(v) !== null; }
  function sommeAuto(fn) {
    var f = T.feuilleActive(), s = T.selection(), inst, dest = [], x, y;
    if (!f || !s) { prevenir('Sélectionnez d\'abord une cellule'); return; }
    inst = f.inst;
    function plan(p, dx, dy) { dest.push({ x: dx, y: dy, formule: '=' + fn + '(' + adrPlage(p) + ')' }); }
    if (s.x1 === s.x2 && s.y1 === s.y2) {
      y = s.y1 - 1; while (y >= 0 && estNum(f, s.x1, y)) { y--; }
      if (y < s.y1 - 1) { plan({ x1: s.x1, y1: y + 1, x2: s.x1, y2: s.y1 - 1 }, s.x1, s.y1); }
      else {
        x = s.x1 - 1; while (x >= 0 && estNum(f, x, s.y1)) { x--; }
        if (x < s.x1 - 1) { plan({ x1: x + 1, y1: s.y1, x2: s.x1 - 1, y2: s.y1 }, s.x1, s.y1); }
      }
      if (!dest.length) { inserer(fn + '()', fn.length + 1); prevenir('Aucune valeur numérique voisine : saisissez la plage entre les parenthèses'); return; }
    } else if (s.y2 > s.y1) {
      for (x = s.x1; x <= s.x2; x++) { plan({ x1: x, y1: s.y1, x2: x, y2: s.y2 }, x, s.y2 + 1); }
    } else {
      plan(s, s.x2 + 1, s.y1);
    }
    if (dest.some(function (d) { return d.y >= inst.rows.length || d.x >= inst.headers.length; })) { prevenir('Pas assez de place pour le résultat : ajoutez une ligne ou une colonne'); return; }
    dest.forEach(function (d) { inst.setValueFromCoords(d.x, d.y, d.formule, true); });
    inst.updateSelectionFromCoords(dest[0].x, dest[0].y, dest[0].x, dest[0].y);
  }

  /* ---------------- boîte « Insérer une fonction » ---------------- */
  var dlgFx = null;
  function creerEl(tag, cls, txt) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (txt) { e.textContent = txt; } return e; }
  function boite(titre) {
    var d = creerEl('dialog', 'fm-dlg');
    d.appendChild(creerEl('h2', '', titre));
    isoler(d);
    d.addEventListener('close', function () { /* garde le DOM pour la réouverture */ });
    document.body.appendChild(d);
    return d;
  }
  function ouvrirFx() {
    if (!T.selection()) { prevenir('Sélectionnez d\'abord une cellule'); return; }
    if (!dlgFx) {
      dlgFx = boite('Insérer une fonction');
      var rech = creerEl('input'); rech.type = 'search'; rech.placeholder = 'Rechercher (SOMME, SUM, moyenne…)'; rech.setAttribute('aria-label', 'Rechercher une fonction');
      var cat = creerEl('select'); cat.setAttribute('aria-label', 'Catégorie');
      cat.appendChild(new Option('Toutes les catégories', ''));
      Object.keys(CAT).forEach(function (c) { cat.appendChild(new Option(CAT[c][0], c)); });
      var ligne = creerEl('div', 'fm-ligne'); ligne.appendChild(rech); ligne.appendChild(cat);
      var liste = creerEl('div', 'fm-liste'); liste.setAttribute('role', 'listbox');
      var aide = creerEl('div', 'fm-aide'); aide.setAttribute('aria-live', 'polite');
      var pied = creerEl('div', 'fm-boutons');
      var bAnn = creerEl('button', '', 'Annuler'); bAnn.type = 'button';
      var bOk = creerEl('button', 'fm-principal', 'Insérer'); bOk.type = 'button';
      pied.appendChild(bAnn); pied.appendChild(bOk);
      dlgFx.appendChild(ligne); dlgFx.appendChild(liste); dlgFx.appendChild(aide); dlgFx.appendChild(pied);
      var choix = null;
      function montrer(f) {
        choix = f; aide.textContent = '';
        if (!f) { aide.textContent = 'Choisissez une fonction dans la liste.'; return; }
        var c = creerEl('code', '', f.fr + '(' + f.args.replace(/;/g, '; ') + ')');
        aide.appendChild(c);
        aide.appendChild(creerEl('div', '', f.desc));
        Array.prototype.forEach.call(liste.children, function (el) { el.classList.toggle('sel', el.dataset.en === f.en); el.setAttribute('aria-selected', el.dataset.en === f.en ? 'true' : 'false'); });
      }
      function remplir() {
        var q = rech.value.trim().toLowerCase(), src = cat.value ? fonctions(cat.value) : toutes(), n = 0;
        if (cat.value && !src.length) { src = toutes().filter(function (f) { return f.cat === cat.value; }); }
        liste.innerHTML = '';
        src.forEach(function (f) {
          if (q && (f.en + ' ' + f.fr + ' ' + f.desc).toLowerCase().indexOf(q) < 0) { return; }
          var el = creerEl('div', 'fm-item'); el.setAttribute('role', 'option'); el.dataset.en = f.en;
          el.appendChild(creerEl('span', '', f.fr));
          el.addEventListener('click', function () { montrer(f); });
          el.addEventListener('dblclick', function () { montrer(f); valider(); });
          liste.appendChild(el); n++;
        });
        montrer(n ? trouver(liste.firstChild.dataset.en) : null);
      }
      function valider() { if (!choix) { return; } dlgFx.close(); insererFonction(choix.en); }
      rech.addEventListener('input', remplir); cat.addEventListener('change', remplir);
      rech.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); valider(); } });
      bOk.addEventListener('click', valider); bAnn.addEventListener('click', function () { dlgFx.close(); });
      dlgFx.remplir = remplir;
    }
    dlgFx.querySelector('input').value = '';
    dlgFx.querySelector('select').value = '';
    dlgFx.remplir();
    T.ouvrirDialogue(dlgFx);
    dlgFx.querySelector('input').focus();
  }

  /* ---------------- plages nommées ---------------- */
  var noms = [];   // { nom, fid, x1, y1, x2, y2 }
  try { noms = JSON.parse(localStorage.getItem(CLE_NOMS)) || []; } catch (e) { noms = []; }
  function sauverNoms() { try { localStorage.setItem(CLE_NOMS, JSON.stringify(noms)); } catch (e) { /* ok */ } }
  function valeurNom(n) {
    var f = T.feuilleParId(n.fid), r = [], x, y, l, v, k;
    if (!f || !f.inst) { return []; }
    for (y = n.y1; y <= n.y2; y++) {
      l = [];
      for (x = n.x1; x <= n.x2; x++) { v = valAff(f, x, y); k = num(v); l.push(k !== null ? k : v); }
      r.push(l);
    }
    return r;
  }
  function brancherNom(n) {
    try { Object.defineProperty(window, n.nom, { configurable: true, get: function () { return valeurNom(n); } }); } catch (e) { /* ok */ }
  }
  function debrancherNom(nom) { try { delete window[nom]; } catch (e) { /* ok */ } }
  noms.forEach(brancherNom);
  // pour l'annulation et le décalage de cellules
  T.lireNoms = function () { return JSON.stringify(noms); };
  T.ecrireNoms = function (json) {
    noms.forEach(function (n) { debrancherNom(n.nom); });
    noms.length = 0; JSON.parse(json).forEach(function (n) { noms.push(n); brancherNom(n); });
    sauverNoms();
  };
  function nomOk(nom, ancien) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,30}$/.test(nom)) { return 'Le nom doit commencer par une lettre ou « _ » et ne contenir que lettres, chiffres ou « _ » (31 caractères max.).'; }
    if (/^[A-Za-z]{1,3}\d+$/.test(nom) || /^[Rr]\d*[Cc]\d*$/.test(nom)) { return 'Ce nom ressemble à une référence de cellule.'; }
    if (nom !== ancien && (nom in window)) { return 'Ce nom est déjà utilisé (fonction ou variable existante).'; }
    return '';
  }
  function plagesNommees() {
    var d = boite('Plages nommées'), f = T.feuilleActive(), s = T.selection();
    var liste = creerEl('div', 'fm-liste'), choix = null;
    var champNom = creerEl('input'); champNom.placeholder = 'Nom (ex. Ventes)'; champNom.setAttribute('aria-label', 'Nom');
    var champPlage = creerEl('input'); champPlage.placeholder = 'Plage (ex. B2:B20)'; champPlage.setAttribute('aria-label', 'Plage de la feuille active');
    var err = creerEl('p', 'fm-err'); err.hidden = true; err.setAttribute('role', 'alert');
    if (s) { champPlage.value = adrPlage(s); }
    var ligne = creerEl('div', 'fm-ligne'); ligne.appendChild(champNom); ligne.appendChild(champPlage);
    var pied = creerEl('div', 'fm-boutons');
    var bSup = creerEl('button', '', 'Supprimer'), bAdd = creerEl('button', 'fm-principal', 'Ajouter / modifier'), bFer = creerEl('button', '', 'Fermer');
    [bSup, bAdd, bFer].forEach(function (b) { b.type = 'button'; pied.appendChild(b); });
    d.appendChild(liste); d.appendChild(ligne); d.appendChild(err); d.appendChild(pied);
    d.appendChild(creerEl('p', 'fm-note', 'Utilisation : =SOMME(Ventes) ou =MOYENNE(Ventes). Un nom désigne une plage de la feuille où il a été défini.'));
    function dessinerListe() {
      liste.innerHTML = '';
      if (!noms.length) { liste.appendChild(creerEl('div', 'fm-titre', 'Aucun nom défini')); }
      noms.forEach(function (n) {
        var fe = T.feuilleParId(n.fid), el = creerEl('div', 'fm-item' + (choix === n ? ' sel' : ''));
        el.appendChild(creerEl('span', '', n.nom));
        el.appendChild(creerEl('small', '', (fe ? fe.nom : '(feuille supprimée)') + ' ! ' + adrPlage(n)));
        el.addEventListener('click', function () { choix = n; champNom.value = n.nom; champPlage.value = adrPlage(n); dessinerListe(); });
        liste.appendChild(el);
      });
    }
    bAdd.addEventListener('click', function () {
      var nom = champNom.value.trim(), p = lirePlage(champPlage.value), fe = choix ? T.feuilleParId(choix.fid) || f : f, m;
      err.hidden = true;
      m = nomOk(nom, choix && choix.nom);
      if (!m && !p) { m = 'Plage non reconnue : tapez par exemple B2:B20.'; }
      if (!m && (p.x2 >= fe.inst.headers.length || p.y2 >= fe.inst.rows.length)) { m = 'Cette plage est en dehors du tableau.'; }
      if (!m && !choix && noms.some(function (n) { return n.nom === nom; })) { m = 'Ce nom existe déjà : sélectionnez-le dans la liste pour le modifier.'; }
      if (m) { err.textContent = m; err.hidden = false; return; }
      if (choix) { debrancherNom(choix.nom); noms.splice(noms.indexOf(choix), 1); }
      var n = { nom: nom, fid: fe.id, x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 };
      noms.push(n); brancherNom(n); sauverNoms();
      choix = null; champNom.value = ''; dessinerListe();
      T.feuilles.forEach(function (ff) { T.recalculer(ff); }); reappliquer();
    });
    bSup.addEventListener('click', function () {
      if (!choix) { err.textContent = 'Sélectionnez d\'abord un nom dans la liste.'; err.hidden = false; return; }
      debrancherNom(choix.nom); noms.splice(noms.indexOf(choix), 1); sauverNoms(); choix = null;
      champNom.value = ''; err.hidden = true; dessinerListe();
      T.feuilles.forEach(function (ff) { T.recalculer(ff); }); reappliquer();
    });
    bFer.addEventListener('click', function () { d.close(); });
    d.addEventListener('close', function () { d.remove(); });
    dessinerListe();
    T.ouvrirDialogue(d);
    champNom.focus();
  }
  function definirNomRapide() {
    if (!T.selection()) { prevenir('Sélectionnez d\'abord une plage'); return; }
    plagesNommees();
  }
  function menuNoms(b) {
    var items = [
      { t: 'Gestionnaire de noms…', fn: plagesNommees },
      { t: 'Définir un nom pour la sélection…', fn: definirNomRapide }
    ];
    if (noms.length) {
      items.push({ sep: true }, { titre: 'Utiliser dans une formule' });
      noms.forEach(function (n) { items.push({ t: n.nom, h: adrPlage(n), fn: function () { inserer(n.nom); } }); });
    }
    ouvrirMenu(b, items);
  }

  /* ---------------- audit : précédents / dépendants ---------------- */
  var REF = /(^|[^A-Za-z0-9_.$])(\$?[A-Za-z]{1,3}\$?\d{1,5})(?::(\$?[A-Za-z]{1,3}\$?\d{1,5}))?(?![A-Za-z0-9_(])/g;
  var NOM = /(^|[^A-Za-z0-9_.$])([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_(:])/g;
  function plagesDe(formule, fid) {
    var sans = formule.replace(/"[^"]*"/g, '""'), res = [], m, p, deux;
    REF.lastIndex = 0;
    while ((m = REF.exec(sans))) {
      p = lirePlage(m[2] + (m[3] ? ':' + m[3] : ''));
      if (p) { res.push(p); }
      REF.lastIndex = m.index + m[0].length - 0;
    }
    NOM.lastIndex = 0;
    while ((m = NOM.exec(sans))) {
      noms.forEach(function (n) { if (n.nom === m[2] && n.fid === fid) { res.push({ x1: n.x1, y1: n.y1, x2: n.x2, y2: n.y2 }); } });
    }
    return res;
  }
  var fleches = [], fidFleches = null, svg = null, contenuEcoute = null;
  function creerSvg() {
    if (svg) { return svg; }
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'fm-svg'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><marker id="fmPointe" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#4da3ff"/></marker>' +
      '<marker id="fmPoint" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6"><circle cx="5" cy="5" r="4" fill="#4da3ff"/></marker>' +
      '<clipPath id="fmClip"><rect id="fmClipR" x="0" y="0" width="0" height="0"/></clipPath></defs><g id="fmG" clip-path="url(#fmClip)"></g>';
    document.body.appendChild(svg);
    return svg;
  }
  function el(nom, attrs) { var e = document.createElementNS(NS, nom); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function centre(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function rectPlage(f, p) {
    var a = tdDe(f, p.x1, p.y1), b = tdDe(f, p.x2, p.y2);
    if (!a || !b) { return null; }
    var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return { left: ra.left, top: ra.top, width: rb.right - ra.left, height: rb.bottom - ra.top };
  }
  function dessiner() {
    if (!svg) { return; }
    var g = svg.querySelector('#fmG'), f = T.feuilleActive();
    g.innerHTML = '';
    if (!f || !f.inst || !f.inst.content || f.id !== fidFleches || !fleches.length) { return; }
    var cr = f.inst.content.getBoundingClientRect(), c = svg.querySelector('#fmClipR');
    c.setAttribute('x', cr.left); c.setAttribute('y', cr.top); c.setAttribute('width', cr.width); c.setAttribute('height', cr.height);
    if (contenuEcoute !== f.inst.content) { contenuEcoute = f.inst.content; contenuEcoute.addEventListener('scroll', dessiner, { passive: true }); }
    fleches.forEach(function (fl) {
      var a = rectPlage(f, fl.de), b = rectPlage(f, fl.vers), pa, pb;
      if (!a || !b) { return; }
      if (fl.de.x1 !== fl.de.x2 || fl.de.y1 !== fl.de.y2) {
        g.appendChild(el('rect', { x: a.left, y: a.top, width: a.width, height: a.height, fill: 'rgba(77,163,255,.10)', stroke: '#4da3ff', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
      }
      pa = centre(a); pb = centre(b);
      g.appendChild(el('line', { x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, stroke: '#4da3ff', 'stroke-width': 1.6, 'marker-start': 'url(#fmPoint)', 'marker-end': 'url(#fmPointe)' }));
    });
  }
  window.addEventListener('resize', dessiner);
  function ajouterFleches(liste) {
    var f = T.feuilleActive();
    creerSvg();
    if (fidFleches !== f.id) { fleches = []; fidFleches = f.id; }
    liste.forEach(function (fl) { fleches.push(fl); });
    dessiner();
  }
  function tracerPrecedents() {
    var f = T.feuilleActive(), s = T.selection(), r;
    if (!f || !s) { prevenir('Sélectionnez d\'abord une cellule'); return; }
    r = brut(f, s.x1, s.y1);
    if (!estF(r)) { prevenir('La cellule sélectionnée ne contient pas de formule'); return; }
    var p = plagesDe(r, f.id);
    if (!p.length) { prevenir('Cette formule ne dépend d\'aucune cellule'); return; }
    ajouterFleches(p.map(function (pl) { return { de: pl, vers: { x1: s.x1, y1: s.y1, x2: s.x1, y2: s.y1 } }; }));
  }
  function tracerDependants() {
    var f = T.feuilleActive(), s = T.selection(), d, x, y, v, res = [];
    if (!f || !s) { prevenir('Sélectionnez d\'abord une cellule'); return; }
    d = f.inst.options.data;
    for (y = 0; y < d.length; y++) {
      for (x = 0; x < d[y].length; x++) {
        v = d[y][x];
        if (!estF(v) || (x === s.x1 && y === s.y1)) { continue; }
        if (plagesDe(v, f.id).some(function (p) { return s.x1 >= p.x1 && s.x1 <= p.x2 && s.y1 >= p.y1 && s.y1 <= p.y2; })) {
          res.push({ de: { x1: s.x1, y1: s.y1, x2: s.x1, y2: s.y1 }, vers: { x1: x, y1: y, x2: x, y2: y } });
        }
      }
    }
    if (!res.length) { prevenir('Aucune formule ne dépend de cette cellule'); return; }
    ajouterFleches(res);
  }
  function supprimerFleches() { fleches = []; dessiner(); }

  /* ---------------- afficher les formules ---------------- */
  var tempoAff = null;
  function appliquerFormules() {
    if (!afficherF) { return; }
    var f = T.feuilleActive(), d, x, y, td;
    if (!f || !f.inst) { return; }
    d = f.inst.options.data;
    for (y = 0; y < d.length; y++) {
      for (x = 0; x < d[y].length; x++) {
        if (!estF(d[y][x])) { continue; }
        td = tdDe(f, x, y);
        if (!td || td.classList.contains('editor') || td.querySelector('input,textarea')) { continue; }
        var loc = T.util.versLocal(d[y][x]); if (td.textContent !== loc) { td.dataset.fmVal = td.textContent; td.textContent = loc; }
      }
    }
  }
  function reappliquer() { clearTimeout(tempoAff); tempoAff = setTimeout(function () { appliquerFormules(); majEspions(); dessiner(); }, 40); }
  function basculerFormules(force) {
    afficherF = typeof force === 'boolean' ? force : !afficherF;
    $('btnAfficherFormules').setAttribute('aria-pressed', afficherF ? 'true' : 'false');
    if (afficherF) { appliquerFormules(); T.dire('Formules affichées (Ctrl+` pour revenir aux valeurs)', 3500); }
    else { T.feuilles.forEach(function (f) { T.recalculer(f); }); T.dire('Valeurs affichées', 2500); }
    majEspions();
  }

  /* ---------------- recalcul ---------------- */
  function recalculerTout(toutLeClasseur) {
    var l = toutLeClasseur ? T.feuilles : [T.feuilleActive()];
    l.forEach(function (f) { if (f && f.inst) { T.recalculer(f); } });
    reappliquer();
    T.dire(toutLeClasseur ? 'Classeur recalculé' : 'Feuille recalculée', 2500);
  }

  /* ---------------- fenêtre Espions ---------------- */
  var espions = [], panEsp = null, corpsEsp = null, selEsp = -1, tempoEsp = null;
  function majEspions() {
    if (!panEsp || panEsp.hidden) { return; }
    clearTimeout(tempoEsp);
    tempoEsp = setTimeout(function () {
      espions = espions.filter(function (e) { return T.feuilleParId(e.fid); });
      corpsEsp.innerHTML = '';
      if (!espions.length) { var tr0 = creerEl('tr'), td0 = creerEl('td', 'fm-vide', 'Aucun espion. Sélectionnez des cellules puis « Ajouter un espion ».'); td0.colSpan = 4; tr0.appendChild(td0); corpsEsp.appendChild(tr0); return; }
      espions.forEach(function (e, i) {
        var f = T.feuilleParId(e.fid), tr = creerEl('tr', i === selEsp ? 'sel' : ''), r = brut(f, e.x, e.y);
        [f.nom, adr(e.x, e.y), valAff(f, e.x, e.y), estF(r) ? r : ''].forEach(function (t) { var td = creerEl('td', '', String(t)); td.title = String(t); tr.appendChild(td); });
        tr.addEventListener('click', function () { selEsp = i; majEspions(); });
        tr.addEventListener('dblclick', function () {
          T.activer(T.feuilles.indexOf(f));
          f.inst.updateSelectionFromCoords(e.x, e.y, e.x, e.y);
        });
        corpsEsp.appendChild(tr);
      });
    }, 60);
  }
  function basculerEspions() {
    if (!panEsp) {
      panEsp = creerEl('div', 'fm-esp'); panEsp.setAttribute('role', 'dialog'); panEsp.setAttribute('aria-label', 'Fenêtre Espions');
      var tete = creerEl('div', 'fm-esp-tete'), titre = creerEl('span', '', 'Fenêtre Espions'), fermer = creerEl('button', '', '×');
      fermer.type = 'button'; fermer.setAttribute('aria-label', 'Fermer la fenêtre Espions');
      tete.appendChild(titre); tete.appendChild(fermer);
      var tab = creerEl('table'), th = creerEl('thead'), trh = creerEl('tr');
      ['Feuille', 'Cellule', 'Valeur', 'Formule'].forEach(function (t) { trh.appendChild(creerEl('th', '', t)); });
      th.appendChild(trh); corpsEsp = creerEl('tbody'); tab.appendChild(th); tab.appendChild(corpsEsp);
      var act = creerEl('div', 'fm-esp-act'), add = creerEl('button', '', 'Ajouter un espion'), sup = creerEl('button', '', 'Supprimer l\'espion');
      add.type = 'button'; sup.type = 'button'; act.appendChild(add); act.appendChild(sup);
      panEsp.appendChild(tete); panEsp.appendChild(tab); panEsp.appendChild(act);
      isoler(panEsp); document.body.appendChild(panEsp);
      fermer.addEventListener('click', function () { panEsp.hidden = true; $('btnEspions').setAttribute('aria-pressed', 'false'); });
      add.addEventListener('click', function () {
        var f = T.feuilleActive(), s = T.selection(), x, y, n = 0;
        if (!f || !s) { prevenir('Sélectionnez d\'abord des cellules'); return; }
        for (y = s.y1; y <= s.y2; y++) {
          for (x = s.x1; x <= s.x2; x++) {
            if (n >= 40) { break; }
            if (!espions.some(function (e) { return e.fid === f.id && e.x === x && e.y === y; })) { espions.push({ fid: f.id, x: x, y: y }); n++; }
          }
        }
        majEspions();
      });
      sup.addEventListener('click', function () { if (selEsp >= 0 && espions[selEsp]) { espions.splice(selEsp, 1); selEsp = -1; majEspions(); } else { prevenir('Cliquez d\'abord sur une ligne de la liste'); } });
      // déplacement à la souris
      var dx = 0, dy = 0, glisse = false;
      tete.addEventListener('mousedown', function (e) {
        if (e.target === fermer) { return; }
        var r = panEsp.getBoundingClientRect(); glisse = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault();
      });
      document.addEventListener('mousemove', function (e) {
        if (!glisse) { return; }
        panEsp.style.left = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dx)) + 'px';
        panEsp.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px';
        panEsp.style.right = 'auto';
      });
      document.addEventListener('mouseup', function () { glisse = false; });
      panEsp.hidden = true;
    }
    panEsp.hidden = !panEsp.hidden;
    $('btnEspions').setAttribute('aria-pressed', panEsp.hidden ? 'false' : 'true');
    majEspions();
  }

  /* ---------------- branchement des boutons ---------------- */
  function cliquer(id, fn) { var b = $(id); if (b) { b.addEventListener('click', function () { fn(b); }); } }
  cliquer('btnFx', ouvrirFx);
  cliquer('btnSomme', function (b) {
    ouvrirMenu(b, [
      { t: 'Somme', h: 'SUM', fn: function () { sommeAuto('SUM'); } },
      { t: 'Moyenne', h: 'AVERAGE', fn: function () { sommeAuto('AVERAGE'); } },
      { t: 'Nombre de valeurs', h: 'COUNT', fn: function () { sommeAuto('COUNT'); } },
      { t: 'Maximum', h: 'MAX', fn: function () { sommeAuto('MAX'); } },
      { t: 'Minimum', h: 'MIN', fn: function () { sommeAuto('MIN'); } }
    ]);
  });
  cliquer('btnRecents', function (b) {
    var l = lireRec().map(trouver).filter(Boolean);
    ouvrirMenu(b, l.length ? l.map(function (f) { return { t: f.fr, info: f.desc, fn: function () { insererFonction(f.en); } }; })
      : [{ titre: 'Aucune fonction utilisée récemment' }]);
  });
  cliquer('btnFinancier', function (b) { menuCategorie(b, 'fin'); });
  cliquer('btnLogique', function (b) { menuCategorie(b, 'log'); });
  cliquer('btnTexte', function (b) { menuCategorie(b, 'txt'); });
  cliquer('btnDate', function (b) { menuCategorie(b, 'dat'); });
  cliquer('btnRecherche', function (b) { menuCategorie(b, 'rec'); });
  cliquer('btnMaths', function (b) { menuCategorie(b, 'mat'); });
  cliquer('btnPlus', function (b) {
    ouvrirMenu(b, ['sta', 'ing', 'inf'].map(function (c) {
      return { t: CAT[c][0], h: '›', garder: true, fn: function () { boutonMenu = null; menuCategorie(b, c); } };
    }));
  });
  cliquer('btnNoms', menuNoms);
  T.sommeAuto = sommeAuto; T.menuNoms = menuNoms;   // réutilisés par l'onglet Accueil (js/accueil.js)
  cliquer('btnPrecedents', tracerPrecedents);
  cliquer('btnDependants', tracerDependants);
  cliquer('btnSupFleches', supprimerFleches);
  cliquer('btnAfficherFormules', function () { basculerFormules(); });
  cliquer('btnEspions', basculerEspions);
  cliquer('btnCalcul', function (b) {
    ouvrirMenu(b, [
      { t: 'Calculer la feuille', h: 'F9', fn: function () { recalculerTout(false); } },
      { t: 'Calculer le classeur', h: 'Maj+F9', fn: function () { recalculerTout(true); } }
    ]);
  });
  ['btnAfficherFormules', 'btnEspions'].forEach(function (id) { if ($(id)) { $(id).setAttribute('aria-pressed', 'false'); } });
  ['btnSomme', 'btnRecents', 'btnFinancier', 'btnLogique', 'btnTexte', 'btnDate', 'btnRecherche', 'btnMaths', 'btnPlus', 'btnNoms', 'btnCalcul'].forEach(function (id) {
    if ($(id)) { $(id).setAttribute('aria-haspopup', 'menu'); $(id).setAttribute('aria-expanded', 'false'); }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'F9') { e.preventDefault(); recalculerTout(e.shiftKey); }
    else if (e.key === '`' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); basculerFormules(); }
  }, true);

  // Outils d'interface réutilisés par l'onglet « Stats » (js/stats.js)
  T.ui = { ouvrirMenu: ouvrirMenu, fermerMenu: fermerMenu, boite: boite, creerEl: creerEl, isoler: isoler, prevenir: prevenir };

  T.on('modif', function () { reappliquer(); });
  T.on('modif-distante', function () { reappliquer(); });
  T.on('actif', function () { fermerMenu(false); reappliquer(); });
  T.on('selection', function () { majEspions(); });
  T.on('pret', function () { reappliquer(); });
})();