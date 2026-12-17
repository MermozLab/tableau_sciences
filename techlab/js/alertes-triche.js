// Suivi des alertes anti-triche (niveau 3/3) — table Supabase « anti_triche_alertes ».
// Accès réservé aux comptes enseignants (règles RLS : techlab_est_enseignant()).
import { sb } from "./supabase-client.js";
import { signaler, deconnecter } from "./enseignant.js";

const $ = (s) => document.querySelector(s);
const racine = $("#app");
const TITRE_PAGE = document.title;
const LIMITE = 500;
const PERIODE_MS = { jour: null, semaine: 7 * 864e5, tout: null };

let alertes = [];
let minuteur = null;
let derniereVue = new Set(); // ids déjà affichés, pour repérer les nouvelles alertes

const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  enfants.flat().forEach((c) => n.append(c));
  return n;
};
const icone = (c) => el("i", { className: "fas " + c, ariaHidden: "true" });

function message(zone, texte, type = "erreur") {
  zone.className = "message " + type;
  zone.textContent = texte;
}

/* ---------- Connexion ---------- */
function vueConnexion(texteErreur) {
  arreterActualisation();
  document.body.classList.remove("prof");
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

/* ---------- Données ---------- */
function debutPeriode(periode) {
  if (periode === "jour") { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); }
  const ms = PERIODE_MS[periode];
  return ms ? new Date(Date.now() - ms).toISOString() : null;
}

async function charger() {
  const periode = $("#f-periode")?.value || "jour";
  let req = sb.from("anti_triche_alertes").select("*").order("created_at", { ascending: false }).limit(LIMITE);
  const debut = debutPeriode(periode);
  if (debut) req = req.gte("created_at", debut);
  const { data, error } = await req;
  if (error) throw error;
  alertes = data;
}

/* ---------- Affichage ---------- */
const fmtDate = (iso) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" });
const fmtDuree = (s) => {
  if (s == null) return "—";
  if (s < 60) return s + " s";
  const m = Math.floor(s / 60);
  return m + " min " + String(s % 60).padStart(2, "0") + " s";
};
const nomEleve = (a) => {
  const n = [a.prenom, a.nom].filter(Boolean).join(" ");
  return n && a.classe ? n + " (" + a.classe + ")" : n;
};
const appareilCourt = (id) => (id ? id.replace(/^dev_/, "").slice(0, 10) : "—");

function filtrees() {
  const q = ($("#f-recherche")?.value || "").trim().toLowerCase();
  const seulementNonVues = $("#f-nonvues")?.checked;
  return alertes.filter((a) => {
    if (seulementNonVues && a.vue) return false;
    if (!q) return true;
    return [a.activite, a.page, a.nom, a.prenom, a.classe, a.device_id, a.motif].filter(Boolean).join(" ").toLowerCase().includes(q);
  });
}

function afficherStats() {
  const debutJour = new Date(); debutJour.setHours(0, 0, 0, 0);
  const aTraiter = alertes.filter((a) => !a.vue).length;
  const aujourdhui = alertes.filter((a) => new Date(a.created_at) >= debutJour).length;
  $("#stat-traiter").textContent = aTraiter;
  $("#stat-jour").textContent = aujourdhui;
  $("#stat-total").textContent = alertes.length;
  if (titreAvantImpression === null) document.title = (aTraiter ? "(" + aTraiter + ") " : "") + TITRE_PAGE;
}

