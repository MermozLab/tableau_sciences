/* ==========================================================================
   notation/analyse-parser.js — Lecture des comptes rendus PDF de Mermoz Lab
   (MathiLab, SciLab, …) : en-tête élève, titre du TD/TP, contexte professionnel,
   questions Q1…Qn avec leur compétence (APP/ANA/REA/VAL/COM), réponses de l'élève,
   problématique et auto-évaluation.
   Fonctionne dans le navigateur (pdf.js) comme sous Node (tests).
   ========================================================================== */

export const COMPETENCES = {
  APP: "S’approprier",
  ANA: "Analyser / Raisonner",
  REA: "Réaliser",
  VAL: "Valider",
  COM: "Communiquer"
};

const RE_BADGE = /\b(APP|ANA|REA|VAL|COM)\s+N\s?O\s?T\s?E\s+0\s+1\s+2\b/;
const RE_BADGE_G = /\b(APP|ANA|REA|VAL|COM)\s+N\s?O\s?T\s?E\s+0\s+1\s+2\b/g;
const RE_PIED = [
  /^id=[0-9a-f]+\s*$/i,
  /^https?:\/\/\S+(\s+\d+\/\d+)?\s*$/i,
  /^\d{1,2}\/\d{1,2}\/\d{4},?\s+\d{1,2}:\d{2}\b/,                                  // date/heure d'impression (« 17/12/2026, 08:57 »)
  /^\d+\s+sur\s+\d+\s*$/i,                                                          // pagination du navigateur (« 1 sur 2 »)
  /^\d+\s+sur\s+\d+\s+\d{1,2}\/\d{1,2}\/\d{4},?\s+\d{1,2}:\d{2}\b/i,               // pagination + date sur la même ligne
  /^MermozLab_\S*(\s+about:\S+)?\s*$/i,                                              // titre du document + URL (« MermozLab_… about:srcdoc »)
  /^about:(srcdoc|blank)\s*$/i,
  /^MathiLab\s+—\s+Mermoz Lab/i,
  /^SciLab\s+—\s+Mermoz Lab/i,
  /^PyLab\s+—\s+Mermoz Lab/i,
  /^B\s*A\s*R\s*[ÈE]\s*M\s*E\s*T\s*O\s*T\s*A\s*L\s*N\s*O\s*T\s*E\b/i,                                   // bloc « BARÈME TOTAL NOTE » du pied de page
  /^0\s*=\s*non trait[ée]\b/i,                        // « 0 = non traité · 1 = partiel · 2 = réussi …… / 10 …… / 20 »
  /^TOTAL\s+NOTE\s*$/i
];
/* Identifiant de pied de page « id=71d54f6b » (ajouté par js/id-pdf.js) : ne doit jamais faire partie d'une réponse. */
const RE_ID = /(?:^|\s)id\s*=\s*[0-9a-f]{6,}\b/i;
const RE_ID_G = /(?:^|\s)id\s*=\s*[0-9a-f]{6,}\b/gi;

/* Bloc de barème imprimé en bas du compte rendu : « BARÈME TOTAL NOTE 0 = non traité · 1 = partiel · 2 = réussi …… / 10 …… / 20 ».
   Il ne fait jamais partie d'une réponse : tout ce qui suit son début est supprimé. */
const RE_BAREME = /(?:^|\s)B\s*A\s*R\s*[ÈE]\s*M\s*E\s*T\s*O\s*T\s*A\s*L\s*N\s*O\s*T\s*E[\s\S]*$/i;   // tolérant aux lettres espacées par pdf.js (« B ARÈ M E TO TAL NO TE »)
const RE_BAREME_LEGENDE = /(?:^|\s)0\s*=\s*non\s+trait[ée]\s*[·.•-]?\s*1\s*=\s*partiel[\s\S]*$/i;

/* En-têtes / pieds de page ajoutés par le navigateur lors de l'impression en PDF (réglage « En-têtes et pieds de page ») :
   « 1 sur 2 17/12/2026, 08:57 » et « MermozLab_anti-triche_17122026 about:srcdoc ». Ils ne font jamais partie d'une réponse. */
const RE_ENTETE_NAVIGATEUR_G = /(?:^|\s)(?:\d+\s+sur\s+\d+\s+)?\d{1,2}\/\d{1,2}\/\d{4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?=\s|$)|(?:^|\s)MermozLab_\S*(?:\s+about:\S+)?|(?:^|\s)about:(?:srcdoc|blank)\b/gi;
const RE_LIGNE_PAGINATION = /^\d+\s+sur\s+\d+$/i;

/** Retire de n'importe quel texte les identifiants « id=xxxxxxxx », le bloc « BARÈME TOTAL NOTE… » et les lignes devenues vides. */
export function retirerIdPdf(texte) {
  return String(texte ?? "")
    .replace(RE_BAREME, "")
    .replace(RE_BAREME_LEGENDE, "")
    .split("\n")
    .map(l => l.replace(RE_ID_G, "").replace(RE_ENTETE_NAVIGATEUR_G, "").replace(/[ \t]+$/g, ""))
    .filter(l => !RE_LIGNE_PAGINATION.test(l.trim()))
    .filter((l, i, a) => l.trim() !== "" || a.length === 1)
    .join("\n")
    .trim();
}

const RE_QUESTION = /^(?:(Sujet\s+[ABC])\s*[—–-]\s*)?Q\s?(\d+)\s*[.)]\s*(.*)$/i;
const TERMINAISON = /[.?!:;…)»"]\s*$/;

/* ---------- 1. Extraction des lignes (pdf.js) ---------- */

