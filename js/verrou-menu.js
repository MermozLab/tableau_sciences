
/* =====================================================================
   verrou-menu.js — accueil Mermoz Lab (index.html)
   ---------------------------------------------------------------------
   Gestion des droits d'accès du menu latéral.

   IDENTIFICATION :
   - Élève : js/identification-eleve.js
     localStorage « mermoz_eleve »
   - Enseignant : techlab/js/acces.js et techlab/js/enseignant.js
     localStorage « mermoz_enseignant »
     sessionStorage « techlab-auth »

   DROITS D'ACCÈS :
   - Avant identification :
       Seule la roue crantée « TechLab » reste accessible.
   - Après identification élève :
       Les outils pédagogiques sont accessibles.
   - Après identification enseignant dans TechLab :
       TOUS les modules du menu latéral sont débloqués.
   - Après déconnexion enseignant :
       Les modules sont reverrouillés si aucun élève n'est identifié.
   - Les paramètres TechLab restent toujours accessibles.

   API :
   MermozVerrou.estDeverrouille()
   ===================================================================== */

(function () {
  "use strict";

  const CLE_ELEVE = "mermoz_eleve";

  // Roue crantée : accès libre avant et après identification.
  // « Écran » est conservé pour compatibilité avec un ancien libellé.
  const LIBRES = new Set(["TechLab", "Écran"]);

  const CLE_PROF = "mermoz_enseignant";
  const CLE_SESSION = "techlab-auth";

  let etatPrecedent = null;

  // ---------------------------------------------------------------
  // Lecture sécurisée du stockage
  // ---------------------------------------------------------------

  function lire(cle) {
    try {
      return localStorage.getItem(cle);
    } catch (e) {
      return null;
    }
  }

  // ---------------------------------------------------------------
  // Identification élève
  // ---------------------------------------------------------------

  function eleveIdentifie() {
    try {
      const e = JSON.parse(lire(CLE_ELEVE) || "null");

      return !!(
        e &&
        String(e.nom || "").trim() &&
        String(e.prenom || "").trim()
      );

    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------
  // Vérification de la session TechLab / Supabase
  // ---------------------------------------------------------------

  function sessionTechLab() {
    try {
      const s = JSON.parse(
        sessionStorage.getItem(CLE_SESSION) || "null"
      );

      return !!(s && s.access_token);

    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------
  // Identification enseignant
  // ---------------------------------------------------------------

  function enseignantTechLab() {
    try {
      if (!sessionTechLab()) return null;

      const brut =
        sessionStorage.getItem(CLE_PROF) || lire(CLE_PROF);

      return brut ? (JSON.parse(brut) || {}) : null;

    } catch (e) {
      return null;
    }
  }

  // Suppression d'un ancien drapeau enseignant
  // si aucune session Supabase n'est active.
  try {
    if (!sessionTechLab()) {
      localStorage.removeItem(CLE_PROF);
    }
  } catch (e) {
    // Stockage indisponible
  }

  function estEnseignant() {
    return !!enseignantTechLab() || lire("at_prof") === "1";
  }

  // ---------------------------------------------------------------
  // État général des droits d'accès
  // ---------------------------------------------------------------

  function estDeverrouille() {
    return estEnseignant() || eleveIdentifie();
  }

  // ---------------------------------------------------------------
  // Récupération des icônes du menu latéral
  // ---------------------------------------------------------------

  function items() {
    return Array.prototype.slice.call(
      document.querySelectorAll(".menu .menu-item")
    );
  }

  // ---------------------------------------------------------------
  // Identification de la roue crantée
  // ---------------------------------------------------------------

  function estLibre(item) {

    const origine =
      item.getAttribute("data-tooltip-origine");

    const tooltip =
      item.getAttribute("data-tooltip");

    return (
      LIBRES.has(origine) ||
      LIBRES.has(tooltip)
    );
  }

  // ---------------------------------------------------------------
  // APPLICATION DES DROITS D'ACCÈS
  // ---------------------------------------------------------------

  function appliquer() {

    // Informe l'accueil de l'identification enseignant.
    const prof = enseignantTechLab();

    if (prof && !window.__enseignantMermoz) {

      window.__enseignantMermoz = {
        nom: prof.email || ""
      };

      window.dispatchEvent(
        new CustomEvent("antitriche:enseignant", {
          detail: window.__enseignantMermoz
        })
      );

    } else if (!prof && window.__enseignantMermoz) {

      delete window.__enseignantMermoz;

      window.dispatchEvent(
        new Event("mermoz:enseignant-fin")
      );
    }

    // État global :
    // true = élève identifié OU enseignant connecté.
    const ouvert = estDeverrouille();

    // -------------------------------------------------------------
    // Déverrouillage du menu latéral
    // -------------------------------------------------------------

    items().forEach(function (item) {

      // Mémorisation du libellé initial.
      if (!item.hasAttribute("data-tooltip-origine")) {

        item.setAttribute(
          "data-tooltip-origine",
          item.getAttribute("data-tooltip") || ""
        );
      }

      const origine =
        item.getAttribute("data-tooltip-origine");

      // La roue crantée TechLab reste toujours accessible.
      // Tous les autres modules sont débloqués après identification.
      const bloquer = !ouvert && !estLibre(item);

      item.classList.toggle(
        "menu-item--verrouille",
        bloquer
      );

      if (bloquer) {

        item.setAttribute("aria-disabled", "true");

        item.setAttribute(
          "data-tooltip",
          "🔒 Saisis ton nom et ton prénom (" + origine + ")"
        );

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

    // -------------------------------------------------------------
    // Panneaux Son / Timer du mode fractionné
    // -------------------------------------------------------------

    ["noise-frame", "timer-frame"].forEach(function (id) {

      const f = document.getElementById(id);

      if (!f) return;

      const src = f.getAttribute("data-src");

      if (ouvert && src && !f.getAttribute("src")) {
        f.setAttribute("src", src);
      }

      if (!ouvert && f.getAttribute("src")) {
        f.removeAttribute("src");
      }

    });

    // -------------------------------------------------------------
    // Reverrouillage après déconnexion ou changement d'élève
    // -------------------------------------------------------------

    if (etatPrecedent === true && !ouvert) {

      document.querySelectorAll(".submenu").forEach(function (m) {
        m.classList.remove("show");
      });

      if (typeof window.modeFull === "function") {
        window.modeFull();
      }
    }

    etatPrecedent = ouvert;
  }

  // ---------------------------------------------------------------
  // Invitation à s'identifier lorsqu'un module est verrouillé
  // ---------------------------------------------------------------

  function inviter() {

    const home = document.getElementById("home-message");

    if (
      home &&
      home.style.display === "none" &&
      typeof window.modeFull === "function"
    ) {
      window.modeFull();
    }

    const form = document.getElementById("identite-eleve");
    const nom = document.getElementById("ie-nom");
    const etat = document.getElementById("ie-etat");

    if (etat && !etat.textContent.trim()) {

      etat.textContent =
        "Saisis ton nom et ton prénom pour accéder aux outils.";

      etat.className = "ie-etat info";
    }

    if (form) {

      form.classList.remove("identite-eleve--rappel");

      void form.offsetWidth;

      form.classList.add("identite-eleve--rappel");
    }

    if (nom && !nom.readOnly) {
      nom.focus();
    }
  }

  // ---------------------------------------------------------------
  // Blocage des clics sur les icônes verrouillées
  // ---------------------------------------------------------------

  const menu = document.querySelector(".menu");

  if (menu) {

    menu.addEventListener("click", function (e) {

      const item = e.target.closest(".menu-item");

      if (
        !item ||
        !item.classList.contains("menu-item--verrouille")
      ) {
        return;
      }

      e.preventDefault();
      e.stopImmediatePropagation();

      inviter();

    }, true);
  }

  // ---------------------------------------------------------------
  // Garde-fou sur les fonctions de chargement
  // ---------------------------------------------------------------

  [
    "loadInFrame",
    "loadGeoGebraClassic",
    "loadGeoGebra3D"
  ].forEach(function (nom) {

    const originale = window[nom];

    if (typeof originale !== "function") return;

    window[nom] = function (url) {

      // TechLab reste accessible avant identification.
      const techlab =
        nom === "loadInFrame" &&
        /(^|\/)techlab\//.test(String(url || ""));

      if (!estDeverrouille() && !techlab) {
        inviter();
        return undefined;
      }

      return originale.apply(this, arguments);
    };

  });

  // ---------------------------------------------------------------
  // Roue crantée : gestion du bouton écran plein
  // ---------------------------------------------------------------

  function majBoutonEcranPlein(fractionne) {

    const b = document.getElementById("btn-ecran-plein");

    if (b) {
      b.hidden = !fractionne;
    }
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

  window.addEventListener("mermoz:enseignant", appliquer);

  window.addEventListener("storage", function (e) {

    if (
      !e.key ||
      e.key === CLE_ELEVE ||
      e.key === "at_prof" ||
      e.key === CLE_SESSION ||
      e.key === CLE_PROF
    ) {
      appliquer();
    }

  });

  // ---------------------------------------------------------------
  // API publique
  // ---------------------------------------------------------------

  window.MermozVerrou = {
    estDeverrouille: estDeverrouille
  };

  // Application initiale des droits.
  appliquer();

})();
