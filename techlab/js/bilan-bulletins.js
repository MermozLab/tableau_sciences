// Bilan Bulletins : moyenne /20 + régularité → appréciation proposée (banque de phrases).
import { sb } from "./supabase-client.js";

const CFG = window.CHAPITRES_CONFIG, BANQUE = window.BANQUE_BULLETIN;
const $ = (s) => document.querySelector(s);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const cle = (p, n) => { const k = norm(`${p} ${n}`).replace(/[^a-z0-9]+/g, " ").trim().split(" ").sort().join(" "); return (CFG.alias || {})[k] || k; };
const classeNorm = (c) => String(c || "").toUpperCase().replace(/\s+/g, "");
const disc = (chap) => norm(chap.groupe).startsWith("math") ? "maths" : "sciences";
let eleves = [], lignes = [];

// Tableau collé depuis Pronote : « NOM Prénom » puis la moyenne (1re valeur numérique).
// La moyenne est reprise telle quelle : coefficients, Abs et N.Not sont déjà traités par Pronote.
function moyennesPronote() {
  const m = new Map();
  for (const ligne of $("#pronote").value.split(/\r?\n/)) {
    const r = ligne.match(/^\s*"?([^\t;"\d]+?)"?[\t; ]+"?(\d{1,2}(?:[.,]\d+)?)(?![\d\/])/);
    if (r && !/^(moyenne|classe)/i.test(r[1].trim())) m.set(cle(r[1], ""), Number(r[2].replace(",", ".")));
  }
  return m;
}
const note20 = (v) => v.toFixed(2).replace(".", ",");

async function tout(requete) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await requete().range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function charger() {
  $("#statut").textContent = "Chargement…";
  const matiere = $("#matiere").value, du = $("#du").value, au = $("#au").value;
  const dansPeriode = (d) => { const j = String(d || "").slice(0, 10); return j >= du && j <= au; };
  try {
    const map = new Map();
    const obtenir = (p, n, classe) => {
      const k = cle(p, n);
      if (!k) return null;
      if (!map.has(k)) map.set(k, { cle: k, nom: `${String(n || "").toUpperCase()} ${p || ""}`.trim(), classe: "", travaux: new Map() });
      const e = map.get(k);
      if (!e.classe) e.classe = classeNorm(classe);
      return e;
    };
    // un travail = un chapitre + une source ; on garde la meilleure note
    const ajouter = (e, travail, note) => {
      if (e && note != null) e.travaux.set(travail, Math.max(Number(note), e.travaux.get(travail) ?? 0));
    };

    (await tout(() => sb.from("notation_eleves").select("*"))).forEach((r) => obtenir(r.prenom, r.nom, r.classe));

    const copies = await tout(() => sb.from("notation_copies").select("id,created_at,domaine,code_td,classe,nom,prenom,note_sur_10").order("id"));
    for (const c of copies) {
      const chap = CFG.chapitres.find((h) => h.filtre.code_td === c.code_td && h.filtre.domaines.some((d) => norm(c.domaine).includes(norm(d))));
      if (chap && disc(chap) === matiere && dansPeriode(c.created_at))
        ajouter(obtenir(c.prenom, c.nom, c.classe), `${chap.id}|copie`, c.note_sur_10);
    }

    if ($("#quiz").checked) {
      const appels = [];
      for (const h of CFG.chapitres.filter((h) => disc(h) === matiere)) {
        if (h.quiz) appels.push([h.id + "|quiz", sb.rpc("notation_quiz", { p_categorie: h.quiz.categorie, p_code: h.quiz.code })]);
        const codes = (CFG.automatismes || {})[h.id];
        if (codes) appels.push([h.id + "|auto", sb.rpc("notation_automatismes", { p_codes: codes })]);
      }
      const res = await Promise.all(appels.map((a) => a[1]));
      res.forEach(({ data, error }, i) => {
        if (error) throw error;
        (data || []).filter((s) => dansPeriode(s.ended_at || s.started_at))
          .forEach((s) => ajouter(obtenir(s.prenom, s.nom), appels[i][0], s.note_10));
      });
    }

    eleves = [...map.values()].filter((e) => e.classe);
    const classes = [...new Set(eleves.map((e) => e.classe))].sort(), choix = $("#classe").value;
    $("#classe").replaceChildren(...classes.map((c) => new Option(c, c)));
    if (classes.includes(choix)) $("#classe").value = choix;
    afficher();
  } catch (err) {
    $("#statut").textContent = "Lecture impossible : " + (err.message || err);
  }
}

