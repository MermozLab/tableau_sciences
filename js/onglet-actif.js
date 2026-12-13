/**
 * js/onglet-actif.js
 *
 * Règle commune des comptes rendus : dans « Manipulations », seul l'onglet
 * actif est imprimé.
 */

/**
 * Vrai si l'élément (ou l'identifiant) se trouve dans l'onglet actif : tous les
 * .tab-panel qui le contiennent (sous-onglets compris) portent la classe « actif ».
 * Un élément placé hors onglets est toujours considéré comme actif.
 */
export function estDansOngletActif(cible) {
  const el = typeof cible === 'string' ? document.getElementById(cible) : cible;
  for (let p = el?.closest('.tab-panel'); p; p = p.parentElement?.closest('.tab-panel')) {
    if (!p.classList.contains('actif')) return false;
  }
  return true;
}
