/**
 * tp-electricite/js/tp05-stockage-electrochimique.js
 *
 * Contrôleur du TP05 « Stockage de l'énergie par un système
 * électrochimique ». Chargé par navigation.js juste après l'injection
 * du fragment
 * tp-electricite/modules/tp05-stockage-electrochimique.html dans
 * #content.
 *
 * navigation.js exécute module.init() après l'import : le point
 * d'entrée doit s'appeler init().
 */

import { $, arrondir, initSections, initTabs, initModesOperatoires, brancherSuppressionLignes } from '../../../js/utils.js';
import { initContextePro } from '../../../js/contexte-pro.js';
import FILIERES_PRO from '../../data/filieres.js';
import { initRadarCompetences } from '../../../js/radar.js';
import { initImpressionCompteRendu, sectionValeurs, sectionTableau, RESULTAT_CALCULE } from './compte-rendu-electricite.js';
import { initQuestionsParOnglet } from './questions-par-onglet.js';
import { initNavigationTP } from './nav-tp.js';
import { initMateriel } from '../../../js/materiel.js';
import { initZoomVisuels } from '../../../js/zoom-visuel.js';
import glassware from '../../data/glassware.js';
import laboratoryEquipment from '../../data/equipment.js';
import { dessinerGraphiqueLigne } from '../../../js/graphique.js';
import { initOngletsParFiliere } from '../../../js/onglets-filiere.js';

const CONTEXTES_PRO = {

  'tle-tci': {
    contexte: "Les outils portatifs d'un atelier de chaudronnerie (perceuse, meuleuse d'angle sur batterie) fonctionnent grâce à un accumulateur rechargeable dont l'autonomie dépend de sa capacité et de son énergie massique.",
    problematiques: {
      'accumulateur': "Comment un accumulateur stocke-t-il de l'énergie électrique sous forme chimique, et comment évaluer l'énergie qu'il est capable de restituer ?",
    },
  },

  'tle-trpm': {
    contexte: "Les outils portatifs d'un atelier de production mécanique (visseuse, perceuse sur batterie) fonctionnent grâce à un accumulateur rechargeable dont l'autonomie dépend de sa capacité et de son énergie massique.",
    problematiques: {
      'accumulateur': "Comment un accumulateur stocke-t-il de l'énergie électrique sous forme chimique, et comment évaluer l'énergie qu'il est capable de restituer ?",
    },
  },

  'tle-mcc': {
    contexte: "Les outils de couture sur batterie (ciseaux électriques, machines portatives) fonctionnent grâce à un accumulateur rechargeable dont l'autonomie dépend de sa capacité et de son énergie massique.",
    problematiques: {
      'accumulateur': "Comment un accumulateur stocke-t-il de l'énergie électrique sous forme chimique, et comment évaluer l'énergie qu'il est capable de restituer ?",
    },
  },

};

