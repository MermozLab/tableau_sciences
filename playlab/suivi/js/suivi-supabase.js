// Suivi en direct : réservé à l'administrateur connecté à TechLab (même onglet).
// Aucun code à saisir ; le contrôle réel est fait par Supabase (fonction quiz_resultats_admin).

const SUIVI_ADMIN_EMAIL = "patrick.pruvost@ac-normandie.fr";

async function suiviClientAdmin() {

  // Pas de session TechLab dans l'onglet : rien à charger
  if (!sessionStorage.getItem("techlab-auth")) return null;

  try {
    // Le client TechLab renouvelle automatiquement la session (suivi > 1 h)
    const { sb } = await import("../../../techlab/js/supabase-client.js");
    const { data: { session } } = await sb.auth.getSession();
    const email = (session?.user?.email || "").toLowerCase();
    return email === SUIVI_ADMIN_EMAIL ? sb : null;
  } catch (e) {
    console.error("Suivi : session TechLab illisible", e);
    return null;
  }
}

// Récupère les sessions de quiz dont la date de début est comprise
// entre dateDebutISO (incluse) et dateFinISO (exclue).
async function suiviChargerSessions(dateDebutISO, dateFinISO) {

  const admin = await suiviClientAdmin();

  if (!admin) {
    window.location.replace("../index.html"); // page masquée aux autres utilisateurs
    return [];
  }

  document.body.style.display = "";

  const { data, error } = await admin.rpc("quiz_resultats_admin", {
    p_debut: dateDebutISO,
    p_fin: dateFinISO
  });

  if (error) {
    console.error("Suivi : lecture des sessions impossible", error);
    return null; // null = erreur, distinct d'une liste simplement vide
  }

  return data;
}
