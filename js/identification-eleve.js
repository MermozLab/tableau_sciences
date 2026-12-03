/* =====================================================================
   identification-eleve.js — accueil Mermoz Lab (index.html)
   ---------------------------------------------------------------------
   Saisie du nom et du prénom de l'élève. La saisie est corrigée d'après
   la liste des élèves de Supabase (fonction eleve_identifier) ; un élève
   absent de la liste est rattaché à la classe « Autre_classe ».
   L'identité validée est mémorisée (localStorage « mermoz_eleve ») et
   reprise par js/anti-triche.js pour le suivi des alertes et par
   js/verrou-menu.js (déverrouillage du menu latéral).
   ===================================================================== */
(function () {
  "use strict";

  const SUPABASE_URL = "https://obsqakmhtvfuwnoxoksr.supabase.co";
  const SUPABASE_CLE = "sb_publishable_6FzuHhDBYOOSiAR9J-CiCA_KBfcyfhu";
  const CLE = "mermoz_eleve";
  const CLASSE_DEFAUT = "Autre_classe";

  const form = document.getElementById("identite-eleve");
  if (!form) return;

  const champNom = document.getElementById("ie-nom");
  const champPrenom = document.getElementById("ie-prenom");
  const bouton = document.getElementById("ie-valider");
  const etat = document.getElementById("ie-etat");
  const changer = document.getElementById("ie-changer");

  let enCours = false;

  function lire() {
    try { return JSON.parse(localStorage.getItem(CLE) || "null"); } catch (e) { return null; }
  }
  function ecrire(o) {
    try { o ? localStorage.setItem(CLE, JSON.stringify(o)) : localStorage.removeItem(CLE); } catch (e) { /* ignore */ }
    // Informe js/verrou-menu.js (déverrouillage / reverrouillage du menu latéral)
    window.dispatchEvent(new CustomEvent("mermoz:identite", { detail: o }));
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
        message("Ce nom est réservé aux enseignants, qui se connectent par TechLab. Si tu es élève, vérifie ton nom et ton prénom.", "erreur");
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
    message("", "");
    champNom.focus();
  });

  // Enseignant connecté à TechLab (vérifié par js/anti-triche.js) : navigation libre, pas d'identification
  function modeEnseignant(info) {
    if (document.getElementById("ie-enseignant")) return;
    form.hidden = true;
    const p = document.createElement("p");
    p.id = "ie-enseignant";
    p.className = "identite-eleve identite-eleve--enseignant";
    p.setAttribute("role", "status");
    const nom = [info.prenom, info.nom].filter(Boolean).join(" ");
    p.textContent = "Mode enseignant" + (nom ? " : " + nom : "") + ". Navigation libre, sans alerte.";
    form.insertAdjacentElement("afterend", p);
  }

  // Déconnexion de TechLab : le formulaire élève réapparaît
  function finEnseignant() {
    const p = document.getElementById("ie-enseignant");
    if (p) p.remove();
    form.hidden = false;
  }

  window.addEventListener("antitriche:enseignant", function (e) { modeEnseignant(e.detail || {}); });
  window.addEventListener("mermoz:enseignant-fin", finEnseignant);
  if (window.__enseignantMermoz) modeEnseignant(window.__enseignantMermoz);

  const deja = lire();
  if (deja && deja.nom && deja.prenom) afficherIdentite(deja);
})();
