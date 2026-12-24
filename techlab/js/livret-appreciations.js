// Livret appréciations : 5 compétences → appréciation proposée.
var banque = window.BANQUE_LIVRET_BACPRO;
var niveaux = [["1","1 · Non maîtrisées"],["2","2 · Insuffisamment"],["3","3 · Maîtrisées"],["4","4 · Bien maîtrisées"],["N","N · Non évaluée"]];
var grille = document.getElementById("grille"), bilan = document.getElementById("bilan"),
    texte = document.getElementById("texte"), etat = document.getElementById("etat");

Object.keys(banque.competences).forEach(function (c) {
  var nom = banque.competences[c].nom;
  grille.insertAdjacentHTML("beforeend", "<fieldset><legend>" + nom.charAt(0).toUpperCase() + nom.slice(1) + "</legend>" +
    niveaux.map(function (n) {
      return '<label class="n"><input type="radio" name="' + c + '" value="' + n[0] + '"' + (n[0] === "N" ? " checked" : "") + '><span>' + n[1] + '</span></label>';
    }).join("") + "</fieldset>");
});

bilan.add(new Option("Aucune", ""));
var titres = { implication: "Implication", engagement: "Engagement", assiduite: "Assiduité", progres: "Progrès" };
Object.keys(banque.bilan).forEach(function (cle) {
  var groupe = document.createElement("optgroup");
  groupe.label = titres[cle];
  banque.bilan[cle].forEach(function (p) { groupe.appendChild(new Option(p, p)); });
  bilan.appendChild(groupe);
});

function compter() { document.getElementById("compte").textContent = texte.value.length + " caractères"; }
function composer() {
  var notes = {};
  Object.keys(banque.competences).forEach(function (c) {
    notes[c] = document.querySelector('input[name="' + c + '"]:checked').value;
  });
  texte.value = window.composerAppreciationLivret(notes, bilan.value);
  etat.textContent = "";
  compter();
}
grille.addEventListener("change", composer);
bilan.addEventListener("change", composer);
texte.addEventListener("input", compter);
document.getElementById("copier").addEventListener("click", function () {
  if (!texte.value) { etat.textContent = "Choisissez d’abord un niveau."; return; }
  function secours() { texte.select(); etat.textContent = document.execCommand("copy") ? "Appréciation copiée." : "Copiez avec Ctrl+C."; }
  if (navigator.clipboard) navigator.clipboard.writeText(texte.value).then(function () { etat.textContent = "Appréciation copiée."; }, secours);
  else secours();
});
document.getElementById("effacer").addEventListener("click", function () {
  document.querySelectorAll('input[value="N"]').forEach(function (r) { r.checked = true; });
  bilan.value = "";
  composer();
});
compter();
