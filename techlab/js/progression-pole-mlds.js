// Fiches de progression imprimables des élèves du pôle (parcours MLDS).
// Données : fonction Supabase « mlds_suivi_pole » (réservée aux comptes de techlab_enseignants).
//
// Règles de calcul (affichées dans la légende de chaque fiche) :
//  - positionnement initial = le plus ancien positionnement noté ; dernier positionnement = le plus récent ;
//  - situation actuelle = dernier positionnement, relevée d’UN niveau (*) si une activité liée à la
//    compétence a été réussie à 80 % ou plus (atelier QCM ou jeu de la série) ;
//  - un élève avec un seul positionnement n’a pas encore de différentiel de positionnement : seul le
//    relèvement par les activités peut le faire évoluer.
import { sb } from "./supabase-client.js";
import { signaler, deconnecter } from "./enseignant.js";
import { marquerPdf, nomFichierPdf } from "../../js/id-pdf.js";
import { DOMAINES, COMPETENCES, ATELIERS_COMP, JEUX_COMP } from "./mlds-competences.js";

const $ = (s) => document.querySelector(s);
const racine = $("#app");
const RANG = { rouge: 0, orange: 1, vert: 2 };
const NOMS = ["rouge", "orange", "vert"];
const LIBELLE = { vert: "Maîtrisée", orange: "Fragile", rouge: "Non maîtrisée", nd: "Non évaluée" };
const SEUIL_ACTIVITE = 0.8;

const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  enfants.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) n.append(c); });
  return n;
};
const icone = (c) => el("i", { className: "fas " + c, ariaHidden: "true" });
const jourFr = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
};
const jourCourt = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};

function message(zone, texte, type = "erreur") {
  zone.className = "message " + type;
  zone.textContent = texte;
}

/* ---------- Connexion enseignant ---------- */
function vueConnexion(texteErreur) {
  const msg = el("div", { role: "status", className: "message" });
  if (texteErreur) message(msg, texteErreur);
  const form = el("form", { className: "panneau connexion" },
    el("h2", { textContent: "Connexion enseignant" }),
    el("label", { htmlFor: "email", textContent: "Adresse e-mail" }),
    el("input", { id: "email", type: "email", required: true, autocomplete: "username" }),
    el("label", { htmlFor: "mdp", textContent: "Mot de passe" }),
    el("input", { id: "mdp", type: "password", required: true, autocomplete: "current-password" }),
    el("p", {}, el("button", { className: "btn", type: "submit" }, icone("fa-right-to-bracket"), " Se connecter")),
    msg
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#mdp").value });
    if (error) return message(msg, "Connexion refusée : vérifiez l’adresse e-mail et le mot de passe.");
    demarrer();
  });
  racine.replaceChildren(form);
}

