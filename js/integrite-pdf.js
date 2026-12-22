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
const LONGUEUR_MAX = 30;   // longueur maximale d'un mot à recoller

/* ---------- 1. Mots du texte (même règle à l'impression et à la vérification) ---------- */

/** Mots normalisés : sans accents, minuscules, sans pied de page « id=… », URL, dates, n° de page. */
export function jetons(texte) {
  const t = String(texte || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/id\s*=\s*[0-9a-f]{8}/g, ' ')                    // pied de page id-pdf.js
    .replace(/mermozlab[_-]\S*/g, ' ')                        // titre du PDF repris en en-tête par le navigateur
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

/**
 * Recolle les mots que la lecture du PDF a coupés (texte à lettres espacées : « T A B L E U R »,
 * césures, ligatures). Des morceaux consécutifs ne sont réunis que si tous sont en trop par
 * rapport au registre ET si leur assemblage est un mot enregistré qui manque : un texte
 * réellement ajouté reste donc signalé.
 */
export function recoller(liste, registre) {
  const solde = {};   // hash → lus - enregistrés (> 0 : en trop, < 0 : manquant)
  for (const h of Object.keys(registre)) solde[h] = -registre[h];
  for (const m of liste) { const h = hacher32(m); solde[h] = (solde[h] || 0) + 1; }

  const sortie = [];
  for (let i = 0; i < liste.length; i++) {
    let mot = liste[i], fin = 0, trouve = '';
    const pris = {};
    for (let j = i; j < liste.length && j - i < LONGUEUR_MAX; j++) {
      const h = hacher32(liste[j]);
      pris[h] = (pris[h] || 0) + 1;
      if (pris[h] > (solde[h] || 0)) break;   // morceau attendu tel quel : on ne l'absorbe pas
      if (j === i) continue;
      mot += liste[j];
      if (mot.length > LONGUEUR_MAX) break;
      if ((solde[hacher32(mot)] || 0) < 0) { fin = j; trouve = mot; break; }
    }
    if (!trouve) { sortie.push(liste[i]); continue; }
    for (let j = i; j <= fin; j++) solde[hacher32(liste[j])]--;
    solde[hacher32(trouve)]++;
    sortie.push(trouve);
    i = fin;
  }
  return sortie;
}

/** Empreinte d'une liste de mots : { mots: {hash8: nombre}, nb, sha256 }. */
async function empreinteListe(liste) {
  const mots = {};
  for (const m of liste) {
    const h = hacher32(m);
    mots[h] = (mots[h] || 0) + 1;
  }
  const canon = Object.keys(mots).sort().map(h => h + ':' + mots[h]).join('|');
  return { mots, nb: liste.length, sha256: await sha256Hex(canon) };
}

/** Empreinte d'un texte (utilisée à l'impression). */
export async function empreinteTexte(texte) {
  return empreinteListe(jetons(texte));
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

/* ---------- 4. Vérification d'un PDF (techlab/verifier.html et notation/analyse.html) ---------- */

async function chercherSceau(id) {
  const rep = await fetch(SUPABASE_URL + '/rest/v1/rpc/integrite_verifier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY },
    body: JSON.stringify({ p_id: id })
  });
  if (!rep.ok) throw new Error('HTTP ' + rep.status);
  return rep.json();
}

/**
 * Compare le texte d'un PDF à l'empreinte enregistrée à son impression.
 * @returns {Promise<object>} { niveau: 'ok'|'doute'|'ko'|'neutre', titre, detail, id, … }
 *   neutre = vérification impossible (pas d'identifiant, PDF non enregistré, réseau).
 */
export async function verifierTexte(texte, nomFichier = '', info = {}) {
  // Tous les identifiants du PDF : près de la date, pied de page transparent
  // (et titre repris par le navigateur). Ils doivent être identiques.
  const lus = Array.from(String(texte).matchAll(/id\s*=\s*([0-9a-f]{8})(?![0-9a-f])/gi), m => m[1].toLowerCase());
  const distincts = [...new Set(lus)];
  if (distincts.length > 1) return { niveau: 'ko', id: distincts.join(' / '), titre: 'Identifiants différents',
    detail: 'L’identifiant placé à côté de la date et celui du pied de page ne concordent pas : PDF modifié ou assemblé à partir de plusieurs documents.' };
  const idPdf = distincts[0];
  const idNom = /id[_=]?([0-9a-f]{8})/i.exec(nomFichier)?.[1]?.toLowerCase();
  const id = idPdf || idNom;
  if (!id) return { niveau: 'neutre', titre: 'Intégrité non vérifiable',
    detail: 'Aucun identifiant « id=xxxxxxxx » dans ce PDF : il n’a pas été généré par Mermoz Lab, ou son pied de page a été retiré.' };

  let ligne;
  try { ligne = await chercherSceau(id); }
  catch (e) { return { niveau: 'neutre', id, titre: 'Intégrité non vérifiée', detail: 'Registre injoignable (' + e.message + ').' }; }
  if (!ligne) return { niveau: 'neutre', id, titre: 'PDF non enregistré',
    detail: 'Aucune empreinte pour cet identifiant : PDF antérieur à la mise en place du contrôle, impression hors ligne non synchronisée, ou PDF non généré par Mermoz Lab.' };

  const reg = ligne.mots || {};
  const motsPdf = recoller(jetons(texte), reg);
  const emp = await empreinteListe(motsPdf);
  const compte = {}, hach = {};
  for (const m of motsPdf) { const k = hacher32(m); hach[m] = k; compte[k] = (compte[k] || 0) + 1; }
  let ajoutes = 0, manquants = 0;
  for (const k of Object.keys(compte)) ajoutes += Math.max(0, compte[k] - (reg[k] || 0));
  for (const k of Object.keys(reg)) manquants += Math.max(0, reg[k] - (compte[k] || 0));
  const inconnus = [...new Set(motsPdf)].filter(m => (compte[hach[m]] || 0) > (reg[hach[m]] || 0)).slice(0, 30);

  const partiel = ligne.mode === 'partiel';
  const tol = Math.max(1, Math.round(ligne.nb_mots * 0.01));
  let niveau, titre, detail;
  if (emp.sha256 === ligne.sha256) {
    niveau = 'ok'; titre = 'Intègre'; detail = 'Le contenu du PDF est identique à celui enregistré lors de l’impression.';
  } else if (ajoutes === 0 && partiel) {
    niveau = 'ok'; titre = 'Aucun texte ajouté ou modifié';
    detail = 'Aucun mot n’a été ajouté. Ce type d’impression (page entière) ne permet pas d’exclure une suppression de texte.';
  } else if (ajoutes + manquants <= tol) {
    niveau = 'doute'; titre = 'Écart mineur : à contrôler visuellement';
    detail = 'Quelques mots diffèrent ; cela peut venir de la lecture du PDF (césures, mise en page) ou d’une retouche.';
  } else {
    niveau = 'ko'; titre = 'Contenu modifié';
    detail = 'Le texte du PDF ne correspond pas à celui enregistré lors de l’impression.';
  }
  // La rubrique « Identifiant » est présente mais un seul identifiant subsiste : l'un des deux a disparu.
  if (niveau === 'ok' && lus.length < 2 && /i\s*d\s*e\s*n\s*t\s*i\s*f\s*i\s*a\s*n\s*t/i.test(texte)) {
    niveau = 'doute'; titre = 'Identifiant manquant : à contrôler';
    detail = 'Un seul identifiant lu : celui près de la date ou celui du pied de page est absent.';
  }
  return {
    niveau, titre, detail, id,
    idNomDifferent: !!(idPdf && idNom && idPdf !== idNom) && idNom,
    creeLe: ligne.cree_le, app: ligne.app, mode: ligne.mode,
    nbRegistre: ligne.nb_mots, nbLu: emp.nb, ajoutes, manquants, inconnus,
    producteur: [info.Creator, info.Producer].filter(Boolean).join(' / '),
    reenregistre: !!(info.ModDate && info.CreationDate && info.ModDate !== info.CreationDate)
  };
}

/** Variante pour un document pdf.js déjà ouvert (getDocument(...).promise). Ne lève jamais d'erreur. */
export async function verifierDocumentPdf(doc, nomFichier = '') {
  try {
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      pages.push(c.items.map(it => it.str).join(' '));
    }
    let info = {};
    try { info = (await doc.getMetadata()).info || {}; } catch (e) { /* sans métadonnées */ }
    return await verifierTexte(pages.join('\n'), nomFichier, info);
  } catch (e) {
    return { niveau: 'neutre', titre: 'Intégrité non vérifiée', detail: String(e.message || e) };
  }
}
