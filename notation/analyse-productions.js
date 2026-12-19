/* ==========================================================================
   notation/analyse-productions.js — Valorisation des productions d'élèves
   (Tableur, PyLab, NumWorks ; GéoGébra si l'élève a écrit un commentaire)

   Le compte rendu PDF de ces outils contient désormais :
     • le chapitre choisi dans le menu déroulant (rubrique « Chapitre »),
     • un commentaire libre : démarche suivie et conclusion de l'élève.

   Une production est cotée comme une copie ordinaire (0 / 1 / 2 par question, note /10) :
     Q1  Réalisation (REA)   lue dans le PDF : programme exécuté, classeur avec formules et graphique…
     Q2  Démarche    (ANA)   cotée par l'IA d'après le commentaire de l'élève
     Q3  Conclusion  (VAL)   cotée par l'IA d'après le commentaire de l'élève
   La note /10 est ensuite rattachée au chapitre (composante « Productions », voir chapitres.js)
   où la composante vaut la moyenne de toutes les productions de l'élève sur ce chapitre ; elle valorise l'élève :
   elle compte dans la moyenne seulement si elle ne la fait pas baisser.

   Sans IA disponible (quota épuisé…), une pré-analyse locale propose une cotation prudente,
   toujours modifiable par l'enseignant.
   ========================================================================== */

/** Identifiant du pseudo-onglet qui regroupe les productions d'un chapitre (composante « o:productions »). */
export const ONGLET_PRODUCTIONS = "productions";
export const LIBELLE_PRODUCTIONS = "Productions des élèves — valorisation (Tableur, PyLab, NumWorks)";

/** Outils dont le compte rendu est une production à valoriser. */
export const OUTILS_PRODUCTION = ["tableur", "pylab", "numworks", "geogebra"];

