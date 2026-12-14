// Corrigés : dépôt et suppression réservés à l'administrateur.
// À charger APRÈS corriges.js (utilise son client Supabase « sb »).
// La protection réelle est assurée par les règles RLS de Supabase ;
// ce script masque seulement les boutons inutiles.
(() => {
  const ADMIN = 'patrick.pruvost@ac-normandie.fr';

  const style = document.createElement('style');
  style.textContent = `
    body:not(.est-admin) #ongDepot,
    body:not(.est-admin) #vueDepot,
    body:not(.est-admin) [data-suppr] { display: none !important; }`;
  document.head.appendChild(style);

  sb.auth.onAuthStateChange((_evenement, session) => {
    const admin = session?.user?.email?.toLowerCase() === ADMIN;
    document.body.classList.toggle('est-admin', admin);
    // Si l'onglet de dépôt était ouvert, on revient à la recherche
    if (!admin) document.getElementById('ongRech')?.click();
  });
})();