function proposer(moyenne, reg) {
  if (moyenne == null) return "D";
  if (reg < 0.5) return moyenne >= 15 ? "B" : "D";
  if (moyenne >= 15 && reg >= 0.75) return "A";
  return moyenne >= 10 ? "B" : "C";
}

function rediger(l) {
  const bloc = BANQUE[l.matiere][l.niveau];
  if (!bloc) return "";
  const phrase = bloc.phrases[l.rang % bloc.phrases.length];
  const piste = bloc.axes.length ? " " + bloc.axes[l.rang % bloc.axes.length] : "";
  return phrase + piste;
}

const VUES = {
  bulletin: { titre: "Bulletin de notes", colonne: "Appréciation" },
  livret: { titre: "Livret scolaire", colonne: "Compétences" },
  avenir: { titre: "Fiche Avenir", colonne: "Avis" },
};
const ACQUIS = "Niveau de compétences : acquis.", NON_ACQUIS = "Niveau de compétences : non acquis.";
let vue = "bulletin";
const saisies = new Map(); // conserve les choix quand on change d'onglet (jusqu'au rechargement de la page)

const el = (balise, attributs = {}, ...enfants) => {
  const e = Object.assign(document.createElement(balise), attributs);
  e.append(...enfants);
  return e;
};

// Boîte contextuelle : groupes = [{ titre, phrases, unique, choisies }]. Renvoie les choix, ou null si annulé.
function choisir(titre, groupes) {
  const boite = $("#boite"), corps = $("#boite-corps");
  $("#boite-titre").textContent = titre;
  corps.replaceChildren(...groupes.map((g, i) => el("fieldset", {}, el("legend", { textContent: g.titre }),
    ...g.phrases.map((p) => el("label", {},
      el("input", { type: g.unique ? "radio" : "checkbox", name: "g" + i, value: p, checked: g.choisies.includes(p) }),
      el("span", { textContent: p }))))));
  boite.returnValue = "";
  boite.showModal();
  boite.scrollTop = 0;
  return new Promise((fin) => {
    boite.onclose = () => fin(boite.returnValue !== "valider" ? null
      : groupes.map((_, i) => [...corps.querySelectorAll(`input[name="g${i}"]:checked`)].map((c) => c.value)));
  });
}

function groupesBulletin(l) {
  const bloc = BANQUE[l.matiere][l.niveau], themes = (window.BANQUE_BULLETIN_THEMES || {})[l.niveau] || {};
  return [
    ["Résultats", bloc.phrases], ["Travail", themes.travail], ["Régularité", themes.regularite],
    ["Engagement dans la formation", themes.engagement], ["Pour progresser", bloc.axes],
    ["Lycée professionnel", (window.BANQUE_BULLETIN_LP || {})[l.niveau]],
    ["Comportement", window.BULLETIN_ATTITUDE],
  ].filter(([, p]) => p && p.length).map(([titre, phrases]) => ({ titre, phrases, choisies: phrases.filter((x) => l.bulletin.includes(x)) }));
}

