// Suivi des élèves du pôle dans le parcours MLDS — fonction Supabase « mlds_suivi_pole »
// (réservée aux comptes de la table techlab_enseignants, voir supabase/mlds_pole.sql).
import { sb } from "./supabase-client.js";

const $ = (s) => document.querySelector(s);
const racine = $("#app");

const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  enfants.flat().forEach((c) => n.append(c));
  return n;
};
const icone = (c) => el("i", { className: "fas " + c, ariaHidden: "true" });
const dateFr = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " " +
    d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
};
const jourFr = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "—" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};

function message(zone, texte, type = "erreur") {
  zone.className = "message " + type;
  zone.textContent = texte;
}

/* ---------- Connexion ---------- */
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

/* ---------- Calculs ---------- */
function photos(eleve) {
  return (eleve.historique || [])
    .filter((h) => h.type === "positionnement" && h.details && h.details.niveaux)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}
function compter(niveaux) {
  const c = { vert: 0, orange: 0, rouge: 0 };
  Object.values(niveaux || {}).forEach((n) => { if (c[n] !== undefined) c[n]++; });
  return c;
}
function barre(c) {
  const tot = c.vert + c.orange + c.rouge || 1;
  return el("div", { className: "pole-barre", title: c.vert + " maîtrisée(s), " + c.orange + " fragile(s), " + c.rouge + " non maîtrisée(s)" },
    ["vert", "orange", "rouge"].map((k) => el("span", { className: "pole-" + k, style: "width:" + (100 * c[k] / tot) + "%" })));
}

/* ---------- Carte élève ---------- */
function carte(eleve) {
  const hist = eleve.historique || [];
  const ateliers = hist.filter((h) => h.type === "atelier");
  const modules = hist.filter((h) => h.type === "module");
  const ph = photos(eleve);

  const c = el("article", { className: "pole-carte" });
  c.append(el("h2", { textContent: eleve.prenom + " " + eleve.nom }));

  if (!eleve.connecte) {
    c.append(el("p", { className: "pole-meta" }, el("span", { className: "pole-badge pole-non", textContent: "Jamais connecté(e)" })),
      el("p", { textContent: "Aucune activité enregistrée. L’élève doit se connecter avec son prénom et son nom (lien ?pole=1)." }));
    return c;
  }

  c.append(el("p", { className: "pole-meta", textContent: "Dernière activité : " + dateFr(eleve.vu_le) + " · " + hist.length + " trace(s)" }));

  // Positionnement et progression
  c.append(el("h3", { textContent: "Positionnement" }));
  if (!ph.length) {
    c.append(el("p", { textContent: "Pas encore de positionnement noté." }));
  } else {
    const prem = ph[0], dern = ph[ph.length - 1];
    const cd = compter(dern.details.niveaux);
    c.append(barre(cd));
    const total = cd.vert + cd.orange + cd.rouge;
    c.append(el("p", { textContent: cd.vert + " maîtrisée(s) · " + cd.orange + " fragile(s) · " + cd.rouge + " non maîtrisée(s) sur " + total + " compétence(s) évaluée(s) (" + jourFr(dern.date) + ")" }));
    if (ph.length > 1) {
      const delta = (dern.score || 0) - (prem.score || 0);
      c.append(el("p", { className: "pole-prog", textContent: "Progression depuis le " + jourFr(prem.date) + " : " + (delta > 0 ? "+" : "") + delta + " compétence(s) maîtrisée(s) (" + prem.score + " → " + dern.score + ")" }));
    }
    const t = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Date" }), el("th", { textContent: "Maîtrisées" }), el("th", { textContent: "Points" }))));
    const tb = el("tbody");
    ph.forEach((h) => {
      const d = h.details || {};
      tb.append(el("tr", {}, el("td", { textContent: jourFr(h.date) }),
        el("td", { textContent: (h.score ?? "—") + " / " + (h.total ?? "—") }),
        el("td", { textContent: d.max ? d.points + " / " + d.max : "—" })));
    });
    t.append(tb); c.append(t);
  }

  // Ateliers
  c.append(el("h3", { textContent: "Ateliers QCM (" + ateliers.length + ")" }));
  if (!ateliers.length) c.append(el("p", { textContent: "Aucun atelier terminé." }));
  else {
    const t = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Date" }), el("th", { textContent: "Atelier" }), el("th", { textContent: "Du 1er coup" }))));
    const tb = el("tbody");
    ateliers.slice().reverse().slice(0, 15).forEach((h) => {
      tb.append(el("tr", {}, el("td", { textContent: jourFr(h.date) }), el("td", { textContent: h.titre || h.ref }),
        el("td", { textContent: h.score + " / " + h.total })));
    });
    t.append(tb); c.append(t);
  }

  // Modules et jeux
  const faits = modules.filter((h) => !String(h.ref).startsWith("jeu-")).length;
  const jeux = modules.length - faits;
  c.append(el("p", { textContent: "Modules réalisés : " + faits + " · jeux ouverts : " + jeux }));
  return c;
}

/* ---------- Données ---------- */
async function charger() {
  const zone = el("div", { role: "status", className: "message" });
  racine.replaceChildren(zone);
  message(zone, "Chargement…", "info");
  const { data, error } = await sb.rpc("mlds_suivi_pole");
  if (error) {
    if (/reserve|JWT|permission|auth/i.test(error.message || "")) return vueConnexion("Accès réservé aux comptes enseignants : connectez-vous.");
    return message(zone, "Impossible de charger le suivi : " + error.message);
  }
  const barreOutils = el("p", {},
    el("a", { className: "btn", href: "progression-pole-mlds.html" }, icone("fa-print"), " Fiches de progression imprimables"), " ",
    el("button", { className: "btn secondaire", type: "button", onclick: charger }, icone("fa-rotate"), " Actualiser"), " ",
    el("button", { className: "btn secondaire", type: "button", onclick: async () => { await sb.auth.signOut(); vueConnexion(); } }, icone("fa-right-from-bracket"), " Se déconnecter"));
  if (!data || !data.length) {
    return racine.replaceChildren(barreOutils, el("p", { className: "vide", textContent: "Aucun élève dans la classe POLE (table notation_eleves)." }));
  }
  racine.replaceChildren(barreOutils, el("div", { className: "pole-grille" }, data.map(carte)));
}

async function demarrer() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return vueConnexion();
  charger();
}
demarrer();
