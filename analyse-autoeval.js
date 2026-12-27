/* ==========================================================================
   notation/analyse-autoeval.js — Lecture des coches ✔ de l'auto-évaluation
   La transcription (IA, OCR ou pdf.js) garde le sigle et la compétence mais perd la colonne 0 / 1 / 2.
   On la relit sur l'image de la page : 4 traits verticaux rapprochés et réguliers délimitent les 3 cases ;
   une ligne de compétence est une ligne où UNE seule des trois cases contient de l'encre.
   ========================================================================== */

/** image = { data (RGBA), width, height } → niveaux cochés, de haut en bas : [1, 1, 2…]. */
export function lireCoches({ data, width: W, height: H }) {
  const lum = (x, y) => { const i = (y * W + x) * 4; return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]; };
  const trait = (x, y) => lum(x, y) < 251;

  // 1) traits verticaux : suites continues d'au moins 8 % de la largeur, dans la moitié droite
  const traits = [];
  for (let x = Math.floor(W / 2); x < W; x++) {
    for (let y = 0, debut = -1; y <= H; y++) {
      if (y < H && trait(x, y)) { if (debut < 0) debut = y; continue; }
      if (debut >= 0 && y - debut >= W * 0.08) {
        const voisin = traits.find(t => x - t.x2 <= 1 && x > t.x2 && Math.abs(t.y1 - debut) < 6 && Math.abs(t.y2 - y) < 6);
        if (voisin) voisin.x2 = x; else traits.push({ x1: x, x2: x, y1: debut, y2: y });
      }
      debut = -1;
    }
  }
  traits.sort((a, b) => a.x1 - b.x1);

  // 2) tableau : 4 traits de même hauteur, espacés de façon voisine (la case cochée est un peu plus large) (largeur d'une case : 1,5 à 6 % de la page)
  const meme = (a, b) => Math.abs(a.y1 - b.y1) < W * 0.01 && Math.abs(a.y2 - b.y2) < W * 0.01;
  const niveaux = [];
  const vus = [];
  for (const a of traits) {
    const serie = [a];
    for (const b of traits) {
      const d = b.x1 - serie[serie.length - 1].x1;
      if (serie.length < 4 && meme(a, b) && d > W * 0.015 && d < W * 0.06 &&
          (serie.length < 2 || Math.abs(d / (serie[1].x1 - serie[0].x1) - 1) < 0.5)) serie.push(b);
    }
    if (serie.length < 4 || vus.some(v => meme(v, a))) continue;
    vus.push(a);

    // 3) traits horizontaux sur la largeur des 3 cases, puis encre dans chaque case
    const g = serie[0].x1, d = serie[3].x2;
    const horizontaux = [];
    for (let y = a.y1; y < a.y2; y++) {
      let n = 0;
      for (let x = g; x <= d; x++) if (trait(x, y)) n++;
      if (n > (d - g) * 0.95) horizontaux.push(y);
    }
    const bords = [a.y1, ...horizontaux, a.y2];
    for (let k = 0; k + 1 < bords.length; k++) {
      const haut = bords[k] + 3, bas = bords[k + 1] - 3;
      if (bas - haut < W * 0.008) continue;
      const encre = [0, 1, 2].map(c => {
        let n = 0;
        for (let y = haut; y <= bas; y++)
          for (let x = serie[c].x2 + 4; x < serie[c + 1].x1 - 3; x++) if (lum(x, y) < 110) n++;
        return n;
      });
      const cochees = encre.map((n, i) => (n > W * 0.02 ? i : -1)).filter(i => i >= 0);
      if (cochees.length === 1) niveaux.push(cochees[0]);
    }
  }
  return niveaux;
}

/** Complète res.autoevaluation (niveau null) d'après les images des pages. Ne devine jamais :
 *  si le nombre de coches ne correspond pas au nombre de compétences, les niveaux illisibles sont écartés. */
export function completerAutoEvaluation(res, images) {
  const lignes = res.autoevaluation || [];
  if (!lignes.some(a => a.niveau === null)) return res;
  const niveaux = images.flatMap(lireCoches);
  if (niveaux.length === lignes.length) lignes.forEach((a, i) => { a.niveau = niveaux[i]; });
  else {
    res.autoevaluation = lignes.filter(a => a.niveau !== null);
    res.avertissements.push("Auto-évaluation : coches illisibles sur l’image, à vérifier sur le PDF.");
  }
  return res;
}

/** Pages du PDF (pdf.js, navigateur) → pixels. */
export async function pixelsDesPages(doc, maxPages = 6) {
  const images = [];
  for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1600 / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    images.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  }
  return images;
}
