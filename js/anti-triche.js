/* =====================================================================
   anti-triche.js — Mermoz Lab (SciLab, MathiLab, PlayLab…)
   ---------------------------------------------------------------------
   Un seul fichier, à la racine (/js/), chargé par toutes les pages élève
   (accueil, SciLab, MathiLab, Tableur, PyLab, NumWorks…) : l'objectif est
   d'éviter que les élèves quittent le site pour chercher les réponses
   (moteur de recherche, IA). Détecte le départ de la page (changement d'onglet,
   fenêtre réduite, autre application) et applique 3 niveaux d'alerte :

     1/3  « Ne quittez pas votre page… »                    (avertissement)
     2/3  « Ne persistez pas, appelez l'enseignant… »       (avertissement)
     3/3  Déconnexion : les saisies de TOUS les outils sont effacées, dans tous
          les onglets, et l'enseignant est prévenu (table anti_triche_alertes).

   Une seule page surveille : la plus haute (l'accueil quand l'outil est dans un
   cadre). Les cadres lui transmettent seulement les pauses techniques.
   L'accueil seul ne déclenche rien tant qu'aucun outil n'a été ouvert.

   Réglages : window.ANTI_TRICHE_CONFIG = { ... } avant le chargement.
   API      : AntiTriche.pause(ms) · AntiTriche.reprendre() · AntiTriche.etat()
   Mode enseignant : ajouter ?prof=1 à l'adresse (mémorisé), ?prof=0 pour retirer ;
   ou connexion à TechLab (iframes de l'onglet ; autres onglets pendant 4 h, désactivé à la
   déconnexion de TechLab). Aucune alerte n'est jamais affichée ni signalée à un enseignant.
   ===================================================================== */