// Exécute une étape d'initialisation ; une erreur dans une étape est
// journalisée sans empêcher les suivantes de s'exécuter.
function etape(nom, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[tp-electricite] étape « ${nom} » en erreur :`, err);
  }
}

export function init() {

  etape('initZoomVisuels', () => {
    initZoomVisuels();
  });

  etape('initAccumulateur', () => {
    initAccumulateur();
  });

  etape('initMateriel', () => {
    initMateriel({
        verreId: 'materiel-verrerie',
        equipementId: 'materiel-equipements',
        glassware,
        equipment: laboratoryEquipment,
        categorie: 'Stockage',
      });
  });

  etape('initContextePro', () => {
    initContextePro({
        filieres: FILIERES_PRO,
        contextes: CONTEXTES_PRO,
          afficherProblematique: false,
      });
  });



  // « Stocker l'énergie à l'aide d'un système électrochimique » ne
  // concerne que la filière Métiers de la couture et de la
  // confection, en Terminale.
  etape('initOngletsParFiliere', () => {
    initOngletsParFiliere({
        mapping: {
          '1ere-tci':  [],
          '1ere-trpm': [],
          '1ere-mcc':  [],
          'tle-tci':   [],
          'tle-trpm':  [],
          'tle-mcc':   ['accumulateur'],
        },
        messageId: 'tp05e-message-filiere',
        messageTexte: "Ce TP n'est pas au programme de votre filière : le stockage électrochimique de l'énergie concerne la filière Métiers de la couture et de la confection, en Terminale.",
      });
  });

  etape('initSections', () => {
    initSections();
  });

  etape('initTabs', () => {
    initTabs();
  });

  etape('initModesOperatoires', () => {
    initModesOperatoires();
  });

  etape('initRadarCompetences', () => {
    initRadarCompetences();
  });

  etape('initQuestionsParOnglet', () => {
    initQuestionsParOnglet();
  });

  etape('initNavigationTP', () => {
    initNavigationTP();
  });

  etape('initImpressionCompteRendu', () => {
    initImpressionCompteRendu({
        titre: "Stockage de l'énergie par un système électrochimique",
        tp: 'TP05',
        sectionsSupplementaires: () => [
          sectionValeurs("Manipulation — Charge et décharge d'un accumulateur", [
            ["Capacité de l'accumulateur (Ah)", 'acc-capacite'],
            ["Tension d'utilisation (V)", 'acc-tension'],
            ["Masse de l'accumulateur (g)", 'acc-masse'],
            ['Énergie stockée', 'acc-resultat', RESULTAT_CALCULE],
            ['Courant de charge / décharge (A)', 'acc-courant'],
            ['Temps de charge / décharge', 'acc-temps-resultat', RESULTAT_CALCULE],
          ]),
          sectionTableau('Décharge : tableau et graphique U = f(t)', 'tbody-decharge', {
            idGraphique: 'graphique-decharge',
            legende: "Tension de l'accumulateur au cours de la décharge",
          }),
        ].filter(Boolean),
      });
  });

}

// =================================================================
// Charge, décharge et énergie stockée d'un accumulateur
// =================================================================
function initAccumulateur() {

  const inputCapacite = $('acc-capacite');
  const inputTension = $('acc-tension');
  const inputMasse = $('acc-masse');
  const zoneResultat = $('acc-resultat');

  if (inputCapacite && inputTension && zoneResultat) {

    function calculerEnergie() {

      const c = parseFloat(inputCapacite.value);
      const u = parseFloat(inputTension.value);
      const masse = parseFloat(inputMasse.value);

      if (Number.isNaN(c) || Number.isNaN(u)) {
        zoneResultat.textContent = 'Saisir la capacité, la tension et la masse de l\'accumulateur pour calculer l\'énergie stockée et l\'énergie massique.';
        return;
      }

      const energieWh = c * u;

      let massique = '';

      if (!Number.isNaN(masse) && masse > 0) {
        const energieMassique = (energieWh * 1000) / masse;
        massique = `<br>Énergie massique : <strong>${arrondir(energieMassique, 1)} Wh/kg</strong>`;
      }

      zoneResultat.innerHTML = `
        Énergie stockée : <strong>${arrondir(energieWh, 2)} Wh</strong>${massique}
      `;
    }

    inputCapacite.addEventListener('input', calculerEnergie);
    inputTension.addEventListener('input', calculerEnergie);
    if (inputMasse) inputMasse.addEventListener('input', calculerEnergie);
  }

  // Temps de charge / décharge : Δt = Q / I
  const inputCourant = $('acc-courant');
  const zoneTemps = $('acc-temps-resultat');

  if (inputCapacite && inputCourant && zoneTemps) {

    function calculerTemps() {

      const c = parseFloat(inputCapacite.value);
      const i = parseFloat(inputCourant.value);

      if (Number.isNaN(c) || Number.isNaN(i) || i === 0) {
        zoneTemps.textContent = 'Saisir également un courant de charge ou de décharge pour calculer le temps correspondant.';
        return;
      }

      const dureeH = c / i;

      zoneTemps.innerHTML = `
        Temps de charge / décharge : <strong>${arrondir(dureeH, 2)} h</strong>
        (soit ${arrondir(dureeH * 60, 0)} min)
      `;
    }

    inputCapacite.addEventListener('input', calculerTemps);
    inputCourant.addEventListener('input', calculerTemps);
  }

  const btnAjouter = $('dech-ajouter');
  const inputTemps = $('dech-temps');
  const inputTensionDech = $('dech-tension');
  const tbody = $('tbody-decharge');

  if (!btnAjouter || !inputTemps || !inputTensionDech || !tbody) return;

  const points = [];

  const actualiser = () => {
    redessinerTableauDecharge(tbody, points);
    dessinerGraphiqueLigne(
      'graphique-decharge',
      points.map(p => ({ x: p.t, y: p.u })),
      { xLabel: 'Temps (min)', yLabel: 'Tension (V)' }
    );
  };
  brancherSuppressionLignes('tbody-decharge', points, actualiser);

  btnAjouter.addEventListener('click', () => {

    const t = parseFloat(inputTemps.value);
    const u = parseFloat(inputTensionDech.value);

    if (Number.isNaN(t) || Number.isNaN(u)) return;

    points.push({ t, u });
    points.sort((a, b) => a.t - b.t);

    actualiser();

    inputTemps.value = '';
    inputTensionDech.value = '';
    inputTemps.focus();
  });
}

function redessinerTableauDecharge(tbody, points) {

  tbody.innerHTML = '';

  points.forEach((pt, i) => {

    const tr = document.createElement('tr');

    tr.innerHTML = `
      <td>${i + 1}</td>
      <td>${arrondir(pt.t, 0)} min</td>
      <td>${arrondir(pt.u, 2)} V</td>
    `;

    tbody.appendChild(tr);
  });
}