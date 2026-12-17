/* ==========================================================================
   notation/analyse-scan.js — Lecture des comptes rendus PDF SANS couche texte
   (PDF imprimé avec « Microsoft Print To PDF », « Enregistrer en image », scan…).
   pdf.js n'y trouve aucun texte : on lit alors les pages en images.
     1) Transcription par IA vision (Edge Function « transcrire-copie », Gemini) : fidèle, chiffres compris ;
     2) à défaut (quota, panne) : OCR local Tesseract.js (français), gratuit mais moins fiable sur les chiffres
        (le zéro à point de la police est souvent lu 6, 9 ou ©).
   Dans les deux cas on reconstruit des « lignes » (texte + cellules) identiques à celles de lignesDepuisPdf :
   le parseur habituel (analyse-parser.js) est ensuite réutilisé tel quel avec l'option { scan }.
   Les fonctions pures (sans DOM) sont testables sous Node.
   ========================================================================== */

/* ---------- 1. Lignes depuis la transcription IA ---------- */

/** pages = [{ lignes: ["cellule | cellule", …] }] → lignes { texte, cellules, page }. */
export function lignesDepuisTranscription(pages) {
  const lignes = [];
  (pages || []).forEach((p, i) => {
    for (const brut of (p && p.lignes) || []) {
      const cellules = String(brut).split("|").map(c => c.replace(/\s+/g, " ").trim()).filter(Boolean);
      if (cellules.length) lignes.push({ texte: cellules.join(" "), cellules, page: i + 1 });
    }
  });
  return lignes;
}

/* ---------- 2. Lignes depuis l'OCR Tesseract ---------- */

/** Retire les symboles parasites en début de ligne (« | », « @ », « © »…) et le badge « NOTE ©) @) » mal lu des questions. */
export function nettoyerLigneOcr(t) {
  t = String(t || "").replace(/^[|¦@©®»«•\[\]\s]+(?=\S)/, "").replace(/\s+/g, " ").trim();
  if (/^Q\s?\d+\s?[.:]/.test(t)) t = t.replace(/\s+N\s?O\s?T\s?E\b.{0,16}$/, "").trim();   // le sigle APP/REA… n'est pas lisible : déduit ensuite
  return t;
}

/** lignesOcr = lignes Tesseract [{ text, bbox:{x0,y0,x1,y1}, words:[{text,bbox}] }] → lignes { texte, cellules, page }. */
export function lignesDepuisOcr(pagesOcr) {
  const lignes = [];
  (pagesOcr || []).forEach((lignesPage, i) => {
    for (const l of lignesPage || []) {
      const mots = (l.words || []).filter(w => String(w.text || "").trim()).sort((a, b) => a.bbox.x0 - b.bbox.x0);
      let cellules = [];
      if (mots.length) {
        const h = Math.max(8, (l.bbox?.y1 ?? 0) - (l.bbox?.y0 ?? 0));
        let cur = null, fin = 0;
        for (const w of mots) {
          if (cur && w.bbox.x0 - fin <= 1.6 * h) cur += " " + w.text;      // même cellule
          else { if (cur) cellules.push(cur); cur = w.text; }
          fin = w.bbox.x1;
        }
        if (cur) cellules.push(cur);
      } else if (String(l.text || "").trim()) cellules = [String(l.text).trim()];
      cellules = cellules.map(nettoyerLigneOcr).filter(Boolean);
      if (cellules.length > 1 && /^Q\s?\d+\s?[.:]/.test(cellules[0])) {       // badge « NOTE ©) @) » lu comme cellule séparée
        const k = cellules.findIndex((c, i) => i > 0 && /^N\s?O\s?T\s?E\b/.test(c));
        if (k > 0) cellules = cellules.slice(0, k);
      }
      if (cellules.length) lignes.push({ texte: cellules.join(" ").replace(/\s+/g, " ").trim(), cellules, page: i + 1 });
    }
  });
  return lignes;
}

/* ---------- 3. Complément d'en-tête (pastille « ALGÈBRE — TD02 » illisible en OCR) ---------- */

const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DOMAINE_AFFICHE = { ALGEBRE: "ALGÈBRE", GEOMETRIE: "GÉOMÉTRIE" };

