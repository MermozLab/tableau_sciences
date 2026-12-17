/* =====================================================================
   anti-triche.js — Mermoz Lab (SciLab, MathiLab, PlayLab…)
   ---------------------------------------------------------------------
   Un seul fichier, à la racine (/js/), chargé par les pages d'activité
   élève de /laboratory (SciLab) et de /mathilab (MathiLab) : l'objectif est
   d'éviter que les élèves quittent le site pour chercher les réponses
   (moteur de recherche, IA). Détecte le départ de la page (changement d'onglet,
   fenêtre réduite, autre application) et applique 3 niveaux d'alerte :

     1/3  « Ne quittez pas votre page… »                    (avertissement)
     2/3  « Ne persistez pas, appelez l'enseignant… »       (avertissement)
     3/3  Déconnexion : l'activité est à recommencer en entier,
          l'enseignant est prévenu (table Supabase anti_triche_alertes).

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
    absenceMinMs: 2500,          // une absence plus courte (onglet masqué) est ignorée
    absenceBlurMinMs: 8000,      // perte de focus SEULE (page encore visible : menu, saisie semi-auto, clavier…) :
                                 // une absence plus courte est ignorée
    delaiBlurMs: 2000,           // attente avant de confirmer une perte de focus
    validiteMs: 30 * 60 * 1000,  // les alertes s'effacent après 30 min sans incident
    toleranceOutilMs: 3 * 60 * 60 * 1000, // après ouverture d'un outil du site (NumWorks, Tableur, GeoGebra…) : toute la séance
    delaiInterneMs: 3000,        // attente avant de décider qu'on a quitté le site (laisse le temps à un onglet du site de se charger)
    battementValideMs: 6000,     // un onglet du site est « actif » s'il a battu il y a moins de 6 s
    balise: false,               // true : page sans alerte, qui signale seulement « onglet du site actif »
    hotesAutorises: [            // sites qu'on peut ouvrir depuis une page sans alerte
      "l-educdenormandie.fr", "geogebra.org", "codeberg.page", "github.io"
    ],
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

  // ---------------------------------------------------------------
  // Compteur d'alertes (persistant : recharger la page ne l'efface pas)
  // ---------------------------------------------------------------
  const CLE = "at_niv:" + activite();

  // Le compteur est lié à l'élève identifié : sur un poste partagé, les alertes d'un
  // élève ne sont pas reportées sur le suivant.
  function cleEleve() {
    const i = identite();
    return (i.nom + "|" + i.prenom).toLowerCase();
  }
  function lireNiveau() {
    try {
      const o = JSON.parse(localStorage.getItem(CLE) || "null");
      if (!o || Date.now() - o.t > CFG.validiteMs) return 0;
      if ((o.e || "") !== cleEleve()) return 0;
      return o.n | 0;
    } catch (e) { return 0; }
  }
  function ecrireNiveau(n) {
    try {
      if (n <= 0) localStorage.removeItem(CLE);
      else localStorage.setItem(CLE, JSON.stringify({ n: n, t: Date.now(), e: cleEleve() }));
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------
  // Pauses (impression, capteurs, fichiers, outils du site)
  // ---------------------------------------------------------------
  let pauseJusque = 0;
  const CLE_PAUSE = "at_pause_outil";
  try { pauseJusque = parseInt(sessionStorage.getItem(CLE_PAUSE) || "0", 10) || 0; } catch (e) { /* ignore */ }
  function pause(ms, persistante) {
    pauseJusque = Math.max(pauseJusque, Date.now() + (ms || 0));
    if (persistante) { try { sessionStorage.setItem(CLE_PAUSE, String(pauseJusque)); } catch (e) { /* ignore */ } }
  }
  function reprendre() {
    pauseJusque = 0;
    try { sessionStorage.removeItem(CLE_PAUSE); } catch (e) { /* ignore */ }
  }
  function enPause() { return Date.now() < pauseJusque; }

  window.addEventListener("beforeprint", function () { pause(CFG.graceImpressionMs * 4); });
  window.addEventListener("afterprint", function () { pauseJusque = Date.now() + CFG.graceImpressionMs; });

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

  // Outils du site ouverts dans un nouvel onglet (NumWorks, roue, PyLab, GeoGebra…)
  function urlAutorisee(href) {
    try {
      const u = new URL(href, location.href);
      if (u.origin === location.origin) return true;
      return CFG.hotesAutorises.some(function (h) {
        return u.hostname === h || u.hostname.endsWith("." + h);
      });
    } catch (e) { return false; }
  }
  document.addEventListener("click", function (e) {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (a && a.target === "_blank" && urlAutorisee(a.href)) pause(CFG.toleranceOutilMs, true);
  }, true);
  try {
    const openOrig = window.open;
    window.open = function (url) {
      if (url === undefined || url === "" || url === "about:blank" || urlAutorisee(url)) pause(CFG.toleranceOutilMs, true);
      return openOrig.apply(window, arguments);
    };
  } catch (e) { /* ignore */ }

  // ---------------------------------------------------------------
  // Fenêtre d'alerte
  // ---------------------------------------------------------------
  let fenetre = null;
  // Déclarées ici : l'écouteur « storage » ci-dessous les utilise, y compris sur les pages
  // « balise » qui s'arrêtent avant la détection des départs.
  let departA = 0;          // horodatage du départ en cours (0 = présent)
  let motifDepart = "";
  let timerBlur = null;
  let attente = null;
  let departMasque = false; // true : onglet/fenêtre masqué ; false : simple perte de focus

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
  window.addEventListener("storage", function () {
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
  async function prevenirEnseignant(dureeS, motif) {
    if (estEnseignant()) return;
    const id = identite();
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
          p_activite: titre(),
          p_page: location.pathname,
          p_device_id: deviceId(),
          p_motif: motif,
          p_duree_absence_s: dureeS
        })
      });
    } catch (e) {
      console.error("Anti-triche : information à l'enseignant non envoyée", e);
    }
  }

  function deconnecter() {
    // Efface les données de l'activité en cours puis recharge la page.
    try {
      const prefixes = ["laboratory_", "mathilab_"];
      Object.keys(localStorage).forEach(function (k) {
        if (prefixes.some(function (p) { return k.indexOf(p) === 0; })) localStorage.removeItem(k);
      });
      sessionStorage.clear();
    } catch (e) { /* ignore */ }
    ecrireNiveau(0);
    // On repart de la page de l'activité, sans le hash du module en cours.
    location.replace(location.pathname + location.search);
  }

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
      return !!o && o.id !== ID_ONGLET && Date.now() - o.t < CFG.battementValideMs;
    } catch (e) { return false; }
  }
  setInterval(battre, 1000);
  document.addEventListener("visibilitychange", battre);
  window.addEventListener("focus", battre);
  battre();

  // Page « balise » : pas d'alerte, seulement le battement ci-dessus.
  if (CFG.balise) {
    window.AntiTriche = { pause: pause, reprendre: reprendre, etat: function () { return { balise: true }; } };
    return;
  }

  // ---------------------------------------------------------------
  // Détection des départs
  // ---------------------------------------------------------------
  function departConfirme(motif) {
    if (estEnseignant()) { fermerAlerte(); return; }
    if (departA || fenetre || attente) return;
    if (enPause()) return;
    const t0 = Date.now();
    attente = setTimeout(function () {
      attente = null;
      const masque = document.visibilityState === "hidden";
      const toujoursAbsent = masque || !document.hasFocus();
      if (!toujoursAbsent || enPause()) return;
      if (autreOngletDuSiteActif()) return; // on est passé à un autre onglet du site
      departA = t0;
      motifDepart = motif;
      departMasque = masque;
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

    // Perte de focus seule (la page restait visible) : seuil plus long, pour ne pas
    // sanctionner un menu, une saisie semi-automatique, le clavier à l'écran, etc.
    const seuil = departMasque ? CFG.absenceMinMs : CFG.absenceBlurMinMs;
    if (enPause() || duree < seuil) return;

    const niveau = Math.min(3, lireNiveau() + 1);
    ecrireNiveau(niveau);

    if (niveau < 3) {
      montrer(niveau);
    } else {
      ecrireNiveau(0); // nouvelle tentative : le compteur repart à zéro
      prevenirEnseignant(Math.round(duree / 1000), motif);
      montrer(3, deconnecter);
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

  // Une frappe ou un clic dans cette page prouve que l'élève y est : un départ en
  // attente de confirmation est annulé (évite les alertes pendant la saisie).
  function presence() { if (attente || timerBlur) { clearTimeout(attente); attente = null; clearTimeout(timerBlur); timerBlur = null; } }
  ["keydown", "input", "pointerdown"].forEach(function (nom) {
    document.addEventListener(nom, presence, true);
  });

  window.AntiTriche = {
    pause: pause,
    reprendre: reprendre,
    etat: function () { return { niveau: lireNiveau(), enPause: enPause(), activite: activite() }; }
  };
})();