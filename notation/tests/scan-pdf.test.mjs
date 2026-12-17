// Tests : node notation/tests/scan-pdf.test.mjs
// PDF sans couche texte (« Microsoft Print To PDF ») : lecture par transcription IA ou par OCR, puis parseur habituel.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { lignesDepuisTranscription, lignesDepuisOcr, completerEnteteScan, nettoyerLigneOcr } from "../analyse-scan.js";
import { analyserLignes } from "../analyse-parser.js";

const ici = dirname(fileURLToPath(import.meta.url));
const win = {};
vm.runInNewContext(fs.readFileSync(join(ici, "..", "chapitres-config.js"), "utf8"), { window: win, console });
const CHAPITRES = win.CHAPITRES_CONFIG.chapitres;

// --- nettoyage OCR
assert.equal(nettoyerLigneOcr("@Q1. Donner la définition NOTE © @"), "Q1. Donner la définition");
assert.equal(nettoyerLigneOcr("| Contexte professionnel"), "Contexte professionnel");
assert.equal(nettoyerLigneOcr("Q3. Expliquer la position de NOTE Me"), "Q3. Expliquer la position de");

// --- 1. Voie OCR (sortie Tesseract réelle de TD_A02.pdf)
{
  const L = lignesDepuisOcr(JSON.parse(fs.readFileSync(join(ici, "fixtures-td-a02-ocr.json"), "utf8")));
  const r = analyserLignes(L, "TD A02.pdf", { scan: "ocr" });
  completerEnteteScan(r, CHAPITRES);
  assert.deepEqual([r.nom, r.prenom, r.classe, r.niveau], ["BAZIN", "Maël", "TLOG", "Terminale"]);
  assert.deepEqual([r.domaine, r.codeTd, r.matiere, r.dateCopie, r.pdfId], ["ALGÈBRE", "TD02", "Mathématiques", "2026-12-17", "be24d191"]);
  assert.equal(r.titre, "TD02 — Étudier et comparer des suites numériques");
  assert.deepEqual(r.questions.map(q => q.code + ":" + q.competence), ["Q1:APP", "Q2:REA", "Q3:ANA", "Q4:VAL", "Q5:COM"]);
  assert.ok(r.questions.every(q => q.reponse), "toutes les réponses sont lues");
  assert.equal(r.problematique, "Quel volume de colis l'entrepôt devra-t-il traiter dans n mois, et quel volume cumulé sur la période ?");
  assert.ok(r.avertissements.some(a => /OCR/.test(a)));
  assert.doesNotMatch(r.questions.map(q => q.reponse).join("\n"), /id=|BAR[ÈE]ME|NOTE/);
  console.log("✔ OCR : identité, TD, compétences déduites, 5 réponses lues");
}

// --- 2. Voie IA vision (transcription telle que la renvoie « transcrire-copie »)
{
  const pages = [
    { lignes: [
      "17/12/2026 08:55 | MermozLab_anti-triche_17122026",
      "MathiLab | Compte-rendu généré le 17/12/2026",
      "Bac Pro — Mathématiques",
      "ALGÈBRE — TD02 | Tle",
      "Étudier et comparer des suites numériques",
      "NOM | PRÉNOM | CLASSE | DATE",
      "BAZIN | Maël | TLOG | 17/12/2026",
      "Contexte professionnel",
      "Filière | Tle — Métiers de la logistique",
      "Le volume de colis traité par un entrepôt augmente d'un pourcentage fixe chaque mois (suite géométrique).",
      "Q1. Donner la définition d'une suite géométrique, la formule du terme de rang n et celle de la somme | APP NOTE 0 1 2",
      "des n premiers termes.",
      "U0xq^n",
      "id=be24d191",
      "https://mermozlab.codeberg.page/sciences/ 1/3"] },
    { lignes: [
      "Q2. Calculer, avec l'onglet, le terme de rang n et la somme des n premiers termes de la suite étudiée. | REA NOTE 0 1 2",
      "10 Dernier terme calculé 15513.28 Somme des n premiers termes 125778.93",
      "Q3. À partir du nuage de points (n ; un), expliquer le sens de variation de la suite selon la position de | ANA NOTE 0 1 2",
      "la raison par rapport à 1.",
      "le sens de variation de la suite selon la position de la raison par rapport à 1:",
      "Sens de variation croissante (u0 > 0 et q > 1 : avec q=1,05> la suite est croissante.)",
      "Q4. Vérifier un terme de la suite par un second calcul (multiplications successives par la raison). | VAL NOTE 0 1 2",
      "n=2 : 10000 x 1,05 x 1,05= 11 025",
      "Q5. Répondre à la problématique de l'onglet : | COM NOTE 0 1 2",
      "PROBLÉMATIQUE",
      "Quel volume de colis l'entrepôt devra-t-il traiter dans n mois, et quel volume cumulé sur la période ?",
      "n1",
      "id=be24d191"] },
    { lignes: [
      "Auto-évaluation des compétences",
      "DOMAINE | SIGLE | JE SUIS CAPABLE DE... | NIVEAU (0 À 2)",
      "S'approprier | APP | Identifier le premier terme et la raison (r ou q) d'une suite dans une situation donnée. | 1",
      "Réaliser | REA | Calculer un terme de rang donné et la somme des n premiers termes d'une suite arithmétique ou géométrique. | 2",
      "Analyser / Raisonner | ANA | Déterminer et justifier le sens de variation d'une suite arithmétique ou géométrique. | 2",
      "Valider | VAL | Comparer deux évolutions et justifier un choix. | 1",
      "Communiquer | COM | Argumenter une comparaison d'évolutions à l'oral ou à l'écrit. | 0",
      "Radar des compétences",
      "BARÈME | TOTAL | NOTE",
      "0 = non traité · 1 = partiel · 2 = réussi | …… / 10 | …… / 20",
      "MathiLab — Mermoz Lab | TD02"] }
  ];
  const r = analyserLignes(lignesDepuisTranscription(pages), "TD A02.pdf", { scan: "ia" });
  assert.deepEqual([r.nom, r.prenom, r.classe, r.domaine, r.codeTd, r.pdfId], ["BAZIN", "Maël", "TLOG", "ALGÈBRE", "TD02", "be24d191"]);
  assert.deepEqual(r.questions.map(q => q.code + ":" + q.competence), ["Q1:APP", "Q2:REA", "Q3:ANA", "Q4:VAL", "Q5:COM"]);
  assert.equal(r.questions[3].reponse, "n=2 : 10000 x 1,05 x 1,05= 11 025");
  assert.deepEqual(r.autoevaluation.map(a => a.sigle + a.niveau), ["APP1", "REA2", "ANA2", "VAL1", "COM0"]);
  assert.ok(r.avertissements.every(a => /transcrit par l’IA/.test(a)), "seul l'avertissement de transcription IA");
  console.log("✔ IA vision : transcription lue comme un PDF normal (auto-évaluation comprise)");
}
