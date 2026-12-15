/* =====================================================================
   choix-chapitre.js — menu déroulant « Chapitre » des comptes rendus
   (Tableur, PyLab, NumWorks)
   ---------------------------------------------------------------------
   Remplit <select id="chapitre-eleve"> avec la liste de « Moyenne par
   chapitre » : notation/chapitres-config.js (source unique, un chapitre
   ajouté là-bas apparaît ici sans autre modification).
   API : window.MermozChapitre.section() → rubrique du compte rendu,
         ou null si aucun chapitre n'est choisi.
   ===================================================================== */
(function () {
  "use strict";
  const liste = document.getElementById("chapitre-eleve");
  if (!liste) return;
  const URL_CONFIG = new URL("../notation/chapitres-config.js", document.currentScript.src).href;
  const CLE = liste.dataset.memoire || "";   // clé localStorage : choix conservé si renseignée

  function lire() {
    try { return CLE ? localStorage.getItem(CLE) || "" : ""; } catch (e) { return ""; }
  }
  function memoriser() {
    try { if (CLE) localStorage.setItem(CLE, liste.value); } catch (e) { /* stockage indisponible */ }
  }

  function remplir() {
    const chapitres = (window.CHAPITRES_CONFIG && window.CHAPITRES_CONFIG.chapitres) || [];
    const groupes = new Map();
    chapitres.forEach(function (c) {
      if (!groupes.has(c.groupe)) {
        const g = document.createElement("optgroup");
        g.label = c.groupe;
        groupes.set(c.groupe, g);
        liste.appendChild(g);
      }
      const o = new Option(c.id + " — " + c.titre, c.id);
      groupes.get(c.groupe).appendChild(o);
    });
    liste.value = lire();
    if (liste.selectedIndex < 0) liste.value = "";
  }

  const script = document.createElement("script");
  script.src = URL_CONFIG;
  script.onload = remplir;
  script.onerror = function () { liste.options[0].textContent = "Liste des chapitres indisponible"; };
  document.head.appendChild(script);

  liste.addEventListener("change", memoriser);

  window.MermozChapitre = {
    section: function () {
      const o = liste.value && liste.options[liste.selectedIndex];
      if (!o) return null;
      return { titre: "Chapitre", items: [{ label: o.parentNode.label, valeur: o.textContent }] };
    },
    effacer: function () { liste.value = ""; memoriser(); }
  };
})();
