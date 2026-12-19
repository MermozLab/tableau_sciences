/* =====================================================================
   choix-chapitre.js — menu déroulant « Chapitre » des comptes rendus
   (Tableur, PyLab, NumWorks)
   ---------------------------------------------------------------------
   Remplit <select id="chapitre-eleve"> avec la liste de « Moyenne par
   chapitre » : notation/chapitres-config.js (source unique, un chapitre
   ajouté là-bas apparaît ici sans autre modification).
   Pré-remplissage : quand l'élève clique sur un bouton d'outil dans un module
   (js/navigation.js), le chapitre du module est déposé dans localStorage
   (« mermoz_chapitre_demande », valable 2 min) ; le menu le sélectionne à
   l'ouverture de l'outil, ou aussitôt si l'outil est déjà ouvert. Un paramètre
   d'adresse ?chapitre=S02 est aussi accepté. L'élève peut toujours changer.
   Le PDF de l'outil est ensuite annexé au compte rendu du chapitre choisi
   (js/compte-rendu.js).
   API : window.MermozChapitre.section() → rubrique du compte rendu,
         ou null si aucun chapitre n'est choisi ;
         window.MermozChapitre.id() → identifiant choisi (« S02 ») ou "".
   ===================================================================== */
(function () {
  "use strict";
  const liste = document.getElementById("chapitre-eleve");
  if (!liste) return;
  const URL_CONFIG = new URL("../notation/chapitres-config.js", document.currentScript.src).href;
  const CLE = liste.dataset.memoire || "";   // clé localStorage : choix conservé si renseignée
  const CLE_DEMANDE = "mermoz_chapitre_demande";
  const VALIDITE_MS = 120000;
  let attente = "";                          // chapitre demandé, en attente de la liste

  function lire() {
    try { return CLE ? localStorage.getItem(CLE) || "" : ""; } catch (e) { return ""; }
  }
  function memoriser() {
    try { if (CLE) localStorage.setItem(CLE, liste.value); } catch (e) { /* stockage indisponible */ }
  }

  // Chapitre demandé par le module d'où l'outil a été ouvert (récent seulement)
  function lireDemande(brut) {
    try {
      const d = JSON.parse(brut);
      if (d && d.id && Date.now() - Number(d.t) < VALIDITE_MS) return String(d.id);
    } catch (e) { /* valeur illisible */ }
    return "";
  }

  function demandeInitiale() {
    try {
      const url = new URLSearchParams(location.search).get("chapitre");
      if (url) return url.toUpperCase();
    } catch (e) { /* adresse illisible */ }
    try { return lireDemande(localStorage.getItem(CLE_DEMANDE)); } catch (e) { return ""; }
  }

  function appliquer(id) {
    if (!id) return;
    const option = Array.from(liste.options).find(function (o) { return o.value === id; });
    if (!option) { attente = id; return; }   // liste pas encore remplie
    attente = "";
    if (liste.value === id) return;
    liste.value = id;
    liste.dispatchEvent(new Event("change", { bubbles: true }));   // mémorise le choix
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
    appliquer(attente);   // chapitre du module : prioritaire sur le choix mémorisé
  }

  const script = document.createElement("script");
  script.src = URL_CONFIG;
  script.onload = remplir;
  script.onerror = function () { liste.options[0].textContent = "Liste des chapitres indisponible"; };
  document.head.appendChild(script);

  liste.addEventListener("change", memoriser);

  attente = demandeInitiale();
  // Outil déjà ouvert : un clic dans le module change le chapitre sans recharger la page
  window.addEventListener("storage", function (evenement) {
    if (evenement.key === CLE_DEMANDE) appliquer(lireDemande(evenement.newValue));
  });

  window.MermozChapitre = {
    section: function () {
      const o = liste.value && liste.options[liste.selectedIndex];
      if (!o) return null;
      return { titre: "Chapitre", items: [{ label: o.parentNode.label, valeur: o.textContent }] };
    },
    id: function () { return liste.value || ""; },
    effacer: function () { liste.value = ""; memoriser(); }
  };
})();
