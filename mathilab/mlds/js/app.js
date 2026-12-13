/**
 * app.js — Logique du générateur de parcours MLDS.
 * Aucune dépendance externe. État persisté en localStorage (par dossier élève).
 */

const SEUILS = { rouge: 0.8, orange: 1.6 }; // moyenne des items (0 à 2)
const STORAGE_KEY = "mlds_dossiers_v1";
const cloud = window.MLDSCloud || null; // historique en ligne (js/historique.js), facultatif
let syncTimer = null;

const poleCourant = () => Boolean(cloud && (cloud.modePole() || cloud.estPole(state.eleve.classe)));
const jeuxTraces = new Set(); // un jeu n'est enregistré qu'une fois par séance

const state = {
  view: "parcours",  // parcours | jeux
  jeuOuvert: null,   // null | "expressions" | "calcul" | "memoire"
  step: "identite", // identite | positionnement | plan
  eleve: { nom: "", prenom: "", classe: "", referent: "", date: "", complementaire: false },
  reponses: {},   // { competenceId: [note0, note1, note2] }
  suivi: {},      // { moduleKey: { fait: bool, note: string } }
  dossierId: null,
  ddn: "",        // date de naissance : jamais stockée en local, sert seulement à retrouver le dossier en ligne
  cloudMsg: ""
};
if (cloud && cloud.modePole()) state.eleve.classe = "POLE";

// ---------------------------------------------------------------- Storage --
function loadDossiers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch (e) {
    return {};
  }
}

function saveDossier() {
  if (!state.dossierId) return;
  const dossiers = loadDossiers();
  dossiers[state.dossierId] = {
    eleve: state.eleve,
    reponses: state.reponses,
    suivi: state.suivi,
    maj: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dossiers));
  } catch (e) {
    console.warn("Sauvegarde locale impossible :", e);
  }
  syncCloud();
}

// ------------------------------------------------------ Historique en ligne
// On n'envoie que les réponses du positionnement et les modules réalisés.
// Les notes de suivi (texte libre) restent sur cet ordinateur.
function etatPourCloud() {
  const faits = {};
  Object.keys(state.suivi).forEach((k) => { if (state.suivi[k] && state.suivi[k].fait) faits[k] = true; });
  return { reponses: state.reponses, faits, classe: state.eleve.classe || "" };
}

function syncCloud() {
  if (!cloud || !cloud.session()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => cloud.sauverEtat("positionnement", etatPourCloud()), 900);
}

function restaurerDepuisCloud(res) {
  const e = res && res.etats && res.etats.positionnement;
  if (!e || !e.details) return false;
  const d = e.details;
  const avant = state.suivi || {};
  state.reponses = d.reponses || {};
  state.suivi = {};
  // Les notes restent sur cet ordinateur : on les garde pour tous les modules, faits ou non.
  Object.keys(avant).forEach((k) => {
    if (avant[k] && avant[k].note) state.suivi[k] = { fait: false, note: avant[k].note };
  });
  Object.keys(d.faits || {}).forEach((k) => {
    state.suivi[k] = { fait: true, note: (avant[k] && avant[k].note) || "" };
  });
  if (d.classe && !state.eleve.classe) state.eleve.classe = d.classe;
  if (PARCOURS_DATA.some((dom) => dom.complementaire && dom.competences.some((c) => state.reponses[c.id] !== undefined))) {
    state.eleve.complementaire = true;
  }
  return true;
}

