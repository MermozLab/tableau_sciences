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
  const conseil = bloc.axes.length ? " Conseil : " + bloc.axes[l.rang % bloc.axes.length] : "";
  return phrase + conseil;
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

  groupe.sort((a, b) => a.nom.localeCompare(b.nom, "fr")).forEach((e, i) => {
    const notes = [...e.travaux.values()];
    const locale = notes.length ? 2 * notes.reduce((s, n) => s + n, 0) / notes.length : null;
    const source = pronote.has(e.cle) ? "Pronote" : "Mermoz Lab";
    const moyenne = pronote.get(e.cle) ?? locale;
    const faits = attendus.filter((t) => e.travaux.has(t)).length, reg = faits / attendus.length;
    const l = { nom: e.nom, classe, matiere: $("#matiere").value, moyenne, faits, attendus: attendus.length, niveau: proposer(moyenne, reg), rang: i };
    l.texte = rediger(l);
    lignes.push(l);

    const fiche = document.createElement("section");
    fiche.className = "fiche";
    fiche.innerHTML = `<div class="infos"><b></b><span></span><label>Niveau <select></select></label>
      <button type="button" class="btn secondaire no-print">Autre phrase</button></div><textarea aria-label="Appréciation"></textarea>`;
    fiche.querySelector("b").textContent = l.nom;
    fiche.querySelector("span").textContent = `Moyenne ${source} : ${moyenne == null ? "–" : note20(moyenne) + " /20"} · Régularité : ${faits}/${attendus.length} (${Math.round(reg * 100)} %)`;
    const sel = fiche.querySelector("select"), zone = fiche.querySelector("textarea");
    Object.keys(BANQUE[l.matiere]).forEach((n) => sel.add(new Option(n, n)));
    sel.value = l.niveau;
    zone.value = l.texte;
    const maj = () => { l.texte = zone.value = rediger(l); };
    sel.onchange = () => { l.niveau = sel.value; maj(); };
    fiche.querySelector("button").onclick = () => { l.rang++; maj(); };
    zone.oninput = () => { l.texte = zone.value; };
    $("#liste").append(fiche);
  });
}

function exporter() {
  const q = (v) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const contenu = [["Élève", "Classe", "Moyenne /20", "Travaux", "Niveau", "Appréciation"],
    ...lignes.map((l) => [l.nom, l.classe, l.moyenne == null ? "" : note20(l.moyenne), `${l.faits} sur ${l.attendus}`, l.niveau, l.texte])]
    .map((r) => r.map(q).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + contenu], { type: "text/csv;charset=utf-8" }));
  a.download = `bilan_${$("#classe").value}_${$("#matiere").value}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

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