async function propositionsBulletin(l) {
  const groupes = groupesBulletin(l);
  const choix = await choisir(`${l.nom} : catégorie ${l.niveau}`, groupes);
  if (!choix) return false;
  // le texte saisi à la main (hors banque) est conservé
  let reste = l.bulletin;
  groupes.flatMap((g) => g.phrases).sort((a, b) => b.length - a.length).forEach((p) => { reste = reste.split(p).join(""); });
  l.bulletin = [...new Set(choix.flat()), reste.replace(/\s+/g, " ").trim()].filter(Boolean).join(" ");
  return true;
}

async function propositionsAvenir(l) {
  const rang = { A: 0, B: 1, C: 2, D: 3 }[l.niveau];
  const groupes = Object.entries(window.BANQUE_AVENIR).map(([titre, phrases]) => {
    const deja = phrases.filter((p) => l.avenir.includes(p));
    return { titre, phrases, unique: true, choisies: deja.length || rang === undefined ? deja : [phrases[rang]] };
  });
  const choix = await choisir(`${l.nom} : fiche Avenir`, groupes);
  if (!choix) return false;
  l.avenir = groupes.map((g, i) => choix[i][0] || "").filter(Boolean).join("\n");
  return true;
}

// Moyennes de la classe, minimale et maximale (demandées par la circulaire de 1999)
function reperes() {
  const n = lignes.map((l) => l.moyenne).filter((m) => m != null);
  return n.length ? ` · classe : moyenne ${note20(n.reduce((a, b) => a + b, 0) / n.length)}, min ${note20(Math.min(...n))}, max ${note20(Math.max(...n))}` : "";
}

function dessiner() {
  $("#liste").replaceChildren(...lignes.map((l) => {
    const fiche = el("section", { className: "fiche" });
    const stats = `Moyenne ${l.source} : ${l.moyenne == null ? "–" : note20(l.moyenne) + " /20"} · Régularité : ${l.faits}/${l.attendus} (${Math.round(l.faits / l.attendus * 100)} %)`;
    const infos = el("div", { className: "infos" }, el("b", { textContent: l.nom }), el("span", { textContent: stats }));
    const zone = el("textarea", { ariaLabel: VUES[vue].colonne, value: l[vue] });
    const compte = el("span", { className: "compte no-print" });
    const maj = () => { zone.value = l[vue]; compte.textContent = `${l[vue].length} caractères`; };
    zone.oninput = () => { l[vue] = zone.value; compte.textContent = `${zone.value.length} caractères`; };

    if (vue === "bulletin") {
      const sel = el("select");
      Object.keys(BANQUE[l.matiere]).forEach((n) => sel.add(new Option(n, n)));
      sel.value = l.niveau;
      sel.onchange = () => { l.niveau = sel.value; l.bulletin = rediger(l); maj(); };
      infos.append(el("label", {}, "Catégorie ", sel),
        el("button", { type: "button", className: "btn secondaire no-print", textContent: "Autre phrase",
          onclick: () => { l.rang++; l.bulletin = rediger(l); maj(); } }),
        el("button", { type: "button", className: "btn no-print", textContent: "Autres propositions…",
          onclick: async () => { if (await propositionsBulletin(l)) maj(); } }));
    } else if (vue === "livret") {
      const sel = el("select");
      [["", "à choisir"], [ACQUIS, "Acquis"], [NON_ACQUIS, "Non acquis"]].forEach(([v, t]) => sel.add(new Option(t, v)));
      sel.value = l.livret;
      sel.onchange = () => { l.livret = sel.value; maj(); };
      infos.append(el("label", {}, "Compétences ", sel));
      zone.readOnly = true;
      zone.style.minHeight = "3rem";
    } else {
      infos.append(el("button", { type: "button", className: "btn no-print", textContent: "Choisir et valider…",
        onclick: async () => { if (await propositionsAvenir(l)) maj(); } }));
    }
    maj();
    fiche.append(infos, zone, compte);
    return fiche;
  }));
}

