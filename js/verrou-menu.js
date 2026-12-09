/* =====================================================================
   verrou-menu.js — accueil Mermoz Lab (index.html)
   ---------------------------------------------------------------------
   Verrouille les icônes du menu latéral tant que l'élève n'a pas saisi
   son nom et son prénom (identification : js/identification-eleve.js,
   mémorisée dans localStorage « mermoz_eleve »).

   - Seule l'icône « Écran » (roue crantée) reste en accès libre ; son
     bouton « TechLab » est exempté du verrou (connexion enseignant propre).
   - Enseignant : déverrouillé tant que la connexion à TechLab est active
     (techlab/js/acces.js pose localStorage « mermoz_enseignant », valable dans
     tous les onglets, et la session Supabase « techlab-auth » doit exister). La
     déconnexion de TechLab reverrouille le menu.
     ?prof=1 (at_prof, voir anti-triche.js) déverrouille aussi.
   - « Changer d'élève » reverrouille le menu et ramène à l'accueil.
   - Les panneaux Son / Timer du mode fractionné (data-src) ne se
     chargent qu'une fois l'accès déverrouillé.

   API : MermozVerrou.estDeverrouille()
   ===================================================================== */
(function () {
  "use strict";

  const CLE_ELEVE = "mermoz_eleve";
  const LIBRE = "TechLab";   // data-tooltip de l'icône laissée en accès libre

  const CLE_PROF = "mermoz_enseignant";   // localStorage (persistant, tous les onglets), posée par techlab/js/acces.js
  const CLE_SESSION = "techlab-auth";     // session Supabase (sessionStorage de l'onglet)

  let etatPrecedent = null;

  function lire(cle) {
    try { return localStorage.getItem(cle); } catch (e) { return null; }
  }

  function eleveIdentifie() {
    try {
      const e = JSON.parse(lire(CLE_ELEVE) || "null");
      return !!(e && String(e.nom || "").trim() && String(e.prenom || "").trim());
    } catch (e) { return false; }
  }

  // Enseignant connecté à TechLab : session Supabase de CET onglet (sessionStorage, partagée avec l'iframe
  // TechLab) ET drapeau posé par techlab/js/enseignant.js. Sans session, un drapeau résiduel est ignoré.
  function sessionTechLab() {
    try {
      const s = JSON.parse(sessionStorage.getItem(CLE_SESSION) || "null");
      return !!(s && s.access_token);
    } catch (e) { return false; }
  }

  function enseignantTechLab() {
    try {
      if (!sessionTechLab()) return null;
      const brut = sessionStorage.getItem(CLE_PROF) || lire(CLE_PROF);
      return brut ? (JSON.parse(brut) || {}) : null;
    } catch (e) { return null; }
  }

  // Poste laissé ouvert : drapeau persistant sans session dans cet onglet = périmé, on l'efface
  try { if (!sessionTechLab()) localStorage.removeItem(CLE_PROF); } catch (e) { /* ignoré */ }

  function estEnseignant() {
    return !!enseignantTechLab() || lire("at_prof") === "1";
  }

  function estDeverrouille() {
    return estEnseignant() || eleveIdentifie();
  }

  function items() {
    return Array.prototype.slice.call(document.querySelectorAll(".menu .menu-item"));
  }

  function estLibre(item) {
    return item.getAttribute("data-tooltip-origine") === LIBRE ||
           item.getAttribute("data-tooltip") === LIBRE;
  }

  // ---------------------------------------------------------------
  // Application de l'état (verrouillé / déverrouillé)
  // ---------------------------------------------------------------
  function appliquer() {
    // Informe l'accueil (identification-eleve.js) des entrées / sorties du mode enseignant
    const prof = enseignantTechLab();
    if (prof && !window.__enseignantMermoz) {
      window.__enseignantMermoz = { nom: prof.email || "" };
      window.dispatchEvent(new CustomEvent("antitriche:enseignant", { detail: window.__enseignantMermoz }));
    } else if (!prof && window.__enseignantMermoz) {
      delete window.__enseignantMermoz;
      window.dispatchEvent(new Event("mermoz:enseignant-fin"));
    }

    const ouvert = estDeverrouille();

    items().forEach(function (item) {
      if (!item.hasAttribute("data-tooltip-origine")) {
        item.setAttribute("data-tooltip-origine", item.getAttribute("data-tooltip") || "");
      }
      const origine = item.getAttribute("data-tooltip-origine");
      const bloquer = !ouvert && origine !== LIBRE;

      item.classList.toggle("menu-item--verrouille", bloquer);

      if (bloquer) {
        item.setAttribute("aria-disabled", "true");
        item.setAttribute("data-tooltip", "🔒 Saisis ton nom et ton prénom (" + origine + ")");
        if (!item.querySelector(".menu-verrou")) {
          const l = document.createElement("i");
          l.className = "fas fa-lock menu-verrou";
          l.setAttribute("aria-hidden", "true");
          item.appendChild(l);
        }
      } else {
        item.removeAttribute("aria-disabled");
        item.setAttribute("data-tooltip", origine);
        const l = item.querySelector(".menu-verrou");
        if (l) l.remove();
      }
    });

    // Panneaux Son / Timer du mode fractionné : chargés seulement une fois déverrouillé
    ["noise-frame", "timer-frame"].forEach(function (id) {
      const f = document.getElementById(id);
      if (!f) return;
      const src = f.getAttribute("data-src");
      if (ouvert && src && !f.getAttribute("src")) f.setAttribute("src", src);
      if (!ouvert && f.getAttribute("src")) f.removeAttribute("src");
    });

    // Reverrouillage (« Changer d'élève ») : retour à l'accueil, sous-menus fermés
    if (etatPrecedent === true && !ouvert) {
      document.querySelectorAll(".submenu").forEach(function (m) { m.classList.remove("show"); });
      if (typeof window.modeFull === "function") window.modeFull();
    }
    etatPrecedent = ouvert;
  }

  // ---------------------------------------------------------------
  // Clic sur une icône verrouillée : on bloque et on guide vers la saisie
  // (phase de capture : le onclick de l'icône n'est jamais exécuté)
  // ---------------------------------------------------------------
  function inviter() {
    const home = document.getElementById("home-message");
    if (home && home.style.display === "none" && typeof window.modeFull === "function") {
      window.modeFull();   // quitte le mode fractionné pour afficher le formulaire
    }
    const form = document.getElementById("identite-eleve");
    const nom = document.getElementById("ie-nom");
    const etat = document.getElementById("ie-etat");

    if (etat && !etat.textContent.trim()) {
      etat.textContent = "Saisis ton nom et ton prénom pour accéder aux outils.";
      etat.className = "ie-etat info";
    }
    if (form) {
      form.classList.remove("identite-eleve--rappel");
      void form.offsetWidth;   // relance l'animation
      form.classList.add("identite-eleve--rappel");
    }
    if (nom && !nom.readOnly) nom.focus();
  }

  const menu = document.querySelector(".menu");
  if (menu) {
    menu.addEventListener("click", function (e) {
      const item = e.target.closest(".menu-item");
      if (!item || !item.classList.contains("menu-item--verrouille")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      inviter();
    }, true);
  }

  // ---------------------------------------------------------------
  // Garde-fou : les fonctions de chargement refusent aussi tout appel direct
  // ---------------------------------------------------------------
  ["loadInFrame", "loadGeoGebraClassic", "loadGeoGebra3D"].forEach(function (nom) {
    const originale = window[nom];
    if (typeof originale !== "function") return;
    window[nom] = function (url) {
      // TechLab (roue crantée) a sa propre connexion enseignant : pas de verrou élève
      const techlab = nom === "loadInFrame" && /(^|\/)techlab\//.test(String(url || ""));
      if (!estDeverrouille() && !techlab) { inviter(); return undefined; }
      return originale.apply(this, arguments);
    };
  });

  // ---------------------------------------------------------------
  // Roue crantée : « Écran plein » n'est proposé qu'en écran fractionné
  // ---------------------------------------------------------------
  function majBoutonEcranPlein(fractionne) {
    const b = document.getElementById("btn-ecran-plein");
    if (b) b.hidden = !fractionne;
  }
  ["modeFull", "modeSplit"].forEach(function (nom) {
    const originale = window[nom];
    if (typeof originale !== "function") return;
    window[nom] = function () {
      const r = originale.apply(this, arguments);
      majBoutonEcranPlein(nom === "modeSplit");
      return r;
    };
  });

  // ---------------------------------------------------------------
  // Réactions aux changements d'identité
  // ---------------------------------------------------------------
  window.addEventListener("mermoz:identite", appliquer);
  window.addEventListener("mermoz:enseignant", appliquer);   // émis par techlab/js/acces.js
  window.addEventListener("storage", function (e) {
    // e.key nul : stockage vidé ; « techlab-auth » retiré = déconnexion de TechLab
    if (!e.key || e.key === CLE_ELEVE || e.key === "at_prof" || e.key === CLE_SESSION || e.key === CLE_PROF) appliquer();
  });

  window.MermozVerrou = { estDeverrouille: estDeverrouille };
  appliquer();
})();