function afficherTableau() {
  const liste = filtrees();
  const parAppareil = {};
  alertes.forEach((a) => { if (a.device_id) parAppareil[a.device_id] = (parAppareil[a.device_id] || 0) + 1; });

  const corps = $("#corps");
  if (!liste.length) {
    corps.replaceChildren(el("tr", {}, el("td", { colSpan: 8, className: "vide", textContent: "Aucune alerte pour ces filtres." })));
  } else {
    corps.replaceChildren(...liste.map((a) => {
      const nouvelle = derniereVue.size && !derniereVue.has(a.id);
      const eleve = nomEleve(a);
      const nb = a.device_id ? parAppareil[a.device_id] : 0;
      const statut = a.vue
        ? el("span", { className: "badge vue" }, icone("fa-check"), " Vue")
        : el("span", { className: "badge a-traiter" }, icone("fa-triangle-exclamation"), " À traiter");
      const action = el("button", {
        className: "btn secondaire petit", type: "button",
        title: a.vue ? "Remettre à traiter" : "Marquer comme vue",
        onclick: () => basculerVue(a)
      }, icone(a.vue ? "fa-rotate-left" : "fa-check"), a.vue ? " Rouvrir" : " Marquer vue");

      const tr = el("tr", { className: nouvelle ? "nouvelle" : "" },
        el("td", { textContent: fmtDate(a.created_at) }),
        el("td", { textContent: a.activite }),
        el("td", {}, el("code", { textContent: a.page })),
        el("td", { textContent: eleve || "Non identifié" }),
        el("td", {}, el("code", { textContent: appareilCourt(a.device_id) }), nb > 1 ? " (" + nb + " alertes)" : ""),
        el("td", { textContent: fmtDuree(a.duree_absence_s) + (a.motif ? " · " + a.motif : "") }),
        el("td", {}, statut),
        el("td", {}, action)
      );
      return tr;
    }));
  }
  derniereVue = new Set(alertes.map((a) => a.id));
}

async function basculerVue(a) {
  const { error } = await sb.from("anti_triche_alertes").update({ vue: !a.vue }).eq("id", a.id);
  if (error) return message($("#msg"), "Mise à jour impossible : " + error.message);
  a.vue = !a.vue;
  afficherStats();
  afficherTableau();
}

async function toutMarquerVu() {
  const ids = filtrees().filter((a) => !a.vue).map((a) => a.id);
  if (!ids.length) return message($("#msg"), "Aucune alerte à marquer.", "ok");
  const { error } = await sb.from("anti_triche_alertes").update({ vue: true }).in("id", ids);
  if (error) return message($("#msg"), "Mise à jour impossible : " + error.message);
  alertes.forEach((a) => { if (ids.includes(a.id)) a.vue = true; });
  message($("#msg"), ids.length + " alerte(s) marquée(s) comme vues.", "ok");
  afficherStats();
  afficherTableau();
}

async function actualiser() {
  try {
    await charger();
    afficherStats();
    afficherTableau();
    $("#maj").textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-FR");
    if ($("#msg").textContent.startsWith("Chargement")) message($("#msg"), "", "ok");
  } catch (e) {
    message($("#msg"), "Lecture impossible : " + (e.message || e));
  }
}

/* ---------- Impression ---------- */
// Rappelle sur la feuille la période, les filtres et la date d'édition.
// « beforeprint » couvre aussi l'impression par Ctrl+P.
function preparerImpression() {
  const zone = $("#infos-impression");
  if (!zone) return;
  const periode = $("#f-periode").selectedOptions[0].textContent;
  const recherche = $("#f-recherche").value.trim();
  zone.textContent = [
    "Période : " + periode,
    $("#f-nonvues").checked ? "Alertes à traiter seulement" : "Toutes les alertes",
    recherche ? "Recherche : « " + recherche + " »" : "",
    "Nombre de lignes : " + filtrees().length,
    "Édité le " + fmtDate(new Date())
  ].filter(Boolean).join(" — ");
}

// Nom de fichier proposé par le navigateur pour « Enregistrer au format PDF » :
// il reprend le titre de la page. On le fixe à anti-triche_aaaammdd (date d'impression)
// pendant l'impression, puis on rétablit le titre normal (avec le nombre d'alertes à traiter).
let titreAvantImpression = null;
function nomFichierPdf() {
  const d = new Date();
  const deuxChiffres = (n) => String(n).padStart(2, "0");
  return "anti-triche_" + d.getFullYear() + deuxChiffres(d.getMonth() + 1) + deuxChiffres(d.getDate());
}
function avantImpression() {
  // Impression réservée aux comptes enseignants (vue principale uniquement)
  if (!document.body.classList.contains("prof")) return;
  preparerImpression();
  if (titreAvantImpression === null) titreAvantImpression = document.title;
  document.title = nomFichierPdf();
}
function apresImpression() {
  if (titreAvantImpression === null) return;
  document.title = titreAvantImpression;
  titreAvantImpression = null;
}
window.addEventListener("beforeprint", avantImpression);
window.addEventListener("afterprint", apresImpression);