function afficher() {
  const classe = $("#classe").value, groupe = eleves.filter((e) => e.classe === classe);
  // travaux attendus : ceux réalisés par au moins un quart de la classe (2 élèves minimum)
  const effectifs = new Map();
  groupe.forEach((e) => e.travaux.forEach((_, t) => effectifs.set(t, (effectifs.get(t) || 0) + 1)));
  const attendus = [...effectifs].filter(([, n]) => n >= Math.max(2, groupe.length / 4)).map(([t]) => t);

  $("#liste").replaceChildren();
  lignes = [];
  if (!attendus.length) { $("#statut").textContent = "Pas assez de travaux sur cette période pour établir un bilan."; return; }
  $("#statut").textContent = `${groupe.length} élèves · ${attendus.length} travaux attendus`;

  const pronote = moyennesPronote();
  if (pronote.size) $("#statut").textContent += ` · ${groupe.filter((e) => pronote.has(e.cle)).length} moyennes Pronote associées sur ${pronote.size} lues`;
  const cles = new Set(groupe.map((e) => e.cle));
  const absents = $("#pronote").value.split(/\r?\n/).map((l) => l.split(/[;\t]/)[0].replace(/"/g, "").trim())
    .filter((n) => pronote.has(cle(n, "")) && !cles.has(cle(n, "")));
  if (pronote.size && absents.length) $("#statut").textContent += ` · sans fiche dans cette classe : ${absents.join(", ")}`;

  const matiere = $("#matiere").value;
  groupe.sort((a, b) => a.nom.localeCompare(b.nom, "fr")).forEach((e, i) => {
    const notes = [...e.travaux.values()];
    const locale = notes.length ? 2 * notes.reduce((s, n) => s + n, 0) / notes.length : null;
    const source = pronote.has(e.cle) ? "Pronote" : "Mermoz Lab";
    const moyenne = pronote.get(e.cle) ?? locale;
    const faits = attendus.filter((t) => e.travaux.has(t)).length;
    const id = [matiere, classe, $("#du").value, $("#au").value, e.cle].join("|");
    let l = saisies.get(id);
    if (!l) {
      l = { nom: e.nom, classe, matiere, niveau: proposer(moyenne, faits / attendus.length), rang: i, avenir: "",
        livret: moyenne == null ? "" : moyenne >= 10 ? ACQUIS : NON_ACQUIS };
      l.bulletin = rediger(l);
      saisies.set(id, l);
    }
    Object.assign(l, { moyenne, source, faits, attendus: attendus.length });
    lignes.push(l);
  });
  $("#statut").textContent += reperes();
  dessiner();
}

function exporter() {
  const q = (v) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const contenu = [["Élève", "Classe", "Moyenne /20", "Travaux", "Niveau", VUES[vue].colonne],
    ...lignes.map((l) => [l.nom, l.classe, l.moyenne == null ? "" : note20(l.moyenne), `${l.faits} sur ${l.attendus}`, l.niveau, l[vue]])]
    .map((r) => r.map(q).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + contenu], { type: "text/csv;charset=utf-8" }));
  a.download = `${vue}_${$("#classe").value}_${$("#matiere").value}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

$("#sousmenu").onclick = (ev) => {
  const bouton = ev.target.closest("button[data-vue]");
  if (!bouton) return;
  vue = bouton.dataset.vue;
  document.querySelectorAll("#sousmenu button").forEach((b) => {
    b.classList.toggle("secondaire", b !== bouton);
    b.setAttribute("aria-pressed", String(b === bouton));
  });
  dessiner();
};
$("#au").value = new Date().toLocaleDateString("sv-SE");
$("#charger").onclick = charger;
$("#classe").onchange = $("#pronote").onchange = afficher;
$("#matiere").onchange = $("#quiz").onchange = $("#du").onchange = $("#au").onchange = charger;
$("#fichier-pronote").onchange = async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  $("#pronote").value = await f.text();
  ev.target.value = ""; // permet de recharger le même fichier
  afficher();
};
$("#csv").onclick = exporter;
$("#imprimer").onclick = () => window.print();
charger();
