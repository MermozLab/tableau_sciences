// Tests : node notation/tests/fragments-pdf.test.mjs
// Régression : PDF imprimé avec lettres espacées (« N OM », « AP P », « N OTE »…) → identité et compétences lues.
import assert from "node:assert/strict";
import { analyserLignes, reparerMotsCoupes } from "../analyse-parser.js";

const L = (...t) => t.map(x => Array.isArray(x) ? { texte: x.join(" "), cellules: x } : { texte: x, cellules: [x] });
assert.equal(reparerMotsCoupes("PRÉ N OM"), "PRÉNOM");
assert.equal(reparerMotsCoupes("P RO B LÉM AT IQUE"), "PROBLÉMATIQUE");
assert.equal(reparerMotsCoupes("Mathém atiques"), "Mathématiques");
assert.equal(reparerMotsCoupes("Le volume de colis est de 10 000"), "Le volume de colis est de 10 000");   // texte d'élève intact

const r = analyserLignes([
  ...L("Com pte-rendu généré le 1 7 /1 2 /2 02 6"),
  ...L(["MathiLab", "Bac Pro — Mathém atiques"]),
  ...L(["ALG ÈB R E — T D0 2", "Tle"]),
  ...L("Étudier et comparer des suites numériques"),
  ...L(["N OM", "PRÉ N OM", "CLA SSE", "DATE"]),
  ...L(["ALEXANDRE", "Marlé", "TLOG", "17/12/2026"]),
  ...L("Contexte professionnel"), ...L(["Filière", "Tle — Métiers de la logistique"]),
  ...L("Le volume de colis augmente chaque mois."),
  ...L(["Q1. Donner la définition d'une suite géométrique.", "AP P", "N OTE", "0", "1", "2"]),
  ...L("Une suite géométrique se multiplie par q."),
  ...L(["Q2. Calculer le terme de rang n.", "REA", "N OTE", "0", "1", "2"]),
  ...L("2. Calcul du terme"), ...L("Raison : 1,05."),
  ...L(["Q5. Répondre à la problématique :", "COM", "N OTE", "0", "1", "2"]),
  ...L("P RO B LÉM AT IQUE"), ...L("Quel volume de colis ?"), ...L("5. Réponse"), ...L("Environ 15 513 colis."),
  ...L(["B ARÈM E", "T O TAL", "NO T E"]), ...L(["0 = non traité ·1= partiel ·2= réussi", "…… / 10", "…… / 20"]),
  ...L("id=f783cfff")
], "MermozLab_anti-triche_17122026.pdf");
assert.deepEqual([r.nom, r.prenom, r.classe, r.niveau], ["ALEXANDRE", "Marlé", "TLOG", "Terminale"]);
assert.deepEqual([r.domaine, r.codeTd, r.matiere, r.dateCopie], ["ALGÈBRE", "TD02", "Mathématiques", "2026-12-17"]);
assert.deepEqual(r.questions.map(q => q.code + ":" + q.competence), ["Q1:APP", "Q2:REA", "Q5:COM"]);
assert.equal(r.questions[1].reponse.split("\n")[0], "2. Calcul du terme");
assert.equal(r.problematique, "Quel volume de colis ?");
assert.doesNotMatch(r.questions[2].reponse, /BAR|id=|non trait/i);
assert.deepEqual(r.avertissements, []);
console.log("✔ PDF à lettres espacées : identité, compétences et réponses lues");