/** Regroupe en mots les lettres espacées d'un titre (« G É O M É T R I E »). */
function recollerLettresEspacees(s) {
  const t = s.split(" ");
  const sortie = [];
  let run = [];
  const vider = () => {
    if (run.length >= 3) sortie.push(run.join(""));
    else sortie.push(...run);
    run = [];
  };
  for (const m of t) {
    if (m.length === 1 && m !== "—" && m !== "–" && m !== "-") run.push(m);
    else { vider(); sortie.push(m); }
  }
  vider();
  return sortie.join(" ");
}

/* ---------- 1 bis. Réparation des mots coupés par pdf.js ----------
   Les PDF imprimés par le navigateur (notamment via l'anti-triche) contiennent parfois des espaces parasites
   dans les titres à lettres espacées : « N OM », « PRÉ N OM », « AP P », « N OTE », « P RO B LÉM AT IQUE »,
   « ALG ÈB R E — T D0 2 », « Mathém atiques », « 1 7 /1 2 /2 02 6 ». Sans réparation, la ligne NOM/PRÉNOM et les
   badges de compétence (APP NOTE 0 1 2…) ne sont pas reconnus : élève « — () » et « compétence non détectée ». */
const MOTS_CONNUS = [
  "NOM", "PRÉNOM", "CLASSE", "DATE", "NOTE", "TOTAL", "BARÈME", "PROBLÉMATIQUE",
  "APP", "ANA", "REA", "VAL", "COM",
  "ALGÈBRE", "GÉOMÉTRIE", "STATISTIQUES", "PROBABILITÉS", "AUTOMATISMES",
  "CHIMIE", "PHYSIQUE", "MÉCANIQUE", "ACOUSTIQUE", "OPTIQUE", "ÉLECTRICITÉ", "THERMODYNAMIQUE",
  "Mathématiques", "Compte-rendu", "généré", "Contexte", "professionnel", "Manipulation", "Auto-évaluation"
];
const sansAccent = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const MOTS_INDEX = new Map(MOTS_CONNUS.map(m => [sansAccent(m).toLowerCase(), m]));
const EST_MAJ = s => s === s.toUpperCase() && /[A-ZÀ-Ý]/.test(s);

/** Recolle les fragments d'un mot connu (au moins 2 fragments) : « PRÉ N OM » → « PRÉNOM ». */
export function reparerMotsCoupes(texte) {
  const t = String(texte ?? "").split(" ");
  if (t.length < 2) return String(texte ?? "");
  const sortie = [];
  for (let i = 0; i < t.length;) {
    let trouve = false;
    for (let n = Math.min(6, t.length - i); n >= 2 && !trouve; n--) {
      const frag = t.slice(i, i + n);
      if (frag.some(f => f === "")) continue;
      const colle = frag.join("");
      const mot = MOTS_INDEX.get(sansAccent(colle).toLowerCase());
      if (!mot) continue;
      // un mot connu en capitales n'est recollé que si tous les fragments sont en capitales (évite de toucher au texte de l'élève)
      if (EST_MAJ(mot) && !frag.every(f => EST_MAJ(f.replace(/[^A-Za-zÀ-ÿ]/g, "") || "A"))) continue;
      sortie.push(mot);
      i += n;
      trouve = true;
    }
    if (!trouve) { sortie.push(t[i]); i++; }
  }
  return sortie.join(" ");
}

/** Répare une cellule : mots connus, code « T D0 2 » → « TD02 », date « 1 7 /1 2 /2 02 6 » → « 17/12/2026 » (en-tête seulement). */
function reparerCellule(c) {
  let s = reparerMotsCoupes(c);
  s = s.replace(/([—–-]\s*)T\s*([DP])\s*(\d(?:\s?\d){0,2})(?=\s|$)/, (m, a, b, d) => `${a}T${b}${d.replace(/\s/g, "")}`);
  if (/g[ée]n[ée]r[ée]\s+le\b/i.test(s)) s = s.replace(/(g[ée]n[ée]r[ée]\s+le\s+)([\d\s/]+)$/i, (m, a, d) => a + d.replace(/\s+/g, ""));
  return s;
}

/** Lit toutes les pages et renvoie une liste de lignes { texte, cellules[] }. */
export async function lignesDepuisPdf(doc) {
  const lignes = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const contenu = await page.getTextContent();
    const items = contenu.items
      .filter(i => typeof i.str === "string" && i.str.trim() !== "")
      .map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }))
      .sort((a, b) => b.y - a.y || a.x - b.x);

    const rangees = [];
    for (const it of items) {
      const r = rangees[rangees.length - 1];
      if (r && Math.abs(r.y - it.y) <= 5) r.items.push(it);
      else rangees.push({ y: it.y, items: [it] });
    }
    for (const r of rangees) {
      r.items.sort((a, b) => a.x - b.x);
      const cellules = [];
      let courant = null;
      for (const it of r.items) {
        if (courant && it.x - courant.fin < 4) {          // même mot ou même cellule
          const colle = it.x - courant.fin < 0.5;
          courant.s += (colle ? "" : " ") + it.s;
          courant.fin = it.x + it.w;
        } else {
          courant = { s: it.s, x: it.x, fin: it.x + it.w };
          cellules.push(courant);
        }
      }
      const cs = cellules.map(c => reparerCellule(recollerLettresEspacees(c.s.replace(/\s+/g, " ").trim())));
      lignes.push({ texte: cs.join(" ").replace(/\s+/g, " ").trim(), cellules: cs, xs: cellules.map(c => c.x), page: p });
    }
  }
  return lignes;
}

/* ---------- 2. Analyse de la structure ---------- */

const nettoyer = s => (s || "").replace(/\s+/g, " ").trim();

function niveauDepuis(texte) {
  const t = (texte || "").toLowerCase();
  if (/\b(2nde|2de|seconde)\b/.test(t) || /^2[a-z]/.test(t)) return "2nde";
  if (/\b(1ère|1ere|1re|première|premiere)\b/.test(t) || /^1[a-z]/.test(t)) return "1ère";
  if (/\b(tle|terminale|term)\b/.test(t) || /^t[a-z]/.test(t)) return "Terminale";
  return "";
}

