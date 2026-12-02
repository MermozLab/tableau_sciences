/* ============================================================
   MLDS — historique personnel de l'élève (Supabase)
   - L'élève s'identifie avec nom + prénom + date de naissance.
   - Ces trois informations ne quittent jamais le navigateur en clair :
     on en tire une empreinte (PBKDF2-SHA256, 100 000 itérations) et seule
     cette empreinte est envoyée à la base.
   - L'identité est gardée dans sessionStorage (effacée à la fermeture de
     l'onglet), jamais dans localStorage : plusieurs élèves partagent les
     mêmes ordinateurs.
   - Tout est facultatif : si la base ne répond pas, les pages fonctionnent
     comme avant, sans rien enregistrer.
   ============================================================ */
(function () {
  "use strict";

  const CFG = window.MLDS_SUPABASE || {};
  const SESSION_KEY = "mlds_session_v1";
  const SEL = "mathilab-mlds-v1";
  const ITERATIONS = 100000;

  function disponible() {
    return Boolean(CFG.url && CFG.cle && window.crypto && window.crypto.subtle);
  }

  function normaliser(texte) {
    return (texte || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z]/g, "");
  }

  /** Classe « pôle » : identification par nom + prénom, vérifiée côté serveur (liste de la classe POLE). */
  function estPole(classe) { return normaliser(classe) === "pole"; }
  /** Lien dédié au pôle : …/mlds/index.html?pole=1 (ou ?classe=pole). */
  function modePole() {
    try {
      const q = new URLSearchParams(location.search);
      return q.get("pole") === "1" || estPole(q.get("classe"));
    } catch (e) { return false; }
  }

  /** Identité validée sur l'accueil de Mermoz Lab (js/identification-eleve.js, localStorage « mermoz_eleve »). */
  function identiteAccueil() {
    try {
      const e = JSON.parse(localStorage.getItem("mermoz_eleve") || "null");
      if (e && e.nom && e.prenom) return { nom: String(e.nom), prenom: String(e.prenom), classe: String(e.classe || "") };
    } catch (err) { /* stockage indisponible */ }
    return null;
  }
  /** Repère « nom|prénom » normalisé : sert à vérifier que la session ouverte est bien celle de l'élève de l'accueil. */
  function reperePersonne(nom, prenom) { return normaliser(nom) + "|" + normaliser(prenom); }

  async function calculerCle(nom, prenom, ddn) {
    const n = normaliser(nom);
    const p = normaliser(prenom);
    if (!n || !p || !/^\d{4}-\d{2}-\d{2}$/.test(ddn || "")) {
      throw new Error("Renseigne ton prénom, ton nom et ta date de naissance.");
    }
    const enc = new TextEncoder();
    const matiere = await crypto.subtle.importKey("raw", enc.encode(n + "|" + p + "|" + ddn), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(SEL), iterations: ITERATIONS },
      matiere, 256
    );
    return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function rpc(fonction, args) {
    const rep = await fetch(CFG.url + "/rest/v1/rpc/" + fonction, {
      method: "POST",
      headers: { apikey: CFG.cle, "Content-Type": "application/json" },
      body: JSON.stringify(args)
    });
    if (!rep.ok) {
      let message = "";
      try { message = (await rep.json()).message || ""; } catch (e) { /* corps vide */ }
      throw new Error(message || "Erreur " + rep.status);
    }
    const texte = await rep.text();
    return texte ? JSON.parse(texte) : null;
  }

  function lireSession() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }
  function ecrireSession(s) {
    try {
      if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (e) { /* stockage indisponible : la session ne survit pas à la page */ }
    window.dispatchEvent(new CustomEvent("mlds:session", { detail: s }));
  }

  const MLDSCloud = {
    disponible,
    session: lireSession,
    estPole,
    modePole,
    identiteAccueil,
    /** Vrai si la session ouverte est celle de l'élève identifié sur l'accueil. */
    correspond(identite) {
      const s = lireSession();
      return Boolean(s && s.qui && identite && s.qui === reperePersonne(identite.nom, identite.prenom));
    },

    /** Ouvre (ou crée) le dossier de l'élève et renvoie { nouveau, historique, etats }. */
    async ouvrirSession({ nom, prenom, ddn, classe }) {
      if (!disponible()) throw new Error("L'historique en ligne n'est pas disponible sur cet appareil.");
      const cle = await calculerCle(nom, prenom, ddn);
      const resultat = await rpc("mlds_ouvrir", { p_cle: cle, p_classe: classe || null });
      ecrireSession({ cle, prenom: (prenom || "").trim(), qui: reperePersonne(nom, prenom) });
      return resultat;
    },

    /** Ouvre le dossier d'un élève du pôle (nom + prénom, sans date de naissance).
     *  La clé est fournie par le serveur : le même élève retrouve le même dossier sur tous les postes. */
    async ouvrirSessionPole({ nom, prenom }) {
      if (!disponible()) throw new Error("L'historique en ligne n'est pas disponible sur cet appareil.");
      const res = await rpc("mlds_ouvrir_pole", { p_nom: nom || "", p_prenom: prenom || "" });
      ecrireSession({ cle: res.cle, prenom: res.prenom || (prenom || "").trim(), pole: true });
      return res;
    },

    /** Recharge l'historique de la session en cours. */
    async recharger() {
      const s = lireSession();
      if (!s) return null;
      return rpc("mlds_ouvrir", { p_cle: s.cle, p_classe: null });
    },

    /** Ajoute une ligne à l'historique. Renvoie true si c'est enregistré. */
    async enregistrer(type, ref, titre, score, total, details) {
      const s = lireSession();
      if (!s || !disponible()) return false;
      try {
        await rpc("mlds_enregistrer", {
          p_cle: s.cle, p_type: type, p_ref: ref, p_titre: titre || null,
          p_score: score === undefined ? null : score,
          p_total: total === undefined ? null : total,
          p_details: details || null
        });
        return true;
      } catch (e) {
        console.warn("Historique : enregistrement impossible", e);
        return false;
      }
    },

    /** Sauvegarde l'état courant d'une activité (écrase le précédent). */
    async sauverEtat(nom, details) {
      const s = lireSession();
      if (!s || !disponible()) return false;
      try {
        await rpc("mlds_sauver_etat", { p_cle: s.cle, p_nom: nom, p_details: details });
        return true;
      } catch (e) {
        console.warn("Historique : sauvegarde impossible", e);
        return false;
      }
    },

    /** Efface définitivement le dossier de l'élève connecté. */
    async effacer() {
      const s = lireSession();
      if (!s) return;
      await rpc("mlds_effacer", { p_cle: s.cle });
      ecrireSession(null);
    },

    deconnecter() { ecrireSession(null); },

    /** Construit le panneau « Retrouve ton historique » dans un conteneur. */
    monterPanneau(conteneur, options) {
      const opt = Object.assign({ avecClasse: false, depuisAccueil: false, onConnecte: null, onHistorique: null }, options);

      function champ(id, libelle, type, extra) {
        return '<div class="mlds-champ"><label for="' + id + '">' + libelle + '</label>' +
          '<input id="' + id + '" type="' + type + '" ' + (extra || "") + '></div>';
      }

      /** Élève déjà identifié sur l'accueil : nom et prénom préremplis, il confirme avec sa date de naissance. */
      function dessinerConfirmation(accueil) {
        conteneur.innerHTML =
          '<section class="mlds-id" aria-labelledby="mlds-id-titre">' +
          '<h2 id="mlds-id-titre"><i class="fa-solid fa-user-check" aria-hidden="true"></i> Bonjour ' + echapper(accueil.prenom) + ', confirme que c\'est bien toi</h2>' +
          '<p>Ton prénom et ton nom viennent de l\'accueil de Mermoz Lab. Écris ta date de naissance pour ouvrir ton parcours individuel.</p>' +
          '<form class="mlds-form" novalidate>' +
          champ("mlds-prenom", "Prénom", "text", 'value="' + attr(accueil.prenom) + '" readonly') +
          champ("mlds-nom", "Nom", "text", 'value="' + attr(accueil.nom) + '" readonly') +
          champ("mlds-ddn", "Date de naissance", "date", "required") +
          '<button type="submit" class="mlds-btn mlds-btn-principal"><i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i> Confirmer et ouvrir mon parcours</button>' +
          '</form><p class="mlds-etat" role="status" aria-live="polite"></p>' +
          '<p><a href="../../index.html">Ce n\'est pas moi : retour à l\'accueil de Mermoz Lab</a></p></section>';

        const form = conteneur.querySelector("form");
        const etat = conteneur.querySelector(".mlds-etat");
        form.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const bouton = form.querySelector("button[type=submit]");
          bouton.disabled = true;
          etat.textContent = "Vérification…";
          try {
            const res = await MLDSCloud.ouvrirSession({
              nom: accueil.nom,
              prenom: accueil.prenom,
              ddn: form.querySelector("#mlds-ddn").value,
              classe: accueil.classe && accueil.classe !== "Autre_classe" ? accueil.classe : null
            });
            if (opt.onConnecte) opt.onConnecte(res);
          } catch (e) {
            etat.textContent = e.message || "Connexion impossible pour le moment. Réessaie dans un instant.";
            bouton.disabled = false;
          }
        });
      }

      function dessiner() {
        const s = lireSession();
        if (!disponible()) {
          conteneur.innerHTML = '<section class="mlds-id mlds-id-off"><p><i class="fa-solid fa-circle-info" aria-hidden="true"></i> L\'historique en ligne n\'est pas disponible ici. Tu peux travailler normalement, rien ne sera enregistré.</p></section>';
          return;
        }
        if (s) {
          conteneur.innerHTML =
            '<section class="mlds-id mlds-id-ok" aria-label="Historique personnel">' +
            '<p class="mlds-bonjour"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> <strong>Bonjour ' + echapper(s.prenom) + '.</strong> Ton historique est actif : tes résultats sont enregistrés.</p>' +
            '<div class="mlds-actions">' +
            (opt.onHistorique ? '<button type="button" class="mlds-btn mlds-btn-principal" data-act="historique"><i class="fa-solid fa-chart-line" aria-hidden="true"></i> Mon bilan de progression</button>' : "") +
            '<button type="button" class="mlds-btn" data-act="changer"><i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i> Changer d\'élève</button>' +
            (s.pole ? "" : '<button type="button" class="mlds-btn mlds-btn-danger" data-act="effacer"><i class="fa-solid fa-trash" aria-hidden="true"></i> Effacer mon historique</button>') +
            '</div><p class="mlds-etat" role="status" aria-live="polite"></p></section>';
          conteneur.querySelector('[data-act="changer"]').addEventListener("click", () => { MLDSCloud.deconnecter(); });
          const bEff = conteneur.querySelector('[data-act="effacer"]');
          if (bEff) bEff.addEventListener("click", async () => {
            if (!window.confirm("Effacer pour toujours ton historique ? Cette action est définitive.")) return;
            const etat = conteneur.querySelector(".mlds-etat");
            try { await MLDSCloud.effacer(); } catch (e) { etat.textContent = "Impossible d'effacer pour le moment : " + e.message; }
          });
          const bh = conteneur.querySelector('[data-act="historique"]');
          if (bh) bh.addEventListener("click", opt.onHistorique);
          return;
        }
        const pole = modePole();
        const accueil = !pole && opt.depuisAccueil ? identiteAccueil() : null;
        if (accueil) { dessinerConfirmation(accueil); return; }
        conteneur.innerHTML = pole ?
          '<section class="mlds-id" aria-labelledby="mlds-id-titre">' +
          '<h2 id="mlds-id-titre"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Pôle : identifie-toi pour garder ta progression</h2>' +
          '<p>Écris ton prénom et ton nom, comme sur la liste de la classe. Tes ateliers et ton positionnement sont enregistrés pour suivre tes progrès.</p>' +
          '<form class="mlds-form" novalidate>' +
          champ("mlds-prenom", "Prénom", "text", 'autocomplete="off" required') +
          champ("mlds-nom", "Nom", "text", 'autocomplete="off" required') +
          '<button type="submit" class="mlds-btn mlds-btn-principal"><i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i> Commencer</button>' +
          '</form><p class="mlds-etat" role="status" aria-live="polite"></p></section>' :
          '<section class="mlds-id" aria-labelledby="mlds-id-titre">' +
          '<h2 id="mlds-id-titre"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Retrouve ton historique</h2>' +
          '<p>C\'est facultatif. Avec ton prénom, ton nom et ta date de naissance, tes résultats sont gardés et tu les retrouves sur n\'importe quel ordinateur. Sans ça, tu travailles normalement : rien n\'est enregistré.</p>' +
          '<form class="mlds-form" novalidate>' +
          champ("mlds-prenom", "Prénom", "text", 'autocomplete="off" required') +
          champ("mlds-nom", "Nom", "text", 'autocomplete="off" required') +
          champ("mlds-ddn", "Date de naissance", "date", "required") +
          (opt.avecClasse ? champ("mlds-classe", "Classe (facultatif)", "text", 'autocomplete="off" maxlength="40"') : "") +
          '<button type="submit" class="mlds-btn mlds-btn-principal"><i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i> Retrouver mon historique</button>' +
          '</form><p class="mlds-etat" role="status" aria-live="polite"></p>' +
          '<details class="mlds-info"><summary>Ce qui est enregistré</summary>' +
          '<p>Une empreinte chiffrée de ton prénom, de ton nom et de ta date de naissance (pas ton nom en clair), ta classe si tu l\'écris, et tes résultats aux ateliers. Toute personne qui connaît ces trois informations peut ouvrir cet historique : il ne contient que des résultats d\'ateliers. Tu peux tout effacer quand tu veux.</p></details>' +
          '</section>';

        const form = conteneur.querySelector("form");
        const etat = conteneur.querySelector(".mlds-etat");
        form.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const bouton = form.querySelector("button[type=submit]");
          bouton.disabled = true;
          etat.textContent = "Recherche de ton dossier…";
          try {
            const classeEl = form.querySelector("#mlds-classe");
            const res = pole ? await MLDSCloud.ouvrirSessionPole({
              nom: form.querySelector("#mlds-nom").value,
              prenom: form.querySelector("#mlds-prenom").value
            }) : await MLDSCloud.ouvrirSession({
              nom: form.querySelector("#mlds-nom").value,
              prenom: form.querySelector("#mlds-prenom").value,
              ddn: form.querySelector("#mlds-ddn").value,
              classe: classeEl ? classeEl.value : null
            });
            if (opt.onConnecte) opt.onConnecte(res);
          } catch (e) {
            etat.textContent = e.message || "Connexion impossible pour le moment. Tu peux continuer sans historique.";
            bouton.disabled = false;
          }
        });
      }

      window.addEventListener("mlds:session", dessiner);
      dessiner();
      return { redessiner: dessiner };
    }
  };

  function echapper(texte) {
    const d = document.createElement("div");
    d.textContent = texte || "";
    return d.innerHTML;
  }
  function attr(texte) { return echapper(texte).replace(/"/g, "&quot;"); }

  window.MLDSCloud = MLDSCloud;
})();