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
   Enseignants : aucune alerte pour un compte connecté à TechLab (voir plus bas).
   ===================================================================== */
(function () {
  "use strict";

  if (window.__antiTricheActif) return;
  window.__antiTricheActif = true;

  // ---------------------------------------------------------------
  // Réglages
  // ---------------------------------------------------------------
  const CFG = Object.assign({
    supabaseUrl: "https://obsqakmhtvfuwnoxoksr.supabase.co",
    supabaseKey: "sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu",
    absenceMinMs: 1500,          // une absence plus courte est ignorée
    delaiBlurMs: 800,            // attente avant de confirmer une perte de focus
    validiteMs: 2 * 60 * 60 * 1000, // les alertes s'effacent après 2 h sans incident
    toleranceOutilMs: 20 * 60 * 1000, // après ouverture d'un outil du site (NumWorks, GeoGebra…)
    delaiInterneMs: 700,         // attente avant de décider qu'on a quitté le site (autre onglet du site ?)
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
  // Mode enseignant : navigation libre, sans aucune alerte.
  // Il n'est activé que par une connexion TechLab valide : la session
  // Supabase est vérifiée côté serveur (le compte doit figurer dans la
  // table techlab_enseignants). Aucun réglage de la page ne peut
  // l'activer. Pour ajouter un enseignant : sql/enseignants.sql.
  // ---------------------------------------------------------------
  const CLE_SESSION = "techlab-auth";   // stockage de la session TechLab (supabase-js)
  let modeEnseignant = false;
  let verification = Promise.resolve();

  function lireSession() {
    try { return JSON.parse(localStorage.getItem(CLE_SESSION) || "null"); } catch (e) { return null; }
  }

  async function ligneEnseignant(jeton) {
    const rep = await fetch(CFG.supabaseUrl + "/rest/v1/techlab_enseignants?select=nom,prenom", {
      headers: { apikey: CFG.supabaseKey, Authorization: "Bearer " + jeton }
    });
    if (rep.status === 401 || rep.status === 403) return undefined;   // jeton expiré ou refusé
    if (!rep.ok) return null;
    const lignes = await rep.json();
    return Array.isArray(lignes) && lignes.length ? lignes[0] : null;  // null : pas un enseignant
  }

  async function renouvelerSession(session) {
    if (!session || !session.refresh_token) return null;
    const rep = await fetch(CFG.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CFG.supabaseKey },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!rep.ok) return null;
    const neuve = await rep.json();
    try { localStorage.setItem(CLE_SESSION, JSON.stringify(neuve)); } catch (e) { /* ignore */ }
    return neuve;
  }

  async function verifierEnseignant() {
    try {
      let session = lireSession();
      if (!session || !session.access_token) return;
      let ligne = await ligneEnseignant(session.access_token);
      if (ligne === undefined) {                       // jeton expiré : on le renouvelle
        session = await renouvelerSession(session);
        if (!session) return;
        ligne = await ligneEnseignant(session.access_token);
      }
      if (ligne) {
        annoncerEnseignant({ nom: ligne.nom || "", prenom: ligne.prenom || "" });
      }
    } catch (e) { /* réseau indisponible : on reste en mode élève */ }
  }

  function annoncerEnseignant(info) {
    modeEnseignant = true;
    window.__enseignantMermoz = { nom: info.nom, prenom: info.prenom };
    const voile = document.getElementById("at-voile");
    if (voile) voile.remove();
    window.dispatchEvent(new CustomEvent("antitriche:enseignant", { detail: window.__enseignantMermoz }));
  }

  // Seuls les navigateurs où une session TechLab existe font cette vérification.
  if (lireSession()) verification = verifierEnseignant();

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
  function pause(ms) { pauseJusque = Math.max(pauseJusque, Date.now() + (ms || 0)); }
  function reprendre() { pauseJusque = 0; }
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
    if (a && a.target === "_blank" && urlAutorisee(a.href)) pause(CFG.toleranceOutilMs);
  }, true);
  try {
    const openOrig = window.open;
    window.open = function (url) {
      if (url === undefined || url === "" || url === "about:blank" || urlAutorisee(url)) pause(CFG.toleranceOutilMs);
      return openOrig.apply(window, arguments);
    };
  } catch (e) { /* ignore */ }

  // ---------------------------------------------------------------
  // Fenêtre d'alerte
  // ---------------------------------------------------------------
  let fenetre = null;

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
      return !!o && o.id !== ID_ONGLET && Date.now() - o.t < 2500;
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
  let departA = 0;          // horodatage du départ en cours (0 = présent)
  let motifDepart = "";
  let timerBlur = null;

  let attente = null;

  function departConfirme(motif) {
    if (departA || fenetre || attente || modeEnseignant) return;
    if (enPause()) return;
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
    if (!departA) return;
    const duree = Date.now() - departA;
    const motif = motifDepart;
    departA = 0;

    if (enPause() || duree < CFG.absenceMinMs) return;

    verification.then(function () {
      if (modeEnseignant) return;
      alerter(duree, motif);
    });
  }

  function alerter(duree, motif) {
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

  window.AntiTriche = {
    pause: pause,
    reprendre: reprendre,
    etat: function () { return { niveau: lireNiveau(), enPause: enPause(), activite: activite() }; }
  };
})();
