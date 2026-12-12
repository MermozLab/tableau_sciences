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

  // Enseignant connecté à TechLab : nom et prénom du compte (métadonnées), à défaut
  // tirés d'une adresse « prenom.nom@… ». Champs modifiables (non verrouillés).
  function lireEnseignant() {
    try {
      const s = JSON.parse(sessionStorage.getItem("techlab-auth") || "null");
      const drapeau = JSON.parse(localStorage.getItem("mermoz_enseignant") || "null");
      const session = !!(s && s.access_token && sessionStorage.getItem("mermoz_enseignant"));
      // Sans session dans cet onglet : drapeau récent seulement (même règle que anti-triche.js).
      if (!session && !(drapeau && drapeau.t && Date.now() - drapeau.t < 4 * 60 * 60 * 1000)) return null;

      const meta = (session && s.user && s.user.user_metadata) || {};
      let nom = meta.nom || meta.family_name || "";
      let prenom = meta.prenom || meta.given_name || "";
      if (!nom || !prenom) {
        const email = (session && s.user && s.user.email) || (drapeau && drapeau.email) || "";
        const parties = email.split("@")[0].replace(/\d+$/, "").split(".");
        if (parties.length !== 2 || parties[0].length < 2 || !parties[1]) return null;
        const majuscule = t => t.replace(/(^|[-' ])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
        prenom = prenom || majuscule(parties[0]);
        nom = nom || parties[1].toUpperCase();
      }
      return { nom: nom, prenom: prenom, classe: "Enseignant", verifie: false };
    } catch (err) { return null; }
  }

  function lire() {
    const prof = lireEnseignant(); // prioritaire sur un élève resté en mémoire sur le poste
    if (prof) return prof;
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
    champ.dataset.identite = valeur;
    if (!verrouiller && champ.classList.contains("identite-verrouillee")) liberer(champ);
    if (verrouiller) {
      champ.readOnly = true;
      champ.title = AIDE;
      champ.classList.add("identite-verrouillee");
    }
  }

  function liberer(champ) {
    champ.readOnly = false;
    champ.removeAttribute("title");
    champ.classList.remove("identite-verrouillee");
  }

  // Plus personne d'identifié (« Changer d'élève ») : on vide ce qui avait été pré-rempli.
  function oublier() {
    ["nom-eleve", "prenom-eleve", "classe-eleve"].forEach(function (id) {
      const champ = document.getElementById(id);
      if (!champ || champ.dataset.identite === undefined) return;
      if (champ.value === champ.dataset.identite) champ.value = "";
      delete champ.dataset.identite;
      liberer(champ);
    });
  }

  function preremplir() {
    const e = lire();
    const date = document.getElementById("date-eleve");
    if (date && !date.value) date.value = dateDuJour();
    if (!e) { oublier(); return false; }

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
