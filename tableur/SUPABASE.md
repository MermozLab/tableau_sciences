# Collaboration via Supabase Realtime

Alternative au relais Node (`serveur/`) : rien à héberger, le HTTPS est fourni par Supabase.
Le tableur échange les modifications (Yjs) par **Broadcast** sur un canal `mermozlab-<code>` et la liste
des participants par **Presence**. Aucune table n'est utilisée, aucune donnée n'est conservée par Supabase :
une salle disparaît quand tout le monde la quitte (téléchargez le fichier pour le garder).

## Mise en place (tout se fait dans le navigateur)
1. Sur supabase.com, **créer un projet réservé au tableur** (ne pas réutiliser celui du suivi des élèves :
   quotas Realtime partagés). Choisir une région européenne.
2. *Project Settings → API Keys* : copier l'**URL du projet** et la clé **publique** (« publishable », ou « anon »).
   Ne jamais utiliser la clé « secret » / « service_role » : `js/config.js` est lisible par tout le monde.
3. *Project Settings → Realtime settings* : vérifier que **Allow public access** est activé
   (nécessaire, car les canaux du tableur sont publics).
4. Dans `js/config.js` :
   ```js
   window.TABLEUR_CONFIG = {
     collabProvider: 'supabase',
     collabUrl: '',
     supabaseUrl: 'https://xxxxxxxx.supabase.co',
     supabaseKey: 'sb_publishable_…'
   };
   ```
5. Publier `js/config.js`, `index.html`, `js/collab.js`, `js/collab-supabase.js`, `lib/supabase.js`.

## Test
Ouvrir le tableur dans deux navigateurs (ou une fenêtre de navigation privée), « Collaborer », prénom,
**Créer une salle** dans le premier, puis **Rejoindre** avec le code dans le second : le tableau se recopie,
les modifications et les curseurs apparaissent des deux côtés.

## Limites à connaître
- Plan gratuit : 200 connexions simultanées et ~100 messages/s pour le projet. Une classe est très en dessous ;
  le module regroupe les modifications (≈ 5 messages/s par personne au maximum) et découpe les gros classeurs
  en morceaux sous la limite de 256 Ko par message.
- Un projet gratuit inactif peut être **mis en pause** par Supabase : la collaboration ne marche plus tant
  qu'il n'est pas relancé depuis le tableau de bord.
- Toute personne qui connaît le code de salle (10 caractères aléatoires) peut rejoindre et modifier ;
  il n'y a pas d'authentification. Partagez le code seulement avec le groupe concerné.
- Le contenu des classeurs transite par Supabase : tenez-en compte pour les données personnelles d'élèves.
- La clé publique est visible dans la page : ne l'utilisez que sur ce projet dédié.
