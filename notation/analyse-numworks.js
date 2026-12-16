/* ==========================================================================
   notation/analyse-numworks.js — Cotation automatique des captures d'écran NumWorks

   Le compte rendu NumWorks contient une image (écran de la calculatrice) que le texte du PDF ne donne pas.
   Ce module :
     1. retrouve l'énoncé du chapitre choisi (module MathiLab ou SciLab : activités et questions) ;
     2. transforme les pages du PDF en images (pdf.js) ;
     3. demande à une IA « vision » de décrire l'écran (graphique, tableau de valeurs, statistiques, calcul…)
        et de le comparer à ce que le chapitre demande ;
     4. renvoie une cotation 0 / 1 / 2 de la réalisation (question Q1), avec la lecture de l'écran.
   Aucun nom ni prénom d'élève n'est envoyé. L'enseignant garde la main : la cotation reste modifiable.
   ========================================================================== */
import { lireCles } from "./analyse-ia-secours.js";

/* ---------- 1. Chapitre → module d'énoncé ---------- */

const M = "mathilab/", L = "laboratory/";
export const MODULES_CHAPITRES = {
  A01: M + "tp-algebre/modules/td01-resolution-probleme-premier-degre.html",
  A02: M + "tp-algebre/modules/td02-suites-numeriques.html",
  A03: M + "tp-algebre/modules/td03-fonctions.html",
  A04: M + "tp-algebre/modules/td04-fonctions-exponentielles-logarithme.html",
  A05: M + "tp-algebre/modules/td05-calculs-commerciaux-financiers.html",
  AL01: M + "tp-algorithme/modules/td01-simuler-une-experience-aleatoire.html",
  AL02: M + "tp-algorithme/modules/td02-statistiques-probabilites-python.html",
  AL03: M + "tp-algorithme/modules/td03-suites-numeriques-python.html",
  AL04: M + "tp-algorithme/modules/td04-fonctions-calculs-commerciaux-python.html",
  AL05: M + "tp-algorithme/modules/td05-geometrie.html",
  G01: M + "tp-geometrie/modules/td01-solides-aires-volumes.html",
  G02: M + "tp-geometrie/modules/td02-geometrie-espace.html",
  G03: M + "tp-geometrie/modules/td03-vecteurs.html",
  G04: M + "tp-geometrie/modules/td04-trigonometrie.html",
  S01: M + "tp-statistiques/modules/td01-organiser-une-serie-statistique.html",
  S02: M + "tp-statistiques/modules/td02-comparer-des-series-statistiques.html",
  S03: M + "tp-statistiques/modules/td03-fluctuation-frequence-probabilites.html",
  S04: M + "tp-statistiques/modules/td04-nuage-points-ajustement.html",
  S05: M + "tp-statistiques/modules/td05-tableau-croise-arbre-pondere.html",
  C1: L + "tp-chimie/modules/tp01-solutions.html",
  C2: L + "tp-chimie/modules/tp02-ph-indicateurs.html",
  C3: L + "tp-chimie/modules/tp03-titrages.html",
  C4: L + "tp-chimie/modules/tp04-oxydoreduction.html",
  C5: L + "tp-chimie/modules/tp05-chimie-organique.html",
  A1: L + "tp-acoustique/modules/tp01-caracteriser-un-son.html",
  A2: L + "tp-acoustique/modules/tp02-isolation-phonique.html",
  A3: L + "tp-acoustique/modules/tp03-chaine-transmission-sonore.html",
  A4: L + "tp-acoustique/modules/tp04-propagation-du-son.html",
  A5: L + "tp-acoustique/modules/tp05-pression-acoustique.html",
  O1: L + "tp-optique/modules/tp01-reflexion-refraction.html",
  O2: L + "tp-optique/modules/tp02-spectre-lumiere-blanche.html",
  O3: L + "tp-optique/modules/tp03-perception-couleurs.html",
  O4: L + "tp-optique/modules/tp04-photocomposants.html",
  O5: L + "tp-optique/modules/tp05-sources-lumineuses.html",
  O6: L + "tp-optique/modules/tp06-lentilles.html",
  E1: L + "tp-electricite/modules/tp01-puissance-energie.html",
  E2: L + "tp-electricite/modules/tp02-transport-energie.html",
  E3: L + "tp-electricite/modules/tp03-puissance-active.html",
  E4: L + "tp-electricite/modules/tp04-conversion-moteurs.html",
  E5: L + "tp-electricite/modules/tp05-stockage-electrochimique.html",
  M1: L + "tp-mecanique/modules/tp01-decrire-mouvement.html",
  M2: L + "tp-mecanique/modules/tp02-actions-mecaniques.html",
  M3: L + "tp-mecanique/modules/tp03-cinematique-pression.html",
  M4: L + "tp-mecanique/modules/tp04-equilibre-rotation-archimede.html",
  M5: L + "tp-mecanique/modules/tp05-pression-debit-resonance.html",
  S1: L + "tp-signaux/modules/tp01-onde-electromagnetique.html",
  S2: L + "tp-signaux/modules/tp02-transmettre-information.html",
  T1: L + "tp-thermique/modules/tp01-capteurs-temperature.html",
  T2: L + "tp-thermique/modules/tp02-equilibre-thermique.html",
  T3: L + "tp-thermique/modules/tp03-changement-etat.html",
  T4: L + "tp-thermique/modules/tp04-combustion.html",
  T5: L + "tp-thermique/modules/tp05-transferts-thermiques.html"
};

