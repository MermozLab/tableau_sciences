// Mode enseignant partagé par toutes les pages de TechLab (module ES).
// Source de vérité : la session Supabase « techlab-auth » (sessionStorage de l'onglet, partagée avec
// les iframes de même origine, donc avec l'accueil Mermoz Lab qui contient TechLab).
// Le drapeau « mermoz_enseignant » (sessionStorage) n'est qu'un indicateur lu par garde.js,
// verrou-menu.js et anti-triche.js ; il est aussi recopié dans localStorage pour les scripts qui
// le lisent encore là, mais il n'est jamais cru sans session Supabase active dans l'onglet.
import { sb } from "./supabase-client.js";

export const CLE_PROF = "mermoz_enseignant";

// Prévient l'accueil (verrou-menu.js) que l'état enseignant a changé
function prevenir() {
  const vus = new Set();
  [window.parent, window.top].forEach((w) => {
    try {
      if (w && w !== window && !vus.has(w)) { vus.add(w); w.dispatchEvent(new Event("mermoz:enseignant")); }
    } catch (e) { /* page ouverte hors de l'accueil */ }
  });
}

export function signaler(session) {
  const email = session?.user?.email || "";
  try { sessionStorage.setItem(CLE_PROF, JSON.stringify({ email })); } catch (e) { /* stockage indisponible */ }
  // copie persistante datée (autres onglets) : anti-triche.js ne la croit que quelques heures
  try { localStorage.setItem(CLE_PROF, JSON.stringify({ email, t: Date.now() })); } catch (e) { /* idem */ }
  prevenir();
}

export function effacer() {
  try { sessionStorage.removeItem(CLE_PROF); } catch (e) { /* idem */ }
  try { localStorage.removeItem(CLE_PROF); } catch (e) { /* idem */ }
  prevenir();
}

// Déconnexion : le drapeau est retiré d'abord (le menu se reverrouille même si le réseau échoue).
// scope « local » : ne ferme pas les sessions de l'enseignant sur d'autres postes.
export async function deconnecter() {
  effacer();
  try { await sb.auth.signOut({ scope: "local" }); } catch (e) { /* session locale déjà purgée */ }
}

export async function compteEnseignant() {
  const { data, error } = await sb.from("techlab_enseignants").select("user_id").maybeSingle();
  return !error && !!data;
}