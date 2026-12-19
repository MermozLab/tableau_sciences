// Tests : node notation/tests/productions.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { analyserLignes } from "../analyse-parser.js";
import { evaluerRealisation, evaluerCommentaireLocal, chapitreValide, chargeProduction } from "../analyse-productions.js";
const require = createRequire(import.meta.url);
const { appliquer } = require("../valorisation.js");

const L = (...t) => t.map(x => Array.isArray(x) ? { texte: x.join(" "), cellules: x } : { texte: x, cellules: [x] });
const entete = (titre) => L("Mermoz Lab", titre, "Nom : DUPONT Prénom : Léa Classe : 1TCI Date : 10/12/2026");
let n = 0; const ok = (nom, f) => { f(); n++; console.log("✔", nom); };

ok("Tableur : chapitre, formules, graphiques et commentaire lus", () => {
  const r = analyserLignes([
    ...entete("Réalisation sous tableur"),
    ...L("Chapitre", ["Mathématiques · Algèbre", "A03 — Étudier des fonctions"]),
    ...L("Feuille « Feuille 1 »", ["", "A", "B"], ["1", "x", "f(x)"]),
    ...L("Graphique 1 — Courbe (feuille « Feuille 1 »)"),
    ...L("Formules saisies (feuille « Feuille 1 »)", ["Cellule", "Formule", "Résultat"], ["B2", "=A2*3,5+1", "8"], ["B3", "=A3*3,5+1", "11,5"]),
    ...L("Commentaire de l’élève sur sa production", "J’ai saisi les valeurs de x puis la formule.", "Donc la fonction est croissante.")
  ], "MermozLab_DUPONT_Léa_id=ab12cd34.pdf");
  assert.equal(r.outil, "tableur");
  assert.equal(r.chapitreEleve, "A03");
  assert.equal(r.outilDonnees.formules.length, 2);
  assert.equal(r.outilDonnees.graphiques, 1);
  assert.equal(r.outilDonnees.feuilles, 1);
  assert.match(r.outilDonnees.commentaire, /Donc la fonction est croissante/);
  assert.deepEqual(r.questions.map(q => q.code + ":" + q.competence), ["Q1:REA", "Q2:ANA", "Q3:VAL"]);
  assert.equal(r.questions[1].reponse, r.outilDonnees.commentaire);
});