const MAX_ENONCE = 6500;
const cacheEnonces = new Map();

const compacter = s => String(s || "").replace(/[ \t\u00a0]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();

/** Texte utile d'un module HTML (fragment) : titre, activités, questions. Fonction pure, testable. */
export function extraireEnonce(html, max = MAX_ENONCE) {
  const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
  doc.querySelectorAll("script, style, select, option, button, .toolbar, nav").forEach(n => n.remove());
  const titre = compacter(doc.querySelector("h1")?.textContent || "");
  const blocs = [];
  const sections = [...doc.querySelectorAll(".section")];
  for (const s of sections) {
    const h2 = compacter(s.querySelector("h2")?.textContent || "");
    if (/auto-?[ée]valuation|impression/i.test(h2)) continue;
    blocs.push((h2 ? `## ${h2}\n` : "") + compacter(s.querySelector(".section-corps")?.textContent || s.textContent));
  }
  // Les activités et les questions d'abord : si le texte est tronqué, c'est le contexte qui disparaît.
  const rang = b => /^## Activit/i.test(b) ? 0 : /^## (Trace|Compte|Questions)/i.test(b) ? 1 : 2;
  blocs.sort((a, b) => rang(a) - rang(b));
  const corps = blocs.length ? blocs.join("\n") : compacter(doc.body?.textContent || "");
  const texte = (titre ? `# ${titre}\n` : "") + corps;
  return texte.length > max ? texte.slice(0, max) + "\n[…]" : texte;
}

/** Énoncé du chapitre (activités et questions du module), mis en cache. "" si introuvable. */
export async function chargerEnonce(chapitreId, base = "../") {
  const chemin = MODULES_CHAPITRES[chapitreId];
  if (!chemin) return "";
  if (cacheEnonces.has(chapitreId)) return cacheEnonces.get(chapitreId);
  try {
    const r = await fetch(base + chemin, { cache: "force-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const texte = extraireEnonce(await r.text());
    cacheEnonces.set(chapitreId, texte);
    return texte;
  } catch (err) {
    console.warn("[notation] Énoncé introuvable pour", chapitreId, err);
    return "";
  }
}

/* ---------- 2. Pages du PDF → images ---------- */

/** Rend les premières pages du PDF en JPEG (base64, sans préfixe). La capture NumWorks est une image de la page. */
export async function imagesDepuisPdf(doc, { maxPages = 2, largeurMax = 1400, qualite = 0.82 } = {}) {
  const images = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const page = await doc.getPage(p);
    const v1 = page.getViewport({ scale: 1 });
    const echelle = Math.min(2, largeurMax / v1.width);
    const vp = page.getViewport({ scale: echelle });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    images.push(canvas.toDataURL("image/jpeg", qualite).split(",")[1]);
  }
  return images;
}

/* ---------- 3. Consigne et charge ---------- */

export const CONSIGNE_CAPTURE = `Tu es professeur de lycée professionnel (mathématiques-sciences) et tu corriges la réalisation d'un élève faite avec la calculatrice graphique NumWorks.
Les images sont les pages du compte rendu de l'élève : elles contiennent une capture de l'écran de la calculatrice.
Tu reçois aussi l'énoncé du chapitre (activités et questions) : c'est ce que l'élève devait réaliser.
1) Lis l'écran : type d'écran (graphique, tableau de valeurs, statistiques, régression, calcul, équation, programme, menu…), valeurs, équation affichée, courbe ou nuage, axes, résultats lisibles.
2) Compare avec le chapitre : l'écran montre-t-il un résultat attendu par une activité du chapitre, avec des valeurs plausibles et cohérentes ?
3) Cote la réalisation :
- 2 = l'écran montre un résultat du chapitre, correct et exploitable (graphique ou données lisibles, valeurs cohérentes) ;
- 1 = l'outil est utilisé mais le résultat est partiel, peu lisible, éloigné de l'énoncé, ou une valeur est douteuse ;
- 0 = écran vide, simple menu ou écran d'accueil, erreur affichée, ou sans rapport avec le chapitre.
Si le commentaire de l'élève décrit l'écran, vérifie qu'il est cohérent avec l'image. Ne devine pas ce qui n'est pas lisible : dis-le et cote prudemment.
Réponds UNIQUEMENT par un objet JSON :
{"lecture":"ce que montre l'écran, 1 à 3 phrases","cotation":0,"justification":"une phrase courte qui compare l'écran à l'attendu","coherent_commentaire":true}
« coherent_commentaire » vaut true, false, ou null s'il n'y a pas de commentaire.`;

/** Charge envoyée à l'IA vision : énoncé, commentaire de l'élève, pages en images. Ni nom ni prénom. */
export function chargeCapture(c, chapitre, enonce) {
  return {
    chapitre: chapitre ? `${chapitre.id} — ${chapitre.titre} (${chapitre.groupe})` : "non précisé",
    niveau: c.niveau || "", filiere: c.filiere || "",
    enonce: enonce || "(énoncé du chapitre introuvable : juge d'après le titre du chapitre)",
    commentaire_eleve: String(c.outilDonnees?.commentaire || "").slice(0, 1500)
  };
}

export function messageCapture(charge) {
  return "Chapitre et énoncé (JSON) :\n" + JSON.stringify(charge);
}

/** Valide et borne la réponse de l'IA. */
export function normaliserCapture(brut) {
  const n = Math.round(Number(brut?.cotation));
  if (!Number.isFinite(n)) throw new Error("cotation absente de la réponse de l’IA");
  return {
    cotation: Math.max(0, Math.min(2, n)),
    lecture: String(brut.lecture || "").slice(0, 500),
    justification: String(brut.justification || "").slice(0, 400),
    coherent_commentaire: typeof brut.coherent_commentaire === "boolean" ? brut.coherent_commentaire : null
  };
}

export function extraireJson(texte) {
  const t = String(texte || "").replace(/```json|```/gi, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("réponse sans JSON");
  return JSON.parse(t.slice(a, b + 1));
}

/* ---------- 4. Appel IA vision ---------- */

async function appelerGeminiLocal(cle, charge, images) {
  const modele = "gemini-2.0-flash";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: CONSIGNE_CAPTURE }] },
      contents: [{ role: "user", parts: [{ text: messageCapture(charge) }, ...images.map(d => ({ inlineData: { mimeType: "image/jpeg", data: d } }))] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
    })
  });
  if (!r.ok) {
    const e = new Error(`Gemini : HTTP ${r.status}`);
    e.statut = r.status; e.quota = r.status === 429; e.delai = Number(r.headers.get("retry-after")) || 0;
    throw e;
  }
  const j = await r.json();
  const texte = j?.candidates?.[0]?.content?.parts?.map(p => p.text).join("");
  return { ...normaliserCapture(extraireJson(texte)), modele, fournisseur: "gemini" };
}

