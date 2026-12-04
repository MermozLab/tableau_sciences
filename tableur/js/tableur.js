/* Tableur Mermoz Lab – 100 % statique, aucun service externe.
 * Moteur : Jspreadsheet CE (MIT) · Import/export : SheetJS (Apache-2.0)
 */
(function () {
  'use strict';

  var CLE = 'mermozlab-tableur-v1';
  var LIGNES = 100, COLONNES = 26, LARGEUR_COL = 110;
  var MAX_LIGNES_IMPORT = 5000, MAX_COLS_IMPORT = 200;

  var feuille = null;                       // instance Jspreadsheet
  var conteneur = document.getElementById('feuille');
  var zoneMain = document.querySelector('main');
  var statut = document.getElementById('statut');
  var timerSauvegarde = null;

  /* ------------------------------------------------------------------
   * Formules : noms français → moteur anglais
   * ---------------------------------------------------------------- */
  var FR_EN = {
    SOMME: 'SUM', MOYENNE: 'AVERAGE', NB: 'COUNT', NBVAL: 'COUNTA', SI: 'IF',
    ET: 'AND', OU: 'OR', NON: 'NOT', RACINE: 'SQRT', PUISSANCE: 'POWER',
    ARRONDI: 'ROUND', ENT: 'INT', MEDIANE: 'MEDIAN', ECARTYPE: 'STDEV',
    PRODUIT: 'PRODUCT', SIERREUR: 'IFERROR', ALEA: 'RAND', AUJOURDHUI: 'TODAY',
    MAINTENANT: 'NOW', SIGNE: 'SIGN', EXP: 'EXP', LN: 'LN'
  };

  // Le moteur évalue les formules dans la portée globale : on y ajoute les alias.
  Object.keys(FR_EN).forEach(function (fr) {
    var en = FR_EN[fr];
    if (fr !== en && typeof window[en] === 'function') { window[fr] = window[en]; }
  });

  function versMoteur(saisie) {
    // « ; » = séparateur d'arguments, « , » = décimale (convention française)
    if (typeof saisie !== 'string' || saisie.charAt(0) !== '=') { return saisie; }
    var dansTexte = false, aPointVirgule = false, i, c;
    for (i = 0; i < saisie.length; i++) {
      c = saisie.charAt(i);
      if (c === '"') { dansTexte = !dansTexte; }
      else if (c === ';' && !dansTexte) { aPointVirgule = true; break; }
    }
    if (!aPointVirgule) { return saisie; }
    var sortie = '';
    dansTexte = false;
    for (i = 0; i < saisie.length; i++) {
      c = saisie.charAt(i);
      if (c === '"') { dansTexte = !dansTexte; sortie += c; }
      else if (dansTexte) { sortie += c; }
      else if (c === ';') { sortie += ','; }
      else if (c === ',' && /\d/.test(saisie.charAt(i - 1)) && /\d/.test(saisie.charAt(i + 1))) { sortie += '.'; }
      else { sortie += c; }
    }
    return sortie;
  }

  function versExcel(formule) {
    // formule sans le « = » ; remplace les noms français par les noms anglais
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
  function dire(message, dureeMs) {
    statut.textContent = message;
    if (dureeMs) {
      clearTimeout(dire.t);
      dire.t = setTimeout(function () { statut.textContent = etatSauvegarde(); }, dureeMs);
    }
  }

  var derniereSauvegarde = null;
  function etatSauvegarde() {
    if (!derniereSauvegarde) { return 'Enregistrement automatique dans ce navigateur'; }
    var h = derniereSauvegarde;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'Enregistré automatiquement à ' + pad(h.getHours()) + ':' + pad(h.getMinutes());
  }

  function estFormule(v) { return typeof v === 'string' && v.charAt(0) === '='; }

  function enNombre(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : null; }
    if (typeof v !== 'string') { return null; }
    var s = v.trim();
    if (!/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) { return null; }
    if (/^-?0\d/.test(s)) { return null; }            // 007, 06 12 34… restent du texte
    var n = parseFloat(s.replace(',', '.'));
    return isFinite(n) ? n : null;
  }

  function colonnes(n) {
    var cols = [];
    for (var i = 0; i < n; i++) { cols.push({ type: 'text', decimal: ',', width: LARGEUR_COL, align: 'left' }); }
    return cols;
  }

  function donneesVides(data) {
    return !data || data.every(function (l) { return l.every(function (c) { return c === '' || c == null; }); });
  }

  /* ------------------------------------------------------------------
   * Création / restauration de la feuille
   * ---------------------------------------------------------------- */
  function dimensionsConteneur() {
    return { w: Math.max(200, zoneMain.clientWidth), h: Math.max(120, zoneMain.clientHeight - 2) };
  }

  function creer(data, style, largeurs) {
    data = data && data.length ? data : [];
    var nbCols = COLONNES, i;
    for (i = 0; i < data.length; i++) { if (data[i].length + 2 > nbCols) { nbCols = data[i].length + 2; } }
    var nbLignes = Math.max(LIGNES, data.length + 20);

    if (feuille) { jspreadsheet.destroy(conteneur); feuille = null; }
    conteneur.innerHTML = '';

    var cols = colonnes(nbCols);
    if (largeurs) { largeurs.forEach(function (w, k) { if (cols[k] && w) { cols[k].width = w; } }); }

    var dim = dimensionsConteneur();
    feuille = jspreadsheet(conteneur, {
      data: data,
      style: style || null,
      columns: cols,
      minDimensions: [nbCols, nbLignes],
      defaultColWidth: LARGEUR_COL,
      defaultColAlign: 'left',
      tableOverflow: true,
      tableWidth: dim.w + 'px',
      tableHeight: dim.h + 'px',
      columnSorting: false,
      columnDrag: false,
      rowDrag: false,
      columnResize: true,
      rowResize: true,
      allowExport: false,
      about: false,
      allowComments: false,
      selectionCopy: true,
      text: {
        insertANewColumnBefore: 'Insérer une colonne avant',
        insertANewColumnAfter: 'Insérer une colonne après',
        deleteSelectedColumns: 'Supprimer les colonnes sélectionnées',
        renameThisColumn: 'Renommer cette colonne',
        insertANewRowBefore: 'Insérer une ligne avant',
        insertANewRowAfter: 'Insérer une ligne après',
        deleteSelectedRows: 'Supprimer les lignes sélectionnées',
        copy: 'Copier…',
        paste: 'Coller…',
        columnName: 'Nom de la colonne',
        areYouSureToDeleteTheSelectedRows: 'Supprimer les lignes sélectionnées ?',
        areYouSureToDeleteTheSelectedColumns: 'Supprimer les colonnes sélectionnées ?'
      },
      onbeforechange: function (el, cellule, x, y, valeur) { return versMoteur(valeur); },
      onevent: function (nom) {
        if (/^on(afterchanges|insertrow|deleterow|insertcolumn|deletecolumn|moverow|movecolumn|resizecolumn|resizerow|changestyle|changeheader|undo|redo|paste|merge)$/.test(nom)) {
          planifierSauvegarde();
        }
      }
    });
    // La bibliothèque lit mal « 1,5 » dans la colonne A (le séparateur décimal y est ignoré) :
    // on remplace sa conversion texte → nombre par la nôtre (virgule ou point, toutes colonnes).
    feuille.parseNumber = function (valeur) { return enNombre(valeur); };
    recalculer();
    ajusterTaille();
  }

  // Les formules sont évaluées pendant la création, avant notre correctif : on les recalcule.
  function recalculer() {
    var data = feuille.options.data;
    feuille.ignoreEvents = true;
    feuille.ignoreHistory = true;
    try {
      for (var y = 0; y < data.length; y++) {
        for (var x = 0; x < data[y].length; x++) {
          if (estFormule(data[y][x])) { feuille.updateCell(x, y, data[y][x], true); }
        }
      }
    } finally {
      feuille.ignoreEvents = false;
      feuille.ignoreHistory = false;
    }
  }

  function ajusterTaille() {
    if (!feuille || !feuille.content) { return; }
    var dim = dimensionsConteneur();
    feuille.content.style.maxHeight = dim.h + 'px';
    feuille.content.style.width = dim.w + 'px';
    if (feuille.updateCornerPosition) { feuille.updateCornerPosition(); }
  }

  /* ------------------------------------------------------------------
   * Sauvegarde locale (localStorage) – protégée : peut être indisponible
   * ---------------------------------------------------------------- */
  function planifierSauvegarde() {
    clearTimeout(timerSauvegarde);
    timerSauvegarde = setTimeout(sauvegarder, 400);
  }

  function styleUtile() {
    var tous = feuille.getStyle() || {}, utile = {};
    Object.keys(tous).forEach(function (cle) {
      var s = String(tous[cle] || '').replace(/\s+/g, '');
      if (s && s !== 'text-align:left;' && s !== 'text-align:left') { utile[cle] = tous[cle]; }
    });
    return utile;
  }

  function sauvegarder() {
    if (!feuille) { return; }
    try {
      var largeurs = feuille.getWidth().map(function (w) { return parseInt(w, 10) || LARGEUR_COL; });
      localStorage.setItem(CLE, JSON.stringify({
        v: 1, data: feuille.options.data, style: styleUtile(), largeurs: largeurs
      }));
      derniereSauvegarde = new Date();
      statut.textContent = etatSauvegarde();
    } catch (e) {
      statut.textContent = 'Enregistrement automatique indisponible (pensez à télécharger votre tableau)';
    }
  }

  function restaurer() {
    try {
      var brut = localStorage.getItem(CLE);
      if (!brut) { return false; }
      var o = JSON.parse(brut);
      if (!o || !Array.isArray(o.data)) { return false; }
      creer(o.data, o.style, o.largeurs);
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------
   * Export
   * ---------------------------------------------------------------- */
  function construireClasseur(valeursSeulement) {
    var data = feuille.options.data, maxL = -1, maxC = -1, ws = {}, y, x;

    for (y = 0; y < data.length; y++) {
      for (x = 0; x < data[y].length; x++) {
        var brut = data[y][x];
        if (brut === '' || brut == null || brut === false) { continue; }
        var affiche = feuille.records[y] && feuille.records[y][x] ? feuille.records[y][x].textContent : String(brut);
        var cell, nombre;
        if (estFormule(brut)) {
          nombre = enNombre(affiche);
          cell = nombre !== null ? { t: 'n', v: nombre } : { t: 's', v: affiche };
          if (!valeursSeulement) { cell.f = versExcel(brut.slice(1)); }
        } else {
          nombre = enNombre(brut);
          cell = nombre !== null ? { t: 'n', v: nombre } : { t: 's', v: String(brut) };
        }
        if (valeursSeulement && cell.t === 'n') {       // CSV « à la française » : décimale = virgule
          cell = { t: 's', v: String(parseFloat(cell.v.toPrecision(12))).replace('.', ',') };
        }
        ws[XLSX.utils.encode_cell({ r: y, c: x })] = cell;
        if (y > maxL) { maxL = y; }
        if (x > maxC) { maxC = x; }
      }
    }
    ws['!ref'] = maxL < 0 ? 'A1' : XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxL, c: maxC } });
    ws['!cols'] = feuille.getWidth().map(function (w) {
      return { wpx: parseInt(w, 10) || LARGEUR_COL };
    });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Feuille1');
    return { wb: wb, ws: ws };
  }

  function nomFichier(ext) {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'tableur-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.' + ext;
  }

  function exporterXlsx() {
    try {
      XLSX.writeFile(construireClasseur(false).wb, nomFichier('xlsx'));
      dire('Fichier .xlsx téléchargé', 3000);
    } catch (e) { dire('Échec du téléchargement : ' + e.message, 5000); }
  }

  function exporterCsv() {
    try {
      var csv = XLSX.utils.sheet_to_csv(construireClasseur(true).ws, { FS: ';' });
      var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nomFichier('csv');
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      dire('Fichier .csv téléchargé', 3000);
    } catch (e) { dire('Échec du téléchargement : ' + e.message, 5000); }
  }

  /* ------------------------------------------------------------------
   * Import
   * ---------------------------------------------------------------- */
  function analyserCsv(texte) {
    texte = texte.replace(/^\ufeff/, '');
    var premiere = texte.split(/\r?\n/)[0] || '';
    var comptes = { ';': 0, ',': 0, '\t': 0 };
    var dansTexte = false;
    for (var k = 0; k < premiere.length; k++) {
      var ch = premiere.charAt(k);
      if (ch === '"') { dansTexte = !dansTexte; }
      else if (!dansTexte && comptes.hasOwnProperty(ch)) { comptes[ch]++; }
    }
    var sep = ';';
    if (comptes[','] > comptes[sep]) { sep = ','; }
    if (comptes['\t'] > comptes[sep]) { sep = '\t'; }

    var lignes = [], ligne = [], champ = '', guillemets = false, i, c;
    for (i = 0; i < texte.length; i++) {
      c = texte.charAt(i);
      if (guillemets) {
        if (c === '"') {
          if (texte.charAt(i + 1) === '"') { champ += '"'; i++; } else { guillemets = false; }
        } else { champ += c; }
      } else if (c === '"') { guillemets = true; }
      else if (c === sep) { ligne.push(champ); champ = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texte.charAt(i + 1) === '\n') { i++; }
        ligne.push(champ); lignes.push(ligne); ligne = []; champ = '';
      } else { champ += c; }
    }
    if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
    return lignes;
  }

  function lireClasseur(tampon) {
    var wb = XLSX.read(tampon, { type: 'array', cellFormula: true, cellDates: false });
    var nom = wb.SheetNames[0], ws = wb.Sheets[nom];
    if (!ws || !ws['!ref']) { return { data: [], nom: nom, nbFeuilles: wb.SheetNames.length }; }
    var plage = XLSX.utils.decode_range(ws['!ref']);
    var fin = { r: Math.min(plage.e.r, MAX_LIGNES_IMPORT - 1), c: Math.min(plage.e.c, MAX_COLS_IMPORT - 1) };
    var data = [], r, c, l;
    for (r = 0; r <= fin.r; r++) {
      l = [];
      for (c = 0; c <= fin.c; c++) {
        var cell = ws[XLSX.utils.encode_cell({ r: r, c: c })], v = '';
        if (cell) {
          if (cell.f) { v = '=' + cell.f; }
          else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) { v = cell.w; }
          else if (cell.v !== undefined && cell.v !== null) { v = cell.v; }
        }
        l.push(v);
      }
      data.push(l);
    }
    return { data: data, nom: nom, nbFeuilles: wb.SheetNames.length,
             tronque: plage.e.r >= MAX_LIGNES_IMPORT || plage.e.c >= MAX_COLS_IMPORT };
  }

  function decoderTexte(tampon) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(tampon); }
    catch (e) { return new TextDecoder('windows-1252').decode(tampon); }
  }

  function importer(fichier) {
    if (!donneesVides(feuille.options.data) &&
        !confirm('Ouvrir « ' + fichier.name + ' » remplacera le tableau actuel. Continuer ?')) { return; }

    var lecteur = new FileReader();
    lecteur.onerror = function () { dire('Lecture du fichier impossible', 5000); };
    lecteur.onload = function () {
      try {
        var info, data;
        if (/\.(csv|txt)$/i.test(fichier.name)) {
          data = analyserCsv(decoderTexte(lecteur.result));
          info = { data: data, nbFeuilles: 1 };
        } else {
          info = lireClasseur(lecteur.result);
        }
        creer(info.data, null, null);
        sauvegarder();
        var msg = '« ' + fichier.name + ' » ouvert';
        if (info.nbFeuilles > 1) { msg += ' (première feuille uniquement)'; }
        if (info.tronque) { msg += ' – tronqué à ' + MAX_LIGNES_IMPORT + ' lignes / ' + MAX_COLS_IMPORT + ' colonnes'; }
        dire(msg, 6000);
      } catch (e) {
        dire('Fichier illisible : ' + e.message, 6000);
      }
    };
    lecteur.readAsArrayBuffer(fichier);
  }

  /* ------------------------------------------------------------------
   * Mise en forme et structure
   * ---------------------------------------------------------------- */
  function selection() {
    var s = feuille && feuille.selectedCell;
    if (!s) { return null; }
    return { x1: Math.min(s[0], s[2]), y1: Math.min(s[1], s[3]), x2: Math.max(s[0], s[2]), y2: Math.max(s[1], s[3]) };
  }

  function style(propriete, valeur, forcer) {
    if (!feuille || !feuille.highlighted.length) { dire('Sélectionnez d\'abord des cellules', 3000); return; }
    feuille.setStyle(feuille.highlighted, propriete, valeur, forcer ? 1 : 0);
  }

  function effacerStyle() {
    if (!feuille || !feuille.highlighted.length) { dire('Sélectionnez d\'abord des cellules', 3000); return; }
    var cartes = {};
    feuille.highlighted.forEach(function (td) {
      var nom = jspreadsheet.getColumnNameFromId([td.getAttribute('data-x'), td.getAttribute('data-y')]);
      cartes[nom] = 'text-align:left';
    });
    feuille.resetStyle(cartes);
    planifierSauvegarde();
  }

  function insererLigne() {
    var s = selection();
    feuille.insertRow(1, s ? s.y2 : feuille.rows.length - 1, false);
  }

  function insererColonne() {
    var s = selection();
    feuille.insertColumn(1, s ? s.x2 : feuille.headers.length - 1, false,
      [{ type: 'text', decimal: ',', width: LARGEUR_COL, align: 'left', source: [], options: [] }]);
  }

  function supprimerLignes() {
    var s = selection();
    if (!s) { dire('Sélectionnez d\'abord une cellule de la ligne à supprimer', 3000); return; }
    feuille.deleteRow(s.y1, s.y2 - s.y1 + 1);
  }

  function supprimerColonnes() {
    var s = selection();
    if (!s) { dire('Sélectionnez d\'abord une cellule de la colonne à supprimer', 3000); return; }
    feuille.deleteColumn(s.x1, s.x2 - s.x1 + 1);
  }

  /* ------------------------------------------------------------------
   * Branchement de l'interface
   * ---------------------------------------------------------------- */
  function $(id) { return document.getElementById(id); }

  $('btnNouveau').addEventListener('click', function () {
    if (donneesVides(feuille.options.data) || confirm('Créer un nouveau tableau ? Le contenu actuel sera effacé (pensez à le télécharger).')) {
      creer(null, null, null);
      sauvegarder();
    }
  });
  $('btnOuvrir').addEventListener('click', function () { $('fichier').click(); });
  $('fichier').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) { importer(f); }
  });
  $('btnXlsx').addEventListener('click', exporterXlsx);
  $('btnCsv').addEventListener('click', exporterCsv);

  $('btnAnnuler').addEventListener('click', function () { feuille.undo(); });
  $('btnRetablir').addEventListener('click', function () { feuille.redo(); });

  $('btnGras').addEventListener('click', function () { style('font-weight', 'bold'); });
  $('btnItalique').addEventListener('click', function () { style('font-style', 'italic'); });
  $('btnGauche').addEventListener('click', function () { style('text-align', 'left', true); });
  $('btnCentre').addEventListener('click', function () { style('text-align', 'center', true); });
  $('btnDroite').addEventListener('click', function () { style('text-align', 'right', true); });
  $('btnEffacerStyle').addEventListener('click', effacerStyle);

  $('couleurTexte').addEventListener('input', function (e) {
    $('echTexte').style.setProperty('--c', e.target.value);
  });
  $('couleurTexte').addEventListener('change', function (e) { style('color', e.target.value, true); });
  $('couleurFond').addEventListener('input', function (e) {
    $('echFond').style.setProperty('--c', e.target.value);
  });
  $('couleurFond').addEventListener('change', function (e) { style('background-color', e.target.value, true); });

  $('btnAjLigne').addEventListener('click', insererLigne);
  $('btnAjColonne').addEventListener('click', insererColonne);
  $('btnSupLigne').addEventListener('click', supprimerLignes);
  $('btnSupColonne').addEventListener('click', supprimerColonnes);

  $('btnAide').addEventListener('click', function () {
    var d = $('aide');
    if (typeof d.showModal === 'function') { d.showModal(); } else { d.setAttribute('open', ''); }
  });

  // Ctrl+S : télécharger au lieu d'ouvrir la boîte « Enregistrer sous » du navigateur
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      exporterXlsx();
    }
  }, true);

  // Cliquer dans la barre d'outils ne doit pas désélectionner les cellules de la feuille
  ['mousedown', 'touchstart'].forEach(function (evt) {
    document.querySelector('.barre').addEventListener(evt, function (e) { e.stopPropagation(); });
  });

  window.addEventListener('resize', ajusterTaille);
  window.addEventListener('beforeunload', sauvegarder);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { sauvegarder(); } });

  /* ------------------------------------------------------------------
   * Démarrage
   * ---------------------------------------------------------------- */
  if (!restaurer()) { creer(null, null, null); }
  statut.textContent = etatSauvegarde();

  // Utile pour les tests / le débogage depuis la console
  window.tableurMermoz = {
    get feuille() { return feuille; },
    exporterXlsx: exporterXlsx,
    exporterCsv: exporterCsv,
    construireClasseur: construireClasseur
  };
})();