function dateISO(s) {
  const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
  const l = /(\d{1,2})(?:er)?\s+([a-z]+)\s+(\d{4})/.exec(sansAccent(s || "").toLowerCase());
  if (l && MOIS.includes(l[2])) return `${l[3]}-${String(MOIS.indexOf(l[2]) + 1).padStart(2, "0")}-${l[1].padStart(2, "0")}`;
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || "");
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}

/** Nom, prénom, id lus dans le nom de fichier MermozLab_Nom_Prénom_id…pdf (secours). */
function depuisNomFichier(nom) {
  const m = /^MermozLab_([^_]+)_([^_]+)_id[_=]?([0-9a-f]+)/i.exec(nom || "");
  return m ? { nom: m[1], prenom: m[2], pdfId: m[3] } : {};
}

/* ---------- Comptes rendus « outil » : PyLab (programme Python), GéoGébra, NumWorks ----------
   Pas de questions Q1…Qn : une seule réalisation à coter (compétence « Réaliser » par défaut),
   à rattacher à un chapitre et à un onglet dans l'analyse. */
export const OUTILS = {
  tableur: "Réalisation sous tableur",
  pylab: "Programme Python (PyLab)",
  geogebra: "Réalisation GéoGébra",
  numworks: "Écran de la calculatrice NumWorks"
};

function detecterOutil(L) {
  const t = L.map(l => l.texte).join("\n");
  if (/R[ée]alisation sous tableur/i.test(t)) return "tableur";
  if (/PYTHON\s*[—–-]\s*PROGRAMME/i.test(t) || (/^PyLab\b/im.test(t) && /[ÉE]diteur Python/i.test(t))) return "pylab";
  if (/G[ÉE]OG[ÉE]BRA/i.test(t) && /R[ée]alisation sous/i.test(t)) return "geogebra";
  if (/NUMWORKS/i.test(t) && /[ÉE]cran de la calculatrice/i.test(t)) return "numworks";
  return "";
}

/* Chapitre choisi par l'élève dans le menu déroulant du compte rendu (Tableur, PyLab, NumWorks) :
   rubrique « Chapitre » dont la valeur est « A03 — Étudier des fonctions ». Renvoie l'identifiant (« A03 »). */
function lireChapitreEleve(lignes) {
  const i = lignes.findIndex(l => /^Chapitre$/i.test(l.texte));
  if (i < 0) return "";
  for (const l of lignes.slice(i + 1, i + 4)) {
    const m = /(?:^|\s)((?:AL|[ACGSEMOT])\d{1,2})\s*[—–-]\s*\S/.exec(l.texte);
    if (m) return m[1].toUpperCase();
  }
  return "";
}

/* Questions cotées d'une production : la réalisation (lue dans le PDF) puis, si l'élève les a écrites,
   la démarche et la conclusion (zone de commentaire libre). Même barème 0 / 1 / 2 que les autres copies. */
export const ENONCES_PRODUCTION = {
  demarche: "Démarche : l’élève explique ce qu’il a fait et pourquoi (étapes, outil, formules ou instructions utilisées).",
  conclusion: "Conclusion : l’élève interprète le résultat obtenu et répond à la question posée par le chapitre."
};

function questionsProduction(outil, reponseRealisation, commentaire) {
  const com = String(commentaire || "").trim();
  const q1 = { code: "Q1", numero: 1, sujet: "", competence: "REA", enonce: `Réalisation — ${OUTILS[outil]}`, reponse: reponseRealisation };
  if (outil === "geogebra" && !com) return [q1];      // le compte rendu GéoGébra n'a pas (encore) de zone de commentaire
  return [
    q1,
    { code: "Q2", numero: 2, sujet: "", competence: "ANA", enonce: ENONCES_PRODUCTION.demarche, reponse: com },
    { code: "Q3", numero: 3, sujet: "", competence: "VAL", enonce: ENONCES_PRODUCTION.conclusion, reponse: com }
  ];
}

