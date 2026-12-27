// Tests : node notation/tests/puzzle.test.mjs
// Compte rendu « Activités Puzzle » : questions sans « Q1. », badges sans cases « 0 1 2 ».
import assert from "node:assert/strict";
import { analyserLignes } from "../analyse-parser.js";

const L = (...t) => t.map(c => ({ texte: c.join(" "), cellules: c, xs: c.map((v, i) => ({ "0": 500, "1": 515, "2": 530, "✔": 516 })[v] ?? i * 100) }));
const r = analyserLignes(L(
  ["MathiLab", "Bac Pro — Mathématiques"], ["ALGÈBRE – ANALYSE — TD03"], ["Étudier des fonctions"],
  ["NOM", "PRÉNOM", "CLASSE", "DATE DU TD"], ["Nom", "Élève", "1MLOG", "03 septembre 2026"],
  ["Indiquer le sujet traité par votre groupe (A, B ou C).", "COM", "NOTE"], ["(pas de réponse saisie)"],
  ["Répondre à la problématique : pour quel nombre de", "VAL", "NOTE"], ["points le coût est-il minimal ?"], ["(pas de réponse saisie)"],
  ["Sujet C — Interpréter la courbe", "VAL", "NOTE"], ["Problématique : Pour quelles valeurs de x ?"], ["1 réponse"], ["2 suite"],
  ["Résumé du TD"], ["texte libre"], ["Auto-évaluation des compétences"], ["DOMAINE", "SIGLE", "COMPÉTENCE", "0", "1", "2"],
  ["Début de la compétence"], ["S'approprier", "APP", "✔"], ["fin."],
  ["Réaliser", "REA", "Calculer."], ["Valider", "VAL", "Contrôler.", "—"]
));
assert.deepEqual(r.questions.map(q => q.competence), ["COM", "VAL", "VAL"]);
assert.deepEqual(r.questions.map(q => q.reponse), ["", "", "1 réponse\n2 suite"]);
assert.deepEqual(r.questions.map(q => !!q.facultatif), [true, true, false]);
assert.match(r.questions[1].enonce, /minimal \?$/);
assert.match(r.problematique, /^Sujet C — /);
assert.deepEqual([r.domaine, r.dateCopie], ["ALGÈBRE", "2026-09-03"]);
assert.deepEqual(r.autoevaluation.map(a => a.niveau), [1, 0, 0]);   // case vide et « — » : 0
assert.deepEqual(r.autoevaluation.slice(1).map(a => a.capacite), ["Calculer.", "Contrôler."]);
console.log("✔ Activités Puzzle : questions, réponses et auto-évaluation lues");
