// Accès à l'accueil TechLab : connexion de l'enseignant (e-mail + mot de passe, Supabase Auth).
// Le compte doit figurer dans la table techlab_enseignants (même règle que les rubriques).
// La session (« techlab-auth ») est partagée avec les rubriques de TechLab.
// Sans connexion valide, la grille des rubriques reste masquée.
import { sb } from "./supabase-client.js";

const $ = (s) => document.querySelector(s);
const CLE_PROF = "mermoz_enseignant";   // lu par js/verrou-menu.js et js/anti-triche.js
const zone = $("#acces");
const accueil = $("#tp-home");

const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  enfants.flat().forEach((c) => n.append(c));
  return n;
};
const icone = (c) => el("i", { className: "fas " + c, ariaHidden: "true" });

function message(zoneMsg, texte, type = "erreur") {
  zoneMsg.className = "message " + type;
  zoneMsg.textContent = texte;
}

// Mode enseignant de Mermoz Lab : persistant (localStorage), valable dans tous les onglets,
// retiré à la déconnexion de TechLab. L'enseignant n'est jamais soumis aux alertes anti-triche.
function modeEnseignant(session) {
  try {
    if (session) {
      const v = JSON.stringify({ email: session.user?.email || "" });
      sessionStorage.setItem(CLE_PROF, v);   // lu par techlab/js/garde.js (propre à l'onglet, comme la session)
      localStorage.setItem(CLE_PROF, v);
    } else { localStorage.removeItem(CLE_PROF); sessionStorage.removeItem(CLE_PROF); }
  } catch (e) { /* stockage indisponible : le menu reste verrouillé */ }
  try {
    if (window.parent !== window) window.parent.dispatchEvent(new Event("mermoz:enseignant"));
  } catch (e) { /* page ouverte hors de l'accueil */ }
}

function vueConnexion(texteErreur) {
  modeEnseignant(null);
  accueil.hidden = true;
  const msg = el("div", { role: "status", className: "message" });
  if (texteErreur) message(msg, texteErreur);
  const bouton = el("button", { className: "btn", type: "submit" }, icone("fa-right-to-bracket"), " Se connecter");
  const form = el("form", { className: "panneau connexion" },
    el("h2", { textContent: "Connexion enseignant" }),
    el("p", { className: "sous-titre", textContent: "TechLab est réservé aux enseignants. Identifiez-vous avec votre adresse e-mail et votre mot de passe." }),
    el("label", { htmlFor: "email", textContent: "Adresse e-mail" }),
    el("input", { id: "email", type: "email", required: true, autocomplete: "username" }),
    el("label", { htmlFor: "mdp", textContent: "Mot de passe" }),
    el("input", { id: "mdp", type: "password", required: true, autocomplete: "current-password" }),
    el("p", {}, bouton),
    msg
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    bouton.disabled = true;
    try {
      const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#mdp").value });
      if (error) return message(msg, "Connexion refusée : vérifiez l’adresse e-mail et le mot de passe.");
      await demarrer();
    } catch (err) {
      message(msg, "Connexion impossible pour le moment (réseau ou base injoignable).");
    } finally {
      bouton.disabled = false;
    }
  });
  zone.replaceChildren(form);
  $("#email").focus();
}

async function demarrer() {
  let session = null;
  try {
    ({ data: { session } } = await sb.auth.getSession());
  } catch (e) {
    return vueConnexion("Connexion impossible pour le moment (réseau ou base injoignable).");
  }
  if (!session) return vueConnexion();

  // Le compte doit être un compte enseignant TechLab
  const { data: ligne, error } = await sb.from("techlab_enseignants").select("user_id").maybeSingle();
  if (error || !ligne) {
    await sb.auth.signOut();
    return vueConnexion("Ce compte n’est pas un compte enseignant TechLab.");
  }
  modeEnseignant(session);
  zone.replaceChildren();
  accueil.hidden = false;
}

$("#btn-deconnexion").addEventListener("click", async () => {
  modeEnseignant(null);   // d'abord : le menu se reverrouille même si la déconnexion réseau échoue
  await sb.auth.signOut();
  vueConnexion();
});

demarrer().catch(() => vueConnexion("Connexion impossible pour le moment (réseau ou base injoignable)."));