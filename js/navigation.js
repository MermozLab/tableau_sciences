/* ==========================================================
   NAVIGATION.JS UNIVERSEL — js/navigation.js (RACINE du site)
   Point unique pour les plateformes laboratory (SciLab) et mathilab.

   Chaque tp-<domaine>/index.html le charge par ../../js/navigation.js.
   Les chemins du fragment (modules/<m>.html) et du contrôleur (js/<m>.js)
   sont résolus par rapport à la PAGE tp-<domaine>/index.html : ce fichier
   peut donc vivre n'importe où.

   Domaines :
     laboratory : tp-chimie, tp-acoustique, tp-optique, tp-electricite,
                  tp-mecanique, tp-thermique, tp-signaux
     mathilab   : tp-statistiques, tp-algebre, tp-geometrie, tp-algorithme

   Robustesse : un module demandé (hash d'URL ou localStorage) n'est chargé
   que s'il correspond à un bouton de <nav>. Un ancien nom tpNN-… est
   converti en tdNN-… si besoin (renommage des TD de mathilab). Sinon, on
   retombe sur le module par défaut, sans erreur 404.
   ========================================================== */

const content = document.getElementById("content");

let isLoading = false;

/* ==========================================================
   DOMAINES ET MODULE PAR DÉFAUT
   ========================================================== */

const MODULES_PAR_DEFAUT = {
    // laboratory
    "tp-chimie":       "tp01-solutions",
    "tp-thermique":    "tp01-capteurs-temperature",
    "tp-electricite":  "tp01-puissance-energie",
    "tp-acoustique":   "tp01-caracteriser-un-son",
    "tp-optique":      "tp01-reflexion-refraction",
    "tp-mecanique":    "tp01-decrire-mouvement",
    "tp-signaux":      "tp01-onde-electromagnetique",
    // mathilab (modules nommés tdNN-…)
    "tp-statistiques": "td01-organiser-une-serie-statistique",
    "tp-algebre":      "td01-resolution-probleme-premier-degre",
    "tp-geometrie":    "td01-solides-aires-volumes",
    "tp-algorithme":   "td01-simuler-une-experience-aleatoire"
};

/* ==========================================================
   CHAPITRE COURANT (identifiant du menu « Chapitre » des comptes rendus)
   tp-statistiques + td02-… → S02 ; tp-algebre + td01-… → A01 ;
   tp-chimie + tp03-… → C3 (laboratory : un seul chiffre).
   Source des identifiants : notation/chapitres-config.js.
   ========================================================== */

const PREFIXES_CHAPITRE = {
    "tp-statistiques": ["S", 2], "tp-algebre": ["A", 2],
    "tp-geometrie": ["G", 2],    "tp-algorithme": ["AL", 2],
    "tp-chimie": ["C", 1],       "tp-acoustique": ["A", 1],
    "tp-optique": ["O", 1],      "tp-electricite": ["E", 1],
    "tp-mecanique": ["M", 1],    "tp-signaux": ["S", 1],
    "tp-thermique": ["T", 1]
};

function identifiantChapitre(domaine, moduleName) {
    const prefixe = PREFIXES_CHAPITRE[domaine];
    const numero = /^t[dp](\d+)-/.exec(moduleName || "");
    if (!prefixe || !numero) return "";
    const n = String(parseInt(numero[1], 10));
    return prefixe[0] + (prefixe[1] === 2 ? n.padStart(2, "0") : n);
}

// Publie le chapitre du module affiché : lu par js/compte-rendu.js (annexes)
function publierChapitreCourant(domaine, moduleName) {
    const chapitre = identifiantChapitre(domaine, moduleName);
    document.documentElement.dataset.chapitre = chapitre;
    window.MermozModuleCourant = { domaine, module: moduleName, chapitre };
}

/* Clic sur un bouton d'outil du module (NumWorks, Tableur, PyLab, GéoGébra) :
   le chapitre et l'onglet d'activité affiché sont déposés dans localStorage. L'outil (autre onglet ou autre cadre
   de l'index) pré-remplit son menu « Chapitre » à son chargement, ou aussitôt
   s'il est déjà ouvert (événement « storage »). Voir js/choix-chapitre.js. */