function lireOutil(outil, lignesOutil, res) {
  // Commentaire libre de l'élève (fin du compte rendu) : isolé pour ne pas se mêler à la console.
  const iCom = lignesOutil.findIndex(l => /^Commentaire de l.élève sur sa production/i.test(l.texte));
  const L = iCom >= 0 ? lignesOutil.slice(0, iCom) : lignesOutil;
  const commentaire = iCom >= 0 ? lignesOutil.slice(iCom + 1).map(l => l.texte).join("\n").trim() : "";
  const idx = re => L.findIndex(l => re.test(l.texte));
  res.outil = outil;
  res.titre = OUTILS[outil];
  res.chapitreEleve = lireChapitreEleve(L);
  let reponse = "";
  let resume = "";
  if (outil === "pylab") {
    const iProg = idx(/^[ÉE]diteur Python/i), iRes = idx(/^R[ée]sultat\s*[—–-]\s*Console/i), iGraph = idx(/^Graphique$/i);
    const finProg = iRes >= 0 ? iRes : iGraph >= 0 ? iGraph : L.length;
    const prog = iProg >= 0 ? L.slice(iProg + 1, finProg).map(l => l.texte) : [];
    const cons = iRes >= 0 ? L.slice(iRes + 1, iGraph > iRes ? iGraph : L.length).map(l => l.texte) : [];
    const consVide = !cons.length || cons.every(x => /^\(console vide\)$/i.test(x));
    res.outilDonnees = { programme: prog.join("\n"), console: consVide ? "" : cons.join("\n"), graphique: iGraph >= 0 };
    reponse = `Programme :\n${prog.join("\n") || "(vide)"}\n\nConsole : ${consVide ? "(vide)" : "\n" + cons.join("\n")}\n\nGraphique : ${iGraph >= 0 ? "oui" : "non"}`;
    resume = `Programme Python de ${prog.length} ligne(s)${consVide ? ", console vide" : ", résultat affiché dans la console"}${iGraph >= 0 ? ", graphique produit" : ""}.`;
  } else if (outil === "geogebra") {
    const iCons = idx(/^Construction$/i);
    const objets = [];
    if (iCons >= 0) {
      for (const l of L.slice(iCons + 1)) {
        if (/^Objet\b/i.test(l.texte)) continue;
        if (l.cellules.length >= 3) objets.push({ objet: l.cellules[0], type: l.cellules[1], definition: l.cellules[2], valeur: l.cellules[3] || "" });
      }
    }
    res.outilDonnees = { figure: idx(/^Figure$/i) >= 0, objets };
    reponse = `Figure : ${res.outilDonnees.figure ? "oui" : "non"}\nConstruction (${objets.length} objet${objets.length > 1 ? "s" : ""}) :\n` +
      (objets.map(o => `${o.objet} — ${o.type} — ${o.definition} — ${o.valeur}`).join("\n") || "(aucun objet)");
    resume = `Figure GéoGébra de ${objets.length} objet(s) construit(s)${res.outilDonnees.figure ? ", figure présente" : ""}.`;
  } else if (outil === "tableur") {
    // Sections du PDF : « Feuille « … » » (tableaux), « Graphique n », « Objets insérés », « Formules saisies »
    const iForm = idx(/^Formules saisies/i);
    const formules = [];
    if (iForm >= 0) {
      for (const l of L.slice(iForm + 1)) {
        if (/^(Cellule|…)/.test(l.texte)) continue;
        if (l.cellules.length >= 3) formules.push({ cellule: l.cellules[0], formule: l.cellules[1], resultat: l.cellules[2] });
      }
    }
    const feuilles = L.filter(l => /^Feuille\s*«/i.test(l.texte)).length;
    const graphiques = L.filter(l => /^Graphique\s+\d+/i.test(l.texte)).length;
    const objets = idx(/^Objets insérés/i) >= 0;
    res.outilDonnees = { feuilles, formules, graphiques, objets };
    reponse = `Tableaux : ${feuilles}\nFormules saisies : ${formules.length}\n` +
      (formules.slice(0, 15).map(f => `${f.cellule} : ${f.formule} → ${f.resultat}`).join("\n") || "(aucune formule)") +
      `\nGraphiques : ${graphiques}${objets ? "\nObjets insérés : oui" : ""}`;
    resume = `Classeur de ${feuilles} tableau(x), ${formules.length} formule(s), ${graphiques} graphique(s).`;
  } else {
    res.outilDonnees = {};
    reponse = "(capture d’écran de la calculatrice : à consulter dans le PDF)";
    resume = "Capture d’écran de la calculatrice NumWorks (image non lue automatiquement).";
    res.avertissements.push("Capture d’écran NumWorks : le contenu de l’image n’est pas lu automatiquement ; la réalisation reste à coter vous-même (la démarche et la conclusion de l’élève sont cotées).");
  }
  res.outilDonnees.commentaire = commentaire;
  res.outilDonnees.resume = resume;
  if (commentaire) res.avertissements = res.avertissements.filter(a => !/Aucune question détectée/.test(a));
  res.questions = questionsProduction(outil, reponse, commentaire);
}

/* ---------- Annexes du compte rendu d'un module (documents d'outils, voir js/compte-rendu.js) ---------- */

const RE_TITRE_ANNEXE = /^Annexe\s+\d+\s*[—–-]\s*(.+)$/i;

/** Lignes situées après « Annexes au compte rendu » → [{ titre, lignes }], une entrée par « Annexe n — titre ». */
function decouperAnnexes(lignes) {
  const annexes = [];
  for (const l of lignes) {
    const m = RE_TITRE_ANNEXE.exec(l.texte);
    if (m) { annexes.push({ titre: nettoyer(m[1]), lignes: [] }); continue; }
    if (!annexes.length || /^Document imprim[ée] le\b/i.test(l.texte)) continue;
    annexes[annexes.length - 1].lignes.push(l);
  }
  return annexes;
}

/** Outil d'une annexe, d'après son titre (celui du compte rendu de l'outil) puis son contenu. */
function outilDeAnnexe(annexe) {
  const t = annexe.titre;
  if (/tableur/i.test(t)) return "tableur";
  if (/python|pylab/i.test(t)) return "pylab";
  if (/g[ée]og[ée]bra/i.test(t)) return "geogebra";
  if (/numworks|calculatrice/i.test(t)) return "numworks";
  const texte = annexe.lignes.map(l => l.texte).join("\n");
  if (/^[ÉE]diteur Python/im.test(texte)) return "pylab";
  if (/^Feuille\s*«/im.test(texte) || /^Formules saisies/im.test(texte)) return "tableur";
  if (/^Construction$/im.test(texte)) return "geogebra";
  return "";
}

/**
 * Analyse une annexe comme une production d'outil (même lecture que le PDF de l'outil : réalisation, chapitre,
 * commentaire de l'élève). Renvoie null si l'outil n'est pas reconnu.
 */
export function analyserAnnexe(annexe, nomFichier = "") {
  const outil = outilDeAnnexe(annexe);
  if (!outil) return null;
  const res = analyserLignes(annexe.lignes, nomFichier, { outil });
  res.titreAnnexe = annexe.titre;
  return res;
}

/* ---------- Comptes rendus « Activités Puzzle » : questions sans « Q1. » ----------
   Chaque question est repérée par son badge « COM NOTE » (les cases 0 1 2 sont dessinées, sans texte). */
const RE_BADGE_SEUL = /^(.*?)\s*\b(APP|ANA|REA|VAL|COM)\s+N\s?O\s?T\s?E(?:\s+0\s+1\s+2)?\s*$/;
const RE_FIN_QUESTIONS = /^(R[ée]sum[ée] du T[DP]|Auto-?[ée]valuation|B\s*A\s*R\s*[ÈE]\s*M\s*E)\b/i;

