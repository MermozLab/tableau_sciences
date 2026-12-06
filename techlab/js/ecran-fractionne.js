/* Carte « Écran fractionné » de l'accueil TechLab : active le mode fractionné de l'accueil Mermoz Lab
   (index.html → modeSplit()). Pour en sortir : bouton « Écran plein » du menu latéral. */
(function () {
  "use strict";
  var carte = document.getElementById("carte-ecran-fractionne");
  if (!carte) return;
  carte.addEventListener("click", function (e) {
    e.preventDefault();
    var hote = window.parent && window.parent !== window ? window.parent : null;
    if (hote && typeof hote.modeSplit === "function") {
      hote.modeSplit();
    } else {
      // TechLab ouvert hors de l'accueil : retour à l'accueil Mermoz Lab
      window.location.href = "../index.html";
    }
  });
})();
