/**
 * js/compte-rendu.js  (RACINE du site, point unique SciLab + MathiLab)
 *
 * Module partagé de génération et d'impression du compte rendu de TP / TD
 * (tous les domaines des plateformes laboratory et mathilab). Le style provient de css/compte-rendu.css,
 * situé à la racine du site (trame @media print du document imprimé).
 *
 *   genererCompteRendu({ titre, domaine, tp, sections, noteFinale, canvases })
 *
 * Sections acceptées :
 *   { titre, items: [{ label, valeur }] }
 *   { titre, tableau: { entetes: [], lignes: [[]] }, canvas?, legende? }
 *   { titre, notation: true, competence, texte, rappel?, rappelEtiquette? }   (question notée 0 / 1 / 2 ;
 *     `rappel` = texte de l'énoncé rappelé au-dessus de la réponse, ex. la problématique)
 *   { titre, texte }                               (texte libre)
 *   { titre, texte, code: true }                   (texte en police à chasse fixe, indentation
 *     conservée : programme Python, sortie de console…)
 * En-tête : niveau ('2nde' | '1ère' | 'Tle', pastille à côté de l'étiquette),
 *   marque: 'scilab' | 'mathilab' | 'pylab' | 'algolab' (logo + nom ; si absente, déduite
 *   du domaine / de l'étiquette TP : Algèbre, Analyse, Statistiques… → MathiLab ;
 *   Algorithmique → AlgoLab ; Python → PyLab ; sinon SciLab),
 *   discipline? (texte en haut à droite), domaine + tp (étiquette), titre (titre du TP).
 * Option générale : apresImpression (fonction) → appelée quand la boîte d'impression
 *   du navigateur se referme (clic sur « Enregistrer » ou « Annuler » ; événement
 *   afterprint), par exemple pour refermer une fenêtre de la page.
 * Annexes : un outil (Tableur, NumWorks, PyLab, GéoGébra) dont le menu « Chapitre » est renseigné
 *   (js/choix-chapitre.js) enregistre son document dans localStorage, par élève et par chapitre ;
 *   le compte rendu du module de ce chapitre (S02, A01, G03…, identifiant publié par js/navigation.js)
 *   l'imprime en fin de document sous « Annexes au compte rendu ». annexer: false désactive l'enregistrement.
 * Option graphique : echelle (0.5 = image à 50 % de la largeur).
 * Option commune : position: 'fin' → la rubrique est imprimée après les questions.
 * Option commune : fluide: true → la rubrique peut se poursuivre sur la page suivante
 *   (long tableau : il commence juste sous le bloc précédent, ses lignes ne sont jamais
 *   coupées et l’en-tête du tableau est répété à chaque page).
 *
 * `canvas` (section) et `canvases[].canvas` acceptent un <canvas>, un <svg>, une <img>
 * ou un conteneur qui en contient un (ex. <div class="graphique-conteneur">) ; le
 * graphique est capturé en image au moment de l'impression.
 *
 * Le matériel coché (.materiel-check-input dans #materiel-verrerie /
 * #materiel-equipements) est repris automatiquement.
 *
 * Déroulement : aucune fenêtre intermédiaire. L'identité est lue dans la rubrique
 * « Identification » de la page (#nom-eleve, #prenom-eleve, #classe-eleve,
 * #date-eleve ; nom et prénom obligatoires s'ils sont présents dans la page) et
 * toutes les parties sont imprimées.
 * Le document est construit dans une iframe hors écran (copie des feuilles
 * de style de la page + compte-rendu.css), puis imprimé : l'élève choisit
 * « Enregistrer au format PDF ». Le titre du document est
 * MermozLab_NOM_Prenom_id=xxxxxxxx, qui devient le nom de fichier proposé
 * (option config.prefixeFichier pour changer le préfixe ; vide = ancien format
 * NOM_Prenom_TPxx_compte-rendu_id=xxxxxxxx).
 *
 * Identifiant unique : chaque génération reçoit un identifiant aléatoire
 * (id=a3f9c2e1), imprimé en pied de chaque page et repris dans le titre du PDF.
 * Il est produit par ./id-pdf.js (fichier unique dans js/ à la racine du site,
 * partagé par tous les comptes rendus).
 *
 * Pourquoi une iframe plutôt que body.cr-printing : si `afterprint` n'est pas
 * déclenché (iOS Safari, annulation sur certains navigateurs), la page restait
 * entièrement masquée ; l'iframe n'affecte jamais la page de l'élève.
 */

import { marquerPdf, nomFichierPdf } from './id-pdf.js';
import './identite-pdf.js'; // pré-remplit #nom-eleve / #prenom-eleve / #classe-eleve d'après l'accueil

/* ==========================================================
   FEUILLE DE STYLE DU DOCUMENT
   ========================================================== */

