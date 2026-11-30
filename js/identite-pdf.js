/* =====================================================================
   identite-pdf.js — pré-remplissage de l'identité sur tous les comptes rendus
   ---------------------------------------------------------------------
   L'identité saisie et contrôlée sur l'accueil (js/identification-eleve.js,
   localStorage « mermoz_eleve ») est reportée automatiquement dans les
   champs #nom-eleve, #prenom-eleve et #classe-eleve (et #date-eleve du jour)
   de toutes les pages, y compris celles chargées après coup (SPA).

   - identité vérifiée dans la liste Supabase : nom et prénom verrouillés
     (lecture seule) pour éviter toute erreur ou usurpation ; la classe est
     verrouillée sauf si l'élève est rattaché à « Autre_classe » ;
   - identité non vérifiée (hors ligne) : champs pré-remplis mais modifiables.

   Chargé par js/anti-triche.js (présent sur toutes les pages) et importé par
   js/compte-rendu.js et js/impression-identifiee.js. Idempotent.
   API : window.MermozIdentite.lire() / .preremplir()
   ===================================================================== */
(function () {
  "use strict";
  if (window.MermozIdentite) return;

  const CLE = "mermoz_eleve";
  const CLASSE_DEFAUT = "Autre_classe";
  const AIDE = "Identité validée sur l'accueil de Mermoz Lab. Pour la changer, retourne à l'accueil (« Changer d'élève »).";

  function lire() {
    try {
      const e = JSON.parse(localStorage.getItem(CLE) || "null");
      if (e && e.nom && e.prenom) {
        return { nom: e.nom, prenom: e.prenom, classe: e.classe || "", verifie: e.verifie === true };
      }
    } catch (err) { /* stockage indisponible */ }
    return null;
  }

  function dateDuJour() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function poser(champ, valeur, verrouiller) {
    if (!champ) return;
    if (champ.value !== valeur) {
      champ.value = valeur;
      champ.dispatchEvent(new Event("input", { bubbles: true }));
      champ.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (verrouiller) {
      champ.readOnly = true;
      champ.title = AIDE;
      champ.classList.add("identite-verrouillee");
    }
  }

  function preremplir() {
    const e = lire();
    const date = document.getElementById("date-eleve");
    if (date && !date.value) date.value = dateDuJour();
    if (!e) return false;

    poser(document.getElementById("nom-eleve"), e.nom, e.verifie);
    poser(document.getElementById("prenom-eleve"), e.prenom, e.verifie);

    const classe = document.getElementById("classe-eleve");
    const classeConnue = e.classe && e.classe !== CLASSE_DEFAUT;
    if (classe) {
      if (classeConnue) poser(classe, e.classe, e.verifie);
      else if (!classe.value.trim()) poser(classe, e.classe, false); // « Autre_classe » : l'élève peut préciser
    }
    return true;
  }

  // Champ verrouillé reconnaissable sans reposer sur la couleur seule (curseur + infobulle)
  const style = document.createElement("style");
  style.textContent = "input.identite-verrouillee{cursor:not-allowed;border-style:dashed}";
  document.head.appendChild(style);

  window.MermozIdentite = { lire: lire, preremplir: preremplir };

  let attente = false;
  function planifier() {
    if (attente) return;
    attente = true;
    requestAnimationFrame(function () { attente = false; preremplir(); });
  }

  function demarrer() {
    preremplir();
    // Pages à fragments chargés dynamiquement : on remplit les champs dès qu'ils apparaissent.
    new MutationObserver(planifier).observe(document.body, { childList: true, subtree: true });
    window.addEventListener("storage", function (ev) { if (ev.key === CLE) preremplir(); });
    window.addEventListener("beforeprint", preremplir);
  }

  if (document.body) demarrer();
  else document.addEventListener("DOMContentLoaded", demarrer);
})();