function slug(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// -------------------------------------------------------------- Scoring ---
function competenceNiveau(competenceId) {
  const notes = state.reponses[competenceId];
  if (!notes || notes.some((n) => n === undefined || n === null)) return null;
  const moyenne = notes.reduce((a, b) => a + b, 0) / notes.length;
  if (moyenne < SEUILS.rouge) return "rouge";
  if (moyenne < SEUILS.orange) return "orange";
  return "vert";
}

/**
 * Le parcours complémentaire (domaine « complementaire: true ») est facultatif.
 * Il est actif si la case est cochée à l'étape 1 (état enregistré dans le dossier).
 * Un dossier restauré depuis l'historique en ligne l'active si des réponses le concernent.
 */
function complementaireActif() {
  return Boolean(state.eleve && state.eleve.complementaire);
}

function domainesActifs() {
  return PARCOURS_DATA.filter((d) => !d.complementaire || complementaireActif());
}

function positionnementComplet() {
  for (const domaine of domainesActifs()) {
    for (const c of domaine.competences) {
      if (!competenceNiveau(c.id)) return false;
    }
  }
  return true;
}

// ------------------------------------------------------------- Rendering --
const app = document.getElementById("app");

function render() {
  app.innerHTML = "";
  app.appendChild(renderSidebar());
  const main = document.createElement("main");
  main.className = "main";
  if (state.view === "jeux") {
    main.appendChild(
      renderJeuxSection(state.jeuOuvert, (id) => {
        state.jeuOuvert = id;
        render();
      })
    );
  } else {
    if (state.step === "identite") main.appendChild(renderIdentite());
    if (state.step === "positionnement") main.appendChild(renderPositionnement());
    if (state.step === "plan") main.appendChild(renderPlan());
  }
  app.appendChild(main);
}

function renderSidebar() {
  const aside = document.createElement("aside");
  aside.className = "sidebar";

  const steps = [
    { id: "identite", label: "1 · Dossier élève" },
    { id: "positionnement", label: "2 · Positionnement" },
    { id: "plan", label: "3 · Plan de travail & suivi" }
  ];
  const order = steps.map((s) => s.id);
  const currentIdx = order.indexOf(state.step);

  aside.innerHTML = `
    <p class="brand-sub" style="margin-bottom:10px"><a href="index.html?accueil=1" style="color:inherit">← Retour aux ateliers MLDS</a></p>
    <p class="brand">Parcours MLDS</p>
    <p class="brand-sub">Remobilisation &amp; consolidation<br>Algèbre · Nombres · Géométrie · Données · Problèmes · TP cuisine</p>
    <div class="tabbar">
      <button type="button" class="tab-btn ${state.view === "parcours" ? "active" : ""}" data-view="parcours">📋 Parcours</button>
      <button type="button" class="tab-btn ${state.view === "jeux" ? "active" : ""}" data-view="jeux">🎲 Jeux &amp; activités</button>
    </div>
    ${
      state.view === "parcours"
        ? `<ul class="stepper">
      ${steps
        .map((s, i) => {
          const cls = i < currentIdx ? "done" : i === currentIdx ? "active" : "";
          return `<li class="${cls}">${s.label}</li>`;
        })
        .join("")}
    </ul>`
        : `<ul class="stepper">
      ${JEUX_LISTE.map(
        (j) => `<li class="${state.jeuOuvert === j.id ? "active" : ""}">${escapeHtml(j.titre)}</li>`
      ).join("")}
    </ul>`
    }
    ${
      state.view === "parcours" && (state.eleve.nom || state.eleve.prenom)
        ? `<div class="eleve-recap"><strong>${escapeHtml(state.eleve.prenom)} ${escapeHtml(state.eleve.nom)}</strong>${state.eleve.classe ? escapeHtml(state.eleve.classe) : ""}${state.eleve.date ? "<br>" + escapeHtml(state.eleve.date) : ""}</div>`
        : ""
    }
    ${
      cloud && cloud.session()
        ? `<p class="cloud-statut">✓ Historique en ligne actif<br><a href="index.html#historique">Mon bilan de progression</a> · <button type="button" class="lien-bouton" id="btn-deconnexion">Changer d'élève</button></p>`
        : ""
    }
    <p class="cloud-statut"><a href="sources.html">Sources et références</a></p>
  `;

  const btnDeco = aside.querySelector("#btn-deconnexion");
  if (btnDeco) btnDeco.addEventListener("click", () => { cloud.deconnecter(); });

  aside.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = btn.dataset.view;
      if (state.view === "jeux") state.jeuOuvert = null;
      render();
    });
  });

  return aside;
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str || "";
  return d.innerHTML;
}

function lireIdentiteMermozLab() {
  if (cloud && typeof cloud.identiteAccueil === "function") {
    const id = cloud.identiteAccueil();
    if (id) return id;
  }
  try {
    const e = JSON.parse(localStorage.getItem("mermoz_eleve") || "null");
    if (e && e.nom && e.prenom) {
      return { nom: String(e.nom), prenom: String(e.prenom), classe: String(e.classe || "") };
    }
  } catch (err) { /* stockage indisponible */ }
  return null;
}

// ------------------------------------------------------- Étape 1 : identité
function renderIdentite() {
  const section = document.createElement("section");

  // Élève déjà identifié sur l'accueil de Mermoz Lab : nom, prénom et niveau préremplis
  const accueil = lireIdentiteMermozLab();
  const sessionOuverte = cloud ? cloud.session() : null;
  const modeAccueil = Boolean(
    accueil &&
    cloud &&
    cloud.disponible() &&
    !(sessionOuverte && (sessionOuverte.pole || cloud.correspond(accueil)))
  );

  if (accueil) {
    if (!state.eleve.prenom) state.eleve.prenom = accueil.prenom;
    if (!state.eleve.nom) state.eleve.nom = accueil.nom;
    if (!poleCourant() && !state.eleve.classe && accueil.classe && accueil.classe !== "Autre_classe") {
      state.eleve.classe = accueil.classe;
    }
    if (!state.eleve.date) state.eleve.date = new Date().toISOString().slice(0, 10);
  }

  if (modeAccueil) {
    state.eleve.prenom = accueil.prenom;
    state.eleve.nom = accueil.nom;
    if (!poleCourant() && accueil.classe && accueil.classe !== "Autre_classe") {
      state.eleve.classe = accueil.classe;
    }
  }

  const verrou = modeAccueil ? ' readonly style="background:#eef1f6;cursor:not-allowed"' : "";

  const dossiers = modeAccueil ? {} : loadDossiers();
  const dossierIds = Object.keys(dossiers);

  section.innerHTML = `
    ${
      modeAccueil
        ? `<h1>Mon dossier de positionnement</h1>