/** Si le domaine ou le code du TD manquent, les retrouve par le titre du TD dans la configuration des chapitres. */
export function completerEnteteScan(r, chapitres) {
  if (!r || (r.codeTd && r.domaine)) return r;
  const t = norm(String(r.titre || "").replace(/^T[DP]\s?\d+[A-Z]?\s*[—–-]\s*/i, ""));
  if (!t) return r;
  const trouves = (chapitres || []).filter(ch => ch.filtre && norm(ch.titre) === t);
  const uniques = new Set(trouves.map(ch => `${ch.filtre.domaines?.[0]}|${ch.filtre.code_td}`));
  if (uniques.size !== 1) return r;
  const f = trouves[0].filtre;
  const dom = f.domaines?.[0] || "";
  if (!r.codeTd) r.codeTd = f.code_td;
  if (!r.domaine) r.domaine = DOMAINE_AFFICHE[dom] || dom;
  r.titre = `${r.codeTd} — ${trouves[0].titre}`;
  r.avertissements = (r.avertissements || []).filter(a => !/^Chapitre\b/.test(a));
  return r;
}

/* ---------- 4. Pages du PDF → images (navigateur) ---------- */

async function pageEnCanvas(doc, p, largeurCible) {
  const page = await doc.getPage(p);
  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: largeurCible / v1.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return canvas;
}

async function imagesJpeg(doc, maxPages) {
  const images = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const canvas = await pageEnCanvas(doc, p, 1600);
    images.push(canvas.toDataURL("image/jpeg", 0.85).split(",")[1]);
  }
  return images;
}

/* ---------- 5. IA vision puis OCR ---------- */

async function transcrireParIA(sb, images) {
  const { data, error } = await sb.functions.invoke("transcrire-copie", { body: { images } });
  if (error) {
    let detail = error.message;
    try { const j = await error.context.json(); if (j?.erreur) detail = j.erreur; } catch { /* corps absent */ }
    throw new Error(detail);
  }
  if (data?.erreur) throw new Error(data.erreur);
  const lignes = lignesDepuisTranscription(data?.pages);
  if (!lignes.length) throw new Error("transcription vide");
  return { lignes, modele: data.modele || "IA" };
}

let tesseractPromesse = null;
function chargerTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  tesseractPromesse ||= new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
    s.onload = () => ok(window.Tesseract);
    s.onerror = () => { tesseractPromesse = null; ko(new Error("OCR indisponible (connexion internet ?)")); };
    document.head.appendChild(s);
  });
  return tesseractPromesse;
}

async function lireParOcr(doc, progres) {
  const T = await chargerTesseract();
  const worker = await T.createWorker("fra");
  try {
    const pages = [];
    for (let p = 1; p <= Math.min(doc.numPages, 6); p++) {
      progres?.(`OCR de la page ${p}/${Math.min(doc.numPages, 6)}…`);
      const canvas = await pageEnCanvas(doc, p, 1700);                    // ≈ 200 dpi sur une page A4
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const lignes = data.lines || (data.blocks || []).flatMap(b => b.paragraphs.flatMap(pa => pa.lines));
      pages.push(lignes);
    }
    return lignesDepuisOcr(pages);
  } finally { await worker.terminate().catch(() => {}); }
}

/** Lit un PDF sans texte. Renvoie { lignes, source: "ia" | "ocr", modele }. Lève une erreur si rien n'est lisible. */
export async function lireScan(doc, sb, progres) {
  let erreurIA = null;
  if (sb) {
    try {
      progres?.("PDF sans texte : transcription par l’IA…");
      const images = await imagesJpeg(doc, 4);
      const r = await transcrireParIA(sb, images);
      return { lignes: r.lignes, source: "ia", modele: r.modele };
    } catch (err) { erreurIA = err; console.warn("[notation] Transcription IA impossible, OCR local", err); }
  }
  progres?.(`${erreurIA ? `Transcription IA impossible (${erreurIA.message}). ` : ""}Lecture par OCR local…`);
  const lignes = await lireParOcr(doc, progres);
  if (!lignes.length) throw new Error("PDF sans texte lisible, même par OCR");
  return { lignes, source: "ocr", modele: "Tesseract", erreurIA: erreurIA ? erreurIA.message : "" };
}