(function () {
  "use strict";

  if (window.__antiTricheActif) return;
  window.__antiTricheActif = true;

  // Pré-remplissage de l'identité (accueil) dans les rubriques « Identification » des
  // comptes rendus : js/identite-pdf.js, chargé ici car ce script est sur toutes les pages.
  try {
    const src = document.currentScript && document.currentScript.src;
    if (src && !window.MermozIdentite) {
      const s = document.createElement("script");
      s.src = src.replace(/anti-triche\.js(\?.*)?$/, "identite-pdf.js");
      s.defer = true;
      document.head.appendChild(s);
    }
  } catch (err) { /* sans conséquence */ }

  // ---------------------------------------------------------------
  // Réglages
  // ---------------------------------------------------------------
  const CFG = Object.assign({
    supabaseUrl: "https://obsqakmhtvfuwnoxoksr.supabase.co",
    supabaseKey: "sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu",
    absenceMinMs: 1500,          // une absence plus courte est ignorée
    delaiBlurMs: 800,            // attente avant de confirmer une perte de focus
    validiteMs: 2 * 60 * 60 * 1000, // les alertes s'effacent après 2 h sans incident
    delaiInterneMs: 700,         // attente avant de décider qu'on a quitté le site (autre onglet du site ?)
    accueil: false,              // true : page d'accueil, surveillée seulement après ouverture d'un outil
    graceFenetreMs: 15000,       // fenêtre d'impression ouverte par le site
    graceImpressionMs: 15000,    // après l'impression / boîte de dialogue système
    graceFichierMs: 120000,      // sélecteur de fichier
    graceCapteurMs: 60000        // autorisation caméra / micro / port USB
  }, window.ANTI_TRICHE_CONFIG || {});

  const MESSAGES = {
    1: "Ne quittez pas votre page, vous risquez d'être déconnecté et perdre vos données.",
    2: "Ne persistez pas, appelez l'enseignant si vous avez une difficulté.",
    3: "Vous n'avez pas été attentif aux alertes, vous êtes maintenant déconnecté. " +
       "Recommencez la totalité de l'activité en cours. " +
       "Une information a été envoyé à votre enseignant."
  };

  // ---------------------------------------------------------------
  // Mode enseignant (désactive tout) — l'enseignant n'est JAMAIS soumis aux alertes
  // ---------------------------------------------------------------
  // Le statut est mémorisé dans localStorage (donc valable dans tous les onglets et après
  // redémarrage du navigateur) : posé par techlab/js/acces.js à la connexion à TechLab,
  // retiré à la déconnexion de TechLab. Il est ré-évalué à chaque départ de page.
  // Règle (voir techlab/js/enseignant.js) :
  //  1. ?prof=1 (at_prof) ;
  //  2. session Supabase « techlab-auth » dans CET onglet (sessionStorage, partagée avec les iframes
  //     de même origine) + drapeau « mermoz_enseignant » ;
  //  3. autre onglet du même navigateur : drapeau persistant récent (moins de DUREE_DRAPEAU_MS),
  //     rafraîchi à chaque page enseignant. Un drapeau ancien (poste laissé ouvert) est ignoré.
  const DUREE_DRAPEAU_MS = 4 * 60 * 60 * 1000;
  function estEnseignant() {
    try {
      if (localStorage.getItem("at_prof") === "1") return true;
      const s = JSON.parse(sessionStorage.getItem("techlab-auth") || "null");
      if (s && s.access_token && sessionStorage.getItem("mermoz_enseignant")) {
        // on rafraîchit la date du drapeau persistant pour les autres onglets
        const brut = JSON.parse(localStorage.getItem("mermoz_enseignant") || "{}") || {};
        if (!brut.t || Date.now() - brut.t > 60000) {
          localStorage.setItem("mermoz_enseignant", JSON.stringify({ email: brut.email || (s.user && s.user.email) || "", t: Date.now() }));
        }
        return true;
      }
      const f = JSON.parse(localStorage.getItem("mermoz_enseignant") || "null");
      if (f && f.t && Date.now() - f.t < DUREE_DRAPEAU_MS) return true;
    } catch (e) { /* stockage indisponible : on continue */ }
    return false;
  }
  try {
    const p = new URLSearchParams(location.search).get("prof");
    if (p === "1") localStorage.setItem("at_prof", "1");
    if (p === "0") localStorage.removeItem("at_prof");
  } catch (e) { /* ignore */ }
  if (estEnseignant()) return;

  // ---------------------------------------------------------------
  // Outils
  // ---------------------------------------------------------------
  function activite() {
    // Clé de comptage : la page (dossier), pas le hash, pour qu'un changement
    // d'onglet de TP ne remette pas le compteur à zéro.
    return location.pathname.replace(/index\.html$/, "");
  }

  function titre() {
    return (document.title || activite()).slice(0, 200);
  }

  function deviceId() {
    // Même identifiant d'appareil que playlab/js/envoi.js (clé « psci_device_id »)
    try {
      let id = localStorage.getItem("psci_device_id");
      if (id) return id;
      const m = document.cookie.match(/(?:^|; )psci_device_id=([^;]*)/);
      if (m) return decodeURIComponent(m[1]);
      id = "dev_" + Math.random().toString(36).slice(2, 8) + "_" + Date.now().toString(36);
      localStorage.setItem("psci_device_id", id);
      return id;
    } catch (e) { return null; }
  }

  function identite() {
    // 1. identité validée sur l'accueil (js/identification-eleve.js), 2. champs #nom / #prenom,
    // 3. identité éventuelle fournie par la page.
    let nom = "", prenom = "", classe = "";
    try {
      const e = JSON.parse(localStorage.getItem("mermoz_eleve") || "null");
      if (e) { nom = e.nom || ""; prenom = e.prenom || ""; classe = e.classe || ""; }
    } catch (err) { /* ignore */ }
    if (!nom || !prenom) {
      const n = document.getElementById("nom");
      const p = document.getElementById("prenom");
      nom = (n && n.value || (window.ANTI_TRICHE_IDENTITE || {}).nom || "").trim();
      prenom = (p && p.value || (window.ANTI_TRICHE_IDENTITE || {}).prenom || "").trim();
    }
    return { nom: nom.slice(0, 60), prenom: prenom.slice(0, 60), classe: classe.slice(0, 40) };
  }

  // Page qui surveille : la plus haute page du site ayant chargé ce script.
  function gestionnaire() {
    let trouve = null, w = window;
    try {
      while (w !== w.parent) {
        w = w.parent;
        if (w.AntiTriche && w.AntiTriche.gestionnaire) trouve = w;
      }
    } catch (e) { /* parent d'un autre site */ }
    return trouve;
  }
  const haut = gestionnaire();

  // ---------------------------------------------------------------
  // Compteur d'alertes (persistant : recharger la page ne l'efface pas)
  // ---------------------------------------------------------------
  const CLE = "at_niv";            // un seul compteur pour tout le site
  const CLE_ARME = "at_arme";      // date de la dernière utilisation d'un outil
  const CLE_MSG = "at_msg3";       // alerte 3/3 à afficher après l'effacement
  const CLE_RAZ = "at_reset";      // ordre d'effacement pour les autres onglets

  function lireNiveau() {
    try {
      const o = JSON.parse(localStorage.getItem(CLE) || "null");
      if (!o || Date.now() - o.t > CFG.validiteMs) return 0;
      return o.n | 0;
    } catch (e) { return 0; }
  }
  function ecrireNiveau(n) {
    try {
      if (n <= 0) localStorage.removeItem(CLE);
      else localStorage.setItem(CLE, JSON.stringify({ n: n, t: Date.now() }));
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------
  // Pauses (impression, capteurs, fichiers, outils du site)
  // ---------------------------------------------------------------
  let pauseJusque = 0;
  function pause(ms) {
    if (haut) { haut.AntiTriche.pause(ms); return; }
    pauseJusque = Math.max(pauseJusque, Date.now() + (ms || 0));
  }
  function reprendre() {
    if (haut) { haut.AntiTriche.reprendre(); return; }
    pauseJusque = 0;
  }
  function enPause() { return Date.now() < pauseJusque; }

  window.addEventListener("beforeprint", function () { pause(CFG.graceImpressionMs * 4); });
  window.addEventListener("afterprint", function () { reprendre(); pause(CFG.graceImpressionMs); });

  // Sélecteur de fichier
  document.addEventListener("click", function (e) {
    const t = e.target && e.target.closest && e.target.closest("input[type=file], label[for]");
    if (!t) return;
    if (t.matches("input[type=file]") ||
        (t.htmlFor && document.getElementById(t.htmlFor) &&
         document.getElementById(t.htmlFor).type === "file")) pause(CFG.graceFichierMs);
  }, true);

  // Autorisations caméra / micro / USB (ORPHY, VisioCam, exao…)
  try {
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = function () { pause(CFG.graceCapteurMs); return orig.apply(null, arguments); };
    }
    if (navigator.serial && navigator.serial.requestPort) {
      const origS = navigator.serial.requestPort.bind(navigator.serial);
      navigator.serial.requestPort = function () { pause(CFG.graceCapteurMs); return origS.apply(null, arguments); };
    }
    if (navigator.usb && navigator.usb.requestDevice) {
      const origU = navigator.usb.requestDevice.bind(navigator.usb);
      navigator.usb.requestDevice = function () { pause(CFG.graceCapteurMs); return origU.apply(null, arguments); };
    }
  } catch (e) { /* ignore */ }

  // ---------------------------------------------------------------
  // Exception : l'ENT (bouton « Educ de Normandie »), pour envoyer le compte rendu.
  // Le départ vers l'ENT n'est pas compté ; la surveillance reprend au retour sur le site.
  // ---------------------------------------------------------------
  const CLE_ENT = "at_ent";
  function estENT(url) {
    try {
      const h = new URL(url, location.href).hostname;
      return h === "l-educdenormandie.fr" || h.endsWith(".l-educdenormandie.fr");
    } catch (e) { return false; }
  }
  function lireENT() {
    try { return JSON.parse(localStorage.getItem(CLE_ENT) || "null"); } catch (e) { return null; }
  }
  function ecrireENT(o) {
    try {
      if (o) localStorage.setItem(CLE_ENT, JSON.stringify(o));
      else localStorage.removeItem(CLE_ENT);
    } catch (e) { /* ignore */ }
  }
  // Vrai si le départ en cours est la visite de l'ENT.
  function departVersENT() {
    const o = lireENT();
    if (!o) return false;
    // ENT jamais affiché (fenêtre bloquée…) ou visite trop ancienne : exception annulée.
    if (Date.now() - o.t > (o.parti ? CFG.validiteMs : 5000)) { ecrireENT(null); return false; }
    if (!o.parti) ecrireENT({ t: o.t, parti: true });
    return true;
  }
  function retourENT() {
    const o = lireENT();
    if (o && o.parti) ecrireENT(null);
  }
  document.addEventListener("click", function (e) {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (a && estENT(a.href)) ecrireENT({ t: Date.now(), parti: false });
  }, true);

  // Sélecteurs de fichier ouverts par script (bouton « Importer », menus GéoGébra…)
  try {
    const clic = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      if (this.type === "file") pause(CFG.graceFichierMs);
      return clic.apply(this, arguments);
    };
    ["showOpenFilePicker", "showSaveFilePicker"].forEach(function (nom) {
      const orig = window[nom];
      if (orig) window[nom] = function () { pause(CFG.graceFichierMs); return orig.apply(window, arguments); };
    });
    const ouvrir = window.open;
    window.open = function (url) {
      if (url && estENT(url)) ecrireENT({ t: Date.now(), parti: false });
      if (!url || url === "about:blank" || String(url).indexOf("blob:") === 0) pause(CFG.graceFenetreMs);
      return ouvrir.apply(window, arguments);
    };
  } catch (e) { /* ignore */ }

  function armer() {
    try { localStorage.setItem(CLE_ARME, String(Date.now())); } catch (e) { /* ignore */ }
  }
  function estArme() {
    try { return Date.now() - Number(localStorage.getItem(CLE_ARME) || 0) < CFG.validiteMs; }
    catch (e) { return !CFG.accueil; }
  }
  // Un module chargé dans un cadre masqué (minuteur, sonomètre) n'est pas un outil ouvert.
  let masque = false;
  try { masque = !!window.frameElement && window.frameElement.getClientRects().length === 0; } catch (e) { /* ignore */ }
  if (!CFG.accueil && !masque) armer();

  // Cadre d'une page déjà surveillée : pas de seconde détection.
  if (haut) {
    window.AntiTriche = haut.AntiTriche;
    return;
  }

  // ---------------------------------------------------------------
  // Fenêtre d'alerte
  // ---------------------------------------------------------------
  let fenetre = null;
  // Déclarées ici : l'écouteur « storage » ci-dessous les utilise.
  let departA = 0;          // horodatage du départ en cours (0 = présent)
  let motifDepart = "";
  let timerBlur = null;
  let attente = null;

  function styleUneFois() {
    if (document.getElementById("at-style")) return;
    const s = document.createElement("style");
    s.id = "at-style";
    s.textContent =
      "#at-voile{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;" +
      "justify-content:center;padding:16px;background:rgba(15,23,42,.82);" +
      "font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
      "#at-boite{max-width:480px;width:100%;background:#fff;color:#0f172a;border-radius:16px;" +
      "padding:24px 22px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.4);" +
      "border-top:8px solid var(--at-couleur,#f59e0b)}" +
      "#at-niveau{display:inline-block;font-weight:800;font-size:1.05rem;color:#fff;" +
      "background:var(--at-couleur,#f59e0b);border-radius:999px;padding:4px 14px;margin-bottom:12px}" +
      "#at-texte{font-size:1.1rem;line-height:1.5;margin:0 0 18px}" +
      "#at-bouton{font:inherit;font-weight:700;font-size:1rem;color:#fff;background:#1d4ed8;" +
      "border:0;border-radius:10px;padding:12px 22px;cursor:pointer}" +
      "#at-bouton:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}";
    document.head.appendChild(s);
  }

  function fermerAlerte() {
    if (fenetre) { fenetre.remove(); fenetre = null; }
    ecrireNiveau(0);
  }

  // Connexion à TechLab dans un autre onglet : l'alerte éventuellement affichée disparaît
  window.addEventListener("storage", function (e) {
    // Alerte 3/3 dans un autre onglet : celui-ci est effacé lui aussi.
    if (e.key === CLE_RAZ && e.newValue && !estEnseignant()) { effacerEtRepartir(); return; }
    if (estEnseignant()) { clearTimeout(attente); attente = null; departA = 0; fermerAlerte(); }
  });

  function montrer(niveau, apresFermeture) {
    styleUneFois();
    if (fenetre) fenetre.remove();

    const couleurs = { 1: "#f59e0b", 2: "#ea580c", 3: "#dc2626" };
    const voile = document.createElement("div");
    voile.id = "at-voile";
    voile.setAttribute("role", "alertdialog");
    voile.setAttribute("aria-modal", "true");
    voile.setAttribute("aria-labelledby", "at-niveau");
    voile.setAttribute("aria-describedby", "at-texte");
    voile.style.setProperty("--at-couleur", couleurs[niveau]);

    const boite = document.createElement("div");
    boite.id = "at-boite";

    const badge = document.createElement("div");
    badge.id = "at-niveau";
    badge.textContent = "Alerte " + niveau + "/3";

    const texte = document.createElement("p");
    texte.id = "at-texte";
    texte.textContent = MESSAGES[niveau];

    const bouton = document.createElement("button");
    bouton.id = "at-bouton";
    bouton.type = "button";
    bouton.textContent = niveau === 3 ? "Recommencer l'activité" : "J'ai compris";
    bouton.addEventListener("click", function () {
      voile.remove();
      fenetre = null;
      if (apresFermeture) apresFermeture();
    });

    boite.append(badge, texte, bouton);
    voile.appendChild(boite);
    document.body.appendChild(voile);
    fenetre = voile;
    bouton.focus();
  }

  // ---------------------------------------------------------------
  // Information à l'enseignant + déconnexion (niveau 3)
  // ---------------------------------------------------------------
  // Outil affiché : cadre de l'accueil, sinon la page elle-même.
  function outilAffiche() {
    const zone = document.getElementById("main-frame");
    if (zone && zone.firstElementChild) {
      if (zone.firstElementChild.tagName !== "IFRAME") return { titre: "GéoGébra", page: location.pathname };
      try {
        const w = zone.firstElementChild.contentWindow;
        return { titre: (w.document.title || "").slice(0, 200) || titre(), page: w.location.pathname };
      } catch (e) { /* cadre d'un autre site */ }
    }
    return { titre: titre(), page: location.pathname };
  }

  async function prevenirEnseignant(dureeS, motif) {
    if (estEnseignant()) return;
    const id = identite();
    const outil = outilAffiche();
    try {
      await fetch(CFG.supabaseUrl + "/rest/v1/rpc/anti_triche_signaler", {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          apikey: CFG.supabaseKey,
          Authorization: "Bearer " + CFG.supabaseKey
        },
        body: JSON.stringify({
          p_niveau: 3,
          p_nom: id.nom,
          p_prenom: id.prenom,
          p_classe: id.classe,
          p_activite: outil.titre,
          p_page: outil.page,
          p_device_id: deviceId(),
          p_motif: motif,
          p_duree_absence_s: dureeS
        })
      });
    } catch (e) {
      console.error("Anti-triche : information à l'enseignant non envoyée", e);
    }
  }

  // ---------------------------------------------------------------
  // Effacement de toutes les saisies (niveau 3)
  // ---------------------------------------------------------------
  // Clés du navigateur qui contiennent du travail d'élève. Un nouvel outil qui
  // enregistre des saisies doit avoir sa clé ici. L'identité, le mode enseignant
  // et les préférences d'accessibilité sont conservés.
  const SAISIES = /^(laboratory_|mathilab[_-]|mermozlab[_-]tableur|mermoz_(tableur|pylab|numworks)|mlds_dossiers|dys_dossiers|initio2|produits$|autosave|ggb|geogebra)/i;

  let effacementEnCours = false;

  function cadres(w, liste) {
    liste.push(w);
    for (let i = 0; i < w.frames.length; i++) {
      try { void w.frames[i].document; cadres(w.frames[i], liste); } catch (e) { /* autre site */ }
    }
    return liste;
  }

  // Positionnement MLDS enregistré en ligne (dossier ouvert dans cet onglet).
  function viderEnLigne(w) {
    try {
      const s = JSON.parse(w.sessionStorage.getItem("mlds_session_v1") || "null");
      const c = w.MLDS_SUPABASE;
      if (!s || !s.cle || !c) return;
      fetch(c.url + "/rest/v1/rpc/mlds_sauver_etat", {
        method: "POST",
        keepalive: true,
        headers: { apikey: c.cle, "Content-Type": "application/json" },
        body: JSON.stringify({ p_cle: s.cle, p_nom: "positionnement", p_details: { reponses: {}, faits: {} } })
      }).catch(function () {});
    } catch (e) { /* ignore */ }
  }

  function effacerEtRepartir() {
    if (effacementEnCours) return;
    effacementEnCours = true;
    const tous = cadres(window, []);
    tous.forEach(viderEnLigne);
    tous.forEach(function (w) {
      try {
        w.__antiTricheDeconnexion = true;
        // plus aucun enregistrement avant le rechargement (sauf l'anti-triche lui-même)
        const ecrire = w.Storage.prototype.setItem;
        w.Storage.prototype.setItem = function (k, v) {
          if (String(k).indexOf("at_") === 0) ecrire.call(this, k, v);
        };
        w.onbeforeunload = null;
      } catch (e) { /* ignore */ }
    });
    try {
      Object.keys(localStorage).forEach(function (k) { if (SAISIES.test(k)) localStorage.removeItem(k); });
      sessionStorage.clear();
      localStorage.removeItem(CLE_ARME);
    } catch (e) { /* ignore */ }
    ecrireNiveau(0);
    // Les outils ouverts sont détruits, puis la page repart de zéro.
    document.querySelectorAll("iframe").forEach(function (f) { f.remove(); });
    const zone = document.getElementById("main-frame");
    if (zone) zone.innerHTML = "";
    location.replace(location.pathname);
  }

  function deconnecter() {
    try {
      localStorage.setItem(CLE_MSG, "1");
      localStorage.setItem(CLE_RAZ, String(Date.now()));
    } catch (e) { /* ignore */ }
    effacerEtRepartir();
  }

  // Le message 3/3 reste affiché (même après rechargement) jusqu'au clic sur le bouton.
  function afficherMessage3() {
    try { if (localStorage.getItem(CLE_MSG) !== "1") return; } catch (e) { return; }
    montrer(3, function () {
      try { localStorage.removeItem(CLE_MSG); } catch (e) { /* ignore */ }
    });
  }
  if (document.body) afficherMessage3();
  else document.addEventListener("DOMContentLoaded", afficherMessage3);

  // ---------------------------------------------------------------
  // Autres onglets / fenêtres du site (NumWorks, GeoGebra, autre TP…)
  // Chaque page du site au premier plan écrit un « battement » dans le
  // stockage local. Quitter un onglet pour un autre onglet du site n'est
  // donc pas un départ.
  // ---------------------------------------------------------------
  const ID_ONGLET = Math.random().toString(36).slice(2) + Date.now().toString(36);

  function battre() {
    try {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        localStorage.setItem("at_vis", JSON.stringify({ id: ID_ONGLET, t: Date.now() }));
      }
    } catch (e) { /* ignore */ }
  }
  function autreOngletDuSiteActif() {
    try {
      const o = JSON.parse(localStorage.getItem("at_vis") || "null");
      return !!o && o.id !== ID_ONGLET && Date.now() - o.t < 2500;
    } catch (e) { return false; }
  }
  setInterval(battre, 1000);
  document.addEventListener("visibilitychange", battre);
  window.addEventListener("focus", battre);
  battre();

  // ---------------------------------------------------------------
  // Détection des départs
  // ---------------------------------------------------------------
  function departConfirme(motif) {
    if (estEnseignant()) { fermerAlerte(); return; }
    if (departA || fenetre || attente) return;
    if (enPause() || !estArme() || departVersENT()) return;
    const t0 = Date.now();
    attente = setTimeout(function () {
      attente = null;
      const toujoursAbsent = document.visibilityState === "hidden" || !document.hasFocus();
      if (!toujoursAbsent || enPause()) return;
      if (autreOngletDuSiteActif()) return; // on est passé à un autre onglet du site
      departA = t0;
      motifDepart = motif;
    }, CFG.delaiInterneMs);
  }

  function retour() {
    clearTimeout(attente);
    attente = null;
    if (estEnseignant()) { departA = 0; fermerAlerte(); return; }
    if (!departA) return;
    const duree = Date.now() - departA;
    const motif = motifDepart;
    departA = 0;

    if (enPause() || duree < CFG.absenceMinMs) return;

    const niveau = Math.min(3, lireNiveau() + 1);
    ecrireNiveau(niveau);

    if (niveau < 3) {
      montrer(niveau);
    } else {
      // Effacement immédiat : fermer ou recharger la page ne permet pas d'y échapper.
      prevenirEnseignant(Math.round(duree / 1000), motif);
      deconnecter();
    }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") departConfirme("onglet ou fenêtre masqué");
    else retour();
  });

  window.addEventListener("blur", function () {
    clearTimeout(timerBlur);
    // document.hasFocus() reste vrai si le focus est dans un iframe de la page (GeoGebra…)
    timerBlur = setTimeout(function () {
      if (document.visibilityState === "visible" && !document.hasFocus()) departConfirme("perte de focus");
    }, CFG.delaiBlurMs);
  });

  window.addEventListener("focus", function () {
    clearTimeout(timerBlur);
    retour();
  });

  // Surveillance continue : couvre le cas où le focus était dans un cadre (GéoGébra,
  // outil intégré), dont la perte ne prévient pas la page principale.
  let aEuLeFocus = document.hasFocus();
  setInterval(function () {
    const zone = document.getElementById("main-frame");
    if (CFG.accueil && zone && zone.firstElementChild && zone.firstElementChild.tagName !== "IFRAME") armer();
    else if (estArme() && !departA && document.hasFocus()) armer();

    if (document.visibilityState !== "visible") return;
    if (document.hasFocus()) { aEuLeFocus = true; retourENT(); if (departA) retour(); }
    else if (aEuLeFocus) departConfirme("perte de focus");
  }, 500);

  window.AntiTriche = {
    gestionnaire: true,
    pause: pause,
    reprendre: reprendre,
    etat: function () { return { niveau: lireNiveau(), enPause: enPause(), activite: activite() }; }
  };
})();