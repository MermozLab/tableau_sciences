/* Moteur de formules : transmet les plages (A1:A10) aux fonctions sous forme de tableaux, comme Excel.
 *
 * Problème corrigé : Jspreadsheet CE remplace « =NB.SI(A1:A10;15) » par « NB.SI(A1,A2,…,A10,15) ».
 * Les fonctions qui attendent « une plage + d'autres arguments » (COUNTIF, SMALL, LARGE, QUARTILE, PERCENTILE,
 * RANK, CORREL, SLOPE, INTERCEPT, FORECAST, SUMPRODUCT, SUMIF, VLOOKUP, INDEX…) ne reçoivent alors plus la plage
 * entière et renvoient 0, une cellule vide ou une erreur. Les fonctions « à liste » (SUM, AVERAGE, MAX…) ne sont pas touchées.
 *
 * Principe : on enveloppe jspreadsheet.formula(). Si la formule brute de la cellule contient des plages et que son
 * aplatissement reproduit exactement l'expression reçue, on la remplace par la même expression où chaque plage est un
 * tableau à deux dimensions : A1:B2 → [[A1,B1],[A2,B2]]. Dans tous les autres cas, rien n'est changé.
 * À charger après lib/jspreadsheet.js et avant l'appel de Tableur.demarrer() (voir index.html).
 */
(function () {
  'use strict';
  var J = window.jspreadsheet || window.jexcel;
  if (!J || typeof J.formula !== 'function' || J.formula.dejaPlages) { return; }
  var originale = J.formula;

  var RE_PLAGE = /\$?([A-Za-z]{1,3})\$?(\d{1,5}):\$?([A-Za-z]{1,3})\$?(\d{1,5})/g;
  var A_UNE_PLAGE = /\$?[A-Za-z]{1,3}\$?\d{1,5}:\$?[A-Za-z]{1,3}\$?\d{1,5}/;

  function indexCol(l) { var n = 0, i; l = l.toUpperCase(); for (i = 0; i < l.length; i++) { n = n * 26 + (l.charCodeAt(i) - 64); } return n - 1; }
  function nomCol(x) { var s = '', r; x = x + 1; while (x > 0) { r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; }

  // Applique fn aux seules parties situées hors des guillemets (les segments de rang impair sont des textes)
  function horsTextes(expr, fn) {
    return expr.split('"').map(function (morceau, i) { return i % 2 === 0 ? fn(morceau) : morceau; }).join('"');
  }

  function lignes(a, b, c, d) {          // renvoie [[A1,B1],[A2,B2]…] sous forme de tableau de tableaux de noms
    var x1 = Math.min(indexCol(a), indexCol(c)), x2 = Math.max(indexCol(a), indexCol(c)),
        y1 = Math.min(+b, +d), y2 = Math.max(+b, +d), res = [], x, y, l;
    for (y = y1; y <= y2; y++) { l = []; for (x = x1; x <= x2; x++) { l.push(nomCol(x) + y); } res.push(l); }
    return res;
  }
  function aplatir(expr) {               // ce que fait le moteur d'origine : A1:B2 → A1,B1,A2,B2
    return horsTextes(expr, function (t) {
      return t.replace(RE_PLAGE, function (m, a, b, c, d) { return lignes(a, b, c, d).map(function (l) { return l.join(','); }).join(','); });
    });
  }
  function enTableaux(expr) {            // A1:B2 → [[A1,B1],[A2,B2]]
    return horsTextes(expr, function (t) {
      return t.replace(RE_PLAGE, function (m, a, b, c, d) { return '[' + lignes(a, b, c, d).map(function (l) { return '[' + l.join(',') + ']'; }).join(',') + ']'; });
    });
  }
  function norme(expr) { return horsTextes(expr, function (t) { return t.replace(/\$/g, '').toUpperCase(); }).replace(/\s+/g, ''); }

  var enveloppe = function (expression, variables, x, y, objet) {
    try {
      var d = objet && objet.options && objet.options.data, brut = d && d[y] && d[y][x];
      if (typeof brut === 'string' && brut.charAt(0) === '=' && A_UNE_PLAGE.test(brut)) {
        var source = brut.slice(1);
        if (norme(aplatir(source)) === norme(expression)) { expression = enTableaux(source); }
      }
    } catch (e) { /* on retombe sur le comportement d'origine */ }
    return originale.call(this, expression, variables, x, y, objet);
  };
  Object.keys(originale).forEach(function (k) { enveloppe[k] = originale[k]; });   // setFormula, getTokensFromRange…
  enveloppe.dejaPlages = true;
  J.formula = enveloppe;
})();
