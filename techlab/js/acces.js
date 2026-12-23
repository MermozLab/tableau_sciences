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
  // Mot de passe provisoire : il doit être remplacé avant tout accès
  const { data: compte } = await sb.auth.getUser();
  if (String(compte?.user?.user_metadata?.mdp_provisoire) === "true") return vueNouveauMdp();
  signaler(session);   // déverrouille le menu de l'accueil + exempte l'enseignant de l'anti-triche
  cartesAdmin(session);
  zone.replaceChildren();
  accueil.hidden = false;
  interrupteurMemory().catch(() => {});
}

function vueNouveauMdp() {
  accueil.hidden = true;
  const msg = el("div", { role: "status", className: "message" });
  const champ = (id) => el("input", { id, type: "password", required: true, minLength: 12, autocomplete: "new-password" });
  const mdp1 = champ("mdp-nouveau"), mdp2 = champ("mdp-confirme");
  const bouton = el("button", { className: "btn", type: "submit" }, "Changer mon mot de passe");
  const form = el("form", { className: "panneau connexion" },
    el("h2", { textContent: "Choisissez votre mot de passe" }),
    el("p", { className: "sous-titre", textContent: "Votre mot de passe est provisoire. Choisissez-en un nouveau (12 caractères au minimum)." }),
    el("label", { htmlFor: "mdp-nouveau", textContent: "Nouveau mot de passe" }), mdp1,
    el("label", { htmlFor: "mdp-confirme", textContent: "Confirmez le mot de passe" }), mdp2,
    el("p", {}, bouton), msg
  );
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (mdp1.value !== mdp2.value) return message(msg, "Les deux mots de passe sont différents.");
    bouton.disabled = true;
    try {
      const { error } = await sb.auth.updateUser({ password: mdp1.value, data: { mdp_provisoire: false } });
      if (error) return message(msg, "Mot de passe refusé : choisissez-en un autre, plus long et différent du provisoire.");
      await demarrer();
    } catch (err) {
      message(msg, "Changement impossible pour le moment. Réessayez.");
    } finally {
      bouton.disabled = false;
    }
  });
  zone.replaceChildren(form);
  mdp1.focus();
}

// Suspension ou réactivation du jeu Memory (table modules_etat)
async function interrupteurMemory() {
  const { data, error } = await sb.from("modules_etat").select("actif").eq("module", "memory").maybeSingle();
  if (error || !data || $("#btn-memory")) return;
  let actif = data.actif;
  const bouton = el("button", { id: "btn-memory", className: "btn secondaire", type: "button" });
  const afficher = () => { bouton.textContent = actif ? "Jeu Memory : actif (cliquer pour suspendre)" : "Jeu Memory : suspendu (cliquer pour réactiver)"; };
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    const r = await sb.from("modules_etat").update({ actif: !actif, maj: new Date().toISOString() }).eq("module", "memory").select("actif").maybeSingle();
    bouton.disabled = false;
    if (r.error || !r.data) { bouton.textContent = "Modification impossible, réessayez."; return; }
    actif = r.data.actif;
    afficher();
  });
  afficher();
  $("#btn-deconnexion").parentElement.before(el("p", {}, bouton));
}

$("#btn-deconnexion").addEventListener("click", async () => {
  await deconnecter();   // retire le drapeau d'abord (le menu se reverrouille même si le réseau échoue)
  vueConnexion();
});

demarrer().catch(() => vueConnexion("Connexion impossible pour le moment (réseau ou base injoignable)."));