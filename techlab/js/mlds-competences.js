// Généré à partir de mathilab/mlds/js (data.js, data-fiches.js, parcours-complementaire.js, jeux-serie.js).
// Référentiel des compétences du parcours MLDS, partagé par les pages de suivi enseignant.
export const DOMAINES = [
  {
    "id": "algebre",
    "label": "Algèbre"
  },
  {
    "id": "nombres",
    "label": "Nombres et calculs"
  },
  {
    "id": "geometrie",
    "label": "Géométrie"
  },
  {
    "id": "donnees",
    "label": "Organisation et gestion de données"
  },
  {
    "id": "problemes",
    "label": "Résolution de problèmes"
  },
  {
    "id": "tp_cuisine",
    "label": "TP : recettes sucrées au micro-ondes"
  },
  {
    "id": "complementaire",
    "label": "Parcours complémentaire — niveau fin de 3e"
  }
];

export const COMPETENCES = [
  {
    "id": "alg_calcul_numerique",
    "label": "Calcul numérique et priorités opératoires",
    "domaine": "algebre"
  },
  {
    "id": "alg_calcul_litteral",
    "label": "Calcul littéral (développer, réduire, factoriser)",
    "domaine": "algebre"
  },
  {
    "id": "alg_equations",
    "label": "Résolution d'équations du premier degré",
    "domaine": "algebre"
  },
  {
    "id": "alg_proportionnalite",
    "label": "Proportionnalité et fonctions linéaires",
    "domaine": "algebre"
  },
  {
    "id": "alg_mise_en_equation",
    "label": "Mise en équation d'un problème",
    "domaine": "algebre"
  },
  {
    "id": "num_fractions",
    "label": "Fractions : exprimer une part, simplifier, additionner",
    "domaine": "nombres"
  },
  {
    "id": "num_scientifique",
    "label": "Écriture scientifique et puissances de 10",
    "domaine": "nombres"
  },
  {
    "id": "geo_vocabulaire",
    "label": "Vocabulaire, figures planes et angles",
    "domaine": "geometrie"
  },
  {
    "id": "geo_perimetre_aire",
    "label": "Périmètres et aires",
    "domaine": "geometrie"
  },
  {
    "id": "geo_pythagore",
    "label": "Théorème de Pythagore",
    "domaine": "geometrie"
  },
  {
    "id": "geo_thales",
    "label": "Proportionnalité géométrique (théorème de Thalès)",
    "domaine": "geometrie"
  },
  {
    "id": "geo_reperage",
    "label": "Repérage dans le plan (coordonnées)",
    "domaine": "geometrie"
  },
  {
    "id": "don_frequences",
    "label": "Effectifs et fréquences",
    "domaine": "donnees"
  },
  {
    "id": "don_indicateurs",
    "label": "Moyenne, médiane et lecture de diagrammes",
    "domaine": "donnees"
  },
  {
    "id": "res_comprendre",
    "label": "Comprendre un énoncé",
    "domaine": "problemes"
  },
  {
    "id": "res_modeliser",
    "label": "Modéliser : schéma, tableau, équation",
    "domaine": "problemes"
  },
  {
    "id": "res_calculer_repondre",
    "label": "Calculer, vérifier et répondre",
    "domaine": "problemes"
  },
  {
    "id": "tp_mesures_volumes",
    "label": "Mesurer des volumes et des masses avec précision",
    "domaine": "tp_cuisine"
  },
  {
    "id": "tp_proportionnalite_recette",
    "label": "Adapter une recette (proportionnalité appliquée)",
    "domaine": "tp_cuisine"
  },
  {
    "id": "tp_volumes_recipients",
    "label": "Volumes et contenance des récipients (lien avec la géométrie)",
    "domaine": "tp_cuisine"
  },
  {
    "id": "tp_puissance_temps",
    "label": "Adapter un temps de cuisson à la puissance du four (proportionnalité inverse)",
    "domaine": "tp_cuisine"
  },
  {
    "id": "cmp_arithmetique",
    "label": "Arithmétique : multiples, diviseurs, nombres premiers, PGCD",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_automatismes",
    "label": "Calcul mental et automatismes (priorités, relatifs, puissances, racines)",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_equations",
    "label": "Équations : x des deux côtés, solutions décimales ou négatives, équation produit",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_homothetie",
    "label": "Homothétie, agrandissement-réduction et Thalès",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_trigonometrie",
    "label": "Trigonométrie dans le triangle rectangle (cosinus, sinus, tangente)",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_raisonnement",
    "label": "Raisonner : essais organisés, déduction, justification",
    "domaine": "complementaire"
  },
  {
    "id": "cmp_vocabulaire",
    "label": "Vocabulaire mathématique et communication",
    "domaine": "complementaire"
  }
];

