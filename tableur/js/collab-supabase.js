/* Relais Supabase Realtime pour le tableur Mermoz Lab.
 * Script classique (pas de « import ») : à charger après lib/collab.bundle.js, lib/supabase.js et
 * js/tableur.js, et AVANT js/collab.js. Actif seulement si collabProvider vaut 'supabase'.
 * Il remplace le fournisseur WebSocket par un fournisseur de même interface.
 */
(function () {
  'use strict';
  var cfg = window.TABLEUR_CONFIG || {};
  if (cfg.collabProvider !== 'supabase') { return; }
  var Lib = window.TableurCollab, T = window.Tableur;
  if (!Lib || !window.supabase || !cfg.supabaseUrl || !cfg.supabaseKey) {
    console.error('Collaboration Supabase : bibliothèque ou réglage manquant (js/config.js).');
    return;
  }

  var client = null;
  var MORCEAU = 100000; // taille maximale d'un message (caractères)

  function versB64(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i += 0x8000) { s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); }
    return window.btoa(s);
  }
  function depuisB64(b) {
    var s = window.atob(b), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) { u[i] = s.charCodeAt(i); }
    return u;
  }

  function Fournisseur(url, salle, doc) {
    var self = this, Y = Lib.Y, moi = String(doc.clientID);
    var ecouteurs = {}, etats = new Map(), local = {}, recus = {};
    var pret = false, joint = false, detruit = false, minuteur = null, compteur = 0;
    if (!client) { client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey); }
    var canal = client.channel(salle, { config: { broadcast: { self: false }, presence: { key: moi } } });

    function emettre(nom, arg) { (ecouteurs[nom] || []).forEach(function (f) { f(arg); }); }
    this.on = function (nom, f) { (ecouteurs[nom] = ecouteurs[nom] || []).push(f); };

    function envoyer(evenement, charge) {
      if (joint) { canal.send({ type: 'broadcast', event: evenement, payload: charge }); }
    }

    // Économie de trafic : la position du curseur / de la sélection n'est diffusée qu'au plus
    // 1 fois par seconde (le dernier état est toujours envoyé), au lieu d'à chaque clic ou flèche.
    var etatTimer = null, etatDernier = 0;
    function envoyerEtat() {
      if (!joint) { return; }
      var attente = 3000 - (Date.now() - etatDernier);
      if (attente <= 0) {
        etatDernier = Date.now();
        envoyer('etat', { de: moi, etat: local });
      } else if (!etatTimer) {
        etatTimer = setTimeout(function () { etatTimer = null; envoyerEtat(); }, attente);
      }
    }

    // Économie de trafic : les modifications du classeur sont regroupées sur 250 ms
    // puis fusionnées en un seul message (Yjs mergeUpdates) au lieu d'un message par frappe.
    var majFile = [], majTimer = null;
    function viderMaj() {
      majTimer = null;
      if (!joint || !majFile.length) { return; } // hors ligne : on garde les modifications en attente
      var lot = majFile; majFile = [];
      envoyerMaj(lot.length > 1 && typeof Y.mergeUpdates === 'function' ? Y.mergeUpdates(lot) : lot[0]);
      if (lot.length > 1 && typeof Y.mergeUpdates !== 'function') { for (var k = 1; k < lot.length; k++) { envoyerMaj(lot[k]); } }
    }
    function envoyerMaj(u8, pour) {
      var b = versB64(u8), n = Math.ceil(b.length / MORCEAU) || 1, id = moi + '-' + (++compteur);
      for (var i = 0; i < n; i++) {
        envoyer('maj', { id: id, i: i, n: n, d: b.slice(i * MORCEAU, (i + 1) * MORCEAU), pour: pour || null });
      }
    }

    /* présence : qui est là, et sa cellule sélectionnée */
    var awareness = {
      on: function (nom, f) { self.on('aw-' + nom, f); },
      getStates: function () { var m = new Map(etats); m.set(doc.clientID, local); return m; },
      setLocalStateField: function (champ, valeur) { local[champ] = valeur; envoyerEtat(); },
      setLocalState: function (v) { local = v || {}; if (v) { envoyerEtat(); } else { envoyer('etat', { de: moi, etat: null }); } }
    };
    this.awareness = awareness;

    function declarerPret() {
      if (pret || detruit) { return; }
      pret = true;
      clearTimeout(minuteur);
      canal.track({ pret: true });
      emettre('sync', true);
    }

    function demander() { envoyer('demande', { de: moi, sv: versB64(Y.encodeStateVector(doc)) }); }

    // Tant qu'on n'est pas à jour : demander la salle ; si personne ne l'a encore, le plus petit identifiant l'ouvre.
    function essayer() {
      var p = canal.presenceState(), autres = Object.keys(p).filter(function (k) { return k !== moi; });
      var unPret = autres.some(function (k) { return p[k].some(function (m) { return m.pret; }); });
      if (unPret) { demander(); return; }
      if (autres.every(function (k) { return Number(moi) < Number(k); })) { declarerPret(); }
    }

    function surMaj(u, origine) {
      if (origine === self || !pret) { return; }
      majFile.push(u);
      if (!majTimer) { majTimer = setTimeout(viderMaj, 250); }
    }
    doc.on('update', surMaj);

    canal.on('broadcast', { event: 'maj' }, function (m) {
      var c = m.payload;
      if (c.pour && c.pour !== moi) { return; }
      var r = recus[c.id] || (recus[c.id] = { parts: [], nb: 0 });
      r.parts[c.i] = c.d; r.nb++;
      if (r.nb < c.n) { return; }
      delete recus[c.id];
      Y.applyUpdate(doc, depuisB64(r.parts.join('')), self);
      if (c.pour) { declarerPret(); }
    });
    var dejaServi = {}, essaisVus = {};
    canal.on('broadcast', { event: 'demande' }, function (m) {
      if (!pret) { return; }
      var qui = m.payload.de, t = Date.now();
      // Économie de trafic : un seul poste répond (le plus petit identifiant prêt).
      // Si la demande est répétée trois fois sans succès, les autres répondent aussi.
      essaisVus[qui] = (essaisVus[qui] || 0) + 1;
      var p = canal.presenceState();
      var plusPetit = Object.keys(p).every(function (k) {
        return k === qui || Number(moi) <= Number(k) || !p[k].some(function (x) { return x.pret; });
      });
      if (!plusPetit && essaisVus[qui] < 3) { return; }
      if (dejaServi[qui] && t - dejaServi[qui] < 3000) { return; }
      dejaServi[qui] = t;
      envoyerMaj(Y.encodeStateAsUpdate(doc, depuisB64(m.payload.sv)), qui);
      envoyerEtat();
    });
    canal.on('broadcast', { event: 'etat' }, function (m) {
      var id = Number(m.payload.de);
      if (m.payload.etat) { etats.set(id, m.payload.etat); } else { etats.delete(id); }
      emettre('aw-change');
    });
    canal.on('presence', { event: 'join' }, function () { envoyerEtat(); });
    canal.on('presence', { event: 'leave' }, function (e) { etats.delete(Number(e.key)); emettre('aw-change'); });

    canal.subscribe(function (statut) {
      if (detruit) { return; }
      joint = statut === 'SUBSCRIBED';
      if (!joint) { emettre('status', { status: 'disconnected' }); return; }
      emettre('status', { status: 'connected' });
      canal.track({ pret: pret });
      envoyerEtat();
      if (pret) { // reconnexion : échanger ce qui a manqué
        demander(); viderMaj(); // seulement ce qui a été saisi pendant la coupure
      } else {
        clearTimeout(minuteur);
        var essais = 0;
        (function boucle() {
          if (detruit || pret) { return; }
          essayer();
          essais++;
          minuteur = setTimeout(boucle, Math.min(8000, 1500 * Math.pow(2, Math.min(essais, 3))));
        })();
      }
    });

    this.destroy = function () {
      detruit = true; joint = false;
      clearTimeout(minuteur); clearTimeout(etatTimer); clearTimeout(majTimer);
      doc.off('update', surMaj);
      client.removeChannel(canal);
    };
  }

  Lib.WebsocketProvider = Fournisseur;

  // collab.js exige une adresse wss:// : on la fournit et on masque le champ.
  var adresse = cfg.supabaseUrl.replace(/^https:/i, 'wss:').replace(/\/+$/, '');
  cfg.collabUrl = adresse;
  if (T && T.config) { T.config.collabUrl = adresse; }
  var champ = document.getElementById('cbServeurLabel'), aide = document.getElementById('cbAideRelais');
  if (champ) { champ.hidden = true; champ.style.display = 'none'; }
  if (aide) { aide.textContent = 'Plusieurs personnes modifient le même classeur en direct, via Supabase. Le classeur n\'est pas conservé sur le serveur.'; }
})();