ok("PyLab : chapitre et commentaire, programme isolé du commentaire", () => {
  const r = analyserLignes([
    ...entete("PYTHON — PROGRAMME"),
    ...L("Chapitre", ["Mathématiques · Géométrie", "G01 — Solides, aires, volumes, Pythagore et Thalès"]),
    ...L("Éditeur Python", "from math import pi", "print(pi*2**2)"),
    ...L("Résultat — Console", "12.566370614359172"),
    ...L("Commentaire de l’élève sur sa production", "Le programme calcule l’aire du disque.")
  ]);
  assert.equal(r.outil, "pylab");
  assert.equal(r.chapitreEleve, "G01");
  assert.match(r.outilDonnees.programme, /print\(pi/);
  assert.ok(!/aire du disque/.test(r.outilDonnees.programme));
  assert.match(r.outilDonnees.console, /12\.56/);
});

ok("NumWorks : chapitre, commentaire, Q1 non lisible automatiquement", () => {
  const r = analyserLignes([
    ...entete("Écran de la calculatrice NumWorks"),
    ...L("Chapitre", ["Sciences · Acoustique", "A1 — Caractériser un son"]),
    ...L("Écran de la calculatrice"),
    ...L("Commentaire de l’élève sur sa production", "J’ai calculé la fréquence avec la touche 1/x.")
  ]);
  assert.equal(r.outil, "numworks");
  assert.equal(r.chapitreEleve, "A1");
  assert.equal(evaluerRealisation("numworks", r.outilDonnees).cotation, null);
});

ok("Sans chapitre ni commentaire : pas d'invention", () => {
  const r = analyserLignes([...entete("PYTHON — PROGRAMME"), ...L("Éditeur Python", "print(1)")]);
  assert.equal(r.chapitreEleve, "");
  assert.equal(r.outilDonnees.commentaire, "");
  assert.equal(r.questions[1].reponse, "");
});

ok("GéoGébra avec chapitre et commentaire : 3 questions, construction non polluée", () => {
  const r = analyserLignes([...entete("Réalisation sous GéoGébra"), ...L("Chapitre", ["Mathématiques · Géométrie", "G01 — Solides, aires, volumes, Pythagore et Thalès"]),
    ...L("Figure"), ...L("Construction"), ...L(["Objet", "Type", "Définition", "Valeur"], ["A", "Point", "(1,2)", "A = (1, 2)"]),
    ...L("Commentaire de l’élève sur sa production", "J’ai construit le triangle puis mesuré les côtés. Donc le triangle est rectangle.")]);
  assert.equal(r.outil, "geogebra"); assert.equal(r.chapitreEleve, "G01");
  assert.equal(r.outilDonnees.objets.length, 1);
  assert.equal(r.questions.length, 3);
});

ok("GéoGébra sans zone de commentaire : une seule question (comportement inchangé)", () => {
  const r = analyserLignes([...entete("Réalisation sous GéoGébra"), ...L("Figure"), ...L("Construction"), ...L(["Objet", "Type", "Définition"], ["A", "Point", "(1,2)"])]);
  assert.equal(r.outil, "geogebra");
  assert.equal(r.questions.length, 1);
});

ok("Le Tableur n'est pas pris pour du GéoGébra", () => {
  const r = analyserLignes([...entete("Réalisation sous tableur"), ...L("Mon cours de GéoGébra était bien")]);
  assert.equal(r.outil, "tableur");
});

ok("Réalisation Tableur : 0 / 1 / 2", () => {
  assert.equal(evaluerRealisation("tableur", { feuilles: 0, formules: [], graphiques: 0 }).cotation, 0);
  assert.equal(evaluerRealisation("tableur", { feuilles: 1, formules: [], graphiques: 0 }).cotation, 1);
  assert.equal(evaluerRealisation("tableur", { feuilles: 1, formules: [{}], graphiques: 0 }).cotation, 1);
  assert.equal(evaluerRealisation("tableur", { feuilles: 1, formules: [{}], graphiques: 1 }).cotation, 2);
});

ok("Commentaire local : vide → 0/0, complet → 2/2, court → 0, sans conclusion → démarche seule", () => {
  let e = evaluerCommentaireLocal("", "Étudier des fonctions");
  assert.deepEqual([e.demarche.cotation, e.conclusion.cotation], [0, 0]);
  e = evaluerCommentaireLocal("J’ai saisi les valeurs de x dans la colonne A puis j’ai écrit la formule dans la colonne B. Ensuite j’ai tracé la courbe. Donc on constate que la fonction est croissante, f(3) = 11,5.", "Étudier des fonctions");
  assert.deepEqual([e.demarche.cotation, e.conclusion.cotation], [2, 2]);
  e = evaluerCommentaireLocal("fait", "Étudier des fonctions");
  assert.deepEqual([e.demarche.cotation, e.conclusion.cotation], [0, 0]);
  e = evaluerCommentaireLocal("J’ai saisi les valeurs de x dans la colonne A puis j’ai écrit la formule dans la colonne B.", "Étudier des fonctions");
  assert.equal(e.demarche.cotation, 2); assert.ok(e.conclusion.cotation <= 1);
  assert.match(e.demarche.justification, /Aucun mot du chapitre/);
});

ok("Chapitre inconnu rejeté", () => {
  const chaps = [{ id: "A03" }, { id: "G01" }];
  assert.equal(chapitreValide("A03", chaps), "A03");
  assert.equal(chapitreValide("Z99", chaps), "");
});

ok("Charge IA : sans nom ni prénom, avec résumé et limites de tolérance", () => {
  const r = analyserLignes([...entete("Réalisation sous tableur"), ...L("Chapitre", ["x", "A03 — Étudier des fonctions"]),
    ...L("Commentaire de l’élève sur sa production", "J’ai fait une courbe.")]);
  const c = { ...r, nom: "DUPONT", prenom: "Léa", outil: "tableur", questions: r.questions };
  const charge = chargeProduction(c, { id: "A03", titre: "Étudier des fonctions", groupe: "Mathématiques · Algèbre" }, "Réalisation sous tableur");
  const json = JSON.stringify(charge);
  assert.ok(!/DUPONT|Léa/.test(json));
  assert.deepEqual(charge.questions.map(q => q.code), ["Q2", "Q3"]);
  assert.match(charge.questions[0].enonce, /Bac Pro/);
});

/* ----- Règle de valorisation ----- */
const comp = (id, note, extra = {}) => ({ def: { id, valorisation: id === "o:productions" }, note, compte: note != null || !!extra.requis, complet: note != null, reste: "x", detail: "", ...extra });

ok("Production meilleure que la moyenne : retenue (relève la moyenne)", () => {
  const cs = [comp("a", 5), comp("b", 6), comp("o:productions", 9)];
  appliquer(cs, "si_favorable");
  assert.equal(cs[2].valorisee, true); assert.equal(cs[2].compte, true);
});
ok("Production plus faible : non retenue, ne fait pas baisser", () => {
  const cs = [comp("a", 8), comp("b", 9), comp("o:productions", 4)];
  appliquer(cs, "si_favorable");
  assert.equal(cs[2].valorisee, false); assert.equal(cs[2].compte, false); assert.equal(cs[2].reste, "");
});
ok("Une composante requise manquante compte 0 dans la base de comparaison", () => {
  const cs = [comp("a", 8), comp("b", null, { requis: true }), comp("o:productions", 6)];
  appliquer(cs, "si_favorable");
  assert.equal(cs[2].valorisee, true);      // base = (8+0)/2 = 4 < 6
});
ok("Mode « toujours » : retenue même si plus faible", () => {
  const cs = [comp("a", 8), comp("o:productions", 4)];
  appliquer(cs, "toujours");
  assert.equal(cs[1].valorisee, true);
});
ok("Sans note de production ou élève absent : rien ne change", () => {
  const cs = [comp("a", 8), comp("o:productions", null)];
  assert.deepEqual(appliquer(cs, "si_favorable"), []);
  const cs2 = [comp("a", 8), comp("o:productions", 9, { absent: true })];
  assert.deepEqual(appliquer(cs2, "si_favorable"), []);
});
ok("Production seule (aucune autre composante) : retenue", () => {
  const cs = [comp("o:productions", 7)];
  appliquer(cs, "si_favorable");
  assert.equal(cs[0].valorisee, true);
});
console.log(`\n${n} tests réussis`);

/* ---------- Annexes du compte rendu d'un module ---------- */
import { analyserAnnexe } from "../analyse-parser.js";
ok("Module avec annexes : annexes écartées du module, chaque annexe lue comme une production", () => {
  const r = analyserLignes([
    ...entete("Comparer des séries"),
    ...L("Annexes au compte rendu"),
    ...L("Annexe 1 — Réalisation sous tableur"),
    ...L("Document imprimé le 19/12/2026 à 10:30"),
    ...L("Chapitre", ["Mathématiques · Statistiques", "S02 — Comparer des séries"]),
    ...L("Feuille « Feuille 1 »", ["", "A", "B"], ["1", "x", "f(x)"]),
    ...L("Graphique 1 — Courbe (feuille « Feuille 1 »)"),
    ...L("Formules saisies (feuille « Feuille 1 »)", ["Cellule", "Formule", "Résultat"], ["B2", "=A2*3,5+1", "8"]),
    ...L("Commentaire de l’élève sur sa production", "J’ai saisi les valeurs puis la formule.", "Donc la série B est plus dispersée."),
    ...L("Annexe 2 — Programme Python"),
    ...L("Éditeur Python", "print(1+1)"),
    ...L("Résultat — Console", "2")
  ], "MermozLab_DUPONT_Léa_id=ab12cd34.pdf");
  assert.equal(r.outil, "");                       // le module n'est pas pris pour une production d'outil
  assert.equal(r.annexes.length, 2);
  const a = analyserAnnexe(r.annexes[0], "x.pdf");
  assert.equal(a.outil, "tableur");
  assert.equal(a.chapitreEleve, "S02");
  assert.equal(a.outilDonnees.formules.length, 1);
  assert.equal(a.outilDonnees.graphiques, 1);
  assert.deepEqual(a.questions.map(q => q.code), ["Q1", "Q2", "Q3"]);
  assert.match(a.outilDonnees.commentaire, /plus dispersée/);
  const b = analyserAnnexe(r.annexes[1], "x.pdf");
  assert.equal(b.outil, "pylab");
  assert.match(b.outilDonnees.programme, /print/);
});
console.log(n + " tests OK");
