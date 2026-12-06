/* Garde d'accès des pages de TechLab (hors accueil) : réservé à l'enseignant identifié.
   Sans connexion active dans cet onglet (voir acces.js), retour à l'accueil TechLab qui demande
   l'e-mail et le mot de passe. Les droits réels restent contrôlés côté Supabase (RLS). */
(function () {
  "use strict";
  var ok = false;
  try {
    ok = !!sessionStorage.getItem("mermoz_enseignant") && !!sessionStorage.getItem("techlab-auth");
  } catch (e) { ok = false; }
  if (!ok) {
    document.documentElement.style.display = "none";
    window.location.replace("index.html");
  }
})();