/* ---------- Actualisation automatique ---------- */
function arreterActualisation() { clearInterval(minuteur); minuteur = null; }
function planifierActualisation() {
  arreterActualisation();
  if (!$("#f-auto")?.checked) return;
  minuteur = setInterval(() => { if (document.visibilityState === "visible") actualiser(); }, 20000);
}

/* ---------- Vue principale ---------- */
function stat(id, libelle, ic) {
  return el("div", { className: "panneau stat" },
    el("div", { className: "num", id, textContent: "0" }),
    el("div", { className: "lbl" }, icone(ic), " " + libelle));
}

function champ(libelle, controle, idControle) {
  return el("div", {}, el("label", { htmlFor: idControle, textContent: libelle }), controle);
}

function vuePrincipale() {
  const periode = el("select", { id: "f-periode" },
    el("option", { value: "jour", textContent: "Aujourd’hui" }),
    el("option", { value: "semaine", textContent: "7 derniers jours" }),
    el("option", { value: "tout", textContent: "Tout (500 dernières)" }));
  const recherche = el("input", { id: "f-recherche", type: "search", placeholder: "Activité, page, nom, classe, appareil…" });
  const nonvues = el("input", { id: "f-nonvues", type: "checkbox", checked: true });
  const auto = el("input", { id: "f-auto", type: "checkbox", checked: true });
  const msg = el("div", { id: "msg", role: "status", className: "message" });

  periode.addEventListener("change", actualiser);
  recherche.addEventListener("input", afficherTableau);
  nonvues.addEventListener("change", afficherTableau);
  auto.addEventListener("change", planifierActualisation);

  const tableau = el("div", { className: "table-defil" },
    el("table", {},
      el("thead", {}, el("tr", {},
        ...["Date et heure", "Activité", "Page", "Élève", "Appareil", "Absence", "Statut", "Action"]
          .map((t) => el("th", { scope: "col", textContent: t })))),
      el("tbody", { id: "corps" })));

  const imprimer = el("button", {
    className: "btn-imprimer", type: "button",
    onclick: () => window.print()
  }, icone("fa-print"), " Imprimer le tableau");

  racine.replaceChildren(
    el("p", { id: "infos-impression", className: "infos-impression" }),
    el("div", { className: "stats" },
      stat("stat-traiter", "À traiter", "fa-triangle-exclamation"),
      stat("stat-jour", "Aujourd’hui", "fa-calendar-day"),
      stat("stat-total", "Alertes chargées", "fa-list")),
    el("div", { className: "panneau" },
      el("div", { className: "reglages" },
        champ("Période", periode, "f-periode"),
        champ("Recherche", recherche, "f-recherche")),
      el("div", { className: "barre cases" },
        el("label", { className: "case" }, nonvues, " Afficher seulement les alertes à traiter"),
        el("label", { className: "case" }, auto, " Actualisation automatique (5 s)")),
      el("div", { className: "actions" },
        el("button", { className: "btn", type: "button", onclick: actualiser }, icone("fa-rotate"), " Actualiser"),
        el("button", { className: "btn secondaire", type: "button", onclick: toutMarquerVu }, icone("fa-check-double"), " Tout marquer comme vu"),
        el("button", { className: "btn secondaire", type: "button", onclick: async () => { await deconnecter(); vueConnexion(); } }, icone("fa-right-from-bracket"), " Se déconnecter"),
        el("span", { id: "maj", className: "sous-titre maj" })),
      msg),
    tableau,
    imprimer);

  actualiser();
  planifierActualisation();
}

/* ---------- Démarrage ---------- */
async function demarrer() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return vueConnexion();
  // Le compte doit figurer dans techlab_enseignants (même règle que les autres rubriques).
  const { data: ligne, error } = await sb.from("techlab_enseignants").select("user_id").maybeSingle();
  if (error || !ligne) {
    await deconnecter();
    return vueConnexion("Ce compte n’est pas un compte enseignant TechLab.");
  }
  signaler(session);
  document.body.classList.add("prof");
  vuePrincipale();
}

demarrer();