/* ---------- Analyse d'un élève ---------- */
export function analyser(eleve) {
  const hist = eleve.historique || [];
  const pos = hist
    .filter((h) => h.type === "positionnement" && h.details && h.details.niveaux && Object.keys(h.details.niveaux).length)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const init = pos[0] || null;
  const dernier = pos[pos.length - 1] || null;
  const nivInit = init ? init.details.niveaux : {};
  const nivDernier = dernier ? dernier.details.niveaux : {};

  // Activités : meilleur résultat par compétence (ateliers QCM et jeux), modules réalisés
  const activites = {};
  const touche = (comp) => (activites[comp] = activites[comp] || { meilleur: null, parties: 0, modules: 0 });
  const liste = [];
  hist.forEach((h) => {
    if (h.type === "atelier" && h.total) {
      const comps = ATELIERS_COMP[h.ref] || (JEUX_COMP[h.ref] ? [JEUX_COMP[h.ref]] : []);
      const ratio = h.score / h.total;
      const jeu = Boolean(JEUX_COMP[h.ref]);
      comps.forEach((c) => {
        const a = touche(c);
        a.parties++;
        if (!a.meilleur || ratio > a.meilleur.ratio) a.meilleur = { ratio, score: h.score, total: h.total, jeu, titre: h.titre || h.ref };
      });
      liste.push({ date: h.date, titre: h.titre || h.ref, score: h.score, total: h.total, jeu });
    } else if (h.type === "module" && typeof h.ref === "string" && h.ref.includes("__")) {
      touche(h.ref.split("__")[0]).modules++;
    }
  });

  const lignes = COMPETENCES.map((c) => {
    const ni = nivInit[c.id] || null;
    const nd = nivDernier[c.id] || null;
    const a = activites[c.id] || null;
    const confirme = Boolean(a && a.meilleur && a.meilleur.ratio >= SEUIL_ACTIVITE);
    let actuel = nd || ni;
    let releve = false;
    if (actuel && confirme && RANG[actuel] < 2) { actuel = NOMS[RANG[actuel] + 1]; releve = true; }
    let evo = null;
    if (ni && actuel) evo = RANG[actuel] - RANG[ni];
    return { ...c, init: ni, dernier: nd, actuel, releve, evo, activite: a };
  });

  const compter = (cle) => lignes.filter((l) => l[cle]).length;
  const verts = (cle) => lignes.filter((l) => l[cle] === "vert").length;
  const evalueesInit = compter("init");
  const vertsInit = verts("init");
  const evalueesActuel = compter("actuel");
  const vertsActuel = verts("actuel");
  const progres = lignes.filter((l) => l.evo !== null && l.evo > 0).length;
  const recul = lignes.filter((l) => l.evo !== null && l.evo < 0).length;
  const stable = lignes.filter((l) => l.evo === 0).length;

  return {
    lignes, init, dernier, nbPositionnements: pos.length, evalueesInit, vertsInit, evalueesActuel, vertsActuel,
    progres, recul, stable, liste: liste.sort((a, b) => new Date(b.date) - new Date(a.date)),
    modules: hist.filter((h) => h.type === "module" && typeof h.ref === "string" && h.ref.includes("__")).length,
    jeuxOuverts: hist.filter((h) => h.type === "module" && typeof h.ref === "string" && h.ref.startsWith("jeu-")).length
  };
}

/* ---------- Rendu d'une fiche ---------- */
function celluleNiveau(n) {
  return el("span", { className: "niv niv-" + (n || "nd"), textContent: LIBELLE[n || "nd"] });
}
function celluleEvolution(l, aInit) {
  if (!l.actuel) return el("span", { className: "evo", textContent: "—" });
  if (!l.init) return el("span", { className: "evo", textContent: aInit ? "nouveau" : "—" });
  if (l.evo > 0) return el("span", { className: "evo", textContent: "↑ progrès" + (l.releve ? " *" : "") });
  if (l.evo < 0) return el("span", { className: "evo", textContent: "↓ recul" });
  return el("span", { className: "evo", textContent: "= stable" });
}
function texteActivite(a) {
  if (!a) return "";
  const p = [];
  if (a.meilleur) p.push((a.meilleur.jeu ? "Jeu " : "Atelier ") + a.meilleur.score + "/" + a.meilleur.total + (a.parties > 1 ? " (" + a.parties + " parties)" : ""));
  if (a.modules) p.push(a.modules + " module" + (a.modules > 1 ? "s" : "") + " fait" + (a.modules > 1 ? "s" : ""));
  return p.join(" · ");
}

