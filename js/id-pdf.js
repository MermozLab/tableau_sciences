// id-pdf.js : identifiant unique par PDF, partagé par tous les comptes rendus

// >>> INTÉGRITÉ (ligne ajoutée) : sceau du contenu imprimé, voir js/integrite-pdf.js
import { sceller } from './integrite-pdf.js';

/** 8 caractères hexadécimaux, nouveau à chaque génération. */
export function genererIdPdf() {
  const octets = new Uint8Array(4);
  crypto.getRandomValues(octets);
  return Array.from(octets, b => b.toString(16).padStart(2, '0')).join('');
}

/** Date d'impression au format JJMMAAAA (ex. 15122026), heure locale du poste. */
export function datePourNomFichier(date = new Date()) {
  const jj = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${jj}${mm}${date.getFullYear()}`;
}

/**
 * Assemble les éléments d'un nom de fichier PDF avec « _ » (ex. MermozLab_DUPONT_Jean).
 * Import historique de js/compte-rendu.js, js/impression-identifiee.js et
 * techlab/js/progression-pole-mlds.js : s'il manque, ces modules ne se chargent
 * plus et, avec eux, tous les contrôleurs de TP (menu « filière » inactif).
 * @param {Array<string>} elements  morceaux du nom (les vides sont ignorés)
 * @returns {string} nom sans accents, espaces ni caractères interdits
 */
export function nomFichierPdf(elements = []) {
  const nettoyer = (t) => String(t)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim().replace(/\s+/g, '_');
  const nom = (Array.isArray(elements) ? elements : [elements])
    .filter((e) => e !== null && e !== undefined && String(e).trim() !== '')
    .map(nettoyer)
    .filter(Boolean)
    .join('_');
  return nom || 'MermozLab';
}

/** Recopie le titre du PDF sur toutes les pages qui contiennent le compte rendu
 *  (accueil > MathiLab > TP) : la plus haute donne son nom au fichier. */
function nommerPagesParentes(doc) {
  const titre = doc.title;
  const anciens = [];
  let w = doc.defaultView;
  try {
    while (w && w !== w.parent) {
      w = w.parent;
      if (w.document.title !== titre) {
        anciens.push([w.document, w.document.title]);
        w.document.title = titre;
      }
    }
  } catch { /* page parente d'un autre site : inaccessible */ }
  const restaurer = () => anciens.splice(0).forEach(([d, t]) => { d.title = t; });
  doc.defaultView.addEventListener('afterprint', restaurer, { once: true });
  window.addEventListener('afterprint', restaurer, { once: true });
}

/**
 * Marque le contenu qui va être imprimé en PDF.
 * @param {Document}    doc     document imprimé (document, ou iframe.contentDocument)
 * @param {string}      titre   base du nom de fichier, déjà assemblée par l'appelant
 *                              (ex. MermozLab_NOM_Prenom, voir nomFichierPdf) ;
 *                              l'id est ajouté ici : MermozLab_NOM_Prenom_id=xxxxxxxx
 * @param {HTMLElement} parent  élément qui reste visible à l'impression
 *                              (ex. #cr-print-container) ; par défaut doc.body
 * @returns {string} l'identifiant, au format "id=a3f9c2e1"
 */
export function marquerPdf(doc, titre = 'Compte-rendu', parent = doc.body) {
  const id = 'id=' + genererIdPdf();

  // 1. Pied de page transparent : un élément fixe est répété sur chaque page imprimée.
  //    Invisible à l'œil, il reste dans le texte du PDF et sert de référence à la
  //    vérification d'intégrité (comparaison avec l'identifiant visible près de la date).
  if (!doc.getElementById('id-pdf-style')) {
    const style = doc.createElement('style');
    style.id = 'id-pdf-style';
    style.textContent = `
      #id-pdf-pied { display: none; }
      @media print {
        .id-pdf-parent { padding-bottom: 12mm; }
        #id-pdf-pied {
          display: block; position: fixed; bottom: 4mm; right: 10mm;
          font: 8pt/1 monospace; color: transparent; z-index: 9999;
        }
      }`;
    doc.head.appendChild(style);
  }
  parent.classList.add('id-pdf-parent');
  let pied = doc.getElementById('id-pdf-pied');
  if (!pied) {
    pied = doc.createElement('div');
    pied.id = 'id-pdf-pied';
  }
  parent.appendChild(pied);
  pied.textContent = id;

  // Identifiant visible (rubrique « Identifiant », à côté de la date). À remplir
  // avant sceller() pour qu'il fasse partie du contenu enregistré.
  doc.querySelectorAll('[data-id-pdf]').forEach((el) => { el.textContent = id; });

  // 2. Titre du PDF (métadonnée) et nom de fichier proposé :
  //    le navigateur reprend le titre de la page à l'impression.
  //    Format : MermozLab_NOM_Prenom_id=xxxxxxxx (même règle pour tous les PDF).
  //    Titre vide ou générique (« Compte-rendu ») : on garde le préfixe MermozLab.
  const base = (titre && titre !== 'Compte-rendu') ? nomFichierPdf([titre]) : 'MermozLab';
  const titreComplet = `${base}_${id}`;
  const poserTitre = (d, w) => {
    const ancien = d.title;
    d.title = titreComplet;
    w.addEventListener('afterprint', () => { d.title = ancien; }, { once: true });
  };
  poserTitre(doc, doc.defaultView || window);
  if (doc !== document) poserTitre(document, window);   // cas de l'iframe

  nommerPagesParentes(doc);   // pages imbriquées (accueil, MathiLab, SciLab…)

  // >>> INTÉGRITÉ (3 lignes ajoutées) : empreinte du contenu imprimé enregistrée dans Supabase
  sceller({ id, doc, racine: parent });

  return id;
}
