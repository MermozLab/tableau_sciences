// Connexion Supabase — même projet que le parcours MLDS (« Playmaths-arcade »).
// Clé publique (publishable) : elle peut figurer dans le code ; la sécurité repose sur les règles RLS (supabase/techlab.sql).
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

export const SUPABASE_URL = "https://obsqakmhtvfuwnoxoksr.supabase.co";
export const SUPABASE_CLE = "sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu";

// Session de l'enseignant propre à l'onglet (sessionStorage) : fermer l'onglet ou le navigateur la supprime.
// Elle n'est jamais conservée dans localStorage : un élève ne retrouve donc jamais un poste « resté connecté ».
try { localStorage.removeItem("techlab-auth"); } catch (e) { /* ancienne session persistante effacée */ }

export const sb = createClient(SUPABASE_URL, SUPABASE_CLE, {
  auth: { persistSession: true, storage: window.sessionStorage, storageKey: "techlab-auth" }
});
