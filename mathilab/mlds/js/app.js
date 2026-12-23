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
    <p class="intro">Bonjour ${escapeHtml(accueil.prenom)} ! Tes informations sont déjà remplies. Confirme que c'est bien toi avec ta date de naissance : tu arrives ensuite à ton parcours, avec les exercices à faire d'après ton positionnement.</p>`
        : `<h1>Nouveau dossier de positionnement</h1>
    <p class="intro">Renseigne les informations de l'élève avant de démarrer le positionnement. Le parcours généré couvre l'algèbre, les nombres et calculs, la géométrie, les données, la résolution de problèmes et des TP de recettes sucrées au micro-ondes. Les modules s'appuient sur les fiches d'accompagnement renforcé d'Eduscol (voir les sources).</p>`
    }
    ${
      dossierIds.length
        ? `<div class="field" style="max-width:420px">
             <label for="charger">Ou reprendre un dossier existant</label>
             <select id="charger">
               <option value="">— Sélectionner —</option>
               ${dossierIds
                 .map((id) => {
                   const d = dossiers[id];
                   return `<option value="${id}">${escapeHtml(d.eleve.prenom)} ${escapeHtml(d.eleve.nom)} — ${escapeHtml(d.eleve.classe || "")}</option>`;
                 })
                 .join("")}
             </select>
           </div>`
        : ""
    }
    <div class="row">
      <div class="field">
        <label for="prenom">Prénom</label>
        <input id="prenom" type="text" value="${escapeHtml(state.eleve.prenom)}"${verrou}>
      </div>
      <div class="field">
        <label for="nom">Nom</label>
        <input id="nom" type="text" value="${escapeHtml(state.eleve.nom)}"${verrou}>
      </div>
    </div>
    <div class="row">
      <div class="field">
        <label for="classe">Classe / niveau</label>
        <input id="classe" type="text" placeholder="ex. 3e, 2de pro…" value="${escapeHtml(state.eleve.classe)}">
      </div>
      <div class="field">
        <label for="referent">Référent MLDS</label>
        <input id="referent" type="text" value="${escapeHtml(state.eleve.referent)}">
      </div>
      <div class="field">
        <label for="date">Date du positionnement</label>
        <input id="date" type="date" value="${escapeHtml(state.eleve.date)}">
      </div>
    </div>
    <div class="field option-complementaire">
      <label class="vf-label"><input type="checkbox" id="complementaire" ${state.eleve.complementaire ? "checked" : ""}> Ajouter le <strong>parcours complémentaire « niveau fin de 3e »</strong> (arithmétique, calcul mental, équations, homothétie, trigonométrie, raisonnement, vocabulaire)</label>
      <p class="module-meta">Facultatif. Les modules du parcours complémentaire s'appuient sur des jeux en ligne et des activités papier tirés du livret de vacances 3e et de jeux de référence.</p>
    </div>
    ${
      modeAccueil
        ? `${poleCourant() ? `<p class="cloud-aide">Classe du pôle : ton positionnement, tes ateliers et tes modules réalisés sont enregistrés pour suivre ta progression, sur n'importe quel ordinateur. Les notes de suivi restent sur cet ordinateur.</p>` : `<p class="cloud-aide">Ton positionnement et tes modules réalisés sont enregistrés en ligne : tu les retrouves sur n'importe quel ordinateur. Ta date de naissance n'est jamais enregistrée en clair, et les notes de suivi restent sur cet ordinateur.</p>`}
    <div class="row">
      <div class="field">
        <label for="ddn">Date de naissance</label>
        <input id="ddn" type="date" required autocomplete="bday" value="${escapeHtml(state.ddn)}">
      </div>
    </div>
    <p class="cloud-aide"><strong>Indique ta date de naissance pour confirmer que c'est bien toi.</strong></p>`
        : cloud && cloud.disponible() && poleCourant()
        ? `<p class="cloud-aide">Classe du pôle : écris ton prénom et ton nom comme sur la liste de la classe. Ton positionnement, tes ateliers et tes modules réalisés sont enregistrés pour suivre ta progression, sur n'importe quel ordinateur. Les notes de suivi restent sur cet ordinateur.</p>`
        : cloud && cloud.disponible()
        ? `<div class="row">
      <div class="field">
        <label for="ddn">Date de naissance (pour retrouver ton dossier en ligne)</label>
        <input id="ddn" type="date" value="${escapeHtml(state.ddn)}">
      </div>
    </div>
    <p class="cloud-aide">Facultatif. Avec ton prénom, ton nom et ta date de naissance, ton positionnement et tes modules réalisés sont enregistrés en ligne : tu les retrouves sur n'importe quel ordinateur. Ton nom, ton prénom et ta date de naissance ne sont jamais enregistrés en clair (seule ta classe l'est, si tu l'écris), et les notes de suivi restent sur cet ordinateur. Sans date de naissance, le dossier reste uniquement ici.</p>`
        : ""
    }
    <p class="cloud-message" id="cloud-message" role="status" aria-live="polite">${escapeHtml(state.cloudMsg)}</p>
    <div class="actions">
      <button class="primary" id="btn-start">${modeAccueil ? "Confirmer et accéder à mon parcours" : "Commencer le positionnement"}</button>
      ${cloud && cloud.disponible() && !modeAccueil ? '<button class="secondary" id="btn-retrouver" type="button">Retrouver mon dossier en ligne</button>' : ""}
    </div>
    ${modeAccueil ? '<p class="cloud-aide"><a href="../../index.html">Ce n\'est pas moi : retour à l\'accueil de Mermoz Lab</a></p>' : ""}
  `;
  state.cloudMsg = "";

  async function demarrer(retrouver) {
    state.eleve.prenom = section.querySelector("#prenom").value.trim();
    state.eleve.nom = section.querySelector("#nom").value.trim();
    state.eleve.classe = section.querySelector("#classe").value.trim();
    state.eleve.referent = section.querySelector("#referent").value.trim();
    state.eleve.date = section.querySelector("#date").value || new Date().toISOString().slice(0, 10);
    state.eleve.complementaire = section.querySelector("#complementaire").checked;
    const ddnEl = section.querySelector("#ddn");
    state.ddn = ddnEl ? ddnEl.value : "";
    if (modeAccueil) {
      // L'identité vient de l'accueil : on ne se fie pas aux champs du formulaire.
      state.eleve.prenom = accueil.prenom;
      state.eleve.nom = accueil.nom;
    }
    if (!state.eleve.prenom && !state.eleve.nom) {
      alert("Indique au moins un prénom ou un nom pour créer le dossier.");
      return;
    }
    const message = section.querySelector("#cloud-message");
    if (modeAccueil) {
      const aujourdhui = new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(state.ddn)) {
        message.textContent = "Écris ta date de naissance pour confirmer que c'est bien toi.";
        if (ddnEl) ddnEl.focus();
        return;
      }
      if (state.ddn > aujourdhui || state.ddn < "1940-01-01") {
        message.textContent = "Vérifie ta date de naissance : elle n'est pas possible.";
        if (ddnEl) ddnEl.focus();
        return;
      }
    }

    if (poleCourant()) {
      // Élèves du pôle : le suivi est obligatoire, on ne démarre pas sans dossier en ligne.
      if (!state.eleve.prenom || !state.eleve.nom) {
        message.textContent = "Renseigne ton prénom ET ton nom.";
        return;
      }
      if (!cloud.disponible()) {
        message.textContent = "L'historique en ligne n'est pas disponible sur cet appareil : demande à ton professeur.";
        return;
      }
      state.eleve.classe = "POLE";
      message.textContent = "Recherche de ton dossier…";
      try {
        const res = await cloud.ouvrirSessionPole({ nom: state.eleve.nom, prenom: state.eleve.prenom });
        state.eleve.prenom = res.prenom || state.eleve.prenom;
        const restaure = restaurerDepuisCloud(res);
        state.cloudMsg = restaure ? "Dossier retrouvé : on reprend où tu t'étais arrêté(e)." : "Dossier du pôle ouvert : ta progression est enregistrée.";
      } catch (e) {
        message.textContent = e.message || "Connexion impossible pour le moment. Réessaie dans un instant.";
        return;
      }
    } else if (cloud && cloud.disponible() && state.ddn) {
      if (!state.eleve.prenom || !state.eleve.nom) {
        message.textContent = "Pour l'historique en ligne, renseigne ton prénom ET ton nom.";
        return;
      }
      message.textContent = "Recherche de ton dossier en ligne…";
      try {
        const res = await cloud.ouvrirSession({ nom: state.eleve.nom, prenom: state.eleve.prenom, ddn: state.ddn, classe: state.eleve.classe });
        if (retrouver && res.nouveau) {
          state.cloudMsg = "Aucun dossier trouvé : un nouveau dossier vient d'être créé. Si tu pensais en avoir déjà un, vérifie l'orthographe de ton prénom, de ton nom et de ta date de naissance.";
          render();
          return;
        }
        const restaure = restaurerDepuisCloud(res);
        state.cloudMsg = restaure ? "Dossier retrouvé : on reprend où tu t'étais arrêté(e)." : "Historique en ligne activé pour ce dossier.";
        if (modeAccueil && res.nouveau) {
          state.cloudMsg = "Premier passage : ton dossier vient d'être créé. Si tu as déjà travaillé ici, clique sur « Changer d'élève » et vérifie ta date de naissance.";
        }
      } catch (e) {
        if (retrouver || modeAccueil) {
          state.cloudMsg = "L'historique en ligne ne répond pas (" + e.message + "). Réessaie dans un instant, ou commence sans historique.";
          render();
          return;
        }
        state.cloudMsg = "L'historique en ligne est indisponible : le dossier reste sur cet ordinateur.";
      }
    } else if (cloud && cloud.session()) {
      // Pas de date de naissance : on coupe la session pour ne jamais mélanger deux élèves.
      cloud.deconnecter();
    }

    if (!state.dossierId) {
      state.dossierId = slug(`${state.eleve.prenom}-${state.eleve.nom}-${state.eleve.classe}`) + "-" + Date.now().toString(36);
    }
    saveDossier();
    state.step = positionnementComplet() && (retrouver || modeAccueil) ? "plan" : "positionnement";
    render();
  }

  section.querySelector("#btn-start").addEventListener("click", () => demarrer(false));
  const btnRetrouver = section.querySelector("#btn-retrouver");
  if (btnRetrouver) btnRetrouver.addEventListener("click", () => demarrer(true));

  const chargerEl = section.querySelector("#charger");
  if (chargerEl) {
    chargerEl.addEventListener("change", (e) => {
      const id = e.target.value;
      if (!id) return;
      const d = dossiers[id];
      if (cloud && (cloud.modePole() || cloud.estPole(d.eleve.classe))) {
        // Pôle : on repasse par la connexion en ligne pour que le travail soit tracé.
        state.eleve = Object.assign({ complementaire: false }, d.eleve, { classe: "POLE" });
        state.cloudMsg = "Pôle : clique sur « Commencer le positionnement » pour te reconnecter à ton dossier.";
        render();
        return;
      }
      if (cloud && cloud.session()) cloud.deconnecter(); // un dossier local n'est jamais synchronisé avec la session d'un autre élève
      state.dossierId = id;
      state.eleve = Object.assign({ complementaire: false }, d.eleve);
      state.reponses = d.reponses || {};
      state.suivi = d.suivi || {};
      state.step = "positionnement";
      render();
    });
  }

  return section;
}

// ------------------------------------------------ Étape 2 : positionnement
function renderPositionnement() {
  const section = document.createElement("section");
  const header = document.createElement("div");
  const bandeau = state.cloudMsg ? `<p class="cloud-message" role="status">${escapeHtml(state.cloudMsg)}</p>` : "";
  state.cloudMsg = "";
  header.innerHTML = `
    ${bandeau}
    <h1>Positionnement</h1>
    <p class="intro">Pour chaque affirmation, indique le niveau de l'élève : <strong>0</strong> = ne sait pas faire, <strong>1</strong> = sait faire avec aide, <strong>2</strong> = sait faire seul(e). Le niveau de la compétence se calcule automatiquement.</p>
  `;
  section.appendChild(header);

  domainesActifs().forEach((domaine) => {
    const h = document.createElement("h2");
    h.className = "domaine-title";
    h.textContent = domaine.label;
    section.appendChild(h);

    if (domaine.chapo) section.appendChild(renderChapo(domaine.chapo));
    if (domaine.recettesBonus) section.appendChild(renderRecettesBonus(domaine.recettesBonus));
    if (domaine.livret) section.appendChild(renderLivret(domaine.livret));

    domaine.competences.forEach((c) => {
      section.appendChild(renderCompetenceCard(c));
    });
  });

  const actions = document.createElement("div");
  actions.className = "actions";
  const btnRetour = document.createElement("button");
  btnRetour.className = "secondary";
  btnRetour.textContent = "← Retour au dossier";
  btnRetour.addEventListener("click", () => { state.step = "identite"; render(); });

  const btnSuite = document.createElement("button");
  btnSuite.className = "primary";
  btnSuite.id = "btn-suite";
  btnSuite.textContent = "Générer le plan de travail →";
  btnSuite.disabled = !positionnementComplet();
  btnSuite.title = btnSuite.disabled ? "Renseigne toutes les affirmations pour continuer" : "";
  btnSuite.addEventListener("click", () => {
    if (!positionnementComplet()) return;
    saveDossier();
    if (cloud && cloud.session()) {
      const niveaux = {};
      domainesActifs().forEach((d) => d.competences.forEach((c) => { niveaux[c.id] = competenceNiveau(c.id); }));
      const maitrisees = Object.values(niveaux).filter((n) => n === "vert").length;
      cloud.enregistrer("positionnement", "parcours", "Positionnement terminé (" + maitrisees + " compétence(s) maîtrisée(s) sur " + Object.keys(niveaux).length + ")", maitrisees, Object.keys(niveaux).length, { niveaux });
    }
    state.step = "plan";
    render();
  });

  actions.appendChild(btnRetour);
  actions.appendChild(btnSuite);
  section.appendChild(actions);

  return section;
}

/** Active ou désactive « Générer le plan » sans redessiner la page. */
function majBoutonSuite() {
  const b = document.getElementById("btn-suite");
  if (!b) return;
  b.disabled = !positionnementComplet();
  b.title = b.disabled ? "Renseigne toutes les affirmations pour continuer" : "";
}

function attr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

const NIVEAUX_LIBELLES = ["ne sait pas faire", "sait faire avec aide", "sait faire seul(e)"];

function renderRecettesBonus(recettesBonus) {
  const details = document.createElement("details");
  details.className = "recettes-bonus no-print";
  const summary = document.createElement("summary");
  summary.textContent = "📖 Fiche de recettes bonus (variantes pour les TP)";
  details.appendChild(summary);

  const inner = document.createElement("div");
  inner.className = "recettes-bonus-inner";
  inner.innerHTML = `
    <p class="recettes-chapo">${escapeHtml(recettesBonus.chapo)}</p>
    <div class="recettes-grid">
      ${recettesBonus.recettes
        .map(
          (r) => `
        <div class="recette-card">
          <h4>${escapeHtml(r.titre)}</h4>
          <p class="module-meta">${escapeHtml(r.portions)} · ${escapeHtml(r.duree)}</p>
          <ol>${r.etapes.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ol>
        </div>`
        )
        .join("")}
    </div>
    <p class="module-meta" style="margin-top:14px"><strong>Conseils de cuisson</strong></p>
    <ul>${recettesBonus.conseils.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
  `;
  details.appendChild(inner);
  return details;
}

function renderChapo(texte) {
  const p = document.createElement("p");
  p.className = "domaine-chapo";
  p.textContent = texte;
  return p;
}

/** Activités « papier » d'un domaine (fiches à réaliser sur cahier). */
function renderLivret(livret) {
  const details = document.createElement("details");
  details.className = "recettes-bonus livret-papier no-print";
  const summary = document.createElement("summary");
  summary.textContent = "📖 Livret d'activités papier (constructions, dessins, défis)";
  details.appendChild(summary);

  const inner = document.createElement("div");
  inner.className = "recettes-bonus-inner";
  inner.innerHTML = `
    <p class="recettes-chapo">${escapeHtml(livret.chapo)}</p>
    <div class="recettes-grid">
      ${livret.fiches
        .map(
          (f) => `
        <div class="recette-card">
          <h4>${escapeHtml(f.titre)}</h4>
          <p class="module-meta">${escapeHtml(f.portions)} · ${escapeHtml(f.duree)}</p>
          ${f.image ? `<figure class="comp-illu comp-illu-fiche"><img src="${attr(f.image)}" alt="${attr(f.imageAlt || f.titre)}" loading="lazy"></figure>` : ""}
          <ol>${f.etapes.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ol>
        </div>`
        )
        .join("")}
    </div>
    ${
      livret.curieux && livret.curieux.length
        ? `<p class="module-meta" style="margin-top:14px"><strong>Pour les plus curieux</strong></p><ul>${livret.curieux.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>`
        : ""
    }
  `;
  details.appendChild(inner);
  return details;
}

/** Ouvre un jeu (onglet « Jeux & activités »). Retourne false si le jeu n'existe pas. */
function ouvrirJeu(id) {
  if (typeof JEUX_RENDERERS === "undefined" || !JEUX_RENDERERS[id]) return false;
  state.view = "jeux";
  state.jeuOuvert = id;
  if (cloud && cloud.session() && !jeuxTraces.has(id)) {
    jeuxTraces.add(id);
    cloud.enregistrer("module", "jeu-" + id, "Jeu : " + id, undefined, undefined, { type: "jeu" });
  }
  render();
  window.scrollTo(0, 0);
  return true;
}

function renderCompetenceCard(competence) {
  const card = document.createElement("div");
  card.className = "competence-card";

  const niveau = competenceNiveau(competence.id);
  const badge = niveau
    ? `<span class="niveau-badge ${niveau}">${niveau === "rouge" ? "non maîtrisé" : niveau === "orange" ? "fragile" : "maîtrisé"}</span>`
    : "";

  card.innerHTML = `<h3>${escapeHtml(competence.label)} ${badge}</h3>`;

  competence.items.forEach((itemText, idx) => {
    const row = document.createElement("div");
    row.className = "item-row";
    const current = (state.reponses[competence.id] || [])[idx];
    row.innerHTML = `
      <span class="item-text">${escapeHtml(itemText)}</span>
      <span class="scale" role="group" aria-label="${attr(itemText)}" data-competence="${competence.id}" data-idx="${idx}">
        ${[0, 1, 2]
          .map(
            (v) =>
              `<button type="button" data-val="${v}" class="${current === v ? "selected" : ""}" aria-pressed="${current === v}" aria-label="Niveau ${v} : ${NIVEAUX_LIBELLES[v]}" title="${NIVEAUX_LIBELLES[v]}">${v}</button>`
          )
          .join("")}
      </span>
    `;
    card.appendChild(row);
  });

  card.querySelectorAll(".scale").forEach((scaleEl) => {
    const compId = scaleEl.dataset.competence;
    const idx = Number(scaleEl.dataset.idx);
    scaleEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.val);
        if (!state.reponses[compId]) state.reponses[compId] = [];
        state.reponses[compId][idx] = val;
        saveDossier();
        // On ne redessine que cette carte : la page ne remonte pas et le focus clavier reste en place.
        const nouvelle = renderCompetenceCard(competence);
        card.replaceWith(nouvelle);
        const b = nouvelle.querySelector('.scale[data-idx="' + idx + '"] button[data-val="' + val + '"]');
        if (b) b.focus();
        majBoutonSuite();
      });
    });
  });

  return card;
}

// --------------------------------------------------- Étape 3 : plan/suivi
function buildPlan() {
  // Retourne un tableau ordonné de modules à travailler, groupés par domaine.
  const domaines = [...domainesActifs()].sort((a, b) => a.priorite - b.priorite);
  const plan = [];

  domaines.forEach((domaine) => {
    const rouges = [];
    const oranges = [];
    const acquis = [];

    domaine.competences.forEach((c) => {
      const niveau = competenceNiveau(c.id);
      if (niveau === "rouge") rouges.push(c);
      else if (niveau === "orange") oranges.push(c);
      else acquis.push(c);
    });

    const modules = [];
    rouges.forEach((c) =>
      modules.push({ key: `${c.id}__remobilisation`, competence: c, type: "remobilisation", niveau: "rouge", module: c.modules.remobilisation })
    );
    oranges.forEach((c) =>
      modules.push({ key: `${c.id}__consolidation`, competence: c, type: "consolidation", niveau: "orange", module: c.modules.consolidation })
    );

    plan.push({ domaine, modules, acquis });
  });

  return plan;
}

function renderPlan() {
  const section = document.createElement("section");
  const plan = buildPlan();
  const totalModules = plan.reduce((acc, d) => acc + d.modules.length, 0);

  const header = document.createElement("div");
  const bandeauPlan = state.cloudMsg ? `<p class="cloud-message" role="status">${escapeHtml(state.cloudMsg)}</p>` : "";
  state.cloudMsg = "";
  header.innerHTML = `
    ${bandeauPlan}
    <h1>Plan de travail personnalisé</h1>
    <p class="intro">Parcours généré pour ${escapeHtml(state.eleve.prenom)} ${escapeHtml(state.eleve.nom)}${state.eleve.classe ? " · " + escapeHtml(state.eleve.classe) : ""} le ${escapeHtml(state.eleve.date)}. Les modules « remobilisation » précèdent les modules « consolidation », domaine par domaine.</p>
  `;
  section.appendChild(header);

  if (window.SEANCE_55) section.appendChild(renderSeance55());

  if (totalModules === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Toutes les compétences positionnées sont maîtrisées : aucun module de remobilisation ou de consolidation n'est nécessaire pour l'instant.";
    section.appendChild(empty);
  }

  plan.forEach(({ domaine, modules, acquis }) => {
    if (modules.length === 0 && acquis.length === 0) return;
    const h = document.createElement("h2");
    h.className = "domaine-title";
    h.textContent = domaine.label;
    section.appendChild(h);

    if (domaine.chapo) section.appendChild(renderChapo(domaine.chapo));
    if (domaine.recettesBonus) section.appendChild(renderRecettesBonus(domaine.recettesBonus));
    if (domaine.livret) section.appendChild(renderLivret(domaine.livret));

    modules.forEach((entry) => section.appendChild(renderModuleCard(entry)));

    if (acquis.length) {
      const acquisBox = document.createElement("p");
      acquisBox.innerHTML = `Compétences déjà maîtrisées : <span class="acquis-list" style="display:inline">${acquis.map((c) => escapeHtml(c.label)).join(" · ")}</span>`;
      section.appendChild(acquisBox);
    }
  });

  const sourcesIds = sourcesDuPlan(plan);
  if (sourcesIds.length && window.SOURCES) {
    const bloc = document.createElement("section");
    bloc.className = "sources-plan";
    bloc.innerHTML = `<h2 class="domaine-title">Sources</h2>
      <ul>${sourcesIds.map((id) => `<li>${escapeHtml(window.SOURCES[id].complet)}</li>`).join("")}</ul>
      <p class="module-meta"><a href="sources.html">Détail des sources et notes de lecture</a></p>`;
    section.appendChild(bloc);
  }

  const actions = document.createElement("div");
  actions.className = "actions";
  const btnRetour = document.createElement("button");
  btnRetour.className = "secondary";
  btnRetour.textContent = "← Revoir le positionnement";
  btnRetour.addEventListener("click", () => { state.step = "positionnement"; render(); });

  const btnPrint = document.createElement("button");
  btnPrint.className = "secondary";
  btnPrint.textContent = "Imprimer la fiche";
  btnPrint.addEventListener("click", () => import("../../../js/impression-identifiee.js").then((m) => m.imprimerAvecIdentite()));

  const btnExport = document.createElement("button");
  btnExport.className = "primary";
  btnExport.textContent = "Exporter la fiche (.md)";
  btnExport.addEventListener("click", () => exportMarkdown(plan));

  actions.appendChild(btnRetour);
  actions.appendChild(btnPrint);
  actions.appendChild(btnExport);
  section.appendChild(actions);

  return section;
}

function sourcesDuPlan(plan) {
  const ids = [];
  plan.forEach(({ modules }) => modules.forEach(({ competence }) => (competence.sources || []).forEach((id) => {
    if (window.SOURCES && window.SOURCES[id] && !ids.includes(id)) ids.push(id);
  })));
  return ids;
}

function renderSeance55() {
  const d = document.createElement("details");
  d.className = "seance-55";
  d.innerHTML = `<summary>Déroulé type d'une séance de 55 minutes</summary>
    <ol>${window.SEANCE_55.etapes.map((e) => `<li><strong>${escapeHtml(e.duree)} — ${escapeHtml(e.titre)}.</strong> ${escapeHtml(e.detail)}</li>`).join("")}</ol>
    <p class="module-meta">${window.citerSources ? window.citerSources(window.SEANCE_55.sources) : ""}</p>`;
  return d;
}

/** Les jokers s'affichent dans les deux modules, sauf si la compétence les rattache à un seul. */
function coupsDePouceVisibles(competence, type) {
  return Boolean(competence.coupsDePouce && competence.coupsDePouce.length &&
    (!competence.coupsDePouceType || competence.coupsDePouceType === type));
}

/** Jeux en ligne rattachés à un module (module.jeux = ids de JEUX_LISTE). */
function jeuxDuModule(module) {
  if (!module.jeux || typeof JEUX_LISTE === "undefined") return [];
  return module.jeux.map((id) => JEUX_LISTE.find((j) => j.id === id)).filter(Boolean);
}

function renderModuleCard({ key, competence, type, niveau, module }) {
  const card = document.createElement("div");
  card.className = `module-card ${niveau}`;
  const suivi = state.suivi[key] || { fait: false, note: "" };

  card.innerHTML = `
    <div class="module-head">
      <h4>${escapeHtml(module.titre)}</h4>
      <span class="module-type">${type === "remobilisation" ? "REMOBILISATION" : "CONSOLIDATION"}</span>
    </div>
    <p class="module-meta">Compétence : ${escapeHtml(competence.label)} · Durée indicative : ${escapeHtml(module.duree)}</p>
    <p class="objectif"><strong>Objectif —</strong> ${escapeHtml(module.objectif)}</p>
    ${competence.flash ? `<p class="flash"><strong>Question flash d'entrée —</strong> ${escapeHtml(competence.flash)}</p>` : ""}
    <ul>${module.activites.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul>
    ${module.image ? `<figure class="comp-illu comp-illu-module"><img src="${attr(module.image)}" alt="${attr(module.imageAlt || module.titre)}" loading="lazy"></figure>` : ""}
    ${
      coupsDePouceVisibles(competence, type)
        ? `<details class="coups-de-pouce"><summary>Coups de pouce</summary><ol>${competence.coupsDePouce.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ol></details>`
        : ""
    }
    <p class="module-meta">Ressources : ${escapeHtml(module.ressources.join(", "))}</p>
    ${
      jeuxDuModule(module).length
        ? `<p class="no-print liens-jeux">${jeuxDuModule(module).map((j) => `<a class="lien-atelier lien-jeu" href="#jeu=${attr(j.id)}" data-jeu="${attr(j.id)}">🎲 Jouer : ${escapeHtml(j.titre)}</a>`).join(" ")}</p>`
        : ""
    }
    ${competence.atelier ? `<p class="no-print"><a class="lien-atelier" href="index.html#atelier=${encodeURIComponent(competence.atelier)}">Faire l'atelier QCM associé</a></p>` : ""}
    ${competence.sources && window.citerSources ? `<p class="module-meta sources-ligne">${window.citerSources(competence.sources)}</p>` : ""}
    <div class="module-suivi no-print">
      <input type="checkbox" id="fait-${key}" ${suivi.fait ? "checked" : ""}>
      <label for="fait-${key}">Module réalisé</label>
    </div>
    <div class="field notes-field no-print" style="margin-top:10px">
      <label for="note-${key}">Notes de suivi</label>
      <textarea id="note-${key}" placeholder="Observations, freins, réussites…">${escapeHtml(suivi.note)}</textarea>
    </div>
  `;

  card.querySelectorAll("a[data-jeu]").forEach((a) => {
    a.addEventListener("click", (e) => { e.preventDefault(); ouvrirJeu(a.dataset.jeu); });
  });
  card.querySelector(`#fait-${key}`).addEventListener("change", (e) => {
    if (!state.suivi[key]) state.suivi[key] = { fait: false, note: "" };
    state.suivi[key].fait = e.target.checked;
    saveDossier();
    if (e.target.checked && cloud && cloud.session()) {
      cloud.enregistrer("module", key, module.titre, undefined, undefined, { type, competence: competence.id });
    }
  });
  card.querySelector(`#note-${key}`).addEventListener("blur", (e) => {
    if (!state.suivi[key]) state.suivi[key] = { fait: false, note: "" };
    state.suivi[key].note = e.target.value;
    saveDossier();
  });

  return card;
}

