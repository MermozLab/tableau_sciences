/* =====================================================================
   identification-eleve.js — accueil Mermoz Lab (index.html)
   ---------------------------------------------------------------------
   Saisie du nom et du prénom de l'élève. La saisie est corrigée d'après
   la liste des élèves de Supabase (fonction eleve_identifier) ; un élève
   absent de la liste est rattaché à la classe « Autre_classe ».
   L'identité validée est mémorisée (localStorage « mermoz_eleve ») et
   reprise par js/anti-triche.js pour le suivi des alertes.
   Le menu latéral gauche reste verrouillé tant qu'aucune identité n'est
   validée (sauf mode enseignant : ?prof=1, retiré par ?prof=0).
   Enseignant : à la première connexion sur un poste, e-mail et mot de passe
   du compte TechLab (jamais enregistrés ici). Le poste reste ensuite en mode
   enseignant jusqu'au bouton « Se déconnecter ».
   Un compte marqué « doit_changer_mdp » dans Supabase doit choisir un nouveau
   mot de passe avant d'entrer.
   ===================================================================== */
(function () {
  "use strict";

  const SUPABASE_URL = "https://obsqakmhtvfuwnoxoksr.supabase.co";
  const SUPABASE_CLE = "sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu";
  const CLE = "mermoz_eleve";
  const CLASSE_DEFAUT = "Autre_classe";
  const CLE_ENSEIGNANT = "mermoz_enseignant";
  const ENSEIGNANTS = [{ nom: "COFFYN", prenom: "Erwann", email: "erwann.coffyn@ac-normandie.fr" }];

  const form = document.getElementById("identite-eleve");
  if (!form) return;

  const champNom = document.getElementById("ie-nom");
  const champPrenom = document.getElementById("ie-prenom");
  const bouton = document.getElementById("ie-valider");
  const etat = document.getElementById("ie-etat");
  const changer = document.getElementById("ie-changer");

  const menu = document.querySelector(".menu");
  const avis = document.getElementById("ie-verrou");

  const formProf = document.getElementById("connexion-enseignant");
  const champEmail = document.getElementById("ce-email");
  const champMdp = document.getElementById("ce-mdp");
  const boutonProf = document.getElementById("ce-valider");
  const etatProf = document.getElementById("ce-etat");

  const zoneNouveau = document.getElementById("ce-nouveau");
  const champMdp1 = document.getElementById("ce-mdp1");
  const champMdp2 = document.getElementById("ce-mdp2");

  let candidat = null;      // enseignant en cours de connexion
  let attente = null;       // session ouverte avec un mot de passe provisoire
  let enCours = false;
  let enseignant = false;

  // Verrouille ou libère le menu latéral (l'enseignant n'est jamais bloqué)
  function accesMenu(autorise) {
    const libre = autorise || enseignant;
    if (menu) {
      menu.inert = !libre;
      menu.classList.toggle("menu--verrouille", !libre);
      if (!libre) {
        menu.querySelectorAll(".submenu.show, .menu-item.active").forEach(function (el) {
          el.classList.remove("show", "active");
        });
      }
    }
    if (avis) avis.hidden = libre;
  }

  function lire() {
    try { return JSON.parse(localStorage.getItem(CLE) || "null"); } catch (e) { return null; }
  }
  function ecrire(o) {
    try { o ? localStorage.setItem(CLE, JSON.stringify(o)) : localStorage.removeItem(CLE); } catch (e) { /* ignore */ }
  }

  function message(texte, type) {
    etat.textContent = texte;
    etat.className = "ie-etat" + (type ? " " + type : "");
  }

  function verrouiller(oui) {
    champNom.readOnly = oui;
    champPrenom.readOnly = oui;
    bouton.hidden = oui;
    changer.hidden = !oui;
  }

  // Mise en forme locale (si Supabase est injoignable) : NOM en majuscules, Prénom capitalisé
  function mettreEnForme(nom, prenom) {
    const cap = (s) => s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    return { nom: nom.toUpperCase(), prenom: cap(prenom) };
  }

  function afficherIdentite(e) {
    champNom.value = e.nom;
    champPrenom.value = e.prenom;
    verrouiller(true);
    accesMenu(true);
    if (e.classe === CLASSE_DEFAUT) {
      message("Bonjour " + e.prenom + " ! Tu n'es pas dans la liste des classes : tu es rattaché à « " + CLASSE_DEFAUT + " ».", "info");
    } else {
      message("Bonjour " + e.prenom + " ! Classe : " + e.classe + ".", "ok");
    }
  }

  async function valider() {
    if (enCours) return;
    const nom = champNom.value.replace(/\s+/g, " ").trim();
    const prenom = champPrenom.value.replace(/\s+/g, " ").trim();
    if (!nom || !prenom) return message("Saisis ton nom et ton prénom.", "erreur");

    const cle = (s) => s.toLocaleLowerCase("fr");
    const prof = ENSEIGNANTS.find((p) => cle(p.nom) === cle(nom) && cle(p.prenom) === cle(prenom));
    if (prof) return demanderMotDePasse(prof);

    enCours = true;
    bouton.disabled = true;
    message("Vérification…", "");

    try {
      const rep = await fetch(SUPABASE_URL + "/rest/v1/rpc/eleve_identifier", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_CLE, Authorization: "Bearer " + SUPABASE_CLE },
        body: JSON.stringify({ p_nom: nom, p_prenom: prenom })
      });
      if (!rep.ok) throw new Error("HTTP " + rep.status);
      const r = await rep.json();
      if (!r.ok) {
        message("Utilise seulement des lettres, espaces, tirets ou apostrophes (2 à 40 caractères).", "erreur");
        return;
      }
      if (r.enseignant) {
        message("", "");
        demanderMotDePasse({ nom: r.nom || nom, prenom: r.prenom || prenom });
        return;
      }
      const eleve = { nom: r.nom, prenom: r.prenom, classe: r.classe, verifie: true };
      ecrire(eleve);
      afficherIdentite(eleve);
      if (r.corrige && r.trouve) {
        message("Bonjour " + r.prenom + " ! Orthographe corrigée. Classe : " + r.classe + ".", "ok");
      }
    } catch (e) {
      // Hors ligne ou base injoignable : identité enregistrée telle quelle, non vérifiée
      const f = mettreEnForme(nom, prenom);
      const eleve = { nom: f.nom, prenom: f.prenom, classe: CLASSE_DEFAUT, verifie: false };
      ecrire(eleve);
      afficherIdentite(eleve);
      message("Bonjour " + eleve.prenom + " ! (identité non vérifiée : connexion à la base impossible)", "info");
    } finally {
      enCours = false;
      bouton.disabled = false;
    }
  }

  /* ---------- Connexion enseignant ---------- */
  function messageProf(texte, type) {
    etatProf.textContent = texte;
    etatProf.className = "ie-etat" + (type ? " " + type : "");
  }

  function demanderMotDePasse(prof) {
    candidat = { nom: prof.nom, prenom: prof.prenom };
    reinitialiserProf();
    champEmail.value = prof.email || "";
    champEmail.readOnly = !!prof.email;
    message("", "");
    messageProf("", "");
    form.hidden = true;
    formProf.hidden = false;
    (prof.email ? champMdp : champEmail).focus();
  }

  function reinitialiserProf() {
    attente = null;
    formProf.reset();
    zoneNouveau.hidden = true;
    champMdp.closest(".identite-eleve__champ").hidden = false;
    boutonProf.textContent = "Se connecter";
  }

  function ouvrirModeEnseignant() {
    localStorage.setItem(CLE_ENSEIGNANT, JSON.stringify(candidat));
    localStorage.setItem("at_prof", "1");   // désactive les alertes anti-triche
    ecrire(null);
    location.reload();
  }

  async function changerMotDePasse() {
    const nouveau = champMdp1.value;
    if (nouveau.length < 12) return messageProf("Choisissez au moins 12 caractères.", "erreur");
    if (nouveau !== champMdp2.value) return messageProf("Les deux saisies sont différentes.", "erreur");
    if (nouveau === attente.ancien) return messageProf("Le nouveau mot de passe doit différer du provisoire.", "erreur");

    boutonProf.disabled = true;
    messageProf("Enregistrement…", "");
    try {
      const rep = await fetch(SUPABASE_URL + "/auth/v1/user", {
        method: "PUT",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_CLE, Authorization: "Bearer " + attente.jeton },
        body: JSON.stringify({ password: nouveau, data: { doit_changer_mdp: false } })
      });
      if (!rep.ok) throw new Error("HTTP " + rep.status);
      ouvrirModeEnseignant();
    } catch (e) {
      messageProf("Mot de passe non modifié (" + e.message + "). Essayez-en un autre ou recommencez.", "erreur");
    } finally {
      boutonProf.disabled = false;
    }
  }

  async function appel(chemin, corps, jeton) {
    const rep = await fetch(SUPABASE_URL + chemin, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_CLE, Authorization: "Bearer " + (jeton || SUPABASE_CLE) },
      body: JSON.stringify(corps)
    });
    if (!rep.ok) throw Object.assign(new Error("HTTP " + rep.status), { status: rep.status });
    return rep.json();
  }

  async function connecterEnseignant() {
    if (attente) return changerMotDePasse();
    const email = champEmail.value.trim();
    const mdp = champMdp.value;
    if (!email || !mdp) return messageProf("Saisissez l'adresse e-mail et le mot de passe.", "erreur");

    boutonProf.disabled = true;
    messageProf("Vérification…", "");
    try {
      const session = await appel("/auth/v1/token?grant_type=password", { email: email, password: mdp });
      // Même contrôle que TechLab : le compte doit être un compte enseignant
      const ok = await appel("/rest/v1/rpc/techlab_est_enseignant", {}, session.access_token);
      if (ok !== true) return messageProf("Ce compte n'est pas un compte enseignant.", "erreur");
      if (session.user && session.user.user_metadata && session.user.user_metadata.doit_changer_mdp) {
        attente = { jeton: session.access_token, ancien: mdp };
        champMdp.closest(".identite-eleve__champ").hidden = true;
        zoneNouveau.hidden = false;
        boutonProf.textContent = "Enregistrer";
        messageProf("Mot de passe provisoire : choisissez-en un nouveau (12 caractères minimum).", "info");
        champMdp1.focus();
        return;
      }
      ouvrirModeEnseignant();
    } catch (e) {
      messageProf(e.status === 400
        ? "Connexion refusée : vérifiez l'adresse e-mail et le mot de passe."
        : "Connexion impossible pour le moment (" + e.message + ").", "erreur");
    } finally {
      champMdp.value = "";
      boutonProf.disabled = false;
    }
  }

  formProf.addEventListener("submit", function (e) { e.preventDefault(); connecterEnseignant(); });

  document.getElementById("ce-annuler").addEventListener("click", function () {
    reinitialiserProf();
    formProf.hidden = true;
    form.hidden = false;
    champNom.value = "";
    champPrenom.value = "";
    champNom.focus();
  });

  function deconnecterEnseignant() {
    try {
      localStorage.removeItem(CLE_ENSEIGNANT);
      localStorage.removeItem("at_prof");
    } catch (e) { /* ignore */ }
    location.replace(location.pathname);   // retire aussi ?prof=1
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); valider(); });

  // Validation automatique quand les deux champs sont remplis et que l'élève quitte le champ prénom
  champPrenom.addEventListener("change", function () {
    if (!champPrenom.readOnly && champNom.value.trim() && champPrenom.value.trim()) valider();
  });

  changer.addEventListener("click", function () {
    ecrire(null);
    champNom.value = "";
    champPrenom.value = "";
    verrouiller(false);
    accesMenu(false);
    message("", "");
    champNom.focus();
  });

  // Enseignant connecté à TechLab (vérifié par js/anti-triche.js) : navigation libre, pas d'identification
  function modeEnseignant(info) {
    enseignant = true;
    accesMenu(true);
    if (document.getElementById("ie-enseignant")) return;
    form.hidden = true;
    const p = document.createElement("p");
    p.id = "ie-enseignant";
    p.className = "identite-eleve identite-eleve--enseignant";
    p.setAttribute("role", "status");
    const nom = [info.prenom, info.nom].filter(Boolean).join(" ");
    p.textContent = "Mode enseignant" + (nom ? " : " + nom : "") + ". Navigation libre, sans alerte.";
    const quitter = document.createElement("button");
    quitter.type = "button";
    quitter.id = "ie-deconnexion";
    quitter.className = "identite-eleve__bouton identite-eleve__bouton--discret";
    quitter.textContent = "Se déconnecter";
    quitter.addEventListener("click", deconnecterEnseignant);
    p.append(document.createElement("br"), quitter);
    form.insertAdjacentElement("afterend", p);
  }

  window.addEventListener("antitriche:enseignant", function (e) { modeEnseignant(e.detail || {}); });
  if (window.__enseignantMermoz) modeEnseignant(window.__enseignantMermoz);

  // Mode enseignant mémorisé par js/anti-triche.js, ou demandé dans l'adresse
  function profDeclare() {
    const p = new URLSearchParams(location.search).get("prof");
    if (p === "1") return true;
    if (p === "0") return false;
    try { return localStorage.getItem("at_prof") === "1"; } catch (e) { return false; }
  }
  if (profDeclare()) {
    let info = {};
    try { info = JSON.parse(localStorage.getItem(CLE_ENSEIGNANT) || "{}"); } catch (e) { /* ignore */ }
    modeEnseignant(info);
  }

  const deja = enseignant ? null : lire();
  if (deja && deja.nom && deja.prenom) afficherIdentite(deja);

  // Identité effacée ou saisie dans un autre onglet : le menu suit
  window.addEventListener("storage", function (e) {
    if (e.key === "at_prof") return location.reload();
    if (enseignant || (e.key !== CLE && e.key !== null)) return;
    const o = lire();
    if (o && o.nom && o.prenom) return afficherIdentite(o);
    champNom.value = "";
    champPrenom.value = "";
    verrouiller(false);
    accesMenu(false);
    message("", "");
    if (typeof modeFull === "function") modeFull();   // ferme l'application ouverte
  });
})();