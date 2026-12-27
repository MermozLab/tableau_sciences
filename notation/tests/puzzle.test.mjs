// Tests : node notation/tests/puzzle.test.mjs — compte rendu « puzzle » sans Q1…Qn (PDF sans texte).
import assert from "node:assert/strict";
import { lignesDepuisTranscription } from "../analyse-scan.js";
import { analyserLignes } from "../analyse-parser.js";

const lire = lignes => analyserLignes(lignesDepuisTranscription([{ lignes }]), "mermoz lab.pdf", { scan: "ia" });
const copie = badges => [
  "MathiLab | Compte-rendu généré le 05/10/2026", "Bac Pro — Mathématiques",
  "ALGÈBRE – ANALYSE — TD03", "Étudier des fonctions",
  "NOM | PRÉNOM | CLASSE | DATE DU TD", "Audigier | Candice | 1MLOG | 05 octobre 2026",
  "Indiquer le sujet traité par votre groupe (A, B ou C) et résumer la démarche suivie." + (badges ? " | COM | NOTE □ □ □" : ""),
  "(pas de réponse saisie)",
  "Répondre à la problématique de votre sujet en vous appuyant sur vos résultats : Pour quel nombre de points de" + (badges ? " | VAL NOTE" : ""),
  "livraison le coût global de la tournée est-il minimal ?",
  "(pas de réponse saisie)",
  "Sujet C — Interpréter la courbe" + (badges ? " | VAL | NOTE" : ""),
  "Groupe : Candice", "Problématique : Pour quelles valeurs de x le coût reste-t-il inférieur ou égal à 195 € ?",
  "1. voir un ficher ggb", "5. Pour les valeurs comprise de x=3 et x=13, le cout reste inferieur ou égal a 195€",
  "Résumé du TD", "(pas de réponse)", "Auto-évaluation des compétences",
  "S'approprier | APP | Identifier le type d'une fonction. | ✔",
  "BARÈME | TOTAL | NOTE", "3 questions sur 6 pts | …… | / 20"
];
for (const badges of [true, false]) {
  const r = lire(copie(badges));
  assert.deepEqual([r.domaine, r.codeTd, r.nom, r.classe, r.niveau], ["ALGÈBRE", "TD03", "Audigier", "1MLOG", "1ère"]);
  assert.deepEqual(r.questions.map(q => q.code + ":" + q.competence), ["Q1:COM", "Q2:VAL", "Q3:VAL"]);
  assert.deepEqual([r.questions[0].reponse, r.questions[1].reponse], ["", ""]);
  assert.match(r.questions[1].enonce, /minimal \?$/);
  assert.match(r.questions[2].reponse, /^Groupe : Candice[\s\S]*195€$/);
  assert.match(r.problematique, /^Sujet C — Pour quelles valeurs/);
  assert.ok(!r.avertissements.some(a => /Aucune question/.test(a)));
  assert.deepEqual(r.autoevaluation.map(a => [a.sigle, a.niveau]), [["APP", null]]);
}
console.log("puzzle : OK");