// css/compte-rendu.css est à la RACINE du site (/sciences/css/), comme ce module
// (/sciences/js/) : depuis js/compte-rendu.js → ../css/. Elle est
// liée directement dans l'iframe d'impression (voir imprimer()), jamais dans
// la page de l'élève.
const URL_CSS = new URL('../css/compte-rendu.css', import.meta.url).href;

/* ==========================================================
   UTILITAIRES
   ========================================================== */

function e(valeur) {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Texte saisi par l'élève : les retours à la ligne sont conservés à l'impression.
function eMulti(valeur) {
  return e(valeur).replace(/\r?\n/g, '<br>');
}

function canvasVersImage(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  try {
    return canvas.toDataURL('image/png');
  } catch (err) {
    console.error('[compte-rendu] capture du canvas impossible :', err);
    return null;
  }
}

// Propriétés recopiées en style en ligne : une image SVG chargée via data: URI
// ne voit ni les feuilles de style de la page ni les variables CSS (var(--…)).
const PROPRIETES_SVG = [
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap',
  'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor',
  'dominant-baseline',
];

function svgVersImage(svg) {
  try {
    const boite = svg.getBoundingClientRect();
    const clone = svg.cloneNode(true);
    const origines = [svg, ...svg.querySelectorAll('*')];
    const copies = [clone, ...clone.querySelectorAll('*')];

    origines.forEach((origine, i) => {
      const style = getComputedStyle(origine);
      const css = PROPRIETES_SVG
        .map(p => [p, style.getPropertyValue(p)])
        .filter(([, v]) => v)
        .map(([p, v]) => `${p}:${v}`)
        .join(';');
      if (copies[i] && css) copies[i].setAttribute('style', css);
    });

    let [vx, vy, vw, vh] = (clone.getAttribute('viewBox') || '')
      .split(/[\s,]+/).map(Number);

    if (!(vw > 0 && vh > 0)) {
      if (!(boite.width > 0 && boite.height > 0)) return null;
      vx = 0; vy = 0; vw = boite.width; vh = boite.height;
      clone.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    }

    // xmlns ajouté par XMLSerializer (un setAttribute('xmlns') le dupliquerait → SVG invalide).
    clone.setAttribute('width', boite.width > 0 ? boite.width : vw);
    clone.setAttribute('height', boite.height > 0 ? boite.height : vh);

    const fond = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    fond.setAttribute('x', vx);
    fond.setAttribute('y', vy);
    fond.setAttribute('width', vw);
    fond.setAttribute('height', vh);
    fond.setAttribute('style', 'fill:#fff;stroke:none');
    clone.insertBefore(fond, clone.firstChild);

    const xml = new XMLSerializer().serializeToString(clone);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  } catch (err) {
    console.error('[compte-rendu] capture du SVG impossible :', err);
    return null;
  }
}

// <canvas>, <svg>, <img> ou conteneur d'un des trois → URL d'image (ou null).
function elementVersImage(el) {
  if (!el) return null;
  if (typeof HTMLCanvasElement !== 'undefined' && el instanceof HTMLCanvasElement) {
    return canvasVersImage(el);
  }
  if (el.matches?.('svg')) return svgVersImage(el);

  // Image déjà prête (ex. graphique Matplotlib de PyLab, en data: URI).
  if (el.tagName === 'IMG') return el.currentSrc || el.src || null;

  const canvas = el.querySelector?.('canvas');
  if (canvas) {
    const src = canvasVersImage(canvas);
    if (src) return src;
  }
  const svg = el.querySelector?.('svg');
  if (svg) return svgVersImage(svg);
  return null;
}

function lireMateriel(idConteneur) {
  const conteneur = document.getElementById(idConteneur);
  if (!conteneur) return [];
  return [...conteneur.querySelectorAll('.materiel-check-input:checked')]
    .map(cb => cb.dataset.nom)
    .filter(Boolean);
}

function dateFr(valeurIso) {
  const d = valeurIso ? new Date(valeurIso + 'T12:00:00') : new Date();
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR');
}

// Nom de fichier proposé pour le PDF, pour tous les comptes rendus du site :
//    MermozLab_NOM_Prenom   (puis _id=xxxxxxxx, ajouté par id-pdf.js)
//  - config.prefixeFichier : remplace le préfixe « MermozLab » ;
//    une valeur vide ('' ou false) rétablit l'ancien format NOM_Prenom_TPxx_compte-rendu.
function nomFichier(config, eleve) {
  const prefixe = config.prefixeFichier ?? 'MermozLab';
  const elements = prefixe
    ? [prefixe, eleve.nom, eleve.prenom]
    : [eleve.nom, eleve.prenom, config.tp, 'compte-rendu'];
  return nomFichierPdf(elements);
}

/* ==========================================================
   BLOCS DU DOCUMENT IMPRIMÉ
   ========================================================== */

const STYLE_TABLEAU = 'width:100%;border-collapse:collapse;font-size:8pt;margin:4px 0;';
const STYLE_CELLULE = 'border:1px solid #9CA3AF;padding:3px 6px;text-align:center;';

function htmlItems(items) {
  return `<table class="cr-items"><tbody>${items.map(it =>
    `<tr><td>${e(it.label)}</td><td>${eMulti(it.valeur)}</td></tr>`).join('')}</tbody></table>`;
}

// styles / angles (facultatifs) : tableaux parallèles à `lignes` (style CSS et inclinaison de chaque cellule).
function htmlTableau({ entetes = [], lignes = [], reserveBas = false, styles, angles }) {
  const th = entetes.map(h => `<th style="${STYLE_CELLULE}background:#EAF1F8;">${e(h)}</th>`).join('');
  const contenu = (c, angle) => angle
    ? `<span style="display:inline-block;transform:rotate(${-Number(angle)}deg);">${e(c)}</span>` : e(c);
  const tr = lignes.map((l, i) =>
    `<tr>${l.map((c, j) => `<td style="${STYLE_CELLULE}${e(styles?.[i]?.[j] || '')}">${contenu(c, angles?.[i]?.[j])}</td>`).join('')}</tr>`).join('');
  return `<table style="${STYLE_TABLEAU}"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${reserveBas
    // Pied vide répété à chaque page : la place de l'identifiant id=… (pas de chevauchement).
    ? `<tfoot style="display:table-footer-group;"><tr><td colspan="${entetes.length}" style="border:none;height:8mm;padding:0;"></td></tr></tfoot>`
    : ''}</table>`;
}

// echelle (0 à 1, facultatif) : largeur de l'image en proportion de la page,
// centrée (ex. 0.5 pour le radar des compétences).
function htmlGraphique(source, legende, echelle) {
  const src = elementVersImage(source);
  if (!src) return '';
  const taille = echelle > 0 && echelle < 1
    ? ` style="width:${Math.round(echelle * 100)}%;display:block;margin:5px auto 0;"`
    : '';
  return `<img class="cr-graphique" src="${e(src)}" alt=""${taille}>`
    + (legende ? `<p class="cr-vide" style="margin:2px 0 0;font-size:7.5pt;">${e(legende)}</p>` : '');
}

function htmlSection(section) {
  let corps = '';
  if (Array.isArray(section.items) && section.items.length) corps += htmlItems(section.items);
  if (section.tableau) corps += htmlTableau(section.tableau);
  if (section.canvas) corps += htmlGraphique(section.canvas, section.legende, section.echelle);
  if (section.texte && !section.notation) {
    // code: true → police à chasse fixe, indentation et espaces conservés
    // (programme Python, sortie de console).
    corps += section.code
      ? `<pre class="cr-code">${e(section.texte)}</pre>`
      : `<div class="cr-texte-libre">${eMulti(section.texte)}</div>`;
  }
  const fluide = section.fluide
    ? ' style="break-inside:auto;page-break-inside:auto;"'
    : '';
  return `<div class="cr-section"${fluide}>${section.titre ? `<h3>${e(section.titre)}</h3>` : ''}${corps}</div>`;
}

function htmlQuestion(q) {
  const reponse = q.texte
    ? eMulti(q.texte)
    : '<span class="cr-vide">(pas de réponse saisie)</span>';
  return `
    <div class="cr-section cr-section-question">
      <div class="cr-question-entete">
        <p class="cr-question-titre">${e(q.titre)}</p>
        <div class="cr-question-droite">
          ${q.competence ? `<span class="cr-comp-badge" style="color:#1B6CA8;border-color:#1B6CA8;">${e(q.competence)}</span>` : ''}
          <span class="cr-notation">
            <span class="cr-notation-label">Note</span>
            <span class="cr-notation-case">0</span>
            <span class="cr-notation-case">1</span>
            <span class="cr-notation-case">2</span>
          </span>
        </div>
      </div>
      ${q.rappel ? `<p class="cr-question-rappel"><span class="cr-question-rappel-etiquette">${e(q.rappelEtiquette || 'Rappel')}</span>${eMulti(q.rappel)}</p>` : ''}
      <div class="cr-reponse-zone">${reponse}</div>
    </div>`;
}

function htmlMateriel() {
  const verrerie = lireMateriel('materiel-verrerie');
  const equipements = lireMateriel('materiel-equipements');
  if (!verrerie.length && !equipements.length) return '';

  const bloc = (titre, noms) => noms.length
    ? `<h4>${titre}</h4><ul class="cr-materiel">${noms.map(n => `<li>${e(n)}</li>`).join('')}</ul>`
    : '';

  return `<div class="cr-section"><h3>Matériel utilisé</h3>${bloc('Équipements', equipements)}${bloc('Verrerie', verrerie)}</div>`;
}

function htmlCourbes(canvases) {
  const blocs = (canvases || []).map(({ canvas, titre }) => {
    const img = htmlGraphique(canvas, null);
    return img ? `<h4>${e(titre)}</h4>${img}` : '';
  }).filter(Boolean);
  return blocs.length ? `<div class="cr-section"><h3>Graphiques</h3>${blocs.join('')}</div>` : '';
}

function htmlNoteFinale(nbQuestions) {
  const total = nbQuestions * 2;
  return `
    <div class="cr-note-finale">
      <div class="cr-note-grille">
        <div class="cr-note-bareme">
          <span class="cr-note-label">Barème</span>
          <span class="cr-note-val">0 = non traité · 1 = partiel · 2 = réussi</span>
        </div>
        ${nbQuestions ? `
        <div class="cr-note-case">
          <span class="cr-note-label">Total</span>
          <span class="cr-note-blanc">…… / ${total}</span>
        </div>` : ''}
        <div class="cr-note-case cr-note-grande">
          <span class="cr-note-label">Note</span>
          <span class="cr-note-blanc">…… / 20</span>
        </div>
      </div>
    </div>`;
}

// Logos des modèles d'en-tête (SciLab : fiole ; MathiLab : calculatrice ; PyLab : terminal ;
// AlgoLab : algorigramme). Même gabarit 34×40, même charte bleue.
const LOGO_SCILAB = `
  <svg viewBox="0 0 34 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M11 3h12v3.5h-2v8.5l8.2 14.6a3.4 3.4 0 0 1-2.9 5H7.7a3.4 3.4 0 0 1-2.9-5L13 15V6.5h-2z" fill="#DDF1FD" stroke="#1B6CA8" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M7.4 26c3.2-1.6 5.8 1 9.4-.3 3-1 5.600-.8 9.800.3l1.800 3.400a2 2 0 0 1-1.800 3H7.400a2 2 0 0 1-1.800-3z" fill="#1B6CA8"/>
    <circle cx="16" cy="29" r="1.5" fill="#fff"/><circle cx="21.500" cy="30.500" r="1" fill="#fff"/>
    <circle cx="17.500" cy="17.500" r="1.400" fill="#1B6CA8"/><circle cx="20" cy="21.500" r="1" fill="#1B6CA8"/>
  </svg>`;

const LOGO_MATHILAB = `
  <svg viewBox="0 0 34 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="1" width="30" height="38" rx="5" fill="#1B6CA8" stroke="#134B75" stroke-width="1.5"/>
    <rect x="6" y="5" width="22" height="8" rx="1.5" fill="#fff"/>
    <g fill="#fff">
      <rect x="7" y="17" width="5" height="4.5" rx="0.8"/><rect x="14.5" y="17" width="5" height="4.5" rx="0.8"/><rect x="22" y="17" width="5" height="4.5" rx="0.8"/>
      <rect x="7" y="23.5" width="5" height="4.5" rx="0.8"/><rect x="14.5" y="23.5" width="5" height="4.5" rx="0.8"/><rect x="22" y="23.5" width="5" height="4.5" rx="0.8"/>
      <rect x="7" y="30" width="5" height="4.5" rx="0.8"/><rect x="14.5" y="30" width="5" height="4.5" rx="0.8"/><rect x="22" y="30" width="5" height="4.5" rx="0.8"/>
    </g>
  </svg>`;

const LOGO_PYLAB = `
  <svg viewBox="0 0 34 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="1" width="30" height="38" rx="5" fill="#1B6CA8" stroke="#134B75" stroke-width="1.5"/>
    <rect x="6" y="5" width="22" height="6" rx="1.5" fill="#fff"/>
    <circle cx="9" cy="8" r="1" fill="#1B6CA8"/><circle cx="13" cy="8" r="1" fill="#1B6CA8"/>
    <path d="M8 17l7 6-7 6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M18 31h9" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
  </svg>`;

const LOGO_ALGOLAB = `
  <svg viewBox="0 0 34 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect x="2" y="1" width="30" height="38" rx="5" fill="#1B6CA8" stroke="#134B75" stroke-width="1.5"/>
    <rect x="9" y="5" width="16" height="6" rx="3" fill="#fff"/>
    <path d="M17 11v4M17 27v3" stroke="#fff" stroke-width="2"/>
    <path d="M17 15l7 6-7 6-7-6z" fill="#fff"/>
    <rect x="10" y="30" width="14" height="6" rx="1.5" fill="#fff"/>
  </svg>`;

const MARQUES = {
  scilab: {
    cle: 'scilab', nom: 'SciLab', debut: 'Sci', fin: 'Lab',
    discipline: 'Bac Pro — Sciences physiques et chimiques', logo: LOGO_SCILAB,
  },
  mathilab: {
    cle: 'mathilab', nom: 'MathiLab', debut: 'Mathi', fin: 'Lab',
    discipline: 'Bac Pro — Mathématiques', logo: LOGO_MATHILAB,
  },
  pylab: {
    cle: 'pylab', nom: 'PyLab', debut: 'Py', fin: 'Lab',
    discipline: 'Bac Pro — Programmation Python', logo: LOGO_PYLAB,
  },
  algolab: {
    cle: 'algolab', nom: 'AlgoLab', debut: 'Algo', fin: 'Lab',
    discipline: 'Bac Pro — Mathématiques — Algorithmique', logo: LOGO_ALGOLAB,
  },
};

// Marque de l'en-tête : config.marque si elle est connue ; sinon déduite du
// domaine et de l'étiquette TP (jamais du titre : « Analyse d'une solution »
// est un TP de chimie). Les domaines de sciences physiques gardent SciLab.
function choisirMarque(config) {
  const demandee = String(config.marque || '').toLowerCase();
  if (MARQUES[demandee]) return MARQUES[demandee];

  const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const domaine = norm(config.domaine);
  const tp = norm(config.tp);

  if (/chimi|physi|electric|acoust|optiq|thermi|mecani|signaux|science/.test(domaine)) return MARQUES.scilab;
  if (/pylab|python/.test(domaine)) return MARQUES.pylab;
  if (/algolab|algorithm|programmation/.test(domaine)) return MARQUES.algolab;
  if (/algebre|analyse|statisti|probabilit|geometri|mathemati/.test(domaine) || /^td\s*\d/.test(tp)) return MARQUES.mathilab;
  return MARQUES.scilab;
}

// Niveau de classe choisi par l'élève (« 2nde », « 1ère », « Tle », avec ou sans
// accent / majuscule) → pastille bleue de l'en-tête ; rien si non reconnu.
function htmlNiveau(brut) {
  const n = String(brut || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let contenu = '';
  if (/tle|term/.test(n)) contenu = 'Tle';
  else if (/(^|[^0-9])1(?![0-9])|premi/.test(n)) contenu = '1<sup>ère</sup>';
  else if (/(^|[^0-9])2(?![0-9])|second/.test(n)) contenu = '2<sup>nde</sup>';
  return contenu ? `<span class="cr-niveau-pastille">${contenu}</span>` : '';
}

// config.marque : 'scilab' | 'mathilab' | 'pylab' | 'algolab' (voir choisirMarque). config.discipline remplace
// la mention « Bac Pro — … » du coin supérieur droit.
function construireDocument(config, eleve, corps) {
  const marque = choisirMarque(config);
  const m = `cr-marque-${marque.cle}`;
  const badge = [config.domaine || 'Sciences', config.tp].filter(Boolean).join(' — ');
  return `
    <header class="cr-entete ${m}">
      <div class="cr-logo">${marque.logo}<span class="cr-logo-texte"><b>${marque.debut}</b>${marque.fin}</span></div>
      <div class="cr-entete-droite">Compte-rendu généré le ${e(dateFr(''))}<br>${e(config.discipline || marque.discipline)}</div>
    </header>
    <div class="cr-sous-entete">
      <span class="cr-domaine-badge ${m}">${e(badge)}</span>${htmlNiveau(config.niveau)}
    </div>
    <h1 class="cr-titre-tp">${e(config.titre || 'Compte rendu de TP')}</h1>
    <div class="cr-identification">
      <div><span class="cr-label">Nom</span><span class="cr-valeur">${e(eleve.nom)}</span></div>
      <div><span class="cr-label">Prénom</span><span class="cr-valeur">${e(eleve.prenom)}</span></div>
      <div><span class="cr-label">Classe</span><span class="cr-valeur">${e(eleve.classe)}</span></div>
      <div><span class="cr-label">Date</span><span class="cr-valeur">${e(eleve.date)}</span></div>
      <div><span class="cr-label">Identifiant</span><span class="cr-valeur cr-id-pdf no-typo" data-id-pdf></span></div>
    </div>
    ${corps}
    <footer class="cr-pied"><span>${marque.nom} — Mermoz Lab</span><span>${e(config.tp || '')}</span></footer>`;
}

/* ==========================================================
   IMPRESSION / PDF (iframe hors écran)
   ========================================================== */

// Règles minimales garantissant un PDF A4 correct même si compte-rendu.css
// n'a pas pu être chargé. Placées AVANT les feuilles de style de la page :
// celles-ci gardent la priorité.
const CSS_NOYAU = `
  @page { size: A4; margin: 12mm; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  img { max-width: 100%; height: auto; }
  .cr-section, .cr-section-question, .cr-note-finale { break-inside: avoid; page-break-inside: avoid; }
  h3, h4 { break-after: avoid; page-break-after: avoid; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  thead { display: table-header-group; }
  /* Garde-fou : sans compte-rendu.css, le logo SVG (gabarit 34×40) remplirait la
     page. Cette règle est placée AVANT les feuilles de style : compte-rendu.css,
     quand il est chargé, garde la priorité. */
  .cr-logo svg { width: 34px; height: 40px; flex: none; }
`;

// Attend le chargement des <link rel="stylesheet"> du document imprimé (3 s au plus
// par feuille) et signale dans la console celles qui n'ont pas pu être chargées.
function attendreFeuilles(doc) {
  const liens = [...doc.querySelectorAll('link[rel="stylesheet"]')];

  return Promise.all(liens.map(lien => new Promise(resolve => {
    if (lien.sheet) return resolve();

    const fin = setTimeout(() => {
      console.warn('[compte-rendu] feuille de style non chargée :', lien.href);
      resolve();
    }, 3000);

    lien.addEventListener('load', () => { clearTimeout(fin); resolve(); }, { once: true });
    lien.addEventListener('error', () => {
      clearTimeout(fin);
      console.warn('[compte-rendu] feuille de style introuvable :', lien.href);
      resolve();
    }, { once: true });
  })));
}

function imprimer(html, titreDocument, apresImpression) {

  return new Promise(resolve => {

    document.getElementById('cr-print-frame')?.remove();

    // Mêmes feuilles de style que la page (global.css via style.css : variables,
    // polices, reset.css, print.css…) + compte-rendu.css, dédoublonnées par URL.
    const feuilles = [...new Set([
      ...[...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.href).filter(Boolean),
      URL_CSS,
    ])];

    const frame = document.createElement('iframe');
    frame.id = 'cr-print-frame';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // Hors écran mais bien rendue : visibility:hidden / display:none l'exclueraient
    // du rendu sous Chrome et Safari (PDF vide).
    frame.style.cssText =
      'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none;';

    // body.cr-printing + #cr-print-container : les sélecteurs de compte-rendu.css
    // continuent de s'appliquer tels quels dans l'iframe.
    frame.srcdoc = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<title>${e(titreDocument)}</title>
<style>${CSS_NOYAU}</style>
${feuilles.map(h => `<link rel="stylesheet" href="${e(h)}">`).join('\n')}
</head>
<body class="cr-printing"><div id="cr-print-container">${html}</div></body></html>`;

    frame.addEventListener('load', async () => {

      const win = frame.contentWindow;
      const doc = frame.contentDocument;

      // Feuilles de style prêtes avant l'ouverture du dialogue : imprimer trop tôt
      // donnait un PDF sans mise en page (logo géant, texte brut).
      await attendreFeuilles(doc);

      // Typographie du PDF : x / y en italique, virgule décimale et séparateur de milliers
      // (js/typographie.js ; l'iframe n'est pas observée, on l'applique ici).
      // Pages sans js/typographie.js (PyLab, NumWorks, GéoGébra…) : chargement à la demande,
      // en mode manuel (la page vivante n'est pas modifiée, seul le PDF l'est).
      try {
        if (!window.Typographie) {
          window.TYPOGRAPHIE_MANUELLE = true;
          await import('./typographie.js');
        }
        window.Typographie?.appliquer(doc.body);
      } catch (err) {
        console.warn('[compte-rendu] typographie :', err);
      }

      // Polices et images (graphiques) prêtes avant l'ouverture du dialogue.
      try {
        await Promise.all([
          doc.fonts?.ready,
          ...[...doc.images].map(img => (img.decode ? img.decode().catch(() => {}) : null)),
        ]);
      } catch (err) {
        console.warn('[compte-rendu] attente des ressources interrompue :', err);
      }

      const ancienTitre = document.title;
      const restaurer = () => {
        document.title = ancienTitre;
        setTimeout(() => frame.remove(), 500);
      };
      // Fin de l'impression (« Enregistrer » ou « Annuler » dans la boîte du navigateur) :
      // nettoyage, puis rappel facultatif de la page (une seule fois, même si
      // afterprint est émis par la page ET par l'iframe).
      let notifie = false;
      const finImpression = () => {
        restaurer();
        if (notifie) return;
        notifie = true;
        try {
          apresImpression?.();
        } catch (err) {
          console.error('[compte-rendu] apresImpression a échoué :', err);
        }
      };
      win.addEventListener('afterprint', finImpression, { once: true });
      window.addEventListener('afterprint', finImpression, { once: true });

      // Identifiant unique du PDF : pied de page sur chaque page imprimée, et
      // titre du document (page + iframe) = NOM_Prenom_TPxx_compte-rendu_id=xxxxxxxx,
      // qui devient le nom de fichier proposé à l'enregistrement du PDF.
      // Appelé après la capture d'ancienTitre : restaurer() remet le titre d'origine.
      marquerPdf(doc, titreDocument, doc.getElementById('cr-print-container'));

      try {
        win.focus();
        window.AntiTriche && window.AntiTriche.pause && window.AntiTriche.pause(60000);
        win.print();
      } catch (err) {
        console.error('[compte-rendu] impression impossible :', err);
        restaurer();
        window.alert("Impossible d'ouvrir la fenêtre d'impression. Essayer avec un autre navigateur.");
      }

      resolve();

    }, { once: true });

    document.body.appendChild(frame);
  });
}

/* ==========================================================
   IDENTITÉ (rubrique « Identification » de la page)
   ========================================================== */

function lireEleve() {
  // Identité validée sur l'accueil (identite-pdf.js) : sert de valeur par défaut
  // si la page n'a pas de rubrique « Identification » ou si un champ est vide.
  const accueil = window.MermozIdentite?.lire() || {};
  const val = (id, secours) => (document.getElementById(id)?.value || '').trim() || secours || '';
  return {
    nom: val('nom-eleve', accueil.nom),
    prenom: val('prenom-eleve', accueil.prenom),
    classe: val('classe-eleve', accueil.classe),
    date: dateFr(val('date-eleve')), // vide → date du jour
  };
}

// Nom et prénom obligatoires (s'ils sont présents dans la page) : le champ
// vide est signalé à l'élève, sans fenêtre supplémentaire.
function identiteIncomplete() {
  window.MermozIdentite?.preremplir();
  if (window.MermozIdentite?.lire()) return false; // identité déjà validée sur l'accueil
  for (const id of ['nom-eleve', 'prenom-eleve']) {
    const champ = document.getElementById(id);
    if (!champ || champ.value.trim()) continue;

    const message = 'Renseigner le nom et le prénom dans la rubrique « Identification » avant de générer le compte rendu.';

    if (champ.offsetParent === null) { // rubrique repliée : champ invisible
      window.alert(message);
      return true;
    }

    champ.setCustomValidity(message);
    champ.addEventListener('input', () => champ.setCustomValidity(''), { once: true });
    champ.scrollIntoView({ block: 'center' });
    champ.focus();
    champ.reportValidity();
    return true;
  }
  return false;
}

/* ==========================================================
   ANNEXES (documents des outils rattachés au compte rendu du module)
   ========================================================== */

const CLE_ANNEXES = 'mermoz_annexes_chapitre';
const DUREE_ANNEXE_MS = 60 * 24 * 3600 * 1000;   // 60 jours
const TAILLE_MAX_ANNEXE = 2500000;               // caractères de HTML par annexe

// Chapitre du module affiché (« S02 »), publié par js/navigation.js ; "" hors module.
function chapitreDuModule() {
  return window.MermozModuleCourant?.chapitre || document.documentElement.dataset.chapitre || '';
}

function sansAccent(texte) {
  return String(texte || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Les annexes sont rangées par élève (identité validée sur l'accueil) : plusieurs élèves
// peuvent utiliser le même poste sans voir les documents des autres.
function cleAnnexesEleve() {
  const id = window.MermozIdentite?.lire() || lireEleve();
  return sansAccent(id.nom) + '|' + sansAccent(id.prenom);
}

function lireAnnexesStockees() {
  try {
    const o = JSON.parse(localStorage.getItem(CLE_ANNEXES) || '{}');
    return o && typeof o === 'object' ? o : {};
  } catch (err) { return {}; }
}

function ecrireAnnexesStockees(tout) {
  try { localStorage.setItem(CLE_ANNEXES, JSON.stringify(tout)); return true; } catch (err) { return false; }
}

function retirerAnnexesPerimees(tout) {
  const limite = Date.now() - DUREE_ANNEXE_MS;
  Object.keys(tout).forEach(eleve => {
    const chapitres = tout[eleve] || {};
    Object.keys(chapitres).forEach(ch => {
      Object.keys(chapitres[ch] || {}).forEach(o => { if (!(chapitres[ch][o].date > limite)) delete chapitres[ch][o]; });
      if (!Object.keys(chapitres[ch] || {}).length) delete chapitres[ch];
    });
    if (!Object.keys(chapitres).length) delete tout[eleve];
  });
}

// Enregistre (ou remplace) l'annexe d'un outil pour un chapitre. Renvoie false si le stockage est plein :
// le PDF de l'outil reste généré normalement, seule l'annexe manque.
function annexer(chapitre, outil, titre, html) {
  const eleve = cleAnnexesEleve();
  if (!chapitre || eleve === '|' || !html || html.length > TAILLE_MAX_ANNEXE) return false;

  let tout = lireAnnexesStockees();
  retirerAnnexesPerimees(tout);
  tout[eleve] = tout[eleve] || {};
  tout[eleve][chapitre] = tout[eleve][chapitre] || {};
  tout[eleve][chapitre][outil] = { titre, date: Date.now(), html };
  if (ecrireAnnexesStockees(tout)) return true;

  // Stockage plein : on libère d'abord les annexes des autres élèves, puis les autres chapitres du même élève.
  const miennes = tout[eleve];
  tout = { [eleve]: miennes };
  if (ecrireAnnexesStockees(tout)) return true;
  tout[eleve] = { [chapitre]: miennes[chapitre] };
  if (ecrireAnnexesStockees(tout)) return true;

  console.warn('[compte-rendu] annexe non enregistrée : stockage du navigateur plein');
  return false;
}

// HTML enregistré par ce même module : on retire malgré tout scripts, cadres et gestionnaires d'événements.
function assainirHtml(html) {
  const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,link,base,meta,form').forEach(n => n.remove());
  doc.querySelectorAll('*').forEach(n => {
    [...n.attributes].forEach(a => {
      if (/^on/i.test(a.name) || (/^(href|src|xlink:href)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name);
    });
  });
  return doc.body.innerHTML;
}

// Bloc « Annexes au compte rendu » du module affiché ('' s'il n'y a rien à annexer).
function htmlAnnexes() {
  const chapitre = chapitreDuModule();
  if (!chapitre) return '';
  const entrees = Object.values(lireAnnexesStockees()[cleAnnexesEleve()]?.[chapitre] || {})
    .filter(a => a && a.html)
    .sort((a, b) => a.date - b.date);
  if (!entrees.length) return '';

  const blocs = entrees.map((a, i) => {
    const quand = new Date(a.date);
    const saut = i === 0 ? '' : 'break-before:page;page-break-before:always;';
    return `<section class="cr-annexe" style="${saut}">`
      + `<h3 style="font-size:11pt;color:#0d4f8a;border-bottom:2px solid #1B6CA8;padding-bottom:2px;margin:10px 0 6px;">Annexe ${i + 1} — ${e(a.titre)}</h3>`
      + `<p class="cr-vide" style="margin:0 0 6px;font-size:8pt;">Document imprimé le ${e(quand.toLocaleDateString('fr-FR'))} à ${e(quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))}</p>`
      + assainirHtml(a.html)
      + '</section>';
  });
  return `<div class="cr-annexes" style="break-before:page;page-break-before:always;">`
    + `<h2 style="font-size:13pt;color:#0d4f8a;margin:0 0 4px;">Annexes au compte rendu</h2>${blocs.join('')}</div>`;
}

/* ==========================================================
   POINT D'ENTRÉE
   ========================================================== */

export async function genererCompteRendu(config = {}) {

  // Renvoie true si l'impression a été lancée, false sinon (identité incomplète,
  // rien à imprimer) : l'appelant sait ainsi s'il peut refermer sa fenêtre.
  if (identiteIncomplete()) return false;

  const sections = Array.isArray(config.sections) ? config.sections : [];
  const questions = sections.filter(s => s.notation);
  const autres = sections.filter(s => !s.notation);
  const rubriquesDebut = autres.filter(s => s.position !== 'fin');
  const rubriquesFin = autres.filter(s => s.position === 'fin');

  // Toutes les parties sont imprimées, dans cet ordre.
  const blocs = [];

  blocs.push(htmlMateriel());
  rubriquesDebut.forEach(s => blocs.push(htmlSection(s)));
  blocs.push(htmlCourbes(config.canvases));
  if (questions.length) blocs.push(questions.map(htmlQuestion).join(''));
  rubriquesFin.forEach(s => blocs.push(htmlSection(s)));
  if (config.noteFinale) blocs.push(htmlNoteFinale(questions.length));

  const corps = blocs.filter(Boolean).join('');

  if (!corps) {
    console.warn('[compte-rendu] rien à imprimer');
    return false;
  }

  const eleve = lireEleve();

  // Outil dont le menu « Chapitre » est renseigné : son document est aussi annexé au compte rendu du module.
  const chapitreOutil = config.annexer === false ? '' : (window.MermozChapitre?.id?.() || '');
  if (chapitreOutil) {
    annexer(chapitreOutil, [config.domaine, config.tp].filter(Boolean).join('|'), config.titre || config.tp || 'Production', corps);
  }

  // Compte rendu d'un module : les documents des outils enregistrés pour ce chapitre sont imprimés à la suite.
  const annexes = chapitreOutil ? '' : htmlAnnexes();

  await imprimer(
    construireDocument(config, eleve, corps + annexes),
    nomFichier(config, eleve) || 'compte-rendu',
    config.apresImpression
  );

  return true;
}

export default genererCompteRendu;