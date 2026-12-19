/* Collaboration en temps réel : Yjs + relais WebSocket (voir serveur/).
 * Le classeur est reflété cellule par cellule dans des tables partagées ; les modifications
 * locales sont poussées (différences uniquement), les modifications distantes appliquées en silence.
 * Le serveur ne fait que relayer : il ne stocke rien.
 */
(function () {
  'use strict';
  var T = window.Tableur, U = T.util;
  var Lib = window.TableurCollab;
  var ORIGINE = { local: true };
  var CLE_PREF = 'mermozlab-tableur-collab', CLE_SESSION = 'mermozlab-tableur-salle';
  var COULEURS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#8c564b', '#6c757d'];

  var C = { actif: false, init: false, applique: false, url: '', salle: '', nom: '', couleur: COULEURS[0],
            provider: null, doc: null, y: null, etat: 'hors', timerPush: null, timerSync: null, marques: [] };

  function $(id) { return document.getElementById(id); }

  // Vrai quand le classeur est partagé dans une salle : le pré-remplissage depuis un module n'y touche pas.
  T.enSalle = function () { return !!C.actif; };

  /* ---------------- préférences ---------------- */
  function lirePrefs() {
    try { return JSON.parse(localStorage.getItem(CLE_PREF) || '{}') || {}; } catch (e) { return {}; }
  }
  function ecrirePrefs(o) { try { localStorage.setItem(CLE_PREF, JSON.stringify(o)); } catch (e) { /* ok */ } }

  function codeAleatoire() {
    var a = new Uint8Array(10);
    window.crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join('');
  }

  function couleurDe(id) { return COULEURS[Math.abs(id) % COULEURS.length]; }

  /* ---------------- clés partagées ---------------- */
  function nettoyer(ymap, idFeuille, vus, presentes) {
    var aSupprimer = [];
    ymap.forEach(function (v, k) {
      var id = k.split('|')[0];
      if (!presentes[id] || (id === idFeuille && !vus[k])) { aSupprimer.push(k); }
    });
    aSupprimer.forEach(function (k) { ymap.delete(k); });
  }

  /* ---------------- local → partagé ---------------- */
  function planifierPush() {
    if (!C.actif) { return; }
    clearTimeout(C.timerPush);
    C.timerPush = setTimeout(pousser, 150);
  }

  function pousser() {
    if (!C.actif || !C.init || C.applique) { return; }
    var Y = C.y, presentes = {};
    C.doc.transact(function () {
      var ordre = JSON.stringify(T.feuilles.map(function (f) { return f.id; }));
      if (Y.meta.get('ordre') !== ordre) { Y.meta.set('ordre', ordre); }

      T.feuilles.forEach(function (f) {
        presentes[f.id] = true;
        if (Y.noms.get(f.id) !== f.nom) { Y.noms.set(f.id, f.nom); }
        var s = T.lireFeuille(f), vus = {}, vusS = {};

        s.data.forEach(function (ligne, y) {
          ligne.forEach(function (v, x) {
            if (v === '' || v == null) { return; }
            var k = f.id + '|' + y + '|' + x, sv = String(v);
            vus[k] = true;
            if (Y.cells.get(k) !== sv) { Y.cells.set(k, sv); }
          });
        });
        Object.keys(s.styles).forEach(function (k) {
          var kk = f.id + '|' + k.replace(',', '|');
          vusS[kk] = true;
          if (Y.styles.get(kk) !== s.styles[k]) { Y.styles.set(kk, s.styles[k]); }
        });
        s.largeurs.forEach(function (w, x) {
          var k = f.id + '|' + x;
          if (w !== T.LARGEUR_COL) { if (Y.widths.get(k) !== w) { Y.widths.set(k, w); } }
          else if (Y.widths.has(k)) { Y.widths.delete(k); }
        });
        nettoyer(Y.cells, f.id, vus, presentes);
        nettoyer(Y.styles, f.id, vusS, presentes);
      });

      // feuilles supprimées localement
      [Y.cells, Y.styles, Y.widths, Y.noms].forEach(function (m) { nettoyer(m, null, {}, presentes); });

      // graphiques
      var gvus = {};
      T.graphiques.forEach(function (g) {
        var j = JSON.stringify(g); gvus[g.id] = true;
        if (Y.charts.get(g.id) !== j) { Y.charts.set(g.id, j); }
      });
      var suppr = [];
      Y.charts.forEach(function (v, k) { if (!gvus[k]) { suppr.push(k); } });
      suppr.forEach(function (k) { Y.charts.delete(k); });
    }, ORIGINE);
  }

  /* ---------------- partagé → local ---------------- */
  function appliquer(fn) {
    C.applique = true;
    try { fn(); } finally { C.applique = false; }
  }

  // identifiants de feuilles acceptés depuis le réseau : courts, sans caractère spécial, en nombre limité
  function ordresValides(ordre) {
    if (!Array.isArray(ordre)) { return []; }
    return ordre.filter(function (id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(id); }).slice(0, T.MAX_FEUILLES);
  }

  function synchroStructure() {
    var Y = C.y, ordre;
    try { ordre = JSON.parse(Y.meta.get('ordre') || '[]'); } catch (e) { ordre = []; }
    ordre = ordresValides(ordre);
    if (!ordre.length) { return; }
    ordre.forEach(function (id) {
      if (!T.feuilleParId(id)) { T.ajouterFeuille(Y.noms.get(id) || 'Feuille', id, { sansActiver: true }); }
    });
    T.feuilles.slice().forEach(function (f) {
      if (ordre.indexOf(f.id) < 0) { T.supprimerFeuille(f.id, false); }
    });
    T.reordonner(ordre);
    ordre.forEach(function (id) {
      var f = T.feuilleParId(id), n = Y.noms.get(id);
      if (f && n && f.nom !== n) { T.renommerFeuille(id, n, true); }
    });
    T.rendreOnglets();
  }

  function synchroGraphiques() {
    var liste = [];
    C.y.charts.forEach(function (j) { try { var g = JSON.parse(j); if (T.feuilleParId(g.feuille)) { liste.push(g); } } catch (e) { /* ignorer */ } });
    T.graphiques = liste;
    T.emit('graphiques');
  }

  function surTransactionDistante(tr) {
    if (!C.init || tr.origin === ORIGINE) { return; }
    var Y = C.y, ch = tr.changed, touches = {};
    var cm = ch.get(Y.meta), cn = ch.get(Y.noms), cc = ch.get(Y.cells), cs = ch.get(Y.styles),
        cw = ch.get(Y.widths), cg = ch.get(Y.charts);
    appliquer(function () {
      if (cm || cn) { synchroStructure(); }
      if (cc) {
        cc.forEach(function (k) {
          var p = k.split('|'), f = T.feuilleParId(p[0]);
          if (f) { T.definirCellule(f, parseInt(p[1], 10), parseInt(p[2], 10), Y.cells.get(k)); touches[f.id] = true; }
        });
      }
      if (cs) {
        cs.forEach(function (k) {
          var p = k.split('|'), f = T.feuilleParId(p[0]);
          if (f) { T.definirStyle(f, parseInt(p[1], 10), parseInt(p[2], 10), Y.styles.get(k) || ''); }
        });
      }
      if (cw) {
        cw.forEach(function (k) {
          var p = k.split('|'), f = T.feuilleParId(p[0]);
          if (f) { T.definirLargeur(f, parseInt(p[1], 10), Y.widths.get(k) || T.LARGEUR_COL); }
        });
      }
      Object.keys(touches).forEach(function (id) { T.recalculer(T.feuilleParId(id)); });
      if (cg) { synchroGraphiques(); }
      if (cc || cs) { T.emit('modif-distante'); T.emit('graphiques'); }
    });
    rendrePresence();
  }

  function adopterDistant() {
    var Y = C.y, ordre = [], defs = {}, snap;
    try { ordre = JSON.parse(Y.meta.get('ordre') || '[]'); } catch (e) { ordre = []; }
    ordre = ordresValides(ordre);
    snap = { feuilles: [], graphiques: [], actif: T.feuilleActive() ? T.feuilleActive().id : null };
    ordre.forEach(function (id) {
      defs[id] = { id: id, nom: String(Y.noms.get(id) || 'Feuille').slice(0, 31), data: [], styles: {}, largeurs: [] };
      snap.feuilles.push(defs[id]);
    });
    Y.cells.forEach(function (v, k) {
      var p = k.split('|'), d = defs[p[0]]; if (!d) { return; }
      var y = parseInt(p[1], 10), x = parseInt(p[2], 10);
      if (y >= T.MAX_LIGNES || x >= T.MAX_COLS) { return; }
      while (d.data.length <= y) { d.data.push([]); }
      d.data[y][x] = v;
    });
    snap.feuilles.forEach(function (d) {
      var maxC = 0;
      d.data.forEach(function (l) { if (l.length > maxC) { maxC = l.length; } });
      d.data = d.data.map(function (l) { var r = []; for (var i = 0; i < maxC; i++) { r.push(l[i] === undefined ? '' : l[i]); } return r; });
    });
    Y.styles.forEach(function (v, k) {
      var p = k.split('|'), d = defs[p[0]]; if (d) { d.styles[p[1] + ',' + p[2]] = v; }
    });
    Y.widths.forEach(function (v, k) {
      var p = k.split('|'), d = defs[p[0]], x = parseInt(p[1], 10); if (!d) { return; }
      while (d.largeurs.length <= x) { d.largeurs.push(T.LARGEUR_COL); }
      d.largeurs[x] = v;
    });
    Y.charts.forEach(function (j) { try { snap.graphiques.push(JSON.parse(j)); } catch (e) { /* ignorer */ } });
    appliquer(function () { T.chargerClasseur(snap, { silencieux: true }); });
    T.sauvegarder();
  }

  function premiereSynchro() {
    if (C.init) { return; }
    if (C.y.meta.get('ordre')) { adopterDistant(); C.init = true; T.dire('Salle rejointe : tableau récupéré', 4000); }
    else { C.init = true; pousser(); T.dire('Salle ouverte avec votre tableau', 4000); }
    majEtat();
    publierCurseur();
  }

  /* ---------------- présence ---------------- */
  function publierCurseur() {
    if (!C.actif) { return; }
    var f = T.feuilleActive();
    C.provider.awareness.setLocalStateField('curseur', f ? { feuille: f.id, sel: f.sel } : null);
  }

  function effacerMarques() {
    C.marques.forEach(function (td) { td.style.boxShadow = ''; td.removeAttribute('data-presence'); });
    C.marques = [];
  }

  function autres() {
    var liste = [];
    if (!C.actif) { return liste; }
    C.provider.awareness.getStates().forEach(function (etat, id) {
      if (id !== C.doc.clientID && etat.user) { liste.push({ id: id, user: etat.user, curseur: etat.curseur }); }
    });
    return liste;
  }

  function rendrePresence() {
    var zone = $('presence'), liste = $('cbPersonnes');
    effacerMarques();
    zone.innerHTML = '';
    if (liste) { liste.innerHTML = ''; }
    if (!C.actif) { return; }
    var a = autres(), f = T.feuilleActive();

    var moi = document.createElement('li');
    moi.innerHTML = '<span class="pastille"></span>';
    moi.firstChild.style.background = C.couleur;
    moi.appendChild(document.createTextNode(C.nom + ' (vous)'));
    if (liste) { liste.appendChild(moi); }

    a.forEach(function (p, i) {
      var chip = document.createElement('span');
      chip.className = 'puce'; chip.textContent = (p.user.nom || '?').slice(0, 2).toUpperCase();
      chip.style.background = p.user.couleur || '#6c757d'; chip.title = p.user.nom || 'Participant';
      if (i < 6) { zone.appendChild(chip); }
      if (liste) {
        var li = document.createElement('li');
        li.innerHTML = '<span class="pastille"></span>';
        li.firstChild.style.background = p.user.couleur || '#6c757d';
        li.appendChild(document.createTextNode(p.user.nom || 'Participant'));
        liste.appendChild(li);
      }
      var cu = p.curseur;
      if (f && cu && cu.feuille === f.id && cu.sel) {
        var td = f.inst.records[cu.sel[1]] && f.inst.records[cu.sel[1]][cu.sel[0]];
        if (td) {
          td.style.boxShadow = 'inset 0 0 0 2px ' + (p.user.couleur || '#6c757d');
          td.setAttribute('data-presence', p.user.nom || '');
          C.marques.push(td);
        }
      }
    });
    if (a.length > 6) {
      var plus = document.createElement('span'); plus.className = 'puce'; plus.textContent = '+' + (a.length - 6);
      zone.appendChild(plus);
    }
  }

  /* ---------------- état ---------------- */
  function libelleEtat() {
    if (!C.actif) { return null; }
    var n = autres().length + 1;
    if (C.etat === 'connected') {
      return 'Salle ' + C.salle + ' · connecté · ' + n + ' personne' + (n > 1 ? 's' : '');
    }
    return 'Salle ' + C.salle + ' · ' + (C.etat === 'connecting' ? 'connexion…' : 'hors ligne (reconnexion automatique)');
  }
  T.etatCollab = libelleEtat;

  function majEtat() {
    T.rafraichirStatut();
    var e = $('cbEtat');
    if (e) { e.textContent = C.etat === 'connected' ? '● connecté' : (C.etat === 'connecting' ? '… connexion' : '○ hors ligne'); e.className = 'etat ' + (C.etat === 'connected' ? 'ok' : 'ko'); }
  }

  /* ---------------- démarrage / arrêt ---------------- */
  function validerUrl(url) {
    if (!/^wss?:\/\/[^\s/]+/i.test(url)) { return 'L\'adresse du serveur doit commencer par wss:// (ou ws:// en réseau local).'; }
    if (location.protocol === 'https:' && /^ws:\/\//i.test(url) && !/^ws:\/\/(localhost|127\.0\.0\.1)/i.test(url)) {
      return 'Cette page est en https : l\'adresse du serveur doit commencer par wss://.';
    }
    return null;
  }

  function demarrer(url, salle, nom) {
    if (!Lib) { throw new Error('Bibliothèque de collaboration absente'); }
    arreter(true);
    C.url = url.replace(/\/+$/, ''); C.salle = salle; C.nom = nom || 'Invité'; C.init = false; C.etat = 'connecting';
    C.doc = new Lib.Y.Doc();
    C.y = { meta: C.doc.getMap('meta'), noms: C.doc.getMap('noms'), cells: C.doc.getMap('cells'),
            styles: C.doc.getMap('styles'), widths: C.doc.getMap('widths'), charts: C.doc.getMap('charts') };
    C.provider = new Lib.WebsocketProvider(C.url, 'mermozlab-' + salle, C.doc, { connect: true });
    C.couleur = couleurDe(C.doc.clientID);
    C.actif = true;
    C.provider.awareness.setLocalStateField('user', { nom: C.nom, couleur: C.couleur });

    C.doc.on('afterTransaction', surTransactionDistante);
    C.provider.on('status', function (e) { C.etat = e.status; majEtat(); rendrePresence(); });
    C.provider.on('sync', function (synced) { if (synced) { premiereSynchro(); } });
    C.provider.awareness.on('change', function () { rendrePresence(); majEtat(); });

    clearTimeout(C.timerSync);
    C.timerSync = setTimeout(function () {
      if (C.actif && !C.init) {
        T.dire('Connexion au serveur impossible pour l\'instant… vérifiez l\'adresse (réessai automatique)', 8000);
        var er = $('cbErreur'); if (er) { er.textContent = 'Le serveur ne répond pas : vérifiez son adresse et qu\'il est démarré.'; er.hidden = false; }
      }
    }, 8000);

    ecrirePrefs({ url: C.url, nom: C.nom });
    try { sessionStorage.setItem(CLE_SESSION, JSON.stringify({ url: C.url, salle: salle, nom: C.nom })); } catch (e) { /* ok */ }
    majEtat();
  }

  function arreter(silence) {
    clearTimeout(C.timerPush); clearTimeout(C.timerSync);
    effacerMarques();
    if (C.provider) { try { C.provider.awareness.setLocalState(null); C.provider.destroy(); } catch (e) { /* ok */ } }
    if (C.doc) { try { C.doc.destroy(); } catch (e) { /* ok */ } }
    C.provider = null; C.doc = null; C.y = null; C.actif = false; C.init = false; C.etat = 'hors';
    try { sessionStorage.removeItem(CLE_SESSION); } catch (e) { /* ok */ }
    $('presence').innerHTML = '';
    if (!silence) { T.rafraichirStatut(); }
  }

  /* ---------------- boîte de dialogue ---------------- */
  function afficherDialogue() {
    var prefs = lirePrefs(), hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    $('collabAvant').hidden = C.actif;
    $('collabApres').hidden = !C.actif;
    $('cbErreur').hidden = true;
    if (C.actif) {
      $('cbCodeActif').textContent = C.salle;
      $('cbLien').value = lienInvitation();
      rendrePresence(); majEtat();
    } else {
      $('cbServeur').value = hash.get('serveur') || prefs.url || T.config.collabUrl || '';
      $('cbNom').value = prefs.nom || '';
      if (hash.get('salle')) { $('cbCode').value = hash.get('salle'); }
    }
    T.ouvrirDialogue($('dlgCollab'));
  }

  function lienInvitation() {
    var base = location.href.split('#')[0], p = new URLSearchParams();
    p.set('salle', C.salle);
    if (C.url !== (T.config.collabUrl || '').replace(/\/+$/, '')) { p.set('serveur', C.url); }
    return base + '#' + p.toString();
  }

  function lancer(creer) {
    var er = $('cbErreur'), url = $('cbServeur').value.trim(), nom = $('cbNom').value.trim().replace(/\s+/g, ' ').slice(0, 24),
        code = creer ? codeAleatoire() : $('cbCode').value.trim();
    er.hidden = true;
    var msg = validerUrl(url);
    if (!msg && !nom) { msg = 'Indiquez votre prénom.'; }
    if (!msg && !/^[A-Za-z0-9_-]{4,40}$/.test(code)) { msg = 'Le code de salle contient 4 à 40 lettres, chiffres, « - » ou « _ ».'; }
    if (!msg && !creer && !T.classeurVide() &&
        !window.confirm('Rejoindre la salle remplacera votre tableau actuel par celui de la salle (si elle en contient un). Continuer ?')) { return; }
    if (msg) { er.textContent = msg; er.hidden = false; return; }
    try { demarrer(url, code, nom); } catch (e) { er.textContent = 'Impossible de démarrer : ' + e.message; er.hidden = false; return; }
    $('cbCode').value = code;
    afficherDialogue();
  }

  $('btnCollab').addEventListener('click', afficherDialogue);
  $('cbCreer').addEventListener('click', function () { lancer(true); });
  $('cbRejoindre').addEventListener('click', function () { lancer(false); });
  $('cbFermer1').addEventListener('click', function () { $('dlgCollab').close(); });
  $('cbFermer2').addEventListener('click', function () { $('dlgCollab').close(); });
  $('cbQuitter').addEventListener('click', function () { arreter(false); afficherDialogue(); });
  $('cbCopier').addEventListener('click', function () {
    var champ = $('cbLien'); champ.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(champ.value).catch(function () {}); ok = true; }
    T.dire(ok ? 'Lien copié' : 'Sélectionnez le lien et copiez-le (Ctrl+C)', 3000);
  });
  $('formCollab').addEventListener('submit', function (e) { e.preventDefault(); });

  /* ---------------- branchements ---------------- */
  T.on('modif', planifierPush);
  T.on('graphiques', planifierPush);
  T.on('selection', publierCurseur);
  T.on('actif', function () { publierCurseur(); rendrePresence(); });
  window.addEventListener('beforeunload', function () { if (C.provider) { try { C.provider.awareness.setLocalState(null); } catch (e) { /* ok */ } } });

  T.collab = { demarrer: demarrer, arreter: arreter, etat: function () { return { actif: C.actif, init: C.init, etat: C.etat, salle: C.salle }; } };

  T.on('pret', function () {
    // Reprise de la session après un rechargement, ou invitation par lien
    var session = null;
    try { session = JSON.parse(sessionStorage.getItem(CLE_SESSION) || 'null'); } catch (e) { session = null; }
    if (session && session.url && session.salle) { demarrer(session.url, session.salle, session.nom); return; }
    if (new URLSearchParams(location.hash.replace(/^#/, '')).get('salle')) { afficherDialogue(); }
  });
})();