const sansAccents = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const MOTS_VIDES = new Set(["dans", "avec", "pour", "elle", "elles", "sont", "cette", "comme", "mais", "donc", "leur", "leurs", "plus", "tout", "tous", "faire", "fait", "ainsi", "entre", "selon", "quel", "quelle", "dont", "sans", "sous", "vers", "chez", "etre", "avoir", "vous", "nous", "ils", "ont", "des", "les", "une", "calculs", "etudier"]);
const racines = s => new Set((sansAccents(s).match(/[a-z0-9]{4,}/g) || []).filter(m => !MOTS_VIDES.has(m)).map(m => m.slice(0, 5)));
const mots = s => (String(s || "").match(/[\p{L}\p{N}’'-]+/gu) || []);

/* ---------- Q1 : réalisation lue dans le PDF ---------- */

/** Cotation prudente de la réalisation. null = non lisible automatiquement (capture NumWorks). */
export function evaluerRealisation(outil, d) {
  d = d || {};
  if (outil === "pylab") {
    if (!String(d.programme || "").trim()) return { cotation: 0, justification: "Programme vide." };
    if (String(d.console || "").trim() || d.graphique) return { cotation: 2, justification: "Programme exécuté : un résultat s’affiche dans la console ou un graphique est produit. À vérifier avec la consigne." };
    return { cotation: 1, justification: "Programme saisi, mais aucun résultat visible (console vide, pas de graphique)." };
  }
  if (outil === "geogebra") {
    const n = (d.objets || []).length;
    if (!n) return { cotation: 0, justification: "Aucun objet construit." };
    if (d.figure) return { cotation: 2, justification: `Figure et construction présentes (${n} objet${n > 1 ? "s" : ""}). À vérifier avec la consigne.` };
    return { cotation: 1, justification: "Construction listée mais figure absente." };
  }
  if (outil === "tableur") {
    const f = (d.formules || []).length, g = d.graphiques || 0, t = d.feuilles || 0;
    if (!t && !f && !g) return { cotation: 0, justification: "Classeur vide." };
    if (f && g) return { cotation: 2, justification: `Tableau, ${f} formule${f > 1 ? "s" : ""} et ${g} graphique${g > 1 ? "s" : ""} : le calcul et la représentation sont présents. À vérifier avec la consigne.` };
    if (f) return { cotation: 1, justification: `Tableau et ${f} formule${f > 1 ? "s" : ""}, mais aucun graphique. À vérifier avec la consigne (un graphique était-il demandé ?).` };
    return { cotation: 1, justification: g ? "Tableau et graphique, mais aucune formule saisie (valeurs recopiées ou calculées à la main ?)." : "Tableau de données seul : ni formule ni graphique." };
  }
  return { cotation: null, justification: "Capture d’écran : à coter par l’enseignant (l’image n’est pas lue automatiquement). Question facultative : sans cotation, la note repose sur la démarche et la conclusion." };
}

/* ---------- Q2 / Q3 : commentaire libre de l'élève ---------- */

const RE_DEMARCHE = /\b(j['’]ai|on a|nous avons|d['’]abord|ensuite|puis|enfin|apr[eè]s|pour (?:cela|calculer|trouver|obtenir|tracer|faire|savoir|comparer)|saisi|entr[eé]|[eé]crit|tap[eé]|calcul[eé]|utilis[eé]|trac[eé]|construit|cr[eé][eé]|programme|formule|fonction|boucle|variable|tableau|colonne|ligne|cellule|graphique|courbe|touche|menu|instruction|[eé]tape|m[eé]thode)\b/gi;
const RE_CONCLUSION = /\b(donc|conclu\w*|on (?:constate|observe|remarque|voit|trouve|obtient)|je (?:constate|remarque|trouve|vois|conclus)|j['’]obtiens|r[eé]sultat|r[eé]ponse|cela (?:montre|prouve|signifie)|ce qui (?:montre|prouve|signifie)|en (?:r[eé]sum[eé]|conclusion)|finalement|interpr[eé]\w*|par cons[eé]quent|c['’]est pourquoi)\b/gi;

const compter = (re, t) => new Set((String(t).match(re) || []).map(x => x.toLowerCase())).size;

/**
 * Pré-analyse locale (secours sans IA) du commentaire de l'élève.
 * @param {string} commentaire texte libre de l'élève
 * @param {string} chapitre    intitulé du chapitre (ex. « Étudier des fonctions »), pour repérer un commentaire hors sujet
 */
export function evaluerCommentaireLocal(commentaire, chapitre = "") {
  const t = String(commentaire || "").trim();
  const n = mots(t).length;
  const note = " (pré-analyse locale, à vérifier)";
  if (!t) {
    return {
      demarche: { cotation: 0, justification: "Aucune explication de la démarche." + note },
      conclusion: { cotation: 0, justification: "Aucune conclusion rédigée." + note }
    };
  }
  const cDem = compter(RE_DEMARCHE, t), cCon = compter(RE_CONCLUSION, t);
  const lien = [...racines(chapitre)].some(r => racines(t).has(r));
  const chiffre = /\d/.test(t);

  const dem = n < 5 ? 0 : (n >= 15 && cDem >= 2) ? 2 : 1;
  let jd = dem === 0 ? "Explication trop courte pour décrire une démarche."
    : dem === 2 ? "La démarche est décrite (étapes, outils ou instructions cités)."
    : "Quelques éléments de démarche, mais peu précis : étapes, outil ou formules à détailler.";
  // Un vocabulaire éloigné du titre du chapitre n'abaisse pas la cotation (l'élève peut dire « formule » pour « fonction ») : simple alerte.
  if (dem > 0 && chapitre && !lien && !chiffre) jd += " Aucun mot du chapitre repéré : vérifier que le commentaire concerne bien ce chapitre.";

  let con = (cCon === 0 && n < 8) ? 0 : (cCon >= 1 && (chiffre || lien) && n >= 12) ? 2 : 1;
  const jc = con === 0 ? "Pas de conclusion identifiable."
    : con === 2 ? "Une conclusion est formulée et s’appuie sur le résultat obtenu."
    : cCon ? "Une conclusion est amorcée mais sans résultat chiffré ni lien clair avec la question." : "Pas de phrase de conclusion explicite (« donc », « on constate »…).";
  return { demarche: { cotation: dem, justification: jd + note }, conclusion: { cotation: con, justification: jc + note } };
}

/* ---------- Charge envoyée à l'IA (Edge Function « analyser-copie » ou IA de secours) ---------- */

const TOLERANCE = "Élève de Bac Pro : accepte des phrases simples ou maladroites (orthographe, vocabulaire) si l’idée est juste et liée au chapitre ; cote 0 si le texte est vide, hors sujet ou manifestement copié.";

/** Texte d'illustration de la production, borné, pour que l'IA vérifie la cohérence avec ce que l'élève affirme. */
export function extraitProduction(outil, d) {
  d = d || {};
  const borne = (s, n) => String(s || "").slice(0, n);
  if (outil === "pylab") return borne(d.programme, 1200) + (d.console ? "\n--- Console ---\n" + borne(d.console, 400) : "");
  if (outil === "tableur") return (d.formules || []).slice(0, 15).map(f => `${f.cellule} : ${f.formule} → ${f.resultat}`).join("\n");
  if (outil === "geogebra") return (d.objets || []).slice(0, 20).map(o => `${o.objet} — ${o.type} — ${o.definition}`).join("\n");
  return "";
}

/**
 * Charge IA d'une production : seules la démarche et la conclusion sont soumises (la réalisation est lue dans le PDF).
 * Aucune donnée personnelle (ni nom ni prénom) n'est envoyée.
 */
export function chargeProduction(c, chapitre, libelleOutil) {
  const d = c.outilDonnees || {};
  const titreChap = chapitre ? `${chapitre.id} — ${chapitre.titre}` : "chapitre non précisé";
  const qs = c.questions.filter(q => q.code === "Q2" || q.code === "Q3");
  return {
    domaine: chapitre ? chapitre.groupe : c.domaine,
    titre: `${titreChap} (${libelleOutil})`,
    niveau: c.niveau, filiere: c.filiere,
    contexte: `Production réalisée par l’élève avec l’outil « ${libelleOutil} » pour le chapitre « ${titreChap} ». ${d.resume || ""}`.trim(),
    problematique: `Chapitre ${titreChap} : l’élève explique sa démarche puis conclut.`,
    manipulation: extraitProduction(c.outil, d),
    questions: qs.map(q => ({ code: q.code, competence: q.competence, enonce: `${q.enonce} ${TOLERANCE}`, reponse: q.reponse }))
  };
}

/** Écrit dans les questions Q2 / Q3 la cotation et la justification (IA ou locale) ; respecte une cotation fixée à la main. */
export function appliquerCotationsProduction(c, { demarche, conclusion }, source = "ia") {
  const mises = { Q2: demarche, Q3: conclusion };
  for (const q of c.questions) {
    const r = mises[q.code];
    if (!r || q.manuel) continue;
    q.cotation = q.cotationIA = r.cotation;
    q.justification = r.justification || "";
    if (r.signal !== undefined) q.signal = !!r.signal;
  }
  c.analysePar = source === "ia" ? (c.analysePar || "IA") : "pré-analyse locale (sans IA)";
}

/** Commentaire pour l'élève accompagnant la note (version locale). */
export function commentaireProduction(c, note) {
  if (!note) return "";
  const r = note.total / note.max;
  const [q1, q2, q3] = ["Q1", "Q2", "Q3"].map(k => c.questions.find(q => q.code === k));
  const parts = [];
  parts.push(r >= 0.8 ? "Très belle production, bien expliquée." : r >= 0.5 ? "Production réussie : tu as fait l’essentiel." : r > 0 ? "Bon début, continue." : "Production à reprendre.");
  if (q2 && q2.cotation === 2) parts.push("Tu expliques clairement ta démarche.");
  else if (q2 && q2.cotation < 2) parts.push("Détaille davantage ta démarche : ce que tu as fait, dans quel ordre et avec quels outils.");
  if (q3 && q3.cotation === 2) parts.push("Ta conclusion répond à la question.");
  else if (q3 && q3.cotation < 2) parts.push("Termine par une phrase de conclusion avec le résultat (« donc… », « on constate que… »).");
  if (q1 && q1.cotation === 2 && parts.length < 3) parts.push("Ta réalisation est complète.");
  return parts.join(" ");
}

/* ---------- Rattachement au chapitre ---------- */

/** Chapitre choisi par l'élève dans son PDF, s'il existe dans la configuration ; sinon "". */
export function chapitreValide(id, chapitres) {
  return (chapitres || []).some(c => c.id === id) ? id : "";
}