const CLE_CHAPITRE_DEMANDE = "mermoz_chapitre_demande";
const SELECTEUR_OUTILS = 'a[href*="numworks/"], a[href*="tableur/"], a[href*="pyodide/"], a[data-outil-index], [data-ggb], .btn-pylab';

/* Nom de l'onglet d'activité affiché (« Comparer deux séries », « 🧩 Activités Puzzle - Sujet A »…) :
   onglet principal (.tab-btn.actif) + sous-onglet visible (.sous-btn.actif, puzzle Sujet A/B/C). */
function nomOngletActif() {
    const texte = el => (el && el.textContent ? el.textContent.replace(/\s+/g, " ").trim() : "");
    const principal = content.querySelector(".tabs-header .tab-btn.actif");
    if (!principal) return "";
    let nom = texte(principal);
    const panneau = principal.dataset.tab ? document.getElementById(principal.dataset.tab) : null;
    const sous = panneau && panneau.querySelector(".sous-onglets .sous-btn.actif");
    if (sous) nom += " - " + texte(sous);
    return nom;
}

function annoncerChapitreAuxOutils(evenement) {
    const bouton = evenement.target && evenement.target.closest
        ? evenement.target.closest(SELECTEUR_OUTILS) : null;
    const chapitre = document.documentElement.dataset.chapitre;
    if (!bouton || !chapitre) return;
    try {
        localStorage.setItem(CLE_CHAPITRE_DEMANDE, JSON.stringify({ id: chapitre, onglet: nomOngletActif(), t: Date.now() }));
    } catch (e) {
        console.warn("localStorage indisponible :", e);
    }
}

function getCurrentDomain() {
    const path = window.location.pathname;

    for (const domaine of Object.keys(MODULES_PAR_DEFAUT)) {
        if (path.includes("/" + domaine + "/")) {
            return domaine;
        }
    }

    // Repli : première page de la plateforme détectée dans l'URL.
    const repli = path.includes("/mathilab/") ? "tp-statistiques" : "tp-chimie";
    console.warn("Domaine non détecté, repli sur", repli);
    return repli;
}

function getDefaultModule(domaine) {
    return MODULES_PAR_DEFAUT[domaine] || MODULES_PAR_DEFAUT["tp-chimie"];
}

/* ==========================================================
   VALIDATION DU NOM DE MODULE
   Renvoie un nom de module existant dans <nav>, ou null.
   ========================================================== */

function modulesDeLaNav() {
    return [...document.querySelectorAll("nav button[data-module]")]
        .map(btn => btn.dataset.module);
}

function resoudreModule(nom) {
    if (!nom) return null;

    const disponibles = modulesDeLaNav();

    // Aucune nav lisible : on ne peut pas valider, on fait confiance.
    if (disponibles.length === 0) return nom;

    if (disponibles.includes(nom)) return nom;

    // Ancien nom tpNN-… ↔ nouveau nom tdNN-… (et inversement)
    const alternatives = [
        nom.replace(/^tp(\d+)-/, "td$1-"),
        nom.replace(/^td(\d+)-/, "tp$1-")
    ];
    for (const alt of alternatives) {
        if (alt !== nom && disponibles.includes(alt)) {
            return alt;
        }
    }

    return null;
}

/* ==========================================================
   NAVIGATION
   ========================================================== */

function initNavigation() {
    document.querySelectorAll("nav button").forEach(btn => {
        btn.addEventListener("click", () => {
            const moduleName = btn.dataset.module;
            if (!moduleName || isLoading) {
                return;
            }
            loadModule(moduleName);
        });
    });
}

/* ==========================================================
   BOUTON ACTIF
   ========================================================== */

function setActiveButton(moduleName) {
    document.querySelectorAll("nav button").forEach(btn => {
        btn.classList.remove("active");
        if (btn.dataset.module === moduleName) {
            btn.classList.add("active");
        }
    });
}

/* ==========================================================
   CLEANUP
   ========================================================== */

function cleanupModule() {
    if (window.currentAnimationFrame) {
        cancelAnimationFrame(window.currentAnimationFrame);
        window.currentAnimationFrame = null;
    }

    if (window.currentInterval) {
        clearInterval(window.currentInterval);
        window.currentInterval = null;
    }
}

/* ==========================================================
   CHARGEMENT MODULE
   ========================================================== */

