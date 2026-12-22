/**
 * tableur/js/tableur-pdf.js
 *
 * Bouton bleu « Imprimer en PDF » (en bas à droite de l'écran) pour le Tableur Mermoz Lab.
 * Même format que les autres comptes rendus (en-tête MathiLab, pied de page, identifiant
 * unique id=xxxxxxxx, nom de fichier NOM_Prenom_…), via js/compte-rendu.js.
 *
 * Contenu du PDF, pour CHAQUE feuille du classeur :
 *   - uniquement les lignes et colonnes contenant des cellules complétées (repères d'origine) ;
 *   - les graphiques (rendus en image) ;
 *   - les objets insérés : images, zones de texte, formes, équations, SmartArt, Text Art ;
 *   - les commentaires de cellules ;
 *   - le chapitre choisi et le commentaire rédigé par l'élève (zone sous le tableur) ;
 *   - la liste des formules saisies (cellule, formule, résultat).
 *
 * Identification : nom, prénom, classe et date sont repris de l'accueil (identite-pdf.js).
 * Le premier clic ouvre la fenêtre d'identification pré-remplie ; le PDF est généré au clic suivant.
 *
 * Chargé par index.html : <script type="module" src="js/tableur-pdf.js"></script>
 */

import { genererCompteRendu } from '../../js/compte-rendu.js';

const T = window.Tableur;

const MAX_COLONNES_PAR_TABLEAU = 9;   // au-delà, le tableau est découpé en blocs de colonnes
const MAX_LIGNES = 400;               // lignes imprimées par feuille (avec mention si tronqué)
const MAX_FORMULES = 250;
const MAX_COMMENTAIRES = 100;
const CLE_COMMENTAIRE = 'mermoz_tableur_commentaire';

/* ==========================================================
   LECTURE DU CLASSEUR
   ========================================================== */

