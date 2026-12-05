/* Configuration du tableur Mermoz Lab
 *
 * collabProvider : relais utilisé pour le travail collaboratif
 *     'websocket' (défaut) : relais Node du dossier serveur/ (voir serveur/README.md)
 *     'supabase'           : Supabase Realtime, rien à héberger (voir SUPABASE.md)
 *
 * collabUrl      : (relais Node) adresse du serveur, ex. 'wss://tableur.mon-ecole.fr'
 *
 * supabaseUrl, supabaseKey : (Supabase) adresse du projet et clé PUBLIQUE (« publishable » / « anon »).
 *     Ne jamais mettre ici la clé « service_role » ou « secret » : ce fichier est lisible par tout le monde.
 *     Utiliser un projet Supabase réservé au tableur.
 */
window.TABLEUR_CONFIG = {
  collabProvider: 'supabase',
  collabUrl: '',
  supabaseUrl: 'https://obsqakmhtvfuwnoxoksr.supabase.co',
  supabaseKey: 'sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu'
};