// --------------------------------------------------------------- Export --
function exportMarkdown(plan) {
  const lines = [];
  lines.push(`# Parcours MLDS — ${state.eleve.prenom} ${state.eleve.nom}`);
  lines.push("");
  lines.push(`- Classe : ${state.eleve.classe || "—"}`);
  lines.push(`- Référent MLDS : ${state.eleve.referent || "—"}`);
  lines.push(`- Date du positionnement : ${state.eleve.date || "—"}`);
  lines.push("");

  plan.forEach(({ domaine, modules, acquis }) => {
    if (modules.length === 0 && acquis.length === 0) return;
    lines.push(`## ${domaine.label}`);
    lines.push("");
    if (domaine.chapo) {
      lines.push(`_${domaine.chapo}_`);
      lines.push("");
    }
    if (domaine.livret) {
      lines.push(`**Livret d'activités papier** — ${domaine.livret.chapo}`);
      lines.push("");
      domaine.livret.fiches.forEach((f) => {
        lines.push(`- **${f.titre}** (${f.portions}, ${f.duree}) : ${f.etapes.join(" ; ")}`);
      });
      lines.push("");
    }
    if (domaine.recettesBonus) {
      lines.push(`_${domaine.recettesBonus.chapo}_`);
      lines.push("");
      domaine.recettesBonus.recettes.forEach((r) => {
        lines.push(`- **${r.titre}** (${r.portions}, ${r.duree}) : ${r.etapes.join(" ; ")}`);
      });
      lines.push("");
      lines.push(`Conseils : ${domaine.recettesBonus.conseils.join(" ; ")}`);
      lines.push("");
    }
    modules.forEach(({ key, competence, type, module }) => {
      const suivi = state.suivi[key] || { fait: false, note: "" };
      lines.push(`### ${module.titre} (${type === "remobilisation" ? "remobilisation" : "consolidation"})`);
      lines.push(`- Compétence : ${competence.label}`);
      lines.push(`- Durée indicative : ${module.duree}`);
      lines.push(`- Objectif : ${module.objectif}`);
      lines.push(`- Activités : ${module.activites.join(" ; ")}`);
      if (competence.flash) lines.push(`- Question flash d'entrée : ${competence.flash}`);
      if (coupsDePouceVisibles(competence, type)) lines.push(`- Coups de pouce : ${competence.coupsDePouce.join(" ; ")}`);
      if (jeuxDuModule(module).length) lines.push(`- Jeux en ligne associés (onglet « Jeux & activités ») : ${jeuxDuModule(module).map((j) => j.titre).join(" ; ")}`);
      if (competence.atelier) lines.push(`- Atelier QCM associé : index.html#atelier=${competence.atelier}`);
      if (competence.sources && window.citerSourcesTexte) lines.push(`- Sources : ${window.citerSourcesTexte(competence.sources)}`);
      lines.push(`- Ressources : ${module.ressources.join(", ")}`);
      lines.push(`- Réalisé : ${suivi.fait ? "oui" : "non"}`);
      if (suivi.note) lines.push(`- Notes : ${suivi.note}`);
      lines.push("");
    });
    if (acquis.length) {
      lines.push(`Compétences déjà maîtrisées : ${acquis.map((c) => c.label).join(" ; ")}`);
      lines.push("");
    }
  });

  const ids = sourcesDuPlan(plan);
  if (ids.length) {
    lines.push("## Sources");
    lines.push("");
    ids.forEach((id) => lines.push(`- ${window.SOURCES[id].complet}`));
    lines.push("");
  }

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `parcours-mlds-${slug(state.eleve.prenom + "-" + state.eleve.nom) || "eleve"}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ------------------------------------------------------------------ Init --
window.addEventListener("mlds:session", () => render());

// Lien direct vers un jeu : parcours.html#jeu=compte (ids dans js/game.js et js/game-complementaire.js)
function jeuDepuisHash() {
  const m = /^#jeu=([a-z0-9_-]+)$/i.exec(location.hash || "");
  return m ? m[1] : null;
}
window.addEventListener("hashchange", () => { const id = jeuDepuisHash(); if (id) ouvrirJeu(id); });

// Arrivée depuis l'accueil des ateliers : l'élève est déjà identifié (accueil Mermoz Lab) et a confirmé
// sa date de naissance. On saute l'étape « identité » et on reprend son dossier en ligne.
function identiteConfirmee() {
  if (!cloud || cloud.modePole() || !cloud.session()) return null;
  const id = cloud.identiteAccueil();
  return id && cloud.correspond(id) ? id : null;
}

async function ouvrirDepuisSession(id) {
  state.eleve.nom = id.nom;
  state.eleve.prenom = id.prenom;
  if (id.classe && id.classe !== "Autre_classe") state.eleve.classe = id.classe;
  state.eleve.date = new Date().toISOString().slice(0, 10);
  // Un seul dossier local par élève : on y retrouve ses notes de suivi.
  state.dossierId = "eleve-" + slug(id.prenom + "-" + id.nom);
  const local = loadDossiers()[state.dossierId];
  if (local) {
    state.suivi = local.suivi || {};
    state.reponses = local.reponses || {};
    state.eleve = Object.assign({ complementaire: false }, local.eleve, { nom: id.nom, prenom: id.prenom });
  }
  try {
    restaurerDepuisCloud(await cloud.recharger());
    saveDossier();
  } catch (e) {
    // Base injoignable : on ne sauvegarde rien pour ne pas écraser le dossier en ligne avec un état vide.
    state.cloudMsg = "L'historique en ligne ne répond pas : tu reprends avec les données de cet ordinateur.";
  }
  state.step = positionnementComplet() ? "plan" : "positionnement";
  render();
}

// Élève du pôle déjà identifié sur l'accueil : accès direct, sans formulaire ni date de naissance.
function identitePole() {
  if (!cloud || !cloud.disponible()) return null;
  const id = cloud.identiteAccueil();
  return id && cloud.estPole(id.classe) ? id : null;
}

async function ouvrirPole(id) {
  try {
    const res = await cloud.ouvrirSessionPole(id);
    await ouvrirDepuisSession(Object.assign({}, id, { prenom: res.prenom || id.prenom }));
  } catch (e) {
    state.cloudMsg = e.message || "Connexion impossible pour le moment. Réessaie dans un instant.";
    render();
  }
}

const idPole = identitePole();
const idConfirmee = idPole ? null : identiteConfirmee();
if (idPole) ouvrirPole(idPole);
else if (idConfirmee) ouvrirDepuisSession(idConfirmee);
else render();
if (jeuDepuisHash()) ouvrirJeu(jeuDepuisHash());