/** Atelier QCM (ref de l'historique) -> compétences travaillées. */
export const ATELIERS_COMP = {
  "equation": [
    "alg_equations",
    "alg_mise_en_equation"
  ],
  "proportionnalite": [
    "alg_proportionnalite",
    "tp_proportionnalite_recette"
  ],
  "nombres": [
    "num_fractions",
    "num_scientifique"
  ],
  "geometrie": [
    "geo_perimetre_aire",
    "geo_pythagore"
  ],
  "statistiques": [
    "don_frequences",
    "don_indicateurs"
  ],
  "problemes": [
    "res_comprendre",
    "res_modeliser",
    "res_calculer_repondre"
  ],
  "conversions": [
    "tp_mesures_volumes",
    "tp_volumes_recipients"
  ],
  "pourcentages": [
    "alg_proportionnalite",
    "tp_proportionnalite_recette"
  ],
  "fractions": [
    "num_fractions"
  ]
};

/** Jeu de la série (ref « jeu-<id> » de l'historique) -> compétence. */
export const JEUX_COMP = {
  "jeu-s-priorites": "alg_calcul_numerique",
  "jeu-s-litteral": "alg_calcul_litteral",
  "jeu-s-equations": "alg_equations",
  "jeu-s-proportionnalite": "alg_proportionnalite",
  "jeu-s-mise-equation": "alg_mise_en_equation",
  "jeu-s-vocabulaire": "geo_vocabulaire",
  "jeu-s-perimetre-aire": "geo_perimetre_aire",
  "jeu-s-pythagore": "geo_pythagore",
  "jeu-s-thales": "geo_thales",
  "jeu-s-reperage": "geo_reperage",
  "jeu-s-mesures": "tp_mesures_volumes",
  "jeu-s-recette": "tp_proportionnalite_recette",
  "jeu-s-recipients": "tp_volumes_recipients",
  "jeu-s-puissance-temps": "tp_puissance_temps",
  "jeu-s-fractions": "num_fractions",
  "jeu-s-scientifique": "num_scientifique",
  "jeu-s-frequences": "don_frequences",
  "jeu-s-indicateurs": "don_indicateurs",
  "jeu-s-comprendre": "res_comprendre",
  "jeu-s-modeliser": "res_modeliser",
  "jeu-s-repondre": "res_calculer_repondre",
  "jeu-s-equations-2": "alg_equations",
  "jeu-s-pythagore-2": "geo_pythagore",
  "jeu-s-fractions-2": "num_fractions",
  "jeu-s-litteral-2": "alg_calcul_litteral",
  "jeu-s-thales-2": "geo_thales",
  "jeu-s-trigonometrie": "cmp_trigonometrie",
  "jeu-s-arithmetique": "cmp_arithmetique",
  "jeu-s-proportionnalite-2": "alg_proportionnalite",
  "jeu-s-recette-2": "tp_proportionnalite_recette",
  "jeu-s-frequences-2": "don_frequences",
  "jeu-s-indicateurs-2": "don_indicateurs",
  "jeu-s-vocabulaire-2": "geo_vocabulaire",
  "jeu-s-scientifique-2": "num_scientifique",
  "jeu-s-perimetre-aire-2": "geo_perimetre_aire",
  "jeu-s-equations-av": "cmp_equations",
  "jeu-s-automatismes": "cmp_automatismes",
  "jeu-s-raisonnement": "cmp_raisonnement",
  "jeu-s-vocabulaire-math": "cmp_vocabulaire",
  "jeu-s-homothetie": "cmp_homothetie"
};