function fiche(eleve) {
  const r = analyser(eleve);
  const s = el("section", { className: "eleve" });
  s.dataset.nom = eleve.prenom + " " + eleve.nom;
  s.dataset.nomFamille = eleve.nom || "";
  s.dataset.prenom = eleve.prenom || "";

  const bouton = el("button", { className: "btn secondaire no-print", type: "button" }, icone("fa-print"), " Imprimer cette fiche");
  bouton.addEventListener("click", () => imprimer(s));
  s.append(el("div", { className: "eleve-tete" },
    el("div", {},
      el("h2", { textContent: eleve.prenom + " " + eleve.nom }),
      el("p", { textContent: "Pôle · parcours MLDS · fiche éditée le " + jourFr(new Date().toISOString()) })),
    bouton));

  if (!eleve.connecte || !r.init) {
    s.append(el("p", { textContent: !eleve.connecte
      ? "Aucune activité enregistrée : l’élève ne s’est pas encore connecté avec son prénom et son nom."
      : "Aucun positionnement noté pour l’instant : la progression sera calculée dès le premier positionnement terminé." }));
    if (r.liste.length) s.append(tableActivites(r));
    s.append(observations());
    return s;
  }

  const diff = r.vertsActuel - r.vertsInit;
  s.append(el("div", { className: "synthese" },
    el("div", {}, el("strong", { textContent: r.vertsInit + " / " + r.evalueesInit }), el("span", { textContent: "compétences maîtrisées au positionnement initial (" + jourCourt(r.init.date) + ")" })),
    el("div", {}, el("strong", { textContent: r.vertsActuel + " / " + r.evalueesActuel }), el("span", { textContent: "compétences maîtrisées aujourd’hui" + (r.nbPositionnements > 1 ? " (dernier positionnement : " + jourCourt(r.dernier.date) + ")" : "") })),
    el("div", { className: diff > 0 ? "diff-plus" : "" }, el("strong", { textContent: (diff > 0 ? "+" : "") + diff }), el("span", { textContent: "compétence(s) maîtrisée(s) de plus que le " + jourCourt(r.init.date) })),
    el("div", {}, el("strong", { textContent: r.progres + " ↑ · " + r.stable + " = · " + r.recul + " ↓" }), el("span", { textContent: "compétences en progrès, stables, en recul" }))));
  if (r.nbPositionnements < 2) {
    s.append(el("p", { className: "legende", textContent: "Un seul positionnement pour l’instant : refaire un positionnement dans quelques semaines permettra de mesurer la progression." }));
  }

  // Tableau par domaine
  const table = el("table", {}, el("thead", {}, el("tr", {},
    el("th", { textContent: "Compétence" }), el("th", { textContent: "Positionnement initial" }),
    el("th", { textContent: "Situation actuelle" }), el("th", { textContent: "Évolution" }), el("th", { textContent: "Activités" }))));
  const tb = el("tbody");
  DOMAINES.forEach((d) => {
    const ls = r.lignes.filter((l) => l.domaine === d.id && (l.init || l.actuel || l.activite));
    if (!ls.length) return;
    tb.append(el("tr", { className: "domaine" }, el("td", { colSpan: 5, textContent: d.label })));
    ls.forEach((l) => tb.append(el("tr", {},
      el("td", { textContent: l.label }),
      el("td", {}, celluleNiveau(l.init)),
      el("td", {}, celluleNiveau(l.actuel), l.releve ? " *" : ""),
      el("td", {}, celluleEvolution(l, true)),
      el("td", { textContent: texteActivite(l.activite) }))));
  });
  table.append(tb);
  s.append(el("h3", { textContent: "Compétence par compétence" }), table);
  s.append(el("p", { className: "legende", textContent:
    "● Maîtrisée · ◐ Fragile · ○ Non maîtrisée. * : niveau relevé d’un cran parce qu’une activité liée à la compétence (atelier QCM ou jeu) a été réussie à 80 % ou plus. Les compétences non évaluées au positionnement n’apparaissent pas." }));

  // Acquises / à travailler
  const acquises = r.lignes.filter((l) => l.actuel === "vert");
  const aTravailler = r.lignes.filter((l) => l.actuel === "rouge");
  s.append(el("div", { className: "listes" },
    el("div", {}, el("h3", { textContent: "Compétences acquises (" + acquises.length + ")" }),
      acquises.length ? el("ul", {}, acquises.map((l) => el("li", { textContent: l.label + (l.init !== "vert" ? " — nouvelle" + (l.releve ? " *" : "") : "") }))) : el("p", { textContent: "Aucune pour l’instant." })),
    el("div", {}, el("h3", { textContent: "À travailler en priorité (" + aTravailler.length + ")" }),
      aTravailler.length ? el("ul", {}, aTravailler.map((l) => el("li", { textContent: l.label }))) : el("p", { textContent: "Aucune compétence non maîtrisée." }))));

  if (r.liste.length || r.modules || r.jeuxOuverts) s.append(tableActivites(r));
  s.append(observations());
  return s;
}

