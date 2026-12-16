// notation/controle-id.js
// Contrôle des identifiants de copies PDF analysées par IA.
// Le blocage définitif (archive + alerte + note 0/10) est fait côté base par le trigger
// « zzz_notation_controle_id » ; ce module prépare l'id, détecte le doublon dès le dépôt
// (avant enregistrement) et relit la décision de la base.

const RE_ID = /^[0-9a-f]{8}$/;
const RE_ID_NOM_FICHIER = /(?:^|[^a-z])id[ _-]?([0-9a-f]{8})(?![0-9a-f])/i;

/** Id exploitable = 8 caractères hexadécimaux. Valeur lue dans le PDF d'abord, nom du fichier en secours. */
export function extraireIdCopie(idLu, nomFichier = "") {
  const v = String(idLu ?? "").trim().toLowerCase();
  if (RE_ID.test(v)) return v;
  const m = RE_ID_NOM_FICHIER.exec(nomFichier || "");
  return m ? m[1].toLowerCase() : null;
}
export const idValide = v => RE_ID.test(String(v ?? "").toLowerCase());

/* Comparaison d'identités : même logique que notation_controle_id_copie() côté SQL. */
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

export function identiteConnue(nom, prenom) { return !!(norm(prenom) && norm(nom)); }

export function memeIdentite(n1, p1, n2, p2) {
  const nn = norm(n1), np = norm(p1), an = norm(n2), ap = norm(p2);
  return (nn + np) === (an + ap)
    || (np === ap && nn && an && (nn.startsWith(an) || an.startsWith(nn)))
    || (nn === ap && np === an);
}

/** Id déjà archivé ? Renvoie la ligne de notation_pdf_ids ou null. */
export async function chercherIdArchive(supabase, id) {
  const { data, error } = await supabase
    .from("notation_pdf_ids")
    .select("pdf_id, copie_id, nom, prenom, nb_depots")
    .eq("pdf_id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Relit la décision de la base après enregistrement. */
export async function verifierApresEnregistrement(supabase, copieId) {
  const { data, error } = await supabase
    .from("notation_copies")
    .select("id, pdf_id, id_en_double, id_en_double_de, note_sur_10")
    .eq("id", copieId)
    .single();
  if (error) throw error;
  return { doublon: !!data.id_en_double, idCopie: data.pdf_id, deposePar: data.id_en_double_de || "", note: data.note_sur_10 };
}

/** L'enseignant lève le 0/10 (la note d'origine est restaurée par le trigger). */
export async function leverDoublon(supabase, copieId) {
  const { error } = await supabase.rpc("notation_lever_doublon", { p_copie: copieId });
  if (error) throw error;
}