/**
 * Cote la capture : Edge Function « analyser-capture » (secrets Supabase), puis, à défaut, clé Gemini
 * saisie dans le panneau « IA de secours » de ce navigateur.
 * @param sb client Supabase connecté
 */
export async function appelerCapture(sb, charge, images) {
  let erreurFonction = null;
  try {
    const { data, error } = await sb.functions.invoke("analyser-capture", { body: { capture: charge, images } });
    if (error) {
      let statut = error?.context?.status || 0, detail = error.message;
      try { const j = await error.context.json(); if (j?.erreur) detail = j.erreur; } catch { /* corps absent */ }
      const e = new Error(statut ? `HTTP ${statut} : ${detail}` : detail);
      e.statut = statut; e.quota = statut === 429;
      throw e;
    }
    if (data?.erreur) throw new Error(data.erreur);
    return { ...normaliserCapture(data), modele: data.modele || "IA", fournisseur: data.fournisseur || "" };
  } catch (err) { erreurFonction = err; }

  const cle = (lireCles() || {}).gemini;
  if (cle) return appelerGeminiLocal(cle, charge, images);
  const e = new Error(`lecture de l’image impossible (${erreurFonction.message}) ; aucune clé Gemini de secours dans ce navigateur`);
  e.statut = erreurFonction.statut; e.quota = erreurFonction.quota;
  throw e;
}

/** Texte de justification enregistré avec la cotation de Q1. */
export function justificationCapture(r) {
  return `Lecture de l’écran : ${r.lecture || "(non précisée)"} — ${r.justification || ""}` +
    (r.coherent_commentaire === false ? " Le commentaire de l’élève ne correspond pas à l’écran." : "");
}
