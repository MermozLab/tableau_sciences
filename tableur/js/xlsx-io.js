/* Import / export : .xlsx (ExcelJS : feuilles multiples, styles, graphiques en images),
 * .xls / .ods (SheetJS, valeurs et formules), .csv.
 */
(function () {
  'use strict';
  var T = window.Tableur, U = T.util;
  var THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
  var IMG_L = 640, IMG_H = 360;

  /* ---------------- utilitaires ---------------- */
  function nomFichier(ext) {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'tableur-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.' + ext;
  }

  function telecharger(blob, nom) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function argb(hexa) { return 'FF' + hexa.slice(1).toUpperCase(); }

  function afficheCellule(f, y, x) {
    var td = f.inst.records[y] && f.inst.records[y][x];
    return td ? td.textContent : String(f.inst.options.data[y][x]);
  }

  function nomFeuilleExcel(nom, deja) {
    nom = String(nom).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Feuille';
    var base = nom, n = 2;
    while (deja.indexOf(nom.toLowerCase()) >= 0) {
      var s = ' (' + n++ + ')'; nom = base.slice(0, 31 - s.length) + s;
    }
    deja.push(nom.toLowerCase());
    return nom;
  }

  /* ---------------- export .xlsx ---------------- */
  function styleVersExcel(cell, canon) {
    if (!canon) { return; }
    var font = {}, aFont = false, al = {}, vertical = false;
    canon.split(';').forEach(function (p) {
      var i = p.indexOf(':'), k = p.slice(0, i), v = p.slice(i + 1);
      if (k === 'font-weight') { font.bold = true; aFont = true; }
      else if (k === 'font-style') { font.italic = true; aFont = true; }
      else if (k === 'color') { font.color = { argb: argb(v) }; aFont = true; }
      else if (k === 'background-color') { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(v) }, bgColor: { indexed: 64 } }; }
      else if (k === 'text-align') { al.horizontal = v; }
      else if (k === 'font-family') { font.name = v.split(',')[0].replace(/["']/g, ''); aFont = true; }
      else if (k === 'font-size') { font.size = parseInt(v, 10); aFont = true; }
      else if (k === 'text-decoration-line') { if (/underline/.test(v)) { font.underline = true; } if (/line-through/.test(v)) { font.strike = true; } aFont = true; }
      else if (k === 'position') { font.vertAlign = v === 'sub' ? 'subscript' : 'superscript'; aFont = true; }
      else if (k === 'vertical-align') { al.vertical = v; }
      else if (k === 'white-space') { al.wrapText = true; }
      else if (k === 'writing-mode') { al.textRotation = v === 'sideways-lr' ? 90 : -90; }
      else if (k === 'text-orientation') { vertical = true; }
      else if (k === 'direction') { al.readingOrder = v; }
      else if (k === 'bordure') {
        var bord = {}, noms = { t: 'top', b: 'bottom', l: 'left', r: 'right' };
        v.split('').forEach(function (c) { if (noms[c]) { bord[noms[c]] = { style: 'thin' }; } });
        cell.border = bord;
      }
      else if (k === 'format') { var nf = T.formatExcel && T.formatExcel(v); if (nf) { cell.numFmt = nf; } }
    });
    if (vertical) { al.textRotation = 'vertical'; }
    if (Object.keys(al).length) { cell.alignment = al; }
    if (aFont) { cell.font = font; }
  }

  T.exporterXlsx = function () {
    T.dire('Préparation du fichier .xlsx…');
    return new Promise(function (resolve) { setTimeout(resolve, 20); }).then(function () {
      var wb = new ExcelJS.Workbook(), noms = [], nbImages = 0, attentes = [];
      wb.creator = 'Mermoz Lab'; wb.created = new Date();

      T.feuilles.forEach(function (f) {
        var snap = T.lireFeuille(f), ws = wb.addWorksheet(nomFeuilleExcel(snap.nom, noms)), maxC = 0;
        snap.data.forEach(function (ligne, y) {
          ligne.forEach(function (brut, x) {
            if (x > maxC) { maxC = x; }
            if (brut === '' || brut == null) { return; }
            var cell = ws.getCell(y + 1, x + 1), affiche = afficheCellule(f, y, x), n;
            if (U.estFormule(brut)) {
              n = U.enNombre(affiche);
              cell.value = { formula: U.versExcel(String(brut).slice(1)), result: n !== null ? n : affiche };
            } else {
              n = U.enNombre(brut);
              cell.value = n !== null ? n : String(brut);
            }
          });
        });
        Object.keys(snap.styles).forEach(function (k) {
          var p = k.split(',');
          styleVersExcel(ws.getCell(parseInt(p[0], 10) + 1, parseInt(p[1], 10) + 1), snap.styles[k]);
          if (parseInt(p[1], 10) > maxC) { maxC = parseInt(p[1], 10); }
        });
        // couleurs de la mise en forme conditionnelle (figées) puis cellules fusionnées (onglet Accueil)
        var MFC = { rouge: ['FFFFC7CE', 'FF9C0006'], jaune: ['FFFFEB9C', 'FF9C5700'], vert: ['FFC6EFCE', 'FF006100'] };
        Object.keys(snap.styles).forEach(function (k) {
          var p = k.split(','), y = +p[0], x = +p[1], td = f.inst.records[y] && f.inst.records[y][x];
          Object.keys(MFC).forEach(function (coul) {
            if (!td || !td.classList.contains('acc-mfc-' + coul)) { return; }
            var cell = ws.getCell(y + 1, x + 1);
            cell.style = Object.assign({}, cell.style, {
              fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: MFC[coul][0] } },
              font: Object.assign({}, cell.font, { color: { argb: MFC[coul][1] } })
            });
          });
          var m = /(?:^|;)fusion:(\d+)x(\d+)/.exec(snap.styles[k]);
          if (m) { try { ws.mergeCells(y + 1, x + 1, y + +m[2], x + +m[1]); } catch (e) { /* plage déjà fusionnée */ } }
        });
        for (var c = 0; c <= maxC; c++) {
          ws.getColumn(c + 1).width = Math.max(2, ((snap.largeurs[c] || T.LARGEUR_COL) - 5) / 7);
        }
        if (T.graphiqueEnImage) {
          T.graphiques.filter(function (g) { return g.feuille === f.id; }).forEach(function (g, i) {
            var url = T.graphiqueEnImage(g, IMG_L, IMG_H);
            if (!url) { return; }
            var id = wb.addImage({ base64: url.replace(/^data:image\/png;base64,/, ''), extension: 'png' });
            ws.addImage(id, { tl: { col: maxC + 2, row: i * 20 }, ext: { width: IMG_L, height: IMG_H } });
            nbImages++;
          });
        }
        // onglet Insertion : images, formes, SmartArt, liens, commentaires, en-têtes et pieds de page (js/insertion.js)
        if (T.exporterInsertion) {
          try {
            var ins = T.exporterInsertion(wb, ws, f, snap, maxC);
            if (ins) { nbImages += ins.images || 0; (ins.promesses || []).forEach(function (pr) { attentes.push(pr); }); }
          } catch (e) { if (window.console) { console.error(e); } }
        }
      });

      return Promise.all(attentes).then(function () { nbImages = nbImages + 0; return wb.xlsx.writeBuffer(); }).then(function (buf) {
        telecharger(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nomFichier('xlsx'));
        T.dire('Fichier .xlsx téléchargé' + (T.feuilles.length > 1 ? ' (' + T.feuilles.length + ' feuilles)' : '') +
               (nbImages ? ' – ' + nbImages + ' image(s) / graphique(s)' : ''), 5000);
      });
    }).catch(function (e) { T.dire('Échec du téléchargement : ' + e.message, 6000); });
  };

  /* ---------------- export .csv (feuille active) ---------------- */
  T.exporterCsv = function () {
    try {
      var f = T.feuilleActive(), snap = T.lireFeuille(f), lignes = [];
      snap.data.forEach(function (ligne, y) {
        lignes.push(ligne.map(function (brut, x) {
          if (brut === '' || brut == null) { return ''; }
          var affiche = U.estFormule(brut) ? afficheCellule(f, y, x) : String(brut), n = U.enNombre(affiche);
          if (n !== null) { affiche = String(parseFloat(n.toPrecision(12))).replace('.', ','); }
          return /[;"\n\r]/.test(affiche) ? '"' + affiche.replace(/"/g, '""') + '"' : affiche;
        }).join(';'));
      });
      telecharger(new Blob(['\ufeff' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' }), nomFichier('csv'));
      T.dire('Feuille « ' + f.nom + ' » téléchargée en .csv', 4000);
    } catch (e) { T.dire('Échec du téléchargement : ' + e.message, 6000); }
  };

  /* ---------------- import .xlsx (ExcelJS) ---------------- */
  function couleurExcel(c) {
    if (!c) { return ''; }
    if (c.argb) { return '#' + c.argb.slice(-6).toLowerCase(); }   // le canal alpha est ignoré par Excel
    if (typeof c.theme === 'number' && THEME[c.theme]) {
      var rgb = [0, 2, 4].map(function (i) { return parseInt(THEME[c.theme].substr(i, 2), 16); });
      var t = c.tint || 0;
      rgb = rgb.map(function (v) { return Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t)); });
      return '#' + rgb.map(function (v) { var h = Math.max(0, Math.min(255, v)).toString(16); return h.length < 2 ? '0' + h : h; }).join('');
    }
    return '';
  }

  function styleDepuisExcel(cell) {
    var p = [], f = cell.font, fill = cell.fill, al = cell.alignment, c;
    if (f) {
      if (f.bold) { p.push('font-weight:bold'); }
      if (f.italic) { p.push('font-style:italic'); }
      c = couleurExcel(f.color);
      if (c && c !== '#000000') { p.push('color:' + c); }
    }
    if (fill && fill.type === 'pattern' && fill.pattern === 'solid') {
      c = couleurExcel(fill.fgColor);
      if (c && c !== '#ffffff') { p.push('background-color:' + c); }
    }
    if (al && /^(center|right|justify)$/.test(al.horizontal || '')) { p.push('text-align:' + al.horizontal); }
    if (f) {
      if (f.name && !/^(Calibri|Aptos)/.test(f.name) && /^[\w -]+$/.test(f.name)) { p.push('font-family:"' + f.name + '"'); }
      if (f.size && f.size !== 11) { p.push('font-size:' + Math.round(f.size) + 'pt'); }
      var deco = [f.underline ? 'underline' : '', f.strike ? 'line-through' : ''].join(' ').trim();
      if (deco) { p.push('text-decoration-line:' + deco); }
      if (f.vertAlign) { p.push('position:' + (f.vertAlign === 'subscript' ? 'sub' : 'sup')); }
    }
    if (al) {
      if (/^(top|middle|bottom)$/.test(al.vertical || '')) { p.push('vertical-align:' + al.vertical); }
      if (al.wrapText) { p.push('white-space:pre-wrap'); }
      if (al.textRotation === 90) { p.push('writing-mode:sideways-lr'); }
      if (al.textRotation === -90) { p.push('writing-mode:vertical-rl'); }
    }
    var bd = cell.border;
    if (bd) {
      var cotes = (bd.top ? 't' : '') + (bd.bottom ? 'b' : '') + (bd.left ? 'l' : '') + (bd.right ? 'r' : '');
      if (cotes) { p.push('bordure:' + cotes); }
    }
    var fm = T.formatDepuisExcel && T.formatDepuisExcel(cell.numFmt);
    if (fm) { p.push('format:' + fm); }
    return p.join(';');
  }

  function texteRiche(t) {
    if (t && t.richText) { return t.richText.map(function (r) { return r.text; }).join(''); }
    return t == null ? '' : String(t);
  }

  function resultat(r) {
    if (r === null || r === undefined) { return ''; }
    if (r instanceof Date) { return r.toLocaleDateString('fr-FR', { timeZone: 'UTC' }); }
    if (typeof r === 'object') { return r.error ? r.error : texteRiche(r); }
    return r;
  }

  function valeurExcel(cell) {
    var v = cell.value;
    if (v === null || v === undefined) { return ''; }
    if (v instanceof Date) { return v.toLocaleDateString('fr-FR', { timeZone: 'UTC' }); }
    if (typeof v === 'object') {
      if (v.formula !== undefined || v.sharedFormula !== undefined) {
        var form = cell.formula;
        if (form && String(form).indexOf('!') < 0) { return '=' + form; }   // formules inter-feuilles : valeur seule
        return resultat(v.result);
      }
      if (v.richText) { return texteRiche(v); }
      if (v.hyperlink !== undefined) { return v.text !== undefined ? texteRiche(v.text) : v.hyperlink; }
      if (v.error) { return v.error; }
      return '';
    }
    if (typeof v === 'boolean') { return v ? 'VRAI' : 'FAUX'; }
    return v;
  }

  // ExcelJS échoue sur certains dessins (graphiques natifs) : on les retire du zip et on réessaie.
  function retirerDessins(tampon) {
    return JSZip.loadAsync(tampon).then(function (zip) {
      var travaux = [];
      zip.forEach(function (chemin, entree) {
        if (/^xl\/worksheets\/[^\/]+\.xml$/.test(chemin)) {
          travaux.push(entree.async('string').then(function (x) { zip.file(chemin, x.replace(/<drawing\b[^>]*\/>/g, '')); }));
        } else if (/^xl\/worksheets\/_rels\/[^\/]+\.rels$/.test(chemin)) {
          travaux.push(entree.async('string').then(function (x) {
            zip.file(chemin, x.replace(/<Relationship\b[^>]*Type="[^"]*\/drawing"[^>]*\/>/g, ''));
          }));
        }
      });
      // les fichiers de dessins et de graphiques eux-mêmes, et leur déclaration
      Object.keys(zip.files).forEach(function (chemin) {
        if (/^xl\/(drawings|charts)\//.test(chemin)) { zip.remove(chemin); }
      });
      var ct = zip.file('[Content_Types].xml');
      if (ct) {
        travaux.push(ct.async('string').then(function (x) {
          zip.file('[Content_Types].xml', x.replace(/<Override\b[^>]*PartName="\/xl\/(drawings|charts)\/[^"]*"[^>]*\/>/g, ''));
        }));
      }
      return Promise.all(travaux).then(function () { return zip.generateAsync({ type: 'arraybuffer' }); });
    });
  }

  function chargerClasseurExcel(tampon, notes) {
    return new ExcelJS.Workbook().xlsx.load(tampon).then(function (wb) { return wb; }, function () {
      notes.dessinsRetires = true;
      return retirerDessins(tampon).then(function (t2) { return new ExcelJS.Workbook().xlsx.load(t2); });
    });
  }

  function importerXlsx(tampon) {
    var notes = { fusions: 0, tronque: false, graphiques: 0 }, ins = { commentaires: {}, liens: {} };
    // Détection des graphiques natifs (non repris) : les noms de fichiers du zip sont en clair
    try {
      var fin = new Uint8Array(tampon, Math.max(0, tampon.byteLength - 262144));
      var txt = new TextDecoder('latin1').decode(fin), vus = {}, m, re = /xl\/charts\/chart\d+\.xml/g;
      while ((m = re.exec(txt))) { vus[m[0]] = 1; }
      notes.graphiques = Object.keys(vus).length;
    } catch (e) { /* détection facultative */ }

    return chargerClasseurExcel(tampon, notes).then(function (wb) {
      var feuilles = [];
      wb.worksheets.forEach(function (ws) {
        var data = [], styles = {}, largeurs = [], maxL = -1, maxC = -1;
        var fusions = (ws.model && ws.model.merges) || [];
        ws.eachRow({ includeEmpty: false }, function (row, rn) {
          if (rn > T.MAX_LIGNES) { notes.tronque = true; return; }
          row.eachCell({ includeEmpty: true }, function (cell, cn) {
            if (cn > T.MAX_COLS) { notes.tronque = true; return; }
            if (cell.isMerged && cell.master && cell.master.address !== cell.address) { return; }   // cellule fusionnée : on garde la principale
            var v = valeurExcel(cell), s = styleDepuisExcel(cell), y = rn - 1, x = cn - 1;
            if (v === '' && !s) { return; }
            while (data.length <= y) { data.push([]); }
            data[y][x] = v;
            if (s) { styles[y + ',' + x] = s; }
            if (y > maxL) { maxL = y; }
            if (x > maxC) { maxC = x; }
          });
        });
        fusions.forEach(function (plage) {
          var m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(plage);
          var col = function (l) { return l.split('').reduce(function (n, c) { return n * 26 + c.charCodeAt(0) - 64; }, 0) - 1; };
          if (!m) { return; }
          var x1 = col(m[1]), y1 = m[2] - 1, x2 = col(m[3]), y2 = m[4] - 1;
          if (x2 >= T.MAX_COLS || y2 >= T.MAX_LIGNES) { notes.fusions++; return; }
          var cle = y1 + ',' + x1, jeton = 'fusion:' + (x2 - x1 + 1) + 'x' + (y2 - y1 + 1);
          styles[cle] = styles[cle] ? styles[cle] + ';' + jeton : jeton;
        });
        while (data.length <= maxL) { data.push([]); }
        data = data.map(function (l) { var r = []; for (var i = 0; i <= maxC; i++) { r.push(l[i] === undefined ? '' : l[i]); } return r; });
        for (var c = 1; c <= Math.min(ws.columnCount || 0, T.MAX_COLS); c++) {
          var col = ws.getColumn(c);
          largeurs.push(col && col.width ? Math.round(col.width * 7 + 5) : T.LARGEUR_COL);
        }
        var fid = U.nouvelId();
        feuilles.push({ id: fid, nom: ws.name, data: data, styles: styles, largeurs: largeurs });
        if (T.importerInsertionFeuille) { try { T.importerInsertionFeuille(ws, fid, ins); } catch (e) { /* facultatif */ } }
      });
      return { feuilles: feuilles, notes: notes, insertion: ins };
    });
  }

  /* ---------------- import .xls / .ods (SheetJS) ---------------- */
  function importerSheetJS(tampon) {
    var wb = XLSX.read(tampon, { type: 'array', cellFormula: true, cellDates: false });
    var notes = { fusions: 0, tronque: false, graphiques: 0 }, feuilles = [];
    wb.SheetNames.forEach(function (nom) {
      var ws = wb.Sheets[nom], data = [];
      if (ws && ws['!ref']) {
        var plage = XLSX.utils.decode_range(ws['!ref']);
        var fin = { r: Math.min(plage.e.r, T.MAX_LIGNES - 1), c: Math.min(plage.e.c, T.MAX_COLS - 1) };
        if (plage.e.r >= T.MAX_LIGNES || plage.e.c >= T.MAX_COLS) { notes.tronque = true; }
        for (var r = 0; r <= fin.r; r++) {
          var l = [];
          for (var c = 0; c <= fin.c; c++) {
            var cell = ws[XLSX.utils.encode_cell({ r: r, c: c })], v = '';
            if (cell) {
              if (cell.f && cell.f.indexOf('!') < 0) { v = '=' + cell.f; }
              else if (cell.t === 'n' && cell.z && XLSX.SSF.is_date(cell.z)) { v = cell.w; }
              else if (cell.v !== undefined && cell.v !== null) { v = cell.v; }
            }
            l.push(v);
          }
          data.push(l);
        }
      }
      feuilles.push({ nom: nom, data: data, styles: {}, largeurs: [] });
    });
    return { feuilles: feuilles, notes: notes };
  }

  /* ---------------- import .csv ---------------- */
  function decoderTexte(tampon) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(tampon); }
    catch (e) { return new TextDecoder('windows-1252').decode(tampon); }
  }

  function analyserCsv(texte) {
    texte = texte.replace(/^\ufeff/, '');
    var premiere = texte.split(/\r?\n/)[0] || '', comptes = { ';': 0, ',': 0, '\t': 0 }, dansTexte = false, k, ch;
    for (k = 0; k < premiere.length; k++) {
      ch = premiere.charAt(k);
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
        if (c === '"') { if (texte.charAt(i + 1) === '"') { champ += '"'; i++; } else { guillemets = false; } }
        else { champ += c; }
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

  /* ---------------- point d'entrée ---------------- */
  T.importer = function (fichier) {
    if (!T.classeurVide() &&
        !window.confirm('Ouvrir « ' + fichier.name + ' » remplacera le classeur actuel. Continuer ?')) { return; }
    var lecteur = new FileReader();
    lecteur.onerror = function () { T.dire('Lecture du fichier impossible', 5000); };
    lecteur.onload = function () {
      var tampon = lecteur.result, p;
      T.dire('Ouverture de « ' + fichier.name + ' »…');
      if (/\.(csv|txt)$/i.test(fichier.name)) {
        var data = analyserCsv(decoderTexte(tampon));
        p = Promise.resolve({ feuilles: [{ nom: 'Feuille1', data: data, styles: {}, largeurs: [] }], notes: {} });
      } else if (/\.xlsx$/i.test(fichier.name)) {
        p = importerXlsx(tampon);
      } else {
        p = Promise.resolve().then(function () { return importerSheetJS(tampon); });
      }
      p.then(function (res) {
        var dejaPris = [];
        res.feuilles.forEach(function (f) { f.nom = nomFeuilleExcel(f.nom, dejaPris); });   // noms uniques parmi les feuilles importées
        T.chargerClasseur({ feuilles: res.feuilles, graphiques: [], insertion: res.insertion });
        T.sauvegarder();
        var n = res.notes || {}, msg = '« ' + fichier.name + ' » ouvert';
        if (res.feuilles.length > 1) { msg += ' (' + res.feuilles.length + ' feuilles)'; }
        var avert = [];
        if (n.fusions) { avert.push(n.fusions + ' fusion(s) de cellules non reprise(s)'); }
        if (n.graphiques) { avert.push(n.graphiques + ' graphique(s) du fichier non repris'); }
        else if (n.dessinsRetires) { avert.push('dessins du fichier non repris'); }
        if (n.tronque) { avert.push('tronqué à ' + T.MAX_LIGNES + ' lignes × ' + T.MAX_COLS + ' colonnes'); }
        if (avert.length) { msg += ' – ' + avert.join(' ; '); }
        T.dire(msg, 9000);
      }).catch(function (e) { T.dire('Fichier illisible : ' + e.message, 7000); });
    };
    lecteur.readAsArrayBuffer(fichier);
  };
})();