/* Titres de fiche : jamais ponctués, la réponse de l'élève commence à la ligne suivante. */
const RE_TITRE_FICHE = /^(?:Fiche\s+[A-Z]|Synth[èe]se)\s*[—–-]/;

/* PDF sans texte (OCR ou IA) : les cases 0 1 2 laissent des caractères parasites après « NOTE » (« NOTE OOO », « NOTE ] ] »)
   et le sigle est souvent mal lu (« (aga) ») ou perdu. */
const RE_BADGE_SCAN = /^(.*?)\s*(?:(?:\b(APP|ANA|REA|VAL|COM)\b|[([{]\s*[A-Za-z]{1,4}\s*[)\]}])[\s)\]}|*]*)?\bNOTE\b(?:[^A-Za-zÀ-ÿ]|\b[OoIl]{1,6}\b)*$/;
const nettoyerLigneScan = t => t.replace(/^[\s|\[\]#*>_]+/, "").replace(/\*\*/g, "").trim();

function lireQuestionsSansNumero(L, scan = "") {
  const questions = [];
  let q = null, phase = "";
  let precedente = "";          // dernière ligne lue : énoncé d'un badge seul sur sa ligne (PDF sans texte)
  for (const l of L) {
    const texte = scan ? nettoyerLigneScan(l.texte) : l.texte;
    if (!texte) continue;
    if (RE_FIN_QUESTIONS.test(texte)) { if (q) break; else continue; }
    const b = (scan ? RE_BADGE_SCAN : RE_BADGE_SEUL).exec(texte);
    if (b && scan && !b[1] && precedente) {      // l'OCR a placé le badge sous la 1re ligne de l'énoncé
      if (q && q.reponse[q.reponse.length - 1] === precedente) q.reponse.pop();
      b[1] = precedente;
    }
    precedente = b ? "" : texte;
    if (b && b[1]) {
      const sujet = (/^Sujet\s+[ABC]\b/i.exec(b[1]) || [""])[0];
      q = { code: `Q${questions.length + 1}`, numero: questions.length + 1, sujet, competence: b[2] || "", enonce: b[1], reponse: [] };
      questions.push(q);
      phase = sujet || RE_TITRE_FICHE.test(b[1]) || TERMINAISON.test(b[1]) ? "reponse" : "enonce";
      continue;
    }
    if (!q) continue;
    const pb = /^Probl[ée]matique\s*:\s*(.+)$/i.exec(texte);
    if (pb && !q.reponse.length) { q.problematique = pb[1]; phase = "reponse"; continue; }
    if (phase === "enonce") {
      q.enonce += " " + texte;
      precedente = "";
      if (TERMINAISON.test(texte)) phase = "reponse";
      continue;
    }
    q.reponse.push(texte);
  }
  const lues = questions.map(x => {
    let reponse = retirerIdPdf(x.reponse.join("\n"));
    if (/^\(pas de r[ée]ponse saisie\)$/i.test(reponse)) reponse = "";
    const enonce = x.problematique ? `${x.enonce} — Problématique : ${x.problematique}` : x.enonce;
    return { ...x, enonce: nettoyer(enonce), reponse };
  });
  // L'élève a traité son sujet : les questions générales restées vides ne le pénalisent pas (non comptées).
  if (lues.some(x => x.sujet && x.reponse)) lues.forEach(x => { if (!x.sujet && !x.reponse) x.facultatif = true; });
  return lues;
}

/* ---------- Ancien format : « Fiche puzzle — <thème> » placées après le « Résumé du TD » ----------
   Sans « Sujet A/B/C » dans le titre, la lettre suit l'ordre des fiches (1re = A, 2e = B, 3e = C). */
const RE_FICHE = /^Fiche puzzle\s*[—–-]\s*(.+)$/i;
const RE_SYNTHESE = /^Synth[èe]se puzzle\b/i;
const RE_VIDE = /^\(pas de r[ée]ponse(?: saisie)?\)$/i;

function lireFichesPuzzle(L) {
  const debut = L.findIndex(l => RE_FICHE.test(l.texte));
  if (debut < 0) return { fiches: [], synthese: "", reste: L };
  let fin = L.findIndex((l, i) => i > debut && /^(Auto-?[ée]valuation|B\s*A\s*R\s*[ÈE]\s*M\s*E)\b/i.test(l.texte));
  if (fin < 0) fin = L.length;
  const blocs = [];
  for (const l of L.slice(debut, fin)) {
    const m = RE_FICHE.exec(l.texte);
    if (m) blocs.push({ titre: nettoyer(m[1]), lignes: [] });
    else if (RE_SYNTHESE.test(l.texte)) blocs.push({ synthese: true, lignes: [] });
    else if (blocs.length) blocs[blocs.length - 1].lignes.push(l.texte);
  }
  const reponse = b => { const r = retirerIdPdf(b.lignes.join("\n")); return RE_VIDE.test(r) ? "" : r; };
  const fiches = blocs.filter(b => !b.synthese).map((b, i) => {
    const s = /\bSujet\s+([ABC])\b/i.exec(b.titre);
    return { lettre: s ? s[1].toUpperCase() : "ABC"[i] || "?", titre: b.titre, reponse: reponse(b) };
  });
  const syn = blocs.find(b => b.synthese);
  return { fiches, synthese: syn ? reponse(syn) : "", reste: [...L.slice(0, debut), ...L.slice(fin)] };
}

/** Ajoute à la copie les fiches puzzle traitées par l'élève et la classe en « Sujet X ». */
function ajouterFichesPuzzle(res, { fiches, synthese }) {
  const traitees = fiches.filter(f => f.reponse);
  if (!traitees.length) return;
  const ajouter = (sujet, competence, enonce, reponse) => {
    const numero = res.questions.length + 1;
    res.questions.push({ code: `Q${numero}`, numero, sujet, competence, enonce, reponse });
  };
  // Questions générales restées vides : non comptées, l'élève a traité le puzzle
  res.questions.forEach(x => { if (!x.sujet && !x.reponse) x.facultatif = true; });
  traitees.forEach(f => ajouter(`Sujet ${f.lettre}`, "REA", `Sujet ${f.lettre} — Fiche puzzle : ${f.titre}`, f.reponse));
  if (synthese) ajouter(`Sujet ${traitees[0].lettre}`, "COM", "Synthèse puzzle (Séance 2)", synthese);
  res.problematique = `Sujet ${traitees[0].lettre} — Fiche puzzle : ${traitees[0].titre}`;
  if (traitees.length > 1) res.avertissements.push(`Plusieurs fiches puzzle remplies : copie classée au sujet ${traitees[0].lettre}.`);
}

/** Ligne « sigle … ✔ » de l'auto-évaluation : le niveau est la colonne 0 / 1 / 2 la plus proche de la coche. */
function lireAutoEvaluation(L, iAuto) {
  const lignes = [];
  let colonnes = null;
  for (let i = iAuto + 1; i < L.length; i++) {
    if (/^Radar/i.test(L[i].texte)) break;
    const c = L[i].cellules, xs = L[i].xs || [];
    if (/^DOMAINE\b/i.test(L[i].texte)) {
      const pos = ["0", "1", "2"].map(n => xs[c.lastIndexOf(n)]);
      if (pos.every(Number.isFinite)) colonnes = pos;
      continue;
    }
    const k = c.findIndex(x => COMPETENCES[x]);
    if (k < 0) continue;
    const marque = c[c.length - 1];
    let niveau = parseInt(marque, 10);
    const coche = /^[✔✓✗✕xX]$/.test(marque);
    const tiret = /^[—–-]$/.test(marque);
    if (coche && colonnes) {
      const x = xs[c.length - 1];
      niveau = colonnes.reduce((best, col, n) => Math.abs(col - x) < Math.abs(colonnes[best] - x) ? n : best, 0);
    }
    // Compétence non renseignée (« — », ou aucune case cochée dans le tableau 0 / 1 / 2) : notée 0
    const nonCochee = tiret || (colonnes && !coche && !Number.isFinite(niveau));
    if (nonCochee) niveau = 0;
    if (!Number.isFinite(niveau) && !(k === 1 && c.length >= 4)) continue;   // lignes déjà lues auparavant : conservées
    let capacite = c.slice(k + 1, coche || tiret || /^[012]$/.test(marque) || !nonCochee ? -1 : undefined).join(" ");
    if (!capacite) capacite = [L[i - 1], L[i + 1]].filter(v => v && v.cellules.length === 1).map(v => v.texte).join(" ");
    lignes.push({ sigle: c[k], capacite, niveau });
  }
  return lignes;
}

/** Ordre habituel des compétences des questions Q1…Q5 des TD MathiLab (repris du tableau d'auto-évaluation). */
const ORDRE_MATHILAB = ["APP", "REA", "ANA", "VAL", "COM"];

/** options.scan : "ia" | "ocr" quand le PDF n'a pas de couche texte (lignes issues de analyse-scan.js). */
export function analyserLignes(lignes, nomFichier = "", options = {}) {
  const scan = options.scan || "";
  lignes = lignes.map(l => {   // réparation idempotente des mots coupés (aussi pour des lignes fournies sans passer par lignesDepuisPdf)
    const cellules = l.cellules.map(reparerCellule);
    return { ...l, cellules, texte: cellules.join(" ").replace(/\s+/g, " ").trim() };
  });
  const fich = depuisNomFichier(nomFichier);
  // l'id est lu d'abord (n'importe où dans une ligne), puis retiré de toutes les lignes avant l'analyse
  const idTrouve = lignes.map(l => /(?:^|\s)id\s*=\s*([0-9a-f]{6,})\b/i.exec(l.texte)).find(Boolean);
  const sansId = lignes
    .map(l => RE_ID.test(l.texte)
      ? { ...l, texte: l.texte.replace(RE_ID_G, "").trim(),
          cellules: l.cellules.map(c => c.replace(RE_ID_G, "").trim()).filter(Boolean) }
      : l)
    .filter(l => l.texte !== "");
  const Lcomplet = sansId.filter(l => !RE_PIED.some(re => re.test(l.texte)));
  // Les « Annexes au compte rendu » (documents Tableur, NumWorks, PyLab… joints au module par js/compte-rendu.js)
  // sont écartées de l'analyse du module (sinon il serait pris pour une production d'outil) et renvoyées dans
  // res.annexes : chacune est ensuite analysée comme une production (analyserAnnexe), valorisée dans « Productions ».
  const iAnnexes = Lcomplet.findIndex(l => /^Annexes\s+au\s+compte[\s-]rendu$/i.test(l.texte));
  const L = iAnnexes >= 0 ? Lcomplet.slice(0, iAnnexes) : Lcomplet;
  const res = {
    annexes: iAnnexes >= 0 ? decouperAnnexes(Lcomplet.slice(iAnnexes + 1)) : [],
    outil: "", outilDonnees: null,
    matiere: "", domaine: "", codeTd: "", titre: "", niveau: "", classe: "",
    nom: fich.nom || "", prenom: fich.prenom || "", dateCopie: "", pdfId: fich.pdfId || "",
    filiere: "", contexte: "", manipulation: "", problematique: "",
    questions: [], autoevaluation: [], avertissements: []
  };
  if (idTrouve) res.pdfId = idTrouve[1];

  // --- En-tête : matière, domaine, titre
  const iNom = L.findIndex(l => /^NOM\b/.test(l.texte) && /PR[ÉE]NOM/.test(l.texte));
  const entete = L.slice(0, iNom >= 0 ? iNom : 8);
  for (let i = 0; i < entete.length; i++) {
    const t = entete[i].texte;
    let m;
    if ((m = /Bac\s*Pro\s*[—–-]\s*(.+)$/i.exec(t))) res.matiere = nettoyer(m[1]);
    else if ((m = /^(.+?)\s*[—–-]\s*(T[DP]\s?\d+[A-Z]?\.?\d*)\s*(.*)$/i.exec(t))) {
      res.domaine = nettoyer(m[1]).replace(/^(ALG[ÈE]BRE)\s*[—–-]\s*ANALYSE$/i, "$1");
      res.codeTd = nettoyer(m[2]).replace(/\s/g, "");
      res.niveau = niveauDepuis(m[3]);
      const sous = entete[i + 1] && !/^(NOM|Compte)/i.test(entete[i + 1].texte) ? nettoyer(entete[i + 1].texte) : "";
      res.titre = sous ? `${res.codeTd} — ${sous}` : res.codeTd;
    }
    // Ancien format : « STATISTIQUES — S4 » (code du chapitre au lieu de « TD04 »)
    else if ((m = /^((?:STATISTIQUE|ALG[ÈE]BRE|G[ÉE]OM[ÉE]TRIE|ALGORITHM)\S*(?:\s*[—–-]\s*ANALYSE)?)\s*[—–-]\s*(?:AL|S|A|G)\s?0?(\d{1,2})$/i.exec(t))) {
      res.domaine = nettoyer(m[1]).replace(/^(ALG[ÈE]BRE)\s*[—–-]\s*ANALYSE$/i, "$1");
      res.codeTd = `TD${m[2].padStart(2, "0")}`;
      const sous = entete[i + 1] && !/^(NOM|Compte)/i.test(entete[i + 1].texte) ? nettoyer(entete[i + 1].texte) : "";
      res.titre = sous ? `${res.codeTd} — ${sous}` : res.codeTd;
    }
  }

  if (scan && !res.titre) {      // pastille « DOMAINE — TDxx » illisible : le titre est la ligne de texte qui précède le bloc NOM
    const cand = entete.map(l => l.texte).find(t => !/Compte|MathiLab|SciLab|PyLab|Bac\s*Pro|\d{1,2}\/\d{1,2}\/\d{4}/i.test(t)
      && /[A-Za-zÀ-ÿ]{4,}\s+\S+\s+[A-Za-zÀ-ÿ]{3,}/.test(t));
    if (cand) res.titre = nettoyer(cand);
  }

  // --- Élève : ligne d'étiquettes puis ligne de valeurs (4 cellules)
  if (iNom >= 0 && L[iNom + 1]) {
    const v = L[iNom + 1].cellules;
    if (v.length >= 4) {
      [res.nom, res.prenom, res.classe] = [v[0], v[1], v[2]];
      res.dateCopie = dateISO(v[3]);
    } else {
      res.avertissements.push("Identité de l’élève : lecture incomplète, à vérifier.");
      const d = /(\d{1,2}\/\d{1,2}\/\d{4})/.exec(L[iNom + 1].texte);
      if (d) res.dateCopie = dateISO(d[1]);
    }
  }
  if (!res.dateCopie) {
    const g = lignes.map(l => /généré le\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(l.texte)).find(Boolean);
    if (g) res.dateCopie = dateISO(g[1]);
  }
  if (!res.niveau) res.niveau = niveauDepuis(res.classe);

  // --- Contexte professionnel (jusqu'à « Manipulation » ou Q1)
  const iCtx = L.findIndex(l => /^Contexte professionnel/i.test(l.texte));
  const iPremQ = L.findIndex(l => RE_QUESTION.test(l.texte.replace(RE_BADGE, "").trim()));
  const iManip = L.findIndex((l, i) => i > iCtx && /^(Manipulation|Activité|Expérience|Protocole)\b/i.test(l.texte));
  if (iCtx >= 0) {
    const fin = [iManip, iPremQ].filter(i => i > iCtx).sort((a, b) => a - b)[0] ?? L.length;
    const bloc = L.slice(iCtx + 1, fin).map(l => l.texte);
    // la filière tient sur 1 ou 2 lignes (« 2nde — … » puis suite) : la ligne contenant « — » ouvre, la suivante courte la ferme
    const fil = [];
    const ctx = [];
    let filOuverte = false;
    bloc.forEach(t => {
      if (/^Fili[èe]re$/i.test(t)) { return; }
      t = t.replace(/^Fili[èe]re\s+(?=(?:2nde|1[èe]re|Tle|Terminale)\s*[—–-])/i, "");   // « Filière » et sa valeur sur la même ligne
      if (!filOuverte && ctx.length === 0 && fil.length === 0 && /^(2nde|1[èe]re|Tle|Terminale)\s*[—–-]/i.test(t)) { fil.push(t); filOuverte = true; return; }
      if (filOuverte && fil.length === 1 && t.length < 60 && !/[.?!]$/.test(t)) { fil.push(t); filOuverte = false; return; }
      filOuverte = false;
      ctx.push(t);
    });
    res.filiere = nettoyer(fil.join(" "));
    res.contexte = nettoyer(ctx.join(" "));
    if (res.filiere && !res.niveau) res.niveau = niveauDepuis(res.filiere);
  }
  if (iManip >= 0 && iPremQ > iManip) {
    res.manipulation = L.slice(iManip, iPremQ).map(l => l.texte).filter(t => !/^R[ée]sultat$/i.test(t)).join("\n");
  }

  // --- Questions
  const iAuto = L.findIndex(l => /^Auto-?[ée]valuation/i.test(l.texte));
  const finQ = iAuto >= 0 ? iAuto : L.length;
  let badgeEnAttente = "";
  let q = null;
  let phase = "";           // "enonce" | "reponse" | "problematique"
  let probLignes = [];
  const clore = () => {
    if (!q) return;
    q.enonce = nettoyer(retirerIdPdf(q.enonce));
    q.reponse = retirerIdPdf(q.reponse.join("\n")).replace(/\n{2,}/g, "\n").trim();
    if (/^\(pas de r[ée]ponse saisie\)$/i.test(q.reponse)) q.reponse = "";
    res.questions.push(q);
    q = null;
  };
  for (let i = Math.max(iPremQ, 0); i < finQ && iPremQ >= 0; i++) {
    let t = L[i].texte;
    const badge = RE_BADGE.exec(t);
    if (badge) t = nettoyer(t.replace(RE_BADGE_G, ""));
    const m = RE_QUESTION.exec(t);
    if (m) {
      clore();
      q = { code: `${m[1] ? m[1].replace(/\s+/g, "") + "-" : ""}Q${m[2]}`, numero: +m[2], sujet: m[1] || "",
            competence: "", enonce: m[3] || "", reponse: [] };
      phase = TERMINAISON.test(q.enonce) ? "reponse" : "enonce";
      if (badge) q.competence = badge[1];
      else if (badgeEnAttente) q.competence = badgeEnAttente;
      badgeEnAttente = "";
      continue;
    }
    if (!q) { if (badge) badgeEnAttente = badge[1]; continue; }
    if (badge && t === "") {                      // ligne réduite au badge
      if (!q.competence && q.reponse.length === 0) q.competence = badge[1];
      else badgeEnAttente = badge[1];
      continue;
    }
    if (badge && !q.competence && q.reponse.length === 0) q.competence = badge[1];
    else if (badge) badgeEnAttente = badge[1];
    if (!t) continue;
    if (/^PROBL[ÉE]MATIQUE$/i.test(t)) { phase = "problematique"; probLignes = []; continue; }
    if (phase === "problematique") {
      probLignes.push(t);
      if (/\?\s*$/.test(t)) { q.problematique = nettoyer(probLignes.join(" ")); phase = "reponse"; }
      continue;
    }
    if (phase === "enonce") {
      q.enonce += " " + t;
      if (TERMINAISON.test(t)) phase = "reponse";
      continue;
    }
    q.reponse.push(t);
  }
  if (phase === "problematique" && q && probLignes.length) q.problematique = nettoyer(probLignes[0]);
  clore();
  res.questions.forEach(x => { if (x.problematique) x.problematique = nettoyer(retirerIdPdf(x.problematique)); });
  const avecProb = res.questions.find(x => x.problematique);
  if (avecProb) res.problematique = avecProb.problematique;

  // --- Activités Puzzle : aucune question « Q1. », on les repère par leurs badges
  if (!res.questions.length && !options.outil) {
    const puzzle = lireFichesPuzzle(L.slice(iNom >= 0 ? iNom + 2 : 0));
    res.questions = lireQuestionsSansNumero(puzzle.reste, scan);
    const sujet = res.questions.find(x => x.sujet);
    // « Sujet C — … » en tête de la problématique : classe la copie en puzzle:C dans « Moyenne par chapitre »
    if (sujet) res.problematique = `${sujet.sujet} — ${nettoyer(sujet.problematique || sujet.enonce)}`;
    const iRes = L.findIndex(l => /^R[ée]sum[ée] du T[DP]$/i.test(l.texte));
    if (iRes >= 0) {
      const iFiche = L.findIndex((l, i) => i > iRes && RE_FICHE.test(l.texte));
      const fin = iFiche > iRes ? iFiche : iAuto > iRes ? iAuto : L.length;
      const resume = L.slice(iRes + 1, fin).map(l => l.texte).join(" ").trim();
      if (resume && !RE_VIDE.test(resume)) res.avertissements.push(`Résumé de l’élève (non coté) : « ${nettoyer(resume)} »`);
    }
    ajouterFichesPuzzle(res, puzzle);
  }

  // --- Auto-évaluation
  if (iAuto >= 0) res.autoevaluation = lireAutoEvaluation(L, iAuto);

  // --- PDF sans couche texte : badges de compétence parfois illisibles
  if (scan) {
    const standard = /math/i.test(res.matiere) && res.questions.length > 0 && res.questions.every(x => !x.sujet && x.numero >= 1 && x.numero <= 5);
    let deduites = 0;
    res.questions.forEach(x => { if (!x.competence && standard) { x.competence = ORDRE_MATHILAB[x.numero - 1]; deduites++; } });
    if (deduites) res.avertissements.push("Compétences déduites de l’ordre habituel des questions MathiLab (badges illisibles sur le PDF sans texte).");
    res.avertissements.push(scan === "ia"
      ? "PDF sans texte : transcrit par l’IA (vision). Vérifier les chiffres et les réponses avant de valider."
      : "PDF sans texte : lu par OCR local, moins fiable (chiffres souvent mal lus, 0 lu 6, 9 ou ©). Vérifier les réponses avant de valider.");
    if (iAuto >= 0 && !res.autoevaluation.length) res.avertissements.push("Auto-évaluation illisible sur ce PDF sans texte : à reporter à la main.");
    res.scan = scan;
  }

  // --- Comptes rendus « outil » (PyLab, GéoGébra, NumWorks)
  const outil = options.outil || detecterOutil(L);
  if (outil) lireOutil(outil, L, res);

  // --- Contrôles
  if (!res.nom || !res.prenom) res.avertissements.push("Nom ou prénom introuvable : à saisir.");
  if (!res.questions.length) res.avertissements.push("Aucune question détectée : ce PDF n’a peut-être pas le format Mermoz Lab.");
  res.questions.forEach(x => { if (!x.competence) res.avertissements.push(`${x.code} : compétence non détectée.`); });
  return res;
}