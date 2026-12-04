# Relais de collaboration du tableur

Un site hébergé sur Codeberg Pages est **statique** : il ne peut pas relier entre eux les navigateurs de
plusieurs personnes. Ce petit serveur Node (`server.js`, ~50 lignes) joue seulement le rôle de **relais** :

- il transmet les modifications d'un navigateur aux autres navigateurs de la même salle ;
- il **ne stocke rien** (ni disque, ni base de données) : une salle disparaît de sa mémoire quand le
  dernier participant la quitte ;
- il n'accepte que les salles nommées `mermozlab-<code>` et, si configuré, que les pages de votre site.

Le tableur fonctionne sans lui ; sans relais, seul le bouton « Collaborer » est inutilisable.

## 1. Lancer le relais
Prérequis : Node.js 18 ou plus.

```bash
cd serveur
npm install
npm start                       # écoute sur le port 1234
```

Variables utiles :

| Variable | Rôle | Exemple |
|---|---|---|
| `PORT` | port d'écoute (défaut 1234) | `PORT=8080` |
| `ALLOWED_ORIGINS` | pages autorisées à se connecter (recommandé) | `https://mermozlab.codeberg.page` |
| `MAX_ROOMS` | nombre maximal de salles simultanées (défaut 200) | `MAX_ROOMS=50` |

Avec Docker :
```bash
docker build -t tableur-relais .
docker run -d --restart unless-stopped -p 127.0.0.1:1234:1234 \
  -e ALLOWED_ORIGINS=https://mermozlab.codeberg.page tableur-relais
```
`ALLOWED_ORIGINS` contient l'**origine** (schéma + domaine, sans chemin) de la page qui affiche le tableur,
par exemple `https://mermozlab.codeberg.page` ; plusieurs valeurs se séparent par des virgules.

## 2. Le mettre derrière HTTPS (obligatoire)
Une page en `https://` ne peut se connecter qu'à un serveur en `wss://`. Placez le relais derrière un
serveur web qui gère le certificat.

**Caddy** (certificat automatique) :
```
tableur.mon-ecole.fr {
    reverse_proxy 127.0.0.1:1234
}
```

**Nginx** :
```
location / {
    proxy_pass http://127.0.0.1:1234;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

Test : ouvrir `https://tableur.mon-ecole.fr` dans un navigateur doit afficher « Relais du tableur Mermoz Lab : en service ».

## 3. Où l'héberger
- **Serveur de l'établissement** ou petit serveur auto-hébergé (Raspberry Pi…) : maîtrise totale des données.
- **Hébergeur Node.js** (Render, Fly.io, Koyeb, etc.) : vérifiez les conditions du forfait gratuit
  (mise en veille, quotas) et préférez un hébergement dans l'Union européenne si des élèves l'utilisent.
- Aucune donnée n'est conservée par le relais, mais le contenu des tableaux y transite : tenez-en compte
  pour les données personnelles d'élèves (information des familles, hébergeur conforme au RGPD).

## 4. Brancher le tableur
Dans `config.js` du tableur :
```js
window.TABLEUR_CONFIG = { collabUrl: 'wss://tableur.mon-ecole.fr' };
```
Chaque personne ouvre « Collaborer », saisit son prénom, puis **crée** une salle ou **rejoint** celle d'un
camarade avec son code (ou son lien d'invitation). Toute personne qui possède le code peut modifier le classeur :
partagez-le seulement avec le groupe concerné.

## Limites du relais
- Pas d'authentification : la protection repose sur le code de salle (10 caractères aléatoires) et sur
  `ALLOWED_ORIGINS` (qui bloque les autres sites web, pas les clients non-navigateur).
- Si le réseau de l'établissement bloque les WebSocket, la collaboration ne se connecte pas
  (le message « Le serveur ne répond pas » s'affiche) ; le reste du tableur n'est pas affecté.
