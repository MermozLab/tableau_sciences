/* ==========================================================================
   notation/valorisation.js — Valorisation des productions dans la moyenne d'un chapitre
   (script classique : chargé par chapitres.html avant chapitres.js ; aussi utilisable sous Node pour les tests)

   La composante « Productions » d'un chapitre regroupe les réalisations des élèves avec le Tableur, PyLab,
   NumWorks (et GéoGébra) : note /10 = réalisation + démarche expliquée + conclusion (voir analyse-productions.js).
   Sa note /10 est la moyenne de toutes les productions de l'élève sur le chapitre (calculée par chapitres.js).
   Elle VALORISE l'élève : selon le mode choisi dans chapitres-config.js (productions.mode),
     • « si_favorable » (défaut) : la note compte dans la moyenne seulement si elle est supérieure à la moyenne
        des autres composantes comptées (elle peut relever la moyenne, jamais l'abaisser) ;
     • « toujours » : la note compte comme n'importe quelle composante facultative.
   ========================================================================== */
(function (racine) {
  "use strict";

  /** Moyenne /10 des composantes comptées, productions exclues (un « à faire » compte 0 comme dans « si le reste = 0 »). */
  function moyenneDesAutres(comps) {
    const autres = comps.filter(x => !(x.def && x.def.valorisation) && x.compte);
    return autres.length ? autres.reduce((s, x) => s + (x.note || 0), 0) / autres.length : null;
  }

  const fmt = n => (Math.round(n * 10) / 10).toString().replace(".", ",");

  /**
   * Applique la règle de valorisation aux composantes calculées d'un élève (modifie les objets en place).
   * @param {Array} comps  composantes { def, note, compte, complet, reste, detail, absent, … }
   * @param {string} mode  « si_favorable » | « toujours »
   * @returns {Array} les composantes de production (avec .valorisee = true | false)
   */
  function appliquer(comps, mode) {
    const m = mode === "toujours" ? "toujours" : "si_favorable";
    const prods = comps.filter(r => r.def && r.def.valorisation && r.note != null && !r.absent);
    const base = moyenneDesAutres(comps);
    prods.forEach(r => {
      r.base = base;
      r.valorisee = m === "toujours" || base == null || r.note > base;
      const ref = base == null ? "" : ` (moyenne des autres composantes : ${fmt(base)}/10)`;
      if (r.valorisee) {
        r.compte = true;
        r.detail += ` — valorisation retenue${m === "si_favorable" && base != null ? " : elle relève la moyenne" : ""}${ref}`;
      } else {
        r.compte = false; r.complet = true; r.reste = "";
        r.detail += ` — valorisation non retenue : elle ne dépasse pas la moyenne${ref}, donc elle ne la fait pas baisser`;
      }
    });
    return prods;
  }

  const api = { appliquer, moyenneDesAutres };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  racine.MermozValorisation = api;
})(typeof window !== "undefined" ? window : globalThis);
