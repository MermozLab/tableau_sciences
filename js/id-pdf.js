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

  // 1. Pied de page visible : un élément fixe est répété sur chaque page imprimée
  //    (l'identifiant reste imprimé sur le PDF, même s'il n'est plus dans le nom du fichier)
  if (!doc.getElementById('id-pdf-style')) {
    const style = doc.createElement('style');
    style.id = 'id-pdf-style';
    style.textContent = `
      #id-pdf-pied { display: none; }
      @media print {
        .id-pdf-parent { padding-bottom: 12mm; }
        #id-pdf-pied {
          display: block; position: fixed; bottom: 4mm; right: 10mm;
          font: 8pt/1 monospace; color: #555; z-index: 9999;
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

  // >>> INTÉGRITÉ (3 lignes ajoutées) : empreinte du contenu imprimé enregistrée dans Supabase
  sceller({ id, doc, racine: parent });

  return id;
}