function nomColonne(i) {
  let n = i + 1, s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function nomCellule(y, x) { return nomColonne(x) + (y + 1); }

// Valeur affichée dans la grille (formules calculées, formats appliqués) ; à défaut, valeur saisie.
function texteAffiche(feuille, y, x, brut) {
  let td = null;
  try {
    const rec = feuille.inst && feuille.inst.records && feuille.inst.records[y] && feuille.inst.records[y][x];
    td = rec && rec.element ? rec.element : rec;
  } catch (err) { td = null; }
  // data-affiche : valeur mise au format (€, %, date…) par js/accueil.js
  const affiche = td && td.textContent != null ? String(td.getAttribute('data-affiche') ?? td.textContent).trim() : null;
  if (affiche !== null && (affiche !== '' || brut === '' || brut == null)) return affiche;
  return brut == null || brut === false ? '' : String(brut);
}

function estFormule(brut) {
  return typeof brut === 'string' && /^=./.test(brut.trim());
}

function imageDepuisUrl(url) {
  if (!url) return null;
  const img = new Image();
  img.src = url;
  return img;
}

/* ==========================================================
   SECTIONS DU COMPTE RENDU
   ========================================================== */

function jetons(canon) {
  const m = {};
  String(canon || '').split(';').forEach(j => { const i = j.indexOf(':'); if (i > 0) m[j.slice(0, i)] = j.slice(i + 1); });
  return m;
}

// Mise en forme d'une cellule de la grille → style en ligne du document imprimé.
function styleImprime(feuille, snap, y, x) {
  const m = jetons(snap.styles[y + ',' + x]);
  const td = feuille.inst?.records?.[y]?.[x];
  const css = [];
  ['font-weight', 'font-style', 'color', 'background-color', 'text-align', 'vertical-align', 'white-space',
    'font-family', 'text-decoration-line', 'writing-mode', 'text-orientation', 'direction']
    .forEach(k => { if (m[k]) css.push(k + ':' + m[k]); });
  if (!m['text-align']) css.push('text-align:left');
  if (m['font-size']) css.push('font-size:' + (parseInt(m['font-size'], 10) * 8 / 11).toFixed(1) + 'pt');
  // mise en forme conditionnelle : prioritaire sur les couleurs choisies
  const mfc = { 'acc-mfc-rouge': ['#ffc7ce', '#9c0006'], 'acc-mfc-jaune': ['#ffeb9c', '#9c5700'], 'acc-mfc-vert': ['#c6efce', '#006100'] };
  Object.keys(mfc).forEach(k => { if (td?.classList.contains(k)) css.push('background-color:' + mfc[k][0], 'color:' + mfc[k][1]); });
  const cotes = { t: 'top', b: 'bottom', l: 'left', r: 'right' };
  String(m.bordure || '').split('').forEach(c => { if (cotes[c]) css.push('border-' + cotes[c] + ':1.6px solid #111'); });
  if (m.hauteur) css.push('height:' + Math.round(+m.hauteur * 0.75) + 'pt');
  return css.length ? css.join(';') + ';' : '';
}

// Lignes et colonnes contenant au moins une cellule complétée, colorée ou encadrée.
// Les repères d'origine (A, B, C… et 1, 2, 3…) sont conservés ; les lignes filtrées ne sont pas imprimées.
function sectionsTableau(feuille, snap) {
  const data = snap.data || [];
  const nbColsTotal = data.reduce((m, l) => Math.max(m, l.length), 0);
  const colonnesRemplies = new Set();
  const remplies = [];

  data.forEach((rangee, y) => {
    if (feuille.inst?.rows?.[y]?.classList.contains('acc-filtre')) return;
    const textes = [], utiles = [];
    for (let x = 0; x < nbColsTotal; x++) {
      const texte = texteAffiche(feuille, y, x, rangee ? rangee[x] : '');
      textes.push(texte);
      const utile = texte.trim() !== '' || /(^|;)(background-color|bordure):/.test(snap.styles[y + ',' + x] || '');
      utiles.push(utile);
      if (utile) colonnesRemplies.add(x);
    }
    if (utiles.some(Boolean)) remplies.push({ y, textes, utiles });
  });
  if (!remplies.length) return [];

  const sections = [];
  const nomF = snap.nom || 'Feuille';
  const colonnes = [...colonnesRemplies].sort((a, b) => a - b);
  const imprimees = remplies.slice(0, MAX_LIGNES);

  for (let c0 = 0; c0 < colonnes.length; c0 += MAX_COLONNES_PAR_TABLEAU) {
    const bloc = colonnes.slice(c0, c0 + MAX_COLONNES_PAR_TABLEAU);
    const entetes = ['', ...bloc.map(nomColonne)];
    const retenues = imprimees.filter(r => bloc.some(x => r.utiles[x]));
    if (!retenues.length) continue;
    const lignes = retenues.map(r => [String(r.y + 1), ...bloc.map(x => r.textes[x])]);
    const styles = retenues.map(r => ['', ...bloc.map(x => styleImprime(feuille, snap, r.y, x))]);
    const angles = retenues.map(r => [0, ...bloc.map(x => +jetons(snap.styles[r.y + ',' + x]).angle || 0)]);

    let titre = 'Feuille « ' + nomF + ' »';
    if (colonnes.length > MAX_COLONNES_PAR_TABLEAU) titre += ' — colonnes ' + nomColonne(bloc[0]) + ' à ' + nomColonne(bloc[bloc.length - 1]);

    sections.push({ titre, tableau: { entetes, lignes, styles, angles, reserveBas: true }, fluide: true });
  }

  if (remplies.length > MAX_LIGNES) {
    sections.push({ texte: '… ' + (remplies.length - MAX_LIGNES) + ' ligne(s) supplémentaire(s) de la feuille « ' + nomF + ' » non imprimée(s).' });
  }
  return sections;
}

function sectionsGraphiques(feuille, snap) {
  const sections = [];
  const graphiques = (T.graphiques || []).filter(g => g.feuille === feuille.id);
  graphiques.forEach((g, i) => {
    let url = null;
    try { url = T.graphiqueEnImage ? T.graphiqueEnImage(g, 1000, 560) : null; } catch (err) { url = null; }
    const img = imageDepuisUrl(url);
    if (!img) return;
    sections.push({
      titre: 'Graphique ' + (i + 1) + (g.titre ? ' — ' + g.titre : '') + ' (feuille « ' + (snap.nom || 'Feuille') + ' »)',
      canvas: img,
      echelle: 0.85,
      legende: g.plage ? 'Données : ' + g.plage : undefined,
    });
  });
  return sections;
}

function texteObjet(o) {
  switch (o.type) {
    case 'texte':
    case 'texteart':
    case 'forme':
      return o.texte ? String(o.texte) : '';
    case 'equation':
      return o.latex ? 'Équation : ' + o.latex : '';
    case 'smartart':
      return Array.isArray(o.items)
        ? o.items.map(it => (it && typeof it === 'object' ? (it.texte || it.t || it.label || '') : String(it))).filter(Boolean).join(' → ')
        : '';
    default:
      return '';
  }
}

function sectionsInsertion(feuille, snap, ins) {
  const sections = [];
  if (!ins) return sections;

  const objets = (ins.objets || []).filter(o => o.feuille === feuille.id);
  const nomF = snap.nom || 'Feuille';

  objets.filter(o => o.type === 'image' && o.src).forEach((o, i) => {
    const img = imageDepuisUrl(o.src);
    if (img) sections.push({ titre: 'Image ' + (i + 1) + (o.alt ? ' — ' + o.alt : '') + ' (feuille « ' + nomF + ' »)', canvas: img, echelle: 0.6 });
  });

  const lignes = objets
    .filter(o => o.type !== 'image')
    .map(o => [({ texte: 'Zone de texte', texteart: 'Text Art', forme: 'Forme', equation: 'Équation', smartart: 'SmartArt', segment: 'Segment' }[o.type] || o.type), texteObjet(o)])
    .filter(l => l[1]);
  if (lignes.length) {
    sections.push({ titre: 'Objets insérés (feuille « ' + nomF + ' »)', tableau: { entetes: ['Objet', 'Contenu'], lignes }, fluide: true });
  }

  const coms = (ins.commentaires || {})[feuille.id] || {};
  const lignesCom = Object.keys(coms).slice(0, MAX_COMMENTAIRES).map(cle => {
    const p = cle.split(',');
    const c = coms[cle] || {};
    return [nomCellule(+p[0], +p[1]), c.t || '', [c.a, c.d].filter(Boolean).join(' — ') || '—'];
  }).filter(l => l[1]);
  if (lignesCom.length) {
    sections.push({ titre: 'Commentaires (feuille « ' + nomF + ' »)', tableau: { entetes: ['Cellule', 'Commentaire', 'Auteur'], lignes: lignesCom }, fluide: true });
  }
  return sections;
}

function sectionFormules(feuille, snap) {
  const data = snap.data || [];
  const lignes = [];
  let total = 0;
  for (let y = 0; y < data.length; y++) {
    for (let x = 0; x < (data[y] || []).length; x++) {
      const brut = data[y][x];
      if (!estFormule(brut)) continue;
      total++;
      if (lignes.length < MAX_FORMULES) lignes.push([nomCellule(y, x), T.util.versLocal(String(brut)), texteAffiche(feuille, y, x, '') || '—']);
    }
  }
  if (!lignes.length) return [];
  const sections = [{ titre: 'Formules saisies (feuille « ' + (snap.nom || 'Feuille') + ' »)', tableau: { entetes: ['Cellule', 'Formule', 'Résultat'], lignes }, fluide: true }];
  if (total > MAX_FORMULES) sections.push({ texte: '… ' + (total - MAX_FORMULES) + ' formule(s) supplémentaire(s) non listée(s).' });
  return sections;
}

function sectionCommentaireEleve() {
  const texte = (document.getElementById('commentaireEleve')?.value || '').trim();
  return texte ? [{ titre: 'Commentaire de l’élève sur sa production', texte, fluide: true }] : [];
}

// Le commentaire est conservé dans le navigateur, comme le classeur ; « Nouveau » l'efface.
function suivreCommentaire() {
  const zone = document.getElementById('commentaireEleve');
  if (!zone) return;
  try { zone.value = localStorage.getItem(CLE_COMMENTAIRE) || ''; } catch (err) { /* stockage indisponible */ }
  const enregistrer = () => {
    try { localStorage.setItem(CLE_COMMENTAIRE, zone.value); } catch (err) { /* stockage indisponible */ }
  };
  zone.addEventListener('input', enregistrer);
  T.on('nouveau', () => { zone.value = ''; enregistrer(); window.MermozChapitre?.effacer(); });
}

// Ordre du document : tous les tableaux, puis tous les graphiques, puis les
// objets insérés et commentaires, les formules saisies et le commentaire de l'élève.
function construireSections() {
  let ins = null;
  try { ins = (T.instantane() || {}).insertion || null; } catch (err) { ins = null; }

  const tableaux = [], graphiques = [], objets = [], formules = [];
  (T.feuilles || []).forEach(feuille => {
    let snap = null;
    try { snap = T.lireFeuille(feuille); } catch (err) { console.error('[tableur-pdf] lecture de la feuille impossible :', err); }
    if (!snap) return;

    tableaux.push(...sectionsTableau(feuille, snap));
    graphiques.push(...sectionsGraphiques(feuille, snap));
    objets.push(...sectionsInsertion(feuille, snap, ins));
    formules.push(...sectionFormules(feuille, snap));
  });
  return [...tableaux, ...graphiques, ...objets, ...formules, ...sectionCommentaireEleve()];
}

/* ==========================================================
   BOUTON FLOTTANT « IMPRIMER EN PDF » + IDENTIFICATION
   ========================================================== */

const STYLE = `
.tab-pdf-barre {
  position: fixed; right: 16px; bottom: 44px; z-index: 10001;
  display: flex; flex-direction: column; align-items: stretch; gap: 10px;
  max-width: calc(100vw - 32px); box-sizing: border-box;
  padding: 10px 14px; border: 1px solid #d5e2ec; border-radius: 12px;
  background: #f5f9fc; color: #243b73; font-family: inherit;
  box-shadow: 0 6px 20px rgba(20, 40, 70, 0.25);
}
.tab-pdf-barre:not(.tab-pdf-ouverte) { padding: 0; border: none; background: transparent; box-shadow: none; }
.tab-pdf-barre:not(.tab-pdf-ouverte) .tab-pdf-champs { display: none; }
.tab-pdf-champs { display: flex; flex-direction: column; gap: 10px; width: 250px; }
.tab-pdf-entete { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-weight: bold; color: #243b73; }
.tab-pdf-fermer {
  width: 36px; height: 36px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
  cursor: pointer; color: #ffffff; font-size: 1.3rem; font-weight: bold; line-height: 1;
  border: none; border-radius: 50%; background: #4169e1; box-shadow: 0 3px 8px rgba(65, 105, 225, 0.30);
}
.tab-pdf-fermer:hover { background: #1e90ff; }
.tab-pdf-fermer:focus-visible { outline: 3px solid #1e90ff; outline-offset: 3px; }
.tab-pdf-champ { display: flex; flex-direction: column; gap: 4px; }
.tab-pdf-champ label { font-size: 0.8rem; font-weight: bold; color: #243b73; }
.tab-pdf-champ input {
  min-height: 38px; padding: 0 10px; box-sizing: border-box; width: 100%;
  color: #172033; font-size: 0.95rem; font-family: inherit;
  border: 1px solid #c3d3ec; border-radius: 6px; background: #e9effd;
}
.tab-pdf-champ input:focus { outline: 3px solid #1e90ff; outline-offset: 1px; background: #f8fcff; }
.tab-pdf-bouton {
  min-height: 44px; padding: 0 22px; display: inline-flex; align-items: center; justify-content: center;
  gap: 9px; cursor: pointer; color: #ffffff; font-size: 0.95rem; font-weight: bold; font-family: inherit;
  border: none; border-radius: 9px; background: #4169e1; box-shadow: 0 3px 8px rgba(65, 105, 225, 0.35);
  transition: background 0.2s ease, transform 0.2s ease;
}
.tab-pdf-bouton:hover:not(:disabled) { background: #1e90ff; transform: translateY(-2px); }
.tab-pdf-bouton:focus-visible { outline: 3px solid #1e90ff; outline-offset: 3px; }
.tab-pdf-bouton:disabled { cursor: wait; opacity: 0.55; }
.tab-pdf-bouton svg { width: 20px; height: 20px; flex: 0 0 auto; }
@media print { .tab-pdf-barre { display: none !important; } }
`;

const ICONE_PDF = `
<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/>
  <path d="M6 14h12v7H6z" fill="currentColor" fill-opacity="0.25"/>
</svg>`;

function champHtml(id, libelle, type = 'text', autocomplete = 'off') {
  return `<div class="tab-pdf-champ">
    <label for="${id}">${libelle}</label>
    <input id="${id}" type="${type}" autocomplete="${autocomplete}" spellcheck="false">
  </div>`;
}

function creerBarre() {
  const barre = document.createElement('div');
  barre.className = 'tab-pdf-barre';
  barre.setAttribute('role', 'group');
  barre.setAttribute('aria-label', 'Compte rendu PDF');

  const identiteDansLaPage = Boolean(document.getElementById('nom-eleve'));

  barre.innerHTML = `
    ${identiteDansLaPage ? '' : `<div class="tab-pdf-champs">
      <div class="tab-pdf-entete">
        <span>Identification</span>
        <button type="button" class="tab-pdf-fermer" title="Fermer" aria-label="Fermer la fenêtre d’identification">−</button>
      </div>
      ${champHtml('nom-eleve', 'Nom', 'text', 'family-name')}
      ${champHtml('prenom-eleve', 'Prénom', 'text', 'given-name')}
      ${champHtml('classe-eleve', 'Classe')}
      ${champHtml('date-eleve', 'Date', 'date')}
    </div>`}
    <button type="button" class="tab-pdf-bouton" id="btnImprimerPdf" title="Générer le compte rendu du classeur en PDF">
      ${ICONE_PDF}
      Imprimer en PDF
    </button>`;
  return barre;
}

function demarrer() {
  if (!T) { console.warn('[tableur-pdf] window.Tableur introuvable'); return; }
  if (document.getElementById('btnImprimerPdf')) return;
  suivreCommentaire();

  const style = document.createElement('style');
  style.id = 'tab-pdf-style';
  style.textContent = STYLE;
  document.head.appendChild(style);

  const barre = creerBarre();
  const bouton = barre.querySelector('.tab-pdf-bouton');
  document.body.appendChild(barre);

  const fermer = () => barre.classList.remove('tab-pdf-ouverte');
  barre.querySelector('.tab-pdf-fermer')?.addEventListener('click', fermer);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') fermer(); });

  bouton.addEventListener('click', async () => {
    // Premier clic : la zone d'identification s'ouvre, pré-remplie avec l'identité
    // de l'élève ou de l'enseignant. Deuxième clic : impression.
    const ouverte = barre.classList.contains('tab-pdf-ouverte');
    window.MermozIdentite?.preremplir();
    const manque = ['nom-eleve', 'prenom-eleve'].map(id => document.getElementById(id))
      .find(champ => champ && !champ.value.trim());
    if (barre.querySelector('.tab-pdf-champs') && (!ouverte || manque)) {
      barre.classList.add('tab-pdf-ouverte');
      (manque || bouton).focus();
      return;
    }

    bouton.disabled = true;
    try {
      // Boîte d'impression du navigateur : ne pas la compter comme une sortie de page.
      try { window.AntiTriche && window.AntiTriche.pause && window.AntiTriche.pause(60000); } catch (err) { /* ignoré */ }
      // Les graphiques sont rendus en différé : on laisse la grille et les graphiques se mettre à jour.
      await new Promise(r => setTimeout(r, 50));

      const sections = construireSections();
      if (!sections.length) {
        window.alert('Rien à imprimer : le classeur est vide.');
        return;
      }
      const chapitre = window.MermozChapitre?.section();
      if (chapitre) sections.unshift(chapitre);

      await genererCompteRendu({
        marque: 'mathilab',
        titre: 'Réalisation sous tableur',
        domaine: 'Tableur',
        tp: 'Tableur Mermoz Lab',
        sections,
        apresImpression: fermer,
      });
    } catch (err) {
      console.error('[tableur-pdf] impression impossible :', err);
      window.alert('Impossible de générer le PDF : ' + err.message);
    } finally {
      bouton.disabled = false;
    }
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
else demarrer();