function tableActivites(r) {
  const bloc = el("div");
  bloc.append(el("h3", { textContent: "Activités réalisées" }));
  bloc.append(el("p", { className: "legende", textContent: r.modules + " module(s) coché(s) « réalisé » · " + r.jeuxOuverts + " jeu(x) ouvert(s) · " + r.liste.length + " atelier(s) ou partie(s) de jeu terminé(es)" }));
  if (r.liste.length) {
    const t = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Date" }), el("th", { textContent: "Activité" }), el("th", { textContent: "Du 1er coup" }))));
    const tb = el("tbody");
    r.liste.slice(0, 14).forEach((a) => tb.append(el("tr", {}, el("td", { textContent: jourCourt(a.date) }), el("td", { textContent: a.titre }), el("td", { textContent: a.score + " / " + a.total }))));
    t.append(tb);
    bloc.append(t);
    if (r.liste.length > 14) bloc.append(el("p", { className: "legende", textContent: "… et " + (r.liste.length - 14) + " autre(s) plus ancienne(s)." }));
  }
  return bloc;
}

function observations() {
  const o = el("div", { className: "observations" }, el("h3", { textContent: "Observations de l’enseignant" }));
  for (let i = 0; i < 4; i++) o.append(el("div", { className: "ligne" }));
  return o;
}

/* ---------- Impression ---------- */
function imprimer(section) {
  document.body.classList.add("mode-un");
  section.classList.add("imprime-seul");
  const nettoyer = () => {
    document.body.classList.remove("mode-un");
    section.classList.remove("imprime-seul");
    window.removeEventListener("afterprint", nettoyer);
  };
  window.addEventListener("afterprint", nettoyer);
  // PDF : MermozLab_NOM_Prenom_id=xxxxxxxx (id unique, repris de js/id-pdf.js)
  marquerPdf(document, nomFichierPdf(["MermozLab", String(section.dataset.nomFamille).toUpperCase(), section.dataset.prenom]), document.body);
  setTimeout(() => window.print(), 150);
}
function imprimerTous() {
  document.body.classList.remove("mode-un");
  marquerPdf(document, nomFichierPdf(["MermozLab", "Progression-pole-MLDS"]), document.body);
  setTimeout(() => window.print(), 150);
}

/* ---------- Données ---------- */
async function charger() {
  const zone = el("div", { role: "status", className: "message" });
  racine.replaceChildren(zone);
  message(zone, "Chargement…", "info");
  const { data, error } = await sb.rpc("mlds_suivi_pole");
  if (error) {
    if (/reserve|JWT|permission|auth/i.test(error.message || "")) return vueConnexion("Accès réservé aux comptes enseignants : connectez-vous.");
    return message(zone, "Impossible de charger les données : " + error.message);
  }
  try { const { data: s } = await sb.auth.getSession(); signaler(s.session); } catch (e) { /* sans effet sur la fiche */ }
  const outils = el("div", { className: "barre-outils no-print" },
    el("button", { className: "btn", type: "button", onclick: imprimerTous }, icone("fa-print"), " Imprimer toutes les fiches"),
    el("button", { className: "btn secondaire", type: "button", onclick: charger }, icone("fa-rotate"), " Actualiser"),
    el("button", { className: "btn secondaire", type: "button", onclick: async () => { await deconnecter(); vueConnexion(); } }, icone("fa-right-from-bracket"), " Se déconnecter"));
  if (!data || !data.length) {
    return racine.replaceChildren(outils, el("p", { className: "vide", textContent: "Aucun élève dans la classe POLE (table notation_eleves)." }));
  }
  racine.replaceChildren(outils, el("div", { className: "fiches" }, data.map(fiche)));
}

async function demarrer() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return vueConnexion();
  charger();
}
demarrer();