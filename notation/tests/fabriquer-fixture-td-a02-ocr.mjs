// Régénère fixtures-td-a02-ocr.json : node notation/tests/fabriquer-fixture-td-a02-ocr.mjs
//
// Le fichier d'origine (sortie Tesseract réelle de « TD A02.pdf ») n'a jamais été versé au dépôt : cette fixture
// est RECONSTRUITE au format Tesseract attendu par lignesDepuisOcr() — pages → lignes { text, bbox, words:[{ text, bbox }] } —
// à partir du contenu du même TD (voir la voie « IA vision » de scan-pdf.test.mjs), avec le bruit typique de
// l'OCR : symboles parasites en début de ligne (« | », « @ »), badge « NOTE © @ © » lu comme cellule séparée,
// pastille « ALGÈBRE — TD02 | Tle » illisible, sigles de compétences absents.
// Chaque ligne = liste de cellules ; les mots d'une cellule sont rapprochés, les cellules sont séparées par un grand espace.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const H = 22;                 // hauteur d'une ligne (px)
const ECART_MOT = 8;          // espace entre deux mots d'une même cellule
const ECART_CELLULE = 90;     // espace entre deux cellules (> 1,6 × hauteur : cellules distinctes)

function ligne(cellules, y) {
  const words = [];
  let x = 60;
  cellules.forEach((cell, i) => {
    if (i) x += ECART_CELLULE;
    String(cell).split(" ").forEach((mot, j) => {
      if (j) x += ECART_MOT;
      const larg = Math.max(10, mot.length * 11);
      words.push({ text: mot, bbox: { x0: x, y0: y, x1: x + larg, y1: y + H } });
      x += larg;
    });
  });
  return { text: cellules.join(" "), bbox: { x0: 60, y0: y, x1: x, y1: y + H }, words };
}
const page = lignes => lignes.map((c, i) => ligne(c, 80 + i * 34));

const NOTE = "NOTE © @ ©";
const pages = [
  page([
    ["17/12/2026 08:55", "MermozLab_anti-triche_17122026"],
    ["MathiLab", "Compte-rendu généré le 17/12/2026"],
    ["Bac Pro — Mathématiques"],
    ["Étudier et comparer des suites numériques"],
    ["NOM", "PRÉNOM", "CLASSE", "DATE"],
    ["BAZIN", "Maël", "TLOG", "17/12/2026"],
    ["Contexte professionnel"],
    ["Filière", "Tle — Métiers de la logistique"],
    ["Le volume de colis traité par un entrepôt augmente d'un pourcentage fixe chaque mois (suite géométrique)."],
    ["| Q1. Donner la définition d'une suite géométrique, la formule du terme de rang n et celle de la somme", NOTE],
    ["des n premiers termes."],
    ["@ U0xq^n"],
    ["id=be24d191"],
    ["https://mermozlab.codeberg.page/sciences/ 1/3"]
  ]),
  page([
    ["Q2. Calculer, avec l'onglet, le terme de rang n et la somme des n premiers termes de la suite étudiée.", NOTE],
    ["10", "Dernier terme calculé 15513.28", "Somme des n premiers termes 125778.93"],
    ["Q3. À partir du nuage de points (n ; un), expliquer le sens de variation de la suite selon la position de", NOTE],
    ["la raison par rapport à 1."],
    ["le sens de variation de la suite selon la position de la raison par rapport à 1:"],
    ["Sens de variation croissante (u0 > 0 et q > 1 : avec q=1,05> la suite est croissante.)"],
    ["| Q4. Vérifier un terme de la suite par un second calcul (multiplications successives par la raison).", NOTE],
    ["n=2 : 10000 x 1,05 x 1,05= 11 025"],
    ["Q5. Répondre à la problématique de l'onglet :", NOTE],
    ["PROBLÉMATIQUE"],
    ["Quel volume de colis l'entrepôt devra-t-il traiter dans n mois, et quel volume cumulé sur la période ?"],
    ["n1"],
    ["id=be24d191"]
  ]),
  page([
    ["Auto-évaluation des compétences"],
    ["DOMAINE", "SIGLE", "JE SUIS CAPABLE DE...", "NIVEAU (0 À 2)"],
    ["S'approprier", "APP", "Identifier le premier terme et la raison (r ou q) d'une suite dans une situation donnée.", "1"],
    ["Réaliser", "REA", "Calculer un terme de rang donné et la somme des n premiers termes d'une suite arithmétique ou géométrique.", "2"],
    ["Analyser / Raisonner", "ANA", "Déterminer et justifier le sens de variation d'une suite arithmétique ou géométrique.", "2"],
    ["Valider", "VAL", "Comparer deux évolutions et justifier un choix.", "1"],
    ["Communiquer", "COM", "Argumenter une comparaison d'évolutions à l'oral ou à l'écrit.", "0"],
    ["Radar des compétences"],
    ["BARÈME", "TOTAL", "NOTE"],
    ["0 = non traité · 1 = partiel · 2 = réussi", "…… / 10", "…… / 20"],
    ["MathiLab — Mermoz Lab", "TD02"]
  ])
];
const sortie = join(dirname(fileURLToPath(import.meta.url)), "fixtures-td-a02-ocr.json");
fs.writeFileSync(sortie, JSON.stringify(pages, null, 1) + "\n");
console.log("écrit :", sortie);
