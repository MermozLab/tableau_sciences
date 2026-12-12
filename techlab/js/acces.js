// Accès à l'accueil TechLab : connexion de l'enseignant (e-mail + mot de passe, Supabase Auth).
// Le compte doit figurer dans la table techlab_enseignants (même règle que les rubriques).
// La session (« techlab-auth », sessionStorage) est partagée avec les rubriques de TechLab et avec
// l'accueil Mermoz Lab (même onglet) : une fois connecté, le menu latéral reste déverrouillé
// et les alertes anti-triche sont suspendues pour l'enseignant.
import { sb } from "./supabase-client.js";
import { signaler, effacer, deconnecter, compteEnseignant } from "./enseignant.js";

// Cartes [data-admin] de l'accueil : visibles uniquement par l'administrateur du site.
const ADMIN_EMAIL = "patrick.pruvost@ac-normandie.fr";
const cartesAdmin = (session) => {
  const admin = (session?.user?.email || "").trim().toLowerCase() === ADMIN_EMAIL;
  document.querySelectorAll("[data-admin]").forEach((c) => { c.hidden = !admin; });
};

const $ = (s) => document.querySelector(s);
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

function vueConnexion(texteErreur) {
  effacer();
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
  if (!(await compteEnseignant())) {
    await deconnecter();
    return vueConnexion("Ce compte n’est pas un compte enseignant TechLab.");
  }
  signaler(session);   // déverrouille le menu de l'accueil + exempte l'enseignant de l'anti-triche
  cartesAdmin(session);
  zone.replaceChildren();
  accueil.hidden = false;
}

$("#btn-deconnexion").addEventListener("click", async () => {
  await deconnecter();   // retire le drapeau d'abord (le menu se reverrouille même si le réseau échoue)
  vueConnexion();
});

demarrer().catch(() => vueConnexion("Connexion impossible pour le moment (réseau ou base injoignable)."));