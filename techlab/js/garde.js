/* Garde d'accès des pages de TechLab (hors accueil) : réservé à l'enseignant identifié.
   Il faut, dans CET onglet, la session Supabase « techlab-auth » ET le drapeau « mermoz_enseignant »
   (posés tous deux par acces.js / enseignant.js, dans sessionStorage). Sinon : retour à l'accueil TechLab
   qui demande l'e-mail et le mot de passe. Les droits réels restent contrôlés côté Supabase (RLS). */
(function () {
  "use strict";
  var ok = false;
  try {
    var s = JSON.parse(sessionStorage.getItem("techlab-auth") || "null");
    ok = !!(s && s.access_token) && !!sessionStorage.getItem("mermoz_enseignant");
  } catch (e) { ok = false; }
  if (!ok) {
    document.documentElement.style.display = "none";
    window.location.replace("index.html");
  }
})();