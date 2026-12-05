# Tableur Mermoz Lab

Tableur qui fonctionne entièrement dans le navigateur (aucun compte, aucune donnée envoyée
à un service tiers). Remplace l'ancien tableur CryptPad dont le lien n'existait plus.
Seul le travail à plusieurs en direct demande un relais : soit le petit serveur Node de `serveur/`,
soit Supabase Realtime (rien à héberger, voir `SUPABASE.md`) ; sans relais, tout le reste fonctionne.

## Fonctions
- **Feuilles multiples** : onglets en bas (ajouter, renommer par double-clic, supprimer).
- **Formules** en français ou en anglais : `=SOMME(A1:A10)`, `=MOYENNE(…)`, `=SI(A1>10;"oui";"non")`,
  `=ARRONDI(A1;2)`, `=RACINE(A1)`… Décimales avec virgule, arguments séparés par `;`.
- **Mise en forme** : gras, italique, alignement, couleur du texte et du fond.
- **Graphiques** : barres, barres horizontales, courbes, nuage de points, secteurs. Ils se mettent à
  jour avec les données, suivent les insertions/suppressions de lignes et colonnes, et s'enregistrent en PNG.
- **Fichiers** : ouvrir `.xlsx` (feuilles, styles, largeurs, formules), `.xls`, `.ods`, `.csv` ;
  télécharger en `.xlsx` (toutes les feuilles, formules, gras/italique/couleurs/alignement, largeurs,
  graphiques insérés comme images) ou `.csv` (feuille active, séparateur « ; », décimale « , »).
- **Collaboration en temps réel** (avec le relais) : salles par code ou lien, modifications visibles
  immédiatement, pastilles des participants et cellule sélectionnée par chacun.
- Enregistrement automatique dans le navigateur (localStorage).

## Mise en place
1. Copier le dossier `tableur/` à la racine du dépôt.
2. Ajouter au menu une entrée qui charge `./tableur/index.html` dans l'iframe (comme `./noise/index.html`).
3. *(Facultatif)* collaboration, au choix dans `js/config.js` (`collabProvider`) :
   - `'supabase'` : créer un projet Supabase dédié et renseigner `supabaseUrl` / `supabaseKey` (voir `SUPABASE.md`) ;
   - `'websocket'` : installer le relais Node (`serveur/README.md`) puis renseigner `collabUrl: 'wss://…'`. Le dossier `serveur/` n'a pas besoin d'être publié sur le site
   statique : il peut rester dans le dépôt ou être retiré.

## Limites connues
- Les formules ne se réfèrent qu'aux cellules de **leur feuille** (pas de `=Feuille2!A1`). À l'import,
  une formule inter-feuilles est remplacée par sa dernière valeur calculée dans le fichier.
- Les graphiques sont **exportés en images** dans le `.xlsx` (non modifiables dans Excel) ; les graphiques
  natifs d'un fichier importé ne sont **pas repris** (un avertissement l'indique).
- Cellules fusionnées et formats de nombre/date (pourcentages, monnaie…) non repris à l'import ;
  les dates importées deviennent du texte `jj/mm/aaaa`.
- Mise en forme gérée : gras, italique, alignement gauche/centre/droite, couleurs du texte et du fond.
  Polices, tailles et bordures ne sont ni lues ni écrites.
- Collaboration : la dernière modification d'une cellule l'emporte ; le serveur ne conserve rien (une salle
  disparaît quand tout le monde la quitte : téléchargez le fichier pour le garder) ; il faut une connexion
  WebSocket sortante autorisée par le réseau.
- Tailles : 2 000 lignes × 100 colonnes par feuille, 50 feuilles.

## Contenu du dossier
| Fichier | Rôle |
|---|---|
| `index.html`, `css/tableur.css` | page et styles |
| `js/config.js` | choix et réglages du relais de collaboration |
| `js/tableur.js` | noyau : feuilles, formules, styles, sauvegarde |
| `js/xlsx-io.js` | import / export `.xlsx`, `.xls`, `.ods`, `.csv` |
| `js/graphiques.js` | graphiques |
| `js/collab.js` | collaboration en temps réel (Yjs) |
| `js/collab-supabase.js` | relais Supabase Realtime (alternative au relais Node) |
| `SUPABASE.md` | mise en place de la collaboration via Supabase |
| `lib/` | bibliothèques embarquées (aucun CDN, aucune requête externe) |
| `serveur/` | relais Node pour la collaboration (à héberger à part ; inutile avec Supabase) |

## Bibliothèques embarquées (`lib/`)
| Bibliothèque | Version | Licence |
|---|---|---|
| Jspreadsheet CE + jsuites | 4.15.0 + 5.13.5 | MIT |
| ExcelJS (lecture/écriture .xlsx) | 4.4.0 | MIT |
| SheetJS (.xls, .ods) | 0.18.5 | Apache-2.0 |
| JSZip | 3.10.1 | MIT (double licence MIT / GPLv3) |
| Chart.js | 4.6.2 | MIT |
| Yjs + y-websocket (bundle `collab.bundle.js`) | 13.6.33 + 2.1.0 | MIT |
| supabase-js (`supabase.js`, build UMD) | 2.119.2 | MIT |

Les textes de licence sont dans `lib/LICENSE-*.txt`. Le code de `css/`, `js/` et `serveur/` est propre à MermozLab.