async function loadModule(moduleName) {
    if (isLoading) return;

    const domaine = getCurrentDomain();

    // Nom valide (ou converti) ; sinon module par défaut du domaine.
    const resolu = resoudreModule(moduleName);
    if (resolu !== moduleName) {
        console.warn(
            resolu
                ? `Module "${moduleName}" converti en "${resolu}"`
                : `Module "${moduleName}" inconnu, repli sur le module par défaut`
        );
    }
    moduleName = resolu || resoudreModule(getDefaultModule(domaine)) || getDefaultModule(domaine);

    isLoading = true;
    cleanupModule();

    try {
        setActiveButton(moduleName);
        publierChapitreCourant(domaine, moduleName);

        content.innerHTML = `
        <div class="card">
            Chargement...
        </div>
        `;

        /* =====================================
           CHEMINS (relatifs à la page du domaine)
           ===================================== */

        const htmlPath = new URL(`./modules/${moduleName}.html`, document.baseURI).href;
        const jsPath   = new URL(`./js/${moduleName}.js`, document.baseURI).href;

        console.log("Chargement module :", domaine, moduleName);
        console.log("HTML :", htmlPath);
        console.log("JS :", jsPath);

        /* =====================================
           HTML
           ===================================== */

        const response = await fetch(`${htmlPath}?v=${Date.now()}`);

        if (!response.ok) {
            throw new Error(`Module introuvable : ${htmlPath}`);
        }

        const html = await response.text();
        content.innerHTML = html;

        /* =====================================
           JS
           ===================================== */

        try {
            const module = await import(`${jsPath}?v=${Date.now()}`);
            if (typeof module.init === "function") {
                module.init();
                console.log("init() exécuté");
            }
        } catch (err) {
            console.error("Erreur JS module :", err);
        }

        saveProgress(domaine, moduleName);
        updateProgress();

        // Évite d'empiler la même entrée d'historique (ex. repli au démarrage)
        if (location.hash !== `#${moduleName}`) {
            history.pushState(
                { moduleName },
                "",
                `#${moduleName}`
            );
        }

    } catch (error) {
        console.error(error);
        content.innerHTML = `
        <div class="card">
            <h2>Erreur</h2>
            <p>${error.message}</p>
        </div>
        `;
    } finally {
        isLoading = false;
    }
}

/* ==========================================================
   SAUVEGARDE
   ========================================================== */

function saveProgress(domaine, moduleName) {
    try {
        localStorage.setItem(`laboratory_${domaine}`, moduleName);
    } catch (e) {
        console.warn("localStorage indisponible :", e);
    }
}

function lireProgression(domaine) {
    try {
        return localStorage.getItem(`laboratory_${domaine}`);
    } catch (e) {
        return null;
    }
}

/* ==========================================================
   BARRE DE PROGRESSION
   ========================================================== */

function updateProgress() {
    const bar = document.getElementById("bar");
    if (!bar) return;

    const buttons = document.querySelectorAll("nav button");
    const active = document.querySelector("nav button.active");

    if (!active || buttons.length === 0) {
        return;
    }

    let index = 1;
    buttons.forEach((btn, i) => {
        if (btn === active) {
            index = i + 1;
        }
    });

    bar.style.width = ((index / buttons.length) * 100) + "%";
}

/* ==========================================================
   BOUTON RETOUR
   ========================================================== */

window.addEventListener("popstate", () => {
    const moduleName = location.hash.replace("#", "");
    if (moduleName) {
        loadModule(moduleName);
    }
});

/* ==========================================================
   INITIALISATION
   ========================================================== */

window.addEventListener("DOMContentLoaded", () => {
    initNavigation();
    content.addEventListener("click", annoncerChapitreAuxOutils, true);

    const domaine = getCurrentDomain();
    const hash = resoudreModule(location.hash.replace("#", ""));
    const saved = resoudreModule(lireProgression(domaine));

    // Priorité : hash valide > localStorage valide > module par défaut
    if (hash) {
        loadModule(hash);
    } else if (saved) {
        loadModule(saved);
    } else {
        loadModule(getDefaultModule(domaine));
    }
});

/* ==========================================================
   NAVIGATION DEPUIS LES MODULES
   ========================================================== */

window.loadTP = function(moduleName) {
    loadModule(moduleName);
};
