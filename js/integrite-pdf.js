/**
 * js/integrite-pdf.js : preuve d'intégrité des PDF Mermoz Lab (option A).
 *
 * Les PDF sont produits par l'impression native du navigateur : l'application n'a pas les
 * octets du fichier. On enregistre donc, au moment de l'impression, une empreinte du CONTENU
 * IMPRIMÉ (les mots, comptés) dans Supabase, sous l'identifiant « id=xxxxxxxx » déjà imprimé
 * en pied de page. verifier.html relit le PDF déposé, recompte les mots et compare.
 *
 *  - ajout / modification de texte dans le PDF  → mots en trop détectés
 *  - suppression de texte (mode « exact »)      → mots manquants détectés
 *
 * Ne bloque jamais l'impression : toute erreur est ignorée ; hors ligne, l'enregistrement
 * est mis en file d'attente (localStorage) et renvoyé au prochain chargement.
 */

const SUPABASE_URL = 'https://obsqakmhtvfuwnoxoksr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu';
const CLE_FILE = 'mermozlab-sceaux-en-attente';
const FILE_MAX = 50;

/* ---------- 1. Mots du texte (même règle à l'impression et à la vérification) ---------- */

/** Mots normalisés : sans accents, minuscules, sans pied de page « id=… », URL, dates, n° de page. */
export function jetons(texte) {
  const t = String(texte || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/id\s*=\s*[0-9a-f]{8}/g, ' ')                    // pied de page id-pdf.js
    .replace(/https?:\/\/\S+/g, ' ')                           // en-tête « URL » ajouté par le navigateur
    .replace(/\b\d{1,2}\s*[\/.]\s*\d{1,2}\s*[\/.]\s*\d{2,4}\b/g, ' ')   // dates
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, ' ')              // « 1/3 » : n° de page
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ');                       // heures d'en-tête
  return t.split(/[^a-z0-9]+/).filter(Boolean);
}

/** Hachage 32 bits (FNV-1a) d'un mot, en hexadécimal sur 8 caractères. */
export function hacher32(mot) {
  let h = 0x811c9dc5;
  for (let i = 0; i < mot.length; i++) {
    h ^= mot.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export async function sha256Hex(texte) {
  const octets = new TextEncoder().encode(texte);
  const h = await crypto.subtle.digest('SHA-256', octets);
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}

/** Empreinte d'un texte : { mots: {hash8: nombre}, nb, sha256 }. */
export async function empreinteTexte(texte) {
  const mots = {};
  const liste = jetons(texte);
  for (const m of liste) {
    const h = hacher32(m);
    mots[h] = (mots[h] || 0) + 1;
  }
  const canon = Object.keys(mots).sort().map(h => h + ':' + mots[h]).join('|');
  return { mots, nb: liste.length, sha256: await sha256Hex(canon) };
}

/* ---------- 2. Texte réellement imprimé (même sous @media print) ---------- */

function parcourirRegles(regles, hors, montre) {
  for (const r of regles) {
    try {
      if (r.cssRules && r.media) {   // @media
        const m = r.media.mediaText || '';
        if (/\bprint\b/.test(m) && !/\bscreen\b/.test(m)) {
          for (const s of r.cssRules) {
            if (s.selectorText && s.style && s.style.display) {
              (s.style.display === 'none' ? hors : montre).push(s.selectorText);
            }
          }
        }
      }
    } catch (e) { /* règle illisible */ }
  }
}

function elementsSelon(doc, selecteurs) {
  const ens = new Set();
  for (const sel of selecteurs) {
    try { doc.querySelectorAll(sel).forEach(el => ens.add(el)); } catch (e) { /* sélecteur invalide */ }
  }
  return ens;
}

/** Texte visible à l'impression d'un élément (champs saisis inclus). */
export function texteImprimable(racine) {
  const doc = racine.ownerDocument;
  const vue = doc.defaultView;
  const hors = [], montre = [];
  for (const feuille of doc.styleSheets) {
    try { parcourirRegles(feuille.cssRules, hors, montre); } catch (e) { /* feuille externe */ }
  }
  const masquesImpr = elementsSelon(doc, hors);
  const affichesImpr = elementsSelon(doc, montre);
  const morceaux = [];

  (function marcher(n) {
    if (n.nodeType === 3) { morceaux.push(n.nodeValue); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|CANVAS|IMG)$/i.test(tag)) return;
    if (n.id === 'id-pdf-pied' || n.hasAttribute('data-sans-integrite')) return;
    if (masquesImpr.has(n) && !affichesImpr.has(n)) return;
    if (!affichesImpr.has(n) && vue.getComputedStyle(n).display === 'none') return;
    if (tag === 'TEXTAREA') { morceaux.push(' ', n.value, ' '); return; }
    if (tag === 'INPUT') {
      if (!/^(checkbox|radio|button|submit|reset|hidden|file|image)$/i.test(n.type)) morceaux.push(' ', n.value, ' ');
      return;
    }
    if (tag === 'SELECT') { morceaux.push(' ', n.selectedOptions[0]?.textContent || '', ' '); return; }
    morceaux.push(' ');
    n.childNodes.forEach(marcher);
    morceaux.push(' ');
  })(racine);

  return morceaux.join('');
}

/* ---------- 3. Enregistrement (avec file d'attente hors ligne) ---------- */

function lireFile() {
  try { return JSON.parse(localStorage.getItem(CLE_FILE) || '[]'); } catch (e) { return []; }
}
function ecrireFile(f) {
  try { localStorage.setItem(CLE_FILE, JSON.stringify(f.slice(-FILE_MAX))); } catch (e) { /* plein */ }
}

async function envoyer(corps) {
  const rep = await fetch(SUPABASE_URL + '/rest/v1/rpc/integrite_enregistrer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY },
    body: JSON.stringify(corps)
  });
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
}

export async function viderFile() {
  const file = lireFile();
  if (!file.length) return;
  const reste = [];
  for (const c of file) { try { await envoyer(c); } catch (e) { reste.push(c); } }
  ecrireFile(reste);
}

function nomApplication() {
  const seg = location.pathname.split('/').filter(Boolean).filter(s => !/\.html?$/i.test(s));
  return (seg[0] === 'sciences' ? seg[1] : seg[0]) || 'accueil';
}

/**
 * Scelle le contenu qui va être imprimé. Appelée par marquerPdf (js/id-pdf.js).
 * @param {string}      id      « id=a3f9c2e1 »
 * @param {Document}    doc     document imprimé (document ou iframe.contentDocument)
 * @param {HTMLElement} racine  élément imprimé (#cr-print-container, ou doc.body)
 */
export function sceller({ id, doc, racine }) {
  try {
    const texte = texteImprimable(racine || doc.body);   // instantané synchrone, avant tout nettoyage
    const mode = (racine && racine !== doc.body) ? 'exact' : 'partiel';
    const identifiant = String(id).replace(/^id=/, '');
    (async () => {
      const e = await empreinteTexte(texte);
      const corps = {
        p_id: identifiant, p_app: nomApplication(), p_page: location.pathname, p_mode: mode,
        p_sha256: e.sha256, p_mots: e.mots, p_nb: e.nb
      };
      try { await envoyer(corps); } catch (err) { ecrireFile([...lireFile(), corps]); }
    })().catch(() => {});
  } catch (err) { /* ne jamais bloquer l'impression */ }
}

// Renvoie les sceaux restés en attente (impression faite hors ligne).
if (typeof window !== 'undefined') setTimeout(() => { viderFile().catch(() => {}); }, 3000);
