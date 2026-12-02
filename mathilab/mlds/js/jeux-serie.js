/**
 * jeux-serie.js — Séries de jeux mathématiques « une compétence = un jeu ».
 * À charger APRÈS game.js et game-complementaire.js (utilise gEscape, shuffle,
 * JEUX_LISTE, JEUX_RENDERERS) et AVANT app.js. Utilise PARCOURS_DATA (data.js) pour
 * rattacher chaque jeu aux modules de la compétence correspondante.
 *
 * 22 jeux : les 21 compétences du parcours de base + « Homothétie, agrandissement-
 * réduction et Thalès » (parcours complémentaire). Les valeurs sont tirées au hasard
 * à chaque partie ; chaque partie compte 6 questions et est enregistrée dans
 * l’historique de l’élève (type « atelier », ref « jeu-<id> ») quand il est identifié.
 * Les états sont distingués par une icône et un texte, jamais par la couleur seule.
 * Les générateurs sont exposés dans window.MLDS_SERIE pour être testés.
 */
(function () {
  "use strict";

  // ==========================================================================
  // OUTILS
  // ==========================================================================
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const melange = (arr) => {
    if (typeof shuffle === "function") return shuffle(arr);
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const echap = (s) => (typeof gEscape === "function" ? gEscape(s) : String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])));
  const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
  const arrondi = (n, d) => { const p = Math.pow(10, d === undefined ? 6 : d); return Math.round(n * p) / p; };

  /** Écriture française : virgule décimale, vrai signe moins, espace fine entre milliers (≥ 5 chiffres). */
  function fmt(n) {
    const s = String(arrondi(n)).replace(".", ",");
    const neg = s.startsWith("-");
    const [ent, dec] = (neg ? s.slice(1) : s).split(",");
    const g = ent.length > 4 ? ent.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f") : ent;
    return (neg ? "−" : "") + g + (dec ? "," + dec : "");
  }
  function parseNum(s) {
    const t = String(s == null ? "" : s).replace(/[\s\u202f\u00a0]/g, "").replace(",", ".").replace("−", "-");
    const m = t.match(/^-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  }
  const reduire = (n, d) => { const g = gcd(n, d) || 1; return [n / g, d / g]; };
  const fracTxt = (n, d) => (d === 1 ? String(n) : n + "/" + d);
  const SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
  const sup = (e) => String(e).split("").map((c) => SUP[c]).join("");
  /** a·x + b, avec les signes qui vont bien. */
  function lin(a, b) {
    const t = (a === 1 ? "" : a === -1 ? "−" : fmt(a)) + "x";
    return b === 0 ? t : t + (b > 0 ? " + " + fmt(b) : " − " + fmt(-b));
  }
  /** Chaîne décimale de M × 10^k (M entier). */
  function decimal(M, k) {
    const s = String(M);
    if (k >= 0) return fmt(Number(s + "0".repeat(k)));
    const d = -k;
    return d >= s.length ? "0," + "0".repeat(d - s.length) + s : s.slice(0, s.length - d) + "," + s.slice(s.length - d);
  }

  /** Question à choix : « bonne » + au plus 3 mauvaises réponses distinctes. */
  function qcm(texte, bonne, autres, expl, indice) {
    const vues = new Set([String(bonne)]);
    const propres = [];
    autres.forEach((a) => { const s = String(a); if (!vues.has(s)) { vues.add(s); propres.push(s); } });
    return { type: "qcm", texte, bonne: String(bonne), autres: propres.slice(0, 3), expl, indice };
  }
  /** Question à réponse numérique (tol = écart accepté). */
  function num(texte, reponse, opt) {
    const o = opt || {};
    return { type: "num", texte, reponse, tol: o.tol || 0, unite: o.unite || "", expl: o.expl, indice: o.indice, meta: o.meta };
  }
  /** Question à réponse fraction irréductible (ou nombre entier). */
  function frac(texte, n, d, expl, indice) {
    const [rn, rd] = reduire(n, d);
    return { type: "frac", texte, n: rn, d: rd, reponse: rn / rd, expl, indice };
  }

  function verifier(item, saisie) {
    if (item.type === "qcm") return { ok: saisie === item.bonne };
    if (item.type === "num") {
      const v = parseNum(saisie);
      return { ok: !isNaN(v) && Math.abs(v - item.reponse) <= (item.tol || 1e-9) };
    }
    const t = String(saisie || "").replace(/[\s\u202f\u00a0]/g, "").replace("−", "-");
    const m = t.match(/^(-?\d+)\/(\d+)$/);
    if (m) {
      const n = Number(m[1]), d = Number(m[2]);
      if (!d) return { ok: false };
      if (n * item.d !== item.n * d) return { ok: false };
      const [rn, rd] = reduire(n, d);
      if (rn !== n || rd !== d) return { ok: false, msg: "Ta fraction vaut la bonne valeur, mais elle peut encore être simplifiée." };
      return { ok: true };
    }
    const v = parseNum(t);
    return { ok: !isNaN(v) && /^-?\d+$/.test(t) && item.d === 1 && v === item.n };
  }
  const reponseTexte = (item) =>
    item.type === "qcm" ? item.bonne : item.type === "num" ? fmt(item.reponse) + (item.unite ? " " + item.unite : "") : fracTxt(item.n, item.d);

  // ==========================================================================
  // GÉNÉRATEURS (un par compétence)
  // ==========================================================================
  const GEN = {};

  // --- Algèbre ---------------------------------------------------------------
  GEN.priorites = () => {
    const it = [];
    let a = rnd(2, 9), b = rnd(2, 9), c = rnd(2, 9), d = rnd(1, a);
    it.push(num(`Calcule : ${a} + ${b} × ${c} − ${d}`, a + b * c - d, { indice: "La multiplication passe avant l’addition et la soustraction.", expl: `${b} × ${c} = ${b * c}, puis ${a} + ${b * c} − ${d} = ${a + b * c - d}.` }));
    a = rnd(2, 8); b = rnd(2, 8); c = rnd(2, 6); d = rnd(1, 9);
    it.push(num(`Calcule : (${a} + ${b}) × ${c} − ${d}`, (a + b) * c - d, { indice: "Les parenthèses passent avant tout le reste.", expl: `(${a} + ${b}) = ${a + b}, puis ${a + b} × ${c} = ${(a + b) * c}, puis − ${d}.` }));
    a = rnd(3, 9); b = rnd(2, 9); c = rnd(2, 9); d = rnd(2, 9);
    it.push(num(`Calcule : ${a} × ${b} − ${c} × ${d}`, a * b - c * d, { indice: "Fais les deux multiplications d’abord. Le résultat peut être négatif.", expl: `${a * b} − ${c * d} = ${a * b - c * d}.` }));
    a = rnd(2, 9); b = rnd(2, 9); c = rnd(2, 9);
    it.push(num(`Calcule : −${a} + ${b} − ${c}`, -a + b - c, { indice: "Pense à une ligne graduée : tu pars de −" + a + ".", expl: `−${a} + ${b} = ${-a + b}, puis − ${c} = ${-a + b - c}.` }));
    a = rnd(2, 12); b = rnd(2, 9);
    it.push(num(`Calcule : ${a} − (−${b})`, a + b, { indice: "Soustraire un nombre négatif revient à ajouter son opposé.", expl: `${a} − (−${b}) = ${a} + ${b} = ${a + b}.` }));
    a = rnd(2, 9); b = rnd(2, 6); c = rnd(5, 12); d = rnd(1, 4);
    it.push(num(`Calcule : ${a} + ${b} × (${c} − ${d})`, a + b * (c - d), { indice: "Parenthèses d’abord, puis la multiplication, puis l’addition.", expl: `(${c} − ${d}) = ${c - d}, ${b} × ${c - d} = ${b * (c - d)}, puis + ${a}.` }));
    return it;
  };

  GEN.litteral = () => {
    const it = [];
    let k1 = rnd(2, 9), k2 = rnd(2, 9); while (k2 === k1 || k1 + k2 === k1 * k2) k2 = rnd(2, 9);
    it.push(qcm(`Réduis : ${k1}x + ${k2}x`, `${k1 + k2}x`, [`${k1 * k2}x`, `${k1 + k2}x²`, `${k1 + k2}`], `${k1}x + ${k2}x = (${k1} + ${k2})x : on additionne les coefficients de x.`, "x représente un nombre : 3 fois ce nombre + 2 fois ce nombre, ça fait combien de fois ce nombre ?"));
    const k3 = rnd(2, 9), c = rnd(2, 9);
    it.push(qcm(`Réduis : ${k1}x + ${c} + ${k3}x`, `${k1 + k3}x + ${c}`, [`${k1 + k3 + c}x`, `${k1 + k3}x² + ${c}`, `${c}x + ${k1 + k3}`], "On regroupe les termes en x entre eux ; le nombre seul reste à part.", "On ne peut pas additionner « des x » avec des nombres seuls."));
    let k = rnd(2, 9), a = rnd(2, 9);
    it.push(qcm(`Développe : ${k}(x + ${a})`, `${k}x + ${k * a}`, [`${k}x + ${a}`, `x + ${k * a}`, `${k + a}x`], `${k} multiplie chaque terme de la parenthèse : ${k} × x et ${k} × ${a}.`, "Le nombre devant la parenthèse multiplie les DEUX termes."));
    k = rnd(2, 9); a = rnd(2, 9);
    it.push(qcm(`Développe : ${k}(x − ${a})`, `${k}x − ${k * a}`, [`${k}x − ${a}`, `${k}x + ${k * a}`, `x − ${k * a}`], `${k} × x = ${k}x et ${k} × (−${a}) = −${k * a}.`, "Attention au signe moins dans la parenthèse."));
    a = rnd(3, 9); const b = rnd(1, a - 1);
    it.push(qcm(`Développe : (x + ${a})(x − ${b})`, `x² + ${a - b === 1 ? "" : a - b}x − ${a * b}`, [`x² + ${a + b}x − ${a * b}`, `x² + ${a - b === 1 ? "" : a - b}x + ${a * b}`, `x² − ${a * b}`], `x² − ${b}x + ${a}x − ${a * b} = x² + ${a - b}x − ${a * b}.`, "Multiplie chaque terme de la 1re parenthèse par chaque terme de la 2e : 4 produits."));
    k = rnd(2, 6); const m = rnd(1, 9), x = rnd(2, 9);
    it.push(num(`Calcule ${k}x + ${m} pour x = ${x}`, k * x + m, { indice: "Remplace x par " + x + " puis calcule.", expl: `${k} × ${x} + ${m} = ${k * x + m}.` }));
    return it;
  };

  GEN.equations = () => {
    const it = [];
    let a = rnd(2, 9), x = rnd(2, 12), b = rnd(1, 12);
    const cons = "Fais la même chose des deux côtés, comme sur une balance.";
    it.push(num(`Résous : x + ${a} = ${x + a}`, x, { indice: cons, expl: `On retire ${a} des deux côtés : x = ${x + a} − ${a} = ${x}.`, meta: { a: 1, b: a, c: x + a } }));
    a = rnd(2, 9); x = rnd(2, 12);
    it.push(num(`Résous : ${a}x = ${a * x}`, x, { indice: "Divise les deux côtés par " + a + ".", expl: `x = ${a * x} ÷ ${a} = ${x}.`, meta: { a, b: 0, c: a * x } }));
    a = rnd(2, 9); x = rnd(2, 12); b = rnd(1, 12);
    it.push(num(`Résous : ${a}x + ${b} = ${a * x + b}`, x, { indice: cons, expl: `${a}x = ${a * x + b} − ${b} = ${a * x}, donc x = ${x}.`, meta: { a, b, c: a * x + b } }));
    a = rnd(2, 9); x = rnd(3, 12); b = rnd(1, a * x - 1);
    it.push(num(`Résous : ${a}x − ${b} = ${a * x - b}`, x, { indice: "Pour enlever « − " + b + " », ajoute " + b + " des deux côtés.", expl: `${a}x = ${a * x - b} + ${b} = ${a * x}, donc x = ${x}.`, meta: { a, b: -b, c: a * x - b } }));
    a = rnd(2, 6); x = -rnd(2, 6); b = rnd(5, 14);
    it.push(num(`Résous : ${a}x + ${b} = ${fmt(a * x + b)}`, x, { indice: "La solution peut être négative.", expl: `${a}x = ${fmt(a * x + b)} − ${b} = ${fmt(a * x)}, donc x = ${fmt(x)}.`, meta: { a, b, c: a * x + b } }));
    a = rnd(2, 9); x = rnd(2, 10); b = rnd(2, 15);
    it.push(num(`Résous : ${a}x + ${b} = ${a * x + b}. Que vaut ${a}x ?`, a * x, { indice: "Retire " + b + " des deux côtés.", expl: `${a}x = ${a * x + b} − ${b} = ${a * x}.`, meta: { a: 1, b: 0, c: a * x } }));
    return it;
  };

  GEN.proportionnalite = () => {
    const it = [];
    const objets = [["stylos", 0.8], ["cahiers", 1.5], ["croissants", 1.1], ["baguettes", 0.9], ["tickets de bus", 1.2], ["classeurs", 2.5]];
    const tirer = () => { const [o, p] = pick(objets); const n1 = rnd(2, 5); let n2 = rnd(6, 12); return { o, p, n1, n2 }; };
    for (let i = 0; i < 3; i++) {
      const { o, p, n1, n2 } = tirer();
      it.push(num(`${n1} ${o} coûtent ${fmt(n1 * p)} €. Combien coûtent ${n2} ${o} ?`, arrondi(n2 * p, 2), { unite: "€", indice: `Cherche d’abord le prix d’un seul : ${fmt(n1 * p)} ÷ ${n1}.`, expl: `Prix d’un : ${fmt(p)} €. Pour ${n2} : ${n2} × ${fmt(p)} = ${fmt(n2 * p)} €.` }));
    }
    for (let i = 0; i < 2; i++) {
      const P = pick([40, 60, 80, 120, 150, 200]), t = pick([10, 15, 20, 25, 30, 50]);
      it.push(num(`Un article coûte ${P} €. Il est soldé de ${t} %. Quel est le montant de la remise ?`, arrondi(P * t / 100, 2), { unite: "€", indice: `${t} % = ${t} pour 100 : calcule ${P} × ${t} ÷ 100.`, expl: `${P} × ${t} ÷ 100 = ${fmt(P * t / 100)} €.` }));
    }
    const kc = pick([1.5, 2.5, 3]), n1 = pick([2, 4, 6]), n2 = pick([8, 10, 12]);
    it.push(num(`Dans un tableau de proportionnalité, ${n1} devient ${fmt(n1 * kc)}. Que devient ${n2} ?`, arrondi(n2 * kc, 2), { indice: `Trouve le coefficient : ${fmt(n1 * kc)} ÷ ${n1}.`, expl: `Coefficient : ${fmt(kc)}. ${n2} × ${fmt(kc)} = ${fmt(n2 * kc)}.` }));
    return it;
  };

  GEN.miseEnEquation = () => {
    const it = [];
    const prix = () => {
      const x = pick([0.8, 1.1, 1.2, 1.5, 2, 2.5]), n = rnd(2, 5), e = pick([0.5, 1, 1.5, 2, 3]);
      const [o, e1] = pick([["baguette", "un pain aux raisins"], ["cahier", "un stylo"], ["croissant", "un jus de fruit"]]);
      const T = arrondi(n * x + e, 2);
      return qcm(`Un(e) ${o} coûte x €. Léa achète ${n} ${o}s et ${e1} à ${fmt(e)} €. Elle paie ${fmt(T)} € en tout. Quelle équation permet de trouver x ?`,
        `${n}x + ${fmt(e)} = ${fmt(T)}`, [`${n} + x + ${fmt(e)} = ${fmt(T)}`, `${n}x = ${fmt(T)} + ${fmt(e)}`, `x + ${n} × ${fmt(e)} = ${fmt(T)}`],
        `${n} ${o}s coûtent ${n}x, on ajoute ${fmt(e)} € : ${n}x + ${fmt(e)} = ${fmt(T)}.`, "Écris d’abord le prix de plusieurs articles identiques avec x.");
    };
    const reduc = () => {
      const x = rnd(30, 80), k = pick([5, 10, 15, 20]);
      return qcm(`Un jean coûte x €. Avec une réduction de ${k} €, Tom paie ${x - k} €. Quelle équation ?`, `x − ${k} = ${x - k}`, [`x + ${k} = ${x - k}`, `${k} − x = ${x - k}`, `${k}x = ${x - k}`],
        `Une réduction se retire du prix de départ : x − ${k}.`, "Une réduction fait baisser le prix : plus ou moins ?");
    };
    const forfait = () => {
      const f = pick([10, 15, 20]), p = pick([2, 3, 4]), n = rnd(2, 6);
      return qcm(`Un forfait coûte ${f} € par mois, plus ${p} € par Go utilisé. On note x le nombre de Go. La facture est de ${f + p * n} €. Quelle équation ?`,
        `${f} + ${p}x = ${f + p * n}`, [`${f}x + ${p} = ${f + p * n}`, `${f + p}x = ${f + p * n}`, `${f} + x = ${f + p * n}`],
        `${f} € fixes + ${p} € × x Go : ${f} + ${p}x.`, "Qu’est-ce qui est fixe ? Qu’est-ce qui dépend de x ?");
    };
    return melange([prix(), prix(), reduc(), reduc(), forfait(), forfait()]);
  };

  // --- Géométrie -------------------------------------------------------------
  const VOCAB = [
    ["Partie de droite limitée par deux points.", "un segment"],
    ["Ligne droite qui n’a ni début ni fin.", "une droite"],
    ["Partie de droite qui commence en un point et ne s’arrête jamais.", "une demi-droite"],
    ["Angle qui mesure exactement 90°.", "un angle droit"],
    ["Angle dont la mesure est inférieure à 90°.", "un angle aigu"],
    ["Angle dont la mesure est comprise entre 90° et 180°.", "un angle obtus"],
    ["Deux droites qui se coupent en formant un angle droit.", "des droites perpendiculaires"],
    ["Deux droites du plan qui ne se coupent jamais.", "des droites parallèles"],
    ["Segment qui relie le centre d’un cercle à un point du cercle.", "un rayon"],
    ["Segment qui passe par le centre et relie deux points du cercle.", "un diamètre"],
    ["Côté opposé à l’angle droit dans un triangle rectangle.", "l’hypoténuse"],
    ["Quadrilatère qui a quatre angles droits.", "un rectangle"],
    ["Quadrilatère dont les quatre côtés ont la même longueur (angles droits non obligatoires).", "un losange"],
    ["Triangle qui a deux côtés de même longueur.", "un triangle isocèle"],
    ["Triangle dont les trois côtés ont la même longueur.", "un triangle équilatéral"],
    ["Polygone qui a cinq côtés.", "un pentagone"],
    ["Point d’un segment situé à égale distance de ses deux extrémités.", "le milieu"]
  ];
  GEN.vocabulaire = () => melange(VOCAB).slice(0, 6).map(([def, mot]) =>
    qcm(def, mot, melange(VOCAB.filter((v) => v[1] !== mot).map((v) => v[1])).slice(0, 3), `C’est ${mot}.`, "Lis chaque mot de la définition : un seul mot de la liste convient."));

  GEN.perimetreAire = () => {
    const it = [];
    let L = rnd(6, 15), l = rnd(3, L - 1);
    it.push(num(`Un rectangle mesure ${L} m de long et ${l} m de large. Quel est son périmètre ?`, 2 * (L + l), { unite: "m", indice: "Le périmètre est le tour de la figure : 2 × (longueur + largeur).", expl: `2 × (${L} + ${l}) = ${2 * (L + l)} m.` }));
    L = rnd(6, 15); l = rnd(3, L - 1);
    it.push(num(`Un terrain rectangulaire mesure ${L} m sur ${l} m. Quelle est son aire ?`, L * l, { unite: "m²", indice: "Aire du rectangle : longueur × largeur.", expl: `${L} × ${l} = ${L * l} m².` }));
    const c = rnd(3, 12);
    it.push(Math.random() < 0.5
      ? num(`Un carré a un côté de ${c} cm. Quelle est son aire ?`, c * c, { unite: "cm²", indice: "Aire du carré : côté × côté.", expl: `${c} × ${c} = ${c * c} cm².` })
      : num(`Un carré a un côté de ${c} cm. Quel est son périmètre ?`, 4 * c, { unite: "cm", indice: "Un carré a 4 côtés égaux.", expl: `4 × ${c} = ${4 * c} cm.` }));
    let b = rnd(4, 14), h = rnd(3, 10); if ((b * h) % 2) b++;
    it.push(num(`Un triangle a une base de ${b} cm et une hauteur de ${h} cm. Quelle est son aire ?`, b * h / 2, { unite: "cm²", indice: "Aire du triangle : base × hauteur ÷ 2.", expl: `${b} × ${h} ÷ 2 = ${b * h / 2} cm².` }));
    const r = pick([2, 5, 10]);
    it.push(Math.random() < 0.5
      ? num(`Prends π = 3,14. Un disque a un rayon de ${r} m. Quelle est son aire ?`, arrondi(3.14 * r * r, 2), { unite: "m²", indice: "Aire du disque : π × rayon × rayon.", expl: `3,14 × ${r} × ${r} = ${fmt(3.14 * r * r)} m².` })
      : num(`Prends π = 3,14. Un cercle a un rayon de ${r} m. Quelle est sa circonférence ?`, arrondi(2 * 3.14 * r, 2), { unite: "m", indice: "Circonférence : 2 × π × rayon.", expl: `2 × 3,14 × ${r} = ${fmt(2 * 3.14 * r)} m.` }));
    const A = rnd(6, 10), B = rnd(4, 6), s = rnd(2, 4);
    it.push(num(`Une figure est composée d’un rectangle de ${A} m sur ${B} m et d’un carré de ${s} m de côté. Quelle est son aire totale ?`, A * B + s * s, { unite: "m²", indice: "Calcule l’aire de chaque morceau, puis additionne.", expl: `${A} × ${B} + ${s} × ${s} = ${A * B} + ${s * s} = ${A * B + s * s} m².` }));
    return it;
  };

  const TRIPLES = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [7, 24, 25], [12, 16, 20], [20, 21, 29], [15, 20, 25]];
  GEN.pythagore = () => {
    const t = () => { const tr = pick(TRIPLES); return Math.random() < 0.5 ? tr : [tr[1], tr[0], tr[2]]; };
    const it = [];
    let [a, b, c] = t();
    it.push(num(`Un triangle rectangle a deux côtés de l’angle droit de ${a} cm et ${b} cm. Quelle est la longueur de l’hypoténuse ?`, c, { unite: "cm", meta: { a, b, c }, indice: "Hypoténuse² = a² + b².", expl: `${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}, et √${c * c} = ${c} cm.` }));
    [a, b, c] = t();
    it.push(num(`Dans un triangle rectangle, l’hypoténuse mesure ${c} cm et un côté de l’angle droit ${a} cm. Quelle est la longueur de l’autre côté ?`, b, { unite: "cm", meta: { a, b, c }, indice: "Côté² = hypoténuse² − autre côté².", expl: `${c}² − ${a}² = ${c * c} − ${a * a} = ${b * b}, et √${b * b} = ${b} cm.` }));
    [a, b, c] = t();
    it.push(num(`Une échelle de ${c} m est appuyée contre un mur. Son pied est à ${a} m du mur. À quelle hauteur touche-t-elle le mur ?`, b, { unite: "m", meta: { a, b, c }, indice: "L’échelle est l’hypoténuse du triangle mur–sol–échelle.", expl: `${c}² − ${a}² = ${b * b}, donc la hauteur est ${b} m.` }));
    [a, b, c] = t();
    it.push(num(`Un rectangle mesure ${a} cm sur ${b} cm. Quelle est la longueur de sa diagonale ?`, c, { unite: "cm", meta: { a, b, c }, indice: "La diagonale coupe le rectangle en deux triangles rectangles.", expl: `${a}² + ${b}² = ${c * c}, donc la diagonale mesure ${c} cm.` }));
    [a, b, c] = t();
    const vrai = Math.random() < 0.5, cc = vrai ? c : c + 1;
    it.push(qcm(`Le triangle de côtés ${a} cm, ${b} cm et ${cc} cm est-il rectangle ?`,
      vrai ? `Oui, car ${a}² + ${b}² = ${cc}²` : `Non, car ${a}² + ${b}² ≠ ${cc}²`,
      vrai ? [`Non, car ${a}² + ${b}² ≠ ${cc}²`] : [`Oui, car ${a}² + ${b}² = ${cc}²`],
      `${a}² + ${b}² = ${a * a + b * b} et ${cc}² = ${cc * cc}.`, "Compare le carré du plus grand côté avec la somme des carrés des deux autres."));
    [a, b, c] = t();
    it.push(num(`Une rampe de ${c} m de long monte à ${b} m de hauteur. Quelle est la distance horizontale parcourue au sol ?`, a, { unite: "m", meta: { a, b, c }, indice: "La rampe est l’hypoténuse.", expl: `${c}² − ${b}² = ${a * a}, donc ${a} m.` }));
    return it;
  };

  GEN.thales = () => {
    const it = [];
    let k = pick([2, 3, 4]), a = rnd(2, 5), m = rnd(2, 6);
    it.push(num(`Dans le triangle ABC, M est sur [AB] et N sur [AC] avec (MN) // (BC). AM = ${a} cm, AB = ${a * k} cm, MN = ${m} cm. Quelle est la longueur BC ?`, m * k, { unite: "cm", meta: { k, a, m }, indice: "AB/AM = BC/MN : le rapport d’agrandissement est AB ÷ AM.", expl: `Rapport : ${a * k} ÷ ${a} = ${k}. BC = ${m} × ${k} = ${m * k} cm.` }));
    k = pick([2, 3, 4]); a = rnd(2, 5); const n = rnd(2, 6);
    it.push(num(`Même figure : AM = ${a} cm, AB = ${a * k} cm, AN = ${n} cm. Quelle est la longueur AC ?`, n * k, { unite: "cm", meta: { k, a, m: n }, indice: "AC/AN = AB/AM.", expl: `Rapport ${k}. AC = ${n} × ${k} = ${n * k} cm.` }));
    const w = pick([6, 8, 10, 12]), h = pick([4, 6, 9]), kk = pick([2, 2.5, 3]);
    it.push(num(`Une photo de ${w} cm de large est agrandie avec un rapport ${fmt(kk)}. Quelle est la nouvelle largeur ?`, arrondi(w * kk, 2), { unite: "cm", indice: "Multiplie par le rapport d’agrandissement.", expl: `${w} × ${fmt(kk)} = ${fmt(w * kk)} cm.` }));
    const E = pick([50, 100, 200]), d = pick([4, 6, 8, 10]);
    it.push(num(`Sur un plan à l’échelle 1/${E}, un mur mesure ${d} cm. Quelle est sa longueur réelle en mètres ?`, d * E / 100, { unite: "m", indice: `1 cm sur le plan = ${E} cm en vrai.`, expl: `${d} × ${E} = ${d * E} cm = ${fmt(d * E / 100)} m.` }));
    const cote = pick([8, 12, 14, 16, 20]);
    it.push(num(`Un triangle est réduit de moitié (rapport 0,5). Un de ses côtés mesure ${cote} cm. Que mesure-t-il après la réduction ?`, cote / 2, { unite: "cm", indice: "Réduire de moitié, c’est diviser par 2.", expl: `${cote} × 0,5 = ${cote / 2} cm.` }));
    it.push(qcm("Dans la configuration de Thalès (MN) // (BC), quel rapport est égal à AM/AB ?", "AN/AC", ["AN/NC", "MN/AB", "AC/AN"], "Les rapports de Thalès comparent des longueurs correspondantes : AM/AB = AN/AC = MN/BC.", "Le numérateur est toujours la petite figure, le dénominateur la grande."));
    return it;
  };

  GEN.reperage = () => {
    const it = [];
    // Coordonnées non nulles et « sans coïncidence » pour que les 4 propositions soient bien distinctes.
    const coord = () => {
      for (;;) {
        const a = rnd(-6, 8), b = rnd(-6, 8);
        if (a && b && a !== b && a !== -b && b !== -2 * a && a !== -2 * b) return [a, b];
      }
    };
    let [x, y] = coord();
    it.push(qcm(`Le point A a pour coordonnées (${fmt(x)} ; ${fmt(y)}). Quelle est son abscisse ?`, fmt(x), [fmt(y), fmt(x + y), fmt(-x)], "L’abscisse est la première coordonnée : on lit sur l’axe horizontal.", "Abscisse = horizontal (comme « à plat »)."));
    [x, y] = coord();
    it.push(qcm(`Le point B a pour coordonnées (${fmt(x)} ; ${fmt(y)}). Quelle est son ordonnée ?`, fmt(y), [fmt(x), fmt(x + y), fmt(-y)], "L’ordonnée est la deuxième coordonnée : on lit sur l’axe vertical.", "Ordonnée = verticale."));
    for (let i = 0; i < 2; i++) {
      x = rnd(1, 7) * pick([-1, 1]); y = rnd(1, 7) * pick([-1, 1]);
      const pos = (sx, sy) => `${sx > 0 ? "à droite" : "à gauche"} de l’axe vertical et ${sy > 0 ? "au-dessus" : "au-dessous"} de l’axe horizontal`;
      it.push(qcm(`Où se trouve le point C(${fmt(x)} ; ${fmt(y)}) ?`, pos(x, y), [pos(-x, y), pos(x, -y), pos(-x, -y)], `Abscisse ${x > 0 ? "positive" : "négative"} et ordonnée ${y > 0 ? "positive" : "négative"}.`, "Regarde le signe de chaque coordonnée."));
    }
    let x1 = rnd(-6, 2), x2 = x1 + rnd(2, 8); y = rnd(-5, 5);
    it.push(Math.random() < 0.5
      ? num(`A(${fmt(x1)} ; ${fmt(y)}) et B(${fmt(x2)} ; ${fmt(y)}). Quelle est la distance AB ?`, x2 - x1, { indice: "Les deux points ont la même ordonnée : compte l’écart entre les abscisses.", expl: `${fmt(x2)} − (${fmt(x1)}) = ${x2 - x1}.` })
      : num(`A(${fmt(y)} ; ${fmt(x1)}) et B(${fmt(y)} ; ${fmt(x2)}). Quelle est la distance AB ?`, x2 - x1, { indice: "Les deux points ont la même abscisse : compte l’écart entre les ordonnées.", expl: `${fmt(x2)} − (${fmt(x1)}) = ${x2 - x1}.` }));
    const [da, db, dc] = pick(TRIPLES.slice(0, 5)), x0 = rnd(-3, 3), y0 = rnd(-3, 3);
    it.push(num(`A(${fmt(x0)} ; ${fmt(y0)}) et B(${fmt(x0 + da)} ; ${fmt(y0 + db)}). Quelle est la distance AB ?`, dc, { meta: { da, db, dc }, indice: "Fais un triangle rectangle : écart horizontal et écart vertical, puis Pythagore.", expl: `Écarts : ${da} et ${db}. AB² = ${da * da} + ${db * db} = ${dc * dc}, donc AB = ${dc}.` }));
    return it;
  };

  // --- TP cuisine ---------------------------------------------------------------
  GEN.mesures = () => {
    const it = [];
    const conv = [
      (v) => num(`Convertis ${fmt(v)} mL en cL.`, v / 10, { unite: "cL", indice: "1 cL = 10 mL.", expl: `${fmt(v)} ÷ 10 = ${fmt(v / 10)} cL.` }),
      (v) => num(`Convertis ${fmt(v / 100)} L en mL.`, v * 10, { unite: "mL", indice: "1 L = 1 000 mL.", expl: `${fmt(v / 100)} × 1 000 = ${fmt(v * 10)} mL.` }),
      (v) => num(`Convertis ${fmt(v)} cL en L.`, v / 100, { unite: "L", indice: "1 L = 100 cL.", expl: `${fmt(v)} ÷ 100 = ${fmt(v / 100)} L.` }),
      (v) => num(`Convertis ${fmt(v)} g en kg.`, v / 1000, { unite: "kg", indice: "1 kg = 1 000 g.", expl: `${fmt(v)} ÷ 1 000 = ${fmt(v / 1000)} kg.` }),
      (v) => num(`Convertis ${fmt(v / 100)} kg en g.`, v * 10, { unite: "g", indice: "1 kg = 1 000 g.", expl: `${fmt(v / 100)} × 1 000 = ${fmt(v * 10)} g.` })
    ];
    melange(conv).forEach((f) => it.push(f(pick([25, 50, 75, 125, 150, 200, 250, 330, 500]))));
    const v = pick([20, 25, 30]), n = rnd(4, 8);
    it.push(num(`Une bouteille contient ${fmt(v * n / 100)} L. Combien de verres de ${v} cL peut-on remplir ?`, n, { indice: "Convertis la bouteille en cL.", expl: `${fmt(v * n / 100)} L = ${v * n} cL, et ${v * n} ÷ ${v} = ${n} verres.` }));
    return it;
  };

  GEN.recette = () => {
    const it = [];
    const ingr = [["farine", 200, "g"], ["sucre", 100, "g"], ["beurre", 80, "g"], ["chocolat", 120, "g"], ["lait", 40, "cL"], ["crème", 20, "cL"]];
    for (let i = 0; i < 3; i++) {
      const [nom, q, u] = pick(ingr), n = pick([2, 6, 8, 10, 12]);
      it.push(num(`La recette pour 4 personnes demande ${q} ${u} de ${nom}. Quelle quantité faut-il pour ${n} personnes ?`, q * n / 4, { unite: u, indice: `Calcule d’abord la quantité pour 1 personne : ${q} ÷ 4.`, expl: `Pour 1 : ${q / 4} ${u}. Pour ${n} : ${q / 4} × ${n} = ${q * n / 4} ${u}.` }));
    }
    const g = pick([125, 250, 500]);
    it.push(num(`Le chocolat coûte 8 € le kilo. Combien coûtent ${g} g de chocolat ?`, g * 8 / 1000, { unite: "€", indice: "Convertis les grammes en kilos.", expl: `${g} g = ${fmt(g / 1000)} kg ; ${fmt(g / 1000)} × 8 = ${fmt(g * 8 / 1000)} €.` }));
    const n = pick([4, 5, 8]), cp = pick([0.75, 1.5, 2, 2.5]);
    it.push(num(`Une recette pour ${n} personnes coûte ${fmt(n * cp)} € en ingrédients. Quel est le coût par personne ?`, cp, { unite: "€", indice: "Divise le coût total par le nombre de personnes.", expl: `${fmt(n * cp)} ÷ ${n} = ${fmt(cp)} €.` }));
    const p = pick([2, 3]), q = pick([120, 180, 240]);
    it.push(num(`Pour ${p * 2} personnes, il faut ${q} g de beurre. Combien faut-il de beurre pour ${p} personnes ?`, q / 2, { unite: "g", indice: "Pour deux fois moins de personnes, deux fois moins de beurre.", expl: `${q} ÷ 2 = ${q / 2} g.` }));
    return it;
  };

  GEN.recipients = () => {
    const it = [];
    for (let i = 0; i < 2; i++) {
      const d = pick([6, 8, 10]), h = pick([8, 9, 10, 12]);
      it.push(num(`Un mug cylindrique a un diamètre de ${d} cm et une hauteur de ${h} cm. Quel est son volume en mL (π = 3,14, arrondi à l’unité) ?`, Math.round(3.14 * (d / 2) * (d / 2) * h), { unite: "mL", tol: 1, meta: { d, h }, indice: "Volume du cylindre : π × rayon × rayon × hauteur. Le rayon est la moitié du diamètre. 1 cm³ = 1 mL.", expl: `Rayon ${d / 2} cm. 3,14 × ${d / 2} × ${d / 2} × ${h} = ${fmt(3.14 * (d / 2) * (d / 2) * h)} cm³, soit environ ${Math.round(3.14 * (d / 2) * (d / 2) * h)} mL.` }));
    }
    const L = rnd(15, 25), l = rnd(8, 12), h = rnd(5, 8);
    it.push(num(`Un moule rectangulaire mesure ${L} cm sur ${l} cm, avec ${h} cm de profondeur. Quelle est sa contenance en mL ?`, L * l * h, { unite: "mL", indice: "Volume : longueur × largeur × hauteur, en cm³. 1 cm³ = 1 mL.", expl: `${L} × ${l} × ${h} = ${fmt(L * l * h)} cm³ = ${fmt(L * l * h)} mL.` }));
    const c = rnd(4, 8);
    it.push(num(`Un cube a une arête de ${c} cm. Combien de mL d’eau peut-il contenir ?`, c * c * c, { unite: "mL", indice: "Volume du cube : arête × arête × arête.", expl: `${c} × ${c} × ${c} = ${c * c * c} cm³ = ${c * c * c} mL.` }));
    const V = pick([250, 400, 600, 750]);
    it.push(num(`Un récipient a un volume de ${V} cm³. Quelle est sa contenance en cL ?`, V / 10, { unite: "cL", indice: "1 cm³ = 1 mL et 10 mL = 1 cL.", expl: `${V} cm³ = ${V} mL = ${fmt(V / 10)} cL.` }));
    const p = pick([200, 250]), ok = p * 1.3 <= 300;
    it.push(qcm(`Un mug contient 300 mL. La pâte du mug cake fait ${p} mL et gonfle de 30 % à la cuisson. Va-t-elle déborder ?`,
      ok ? `Non : ${fmt(p * 1.3)} mL ≤ 300 mL` : `Oui : ${fmt(p * 1.3)} mL > 300 mL`,
      [ok ? `Oui : ${fmt(p * 1.3)} mL > 300 mL` : `Non : ${fmt(p * 1.3)} mL ≤ 300 mL`, `Non : ${p} mL < 300 mL (sans tenir compte du gonflement)`, `Oui : ${p + 30} mL > 300 mL`],
      `${p} × 1,3 = ${fmt(p * 1.3)} mL.`, "30 % de gonflement : multiplie par 1,3."));
    it.push(qcm("Un récipient fait 1 L. Combien de cm³ contient-il ?", "1 000 cm³", ["100 cm³", "10 cm³", "10 000 cm³"], "1 L = 1 000 mL = 1 000 cm³.", "1 mL = 1 cm³."));
    return it;
  };

  GEN.puissanceTemps = () => {
    const it = [];
    const couples = [[800, 400], [800, 600], [900, 600], [600, 900], [800, 1000], [700, 350], [1000, 500]];
    for (let i = 0; i < 4; i++) {
      const [P1, P2] = pick(couples), g = gcd(P1, P2), u = P2 / g;
      const m = rnd(Math.ceil(30 / u), Math.floor(240 / u));
      const t1 = u * m, t2 = t1 * P1 / P2;
      it.push(num(`Une recette cuit ${t1} s à ${P1} W. Combien de secondes faut-il à ${P2} W ?`, t2, { unite: "s", meta: { t1, P1, P2 }, indice: "Moins de puissance : cuisson plus longue. Utilise t₂ = t₁ × P₁ ÷ P₂.", expl: `${t1} × ${P1} ÷ ${P2} = ${t2} s.` }));
    }
    const [A, B] = pick([[800, 600], [900, 700], [800, 500]]);
    it.push(qcm(`Le four fait ${B} W alors que la recette est prévue pour ${A} W. Le temps de cuisson doit…`, "augmenter", ["diminuer", "rester le même"], "Moins de puissance : il faut cuire plus longtemps.", "Un four moins puissant chauffe moins vite."));
    it.push(qcm(`Le four fait ${A + 100} W alors que la recette est prévue pour ${A} W. Le temps de cuisson doit…`, "diminuer", ["augmenter", "rester le même"], "Plus de puissance : il faut cuire moins longtemps.", "Un four plus puissant chauffe plus vite."));
    return it;
  };

  // --- Nombres et calculs ---------------------------------------------------------
  GEN.fractions = () => {
    const it = [];
    const irr = () => { let p, q; do { q = rnd(3, 9); p = rnd(1, q - 1); } while (gcd(p, q) !== 1); return [p, q]; };
    let [p, q] = irr(), k = rnd(2, 5);
    it.push(frac(`Simplifie la fraction ${p * k}/${q * k} (écris la fraction irréductible).`, p * k, q * k, `On divise le haut et le bas par ${k} : ${p}/${q}.`, "Cherche un nombre qui divise le haut ET le bas."));
    const d = rnd(6, 10), a = rnd(1, 3), b = rnd(1, 3);
    it.push(frac(`Une tablette est partagée en ${d} carrés égaux. Tom en mange ${a}, Léa en mange ${b}. Quelle fraction de la tablette ont-ils mangée ensemble ? (irréductible)`, a + b, d, `${a}/${d} + ${b}/${d} = ${a + b}/${d}, puis on simplifie.`, "Même dénominateur : on additionne seulement les numérateurs."));
    const couples = [[1, 2, 1, 4], [2, 3, 1, 6], [1, 4, 3, 8], [1, 3, 1, 6], [3, 4, 1, 8], [2, 5, 1, 10]];
    let [n1, d1, n2, d2] = pick(couples);
    it.push(frac(`Calcule ${n1}/${d1} + ${n2}/${d2} (fraction irréductible).`, n1 * (d2 / d1) + n2, d2, `On met au même dénominateur ${d2} : ${n1 * (d2 / d1)}/${d2} + ${n2}/${d2}.`, "Mets les deux fractions au même dénominateur avant d’additionner."));
    [n1, d1, n2, d2] = pick([[3, 4, 1, 8], [5, 6, 1, 3], [7, 10, 1, 5], [1, 2, 1, 6]]);
    const Dsub = d1 * d2 / gcd(d1, d2);
    it.push(frac(`Calcule ${n1}/${d1} − ${n2}/${d2} (fraction irréductible).`, n1 * (Dsub / d1) - n2 * (Dsub / d2), Dsub, `Dénominateur commun ${Dsub} : ${n1 * (Dsub / d1)}/${Dsub} − ${n2 * (Dsub / d2)}/${Dsub}.`, "Même dénominateur d’abord, puis on soustrait les numérateurs."));
    [p, q] = irr(); const N = q * rnd(2, 6);
    it.push(num(`Calcule ${p}/${q} de ${N}.`, N / q * p, { indice: `Divise ${N} par ${q}, puis multiplie par ${p}.`, expl: `${N} ÷ ${q} = ${N / q}, puis × ${p} = ${N / q * p}.` }));
    const cock = pick([[1, 2, 1, 4], [1, 3, 1, 2], [1, 4, 2, 5], [1, 5, 1, 2]]);
    const D = cock[1] * cock[3] / gcd(cock[1], cock[3]);
    it.push(frac(`Un cocktail contient ${cock[0]}/${cock[1]} de jus d’orange et ${cock[2]}/${cock[3]} de jus de pomme, le reste est de l’ananas. Quelle fraction est de l’ananas ?`, D - cock[0] * (D / cock[1]) - cock[2] * (D / cock[3]), D, `Le tout vaut ${D}/${D}. On retire ${cock[0] * (D / cock[1])}/${D} et ${cock[2] * (D / cock[3])}/${D}.`, "Le tout, c’est 1 = (dénominateur commun)/(dénominateur commun)."));
    return it;
  };

  GEN.scientifique = () => {
    const mant = () => { let M; do { M = rnd(11, 99); } while (M % 10 === 0); return M; };
    const expo = () => pick([-6, -5, -4, -3, -2, 3, 4, 5, 6, 7]);
    const it = [];
    for (let i = 0; i < 2; i++) {
      const M = mant(), e = expo(), m = fmt(M / 10);
      it.push(qcm(`Écris ${decimal(M, e - 1)} en écriture scientifique.`, `${m} × 10${sup(e)}`, [`${m} × 10${sup(e + 1)}`, `${m} × 10${sup(e - 1)}`, `${M} × 10${sup(e - 1)}`],
        `On place la virgule après le premier chiffre : ${m}, et on compte les rangs : 10${sup(e)}.`, "Un seul chiffre non nul avant la virgule, puis une puissance de 10."));
    }
    for (let i = 0; i < 2; i++) {
      const M = mant(), e = pick([2, 3, 4, 5]), m = fmt(M / 10);
      it.push(qcm(`Écris ${m} × 10${sup(e)} en écriture décimale.`, decimal(M, e - 1), [decimal(M, e), decimal(M, e - 2), decimal(M, -e)],
        `Multiplier par 10${sup(e)}, c’est décaler la virgule de ${e} rangs vers la droite.`, "Un exposant positif rend le nombre plus grand."));
    }
    const e1 = rnd(3, 5), e2 = e1 + 1, a = rnd(5, 9), b = rnd(1, 4);
    it.push(qcm(`Quel nombre est le plus grand : ${a} × 10${sup(e1)} ou ${b} × 10${sup(e2)} ?`, `${b} × 10${sup(e2)}`, [`${a} × 10${sup(e1)}`, "Ils sont égaux"], `On compare d’abord les exposants : ${e2} > ${e1}.`, "Compare d’abord l’exposant de 10, puis le nombre devant."));
    const [e, f, g, u] = melange([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const h = rnd(0, 999) * 10 + u;
    const nb = `${h},${e}${f}${g}`;
    it.push(qcm(`Dans ${nb}, quel est le chiffre des millièmes ?`, String(g), [String(e), String(f), String(u)], "Après la virgule : dixièmes, centièmes, millièmes.", "Le 3e chiffre après la virgule."));
    return it;
  };

  // --- Données ------------------------------------------------------------------------
  GEN.frequences = () => {
    const it = [];
    let b = rnd(2, 6), r = rnd(3, 9), v = rnd(2, 6), j = rnd(1, 4);
    it.push(num(`Une urne contient ${b} boules bleues, ${r} rouges, ${v} vertes et ${j} jaunes. Quel est l’effectif total ?`, b + r + v + j, { indice: "Additionne tous les effectifs.", expl: `${b} + ${r} + ${v} + ${j} = ${b + r + v + j}.` }));
    const tot = pick([10, 20, 25, 50]), vv = rnd(1, tot / 2);
    it.push(num(`Dans une urne de ${tot} boules, ${vv} sont vertes. Quelle est la fréquence des boules vertes (écriture décimale) ?`, arrondi(vv / tot, 4), { tol: 0.0005, indice: "Fréquence = effectif ÷ effectif total.", expl: `${vv} ÷ ${tot} = ${fmt(vv / tot)}.` }));
    for (let i = 0; i < 2; i++) {
      const N = pick([20, 25, 40, 50]);
      const pcts = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80].filter((p) => (N * p) % 100 === 0);
      const pc = pick(pcts), k = N * pc / 100;
      it.push(num(`Dans une classe de ${N} élèves, ${k} sont demi-pensionnaires. Quel pourcentage cela représente-t-il ?`, pc, { unite: "%", indice: "Calcule la fréquence puis multiplie par 100.", expl: `${k} ÷ ${N} = ${fmt(k / N)}, soit ${pc} %.` }));
    }
    const m = pick([20, 25, 30, 40, 50, 60]);
    it.push(num(`Des céréales contiennent 82 g de glucides pour 100 g. Combien de glucides dans un bol de ${m} g ?`, arrondi(82 * m / 100, 2), { unite: "g", indice: "Proportionnalité : pour 1 g, 82 ÷ 100.", expl: `82 × ${m} ÷ 100 = ${fmt(82 * m / 100)} g.` }));
    const e = [rnd(2, 6), rnd(3, 8), rnd(4, 9)], T = e[0] + e[1] + e[2], pc = e[1] * 100 / T;
    it.push(num(`Trois choix de collation : ${e[0]}, ${e[1]} et ${e[2]} élèves. Quel pourcentage a choisi la deuxième (arrondi à l’unité) ?`, Math.round(pc), { unite: "%", tol: 1, indice: "Effectif total d’abord : " + T + ".", expl: `${e[1]} ÷ ${T} × 100 ≈ ${Math.round(pc)} %.` }));
    return it;
  };

  GEN.indicateurs = () => {
    const it = [];
    const liste = (n, lo, hi, multiple) => {
      for (let essai = 0; essai < 200; essai++) {
        const L = Array.from({ length: n }, () => rnd(lo, hi));
        if (!multiple || L.reduce((s, x) => s + x, 0) % n === 0) return L;
      }
      return Array.from({ length: n }, () => lo);
    };
    for (let i = 0; i < 2; i++) {
      const n = pick([4, 5, 6]), L = liste(n, 5, 18, true);
      it.push(num(`Notes d’un élève : ${L.join(" ; ")}. Quelle est la moyenne ?`, L.reduce((s, x) => s + x, 0) / n, { meta: { L }, indice: "Moyenne = somme ÷ nombre de valeurs.", expl: `Somme : ${L.reduce((s, x) => s + x, 0)} ; ${L.reduce((s, x) => s + x, 0)} ÷ ${n} = ${L.reduce((s, x) => s + x, 0) / n}.` }));
    }
    for (let i = 0; i < 2; i++) {
      const n = i ? 6 : 5, L = liste(n, 1000, 3500).map((x) => Math.round(x / 50) * 50), S = [...L].sort((a, b) => a - b);
      const med = n % 2 ? S[(n - 1) / 2] : (S[n / 2 - 1] + S[n / 2]) / 2;
      it.push(num(`Salaires (en €) : ${L.map(fmt).join(" ; ")}. Quel est le salaire médian ?`, med, { unite: "€", meta: { L }, indice: "Range d’abord les valeurs dans l’ordre croissant.", expl: `Dans l’ordre : ${S.map(fmt).join(" ; ")}. ${n % 2 ? "La valeur du milieu est " + fmt(med) : "La médiane est la moyenne des deux valeurs du milieu : " + fmt(med)} €.` }));
    }
    const L = liste(6, 3, 19);
    it.push(num(`Températures relevées : ${L.join(" ; ")}. Quelle est l’étendue ?`, Math.max(...L) - Math.min(...L), { meta: { L }, indice: "Étendue = plus grande valeur − plus petite valeur.", expl: `${Math.max(...L)} − ${Math.min(...L)} = ${Math.max(...L) - Math.min(...L)}.` }));
    const notes = [8, 10, 12, 14], eff = [rnd(1, 4), rnd(2, 6), rnd(2, 6), rnd(1, 4)], T = eff.reduce((s, x) => s + x, 0);
    const moy = notes.reduce((s, x, i) => s + x * eff[i], 0) / T;
    it.push(num(`Diagramme en bâtons : ${eff[0]} élèves ont ${notes[0]}, ${eff[1]} ont ${notes[1]}, ${eff[2]} ont ${notes[2]}, ${eff[3]} ont ${notes[3]}. Quelle est la note moyenne (arrondie au dixième) ?`, arrondi(moy, 1), { tol: 0.05, indice: `Effectif total : ${T}. Multiplie chaque note par son effectif.`, expl: `Somme : ${notes.reduce((s, x, i) => s + x * eff[i], 0)} ; ÷ ${T} ≈ ${fmt(arrondi(moy, 1))}.` }));
    return it;
  };

  // --- Résolution de problèmes --------------------------------------------------------------
  GEN.comprendre = () => {
    const mk = [
      () => { const p = rnd(15, 40), e = rnd(8, 15), a = rnd(2, 4), b = rnd(1, 3), c = pick(["bleue", "verte", "rouge"]);
        return { texte: `Un magasin vend des pulls à ${p} € et des écharpes à ${e} €. Léa achète ${a} pulls et ${b} écharpes. Elle possède une carte de fidélité ${c}.`, question: "Combien Léa paie-t-elle ?", autres: ["Combien coûte un pull ?", "Combien Léa a-t-elle de cartes ?", "Combien d’écharpes reste-t-il ?"], donnees: [`le prix d’un pull (${p} €)`, `le prix d’une écharpe (${e} €)`, `le nombre de pulls (${a})`], inutile: `la couleur de la carte de fidélité (${c})` }; },
      () => { const h = pick(["7 h 40", "8 h 15", "6 h 50"]), d = pick([35, 45, 50]), n = rnd(20, 45), nom = pick(["Durand", "Martin", "Leroy"]);
        return { texte: `Un bus part de Vire à ${h}. Il roule ${d} minutes. Il transporte ${n} passagers et son chauffeur s’appelle M. ${nom}.`, question: "À quelle heure le bus arrive-t-il ?", autres: ["Combien de passagers descendent ?", "Quelle distance le bus parcourt-il ?", "Combien coûte le trajet ?"], donnees: [`l’heure de départ (${h})`, `la durée du trajet (${d} min)`, `la ville de départ (Vire)`], inutile: `le nom du chauffeur (M. ${nom})` }; },
      () => { const n = rnd(6, 14), m = pick([60, 80, 120]), age = rnd(30, 58);
        return { texte: `Un camion transporte ${n} palettes de ${m} kg chacune. Son chauffeur a ${age} ans.`, question: "Quelle est la masse totale transportée ?", autres: ["Quel âge a le chauffeur ?", "Combien de palettes reste-t-il ?", "Quelle distance le camion parcourt-il ?"], donnees: [`le nombre de palettes (${n})`, `la masse d’une palette (${m} kg)`, `le fait que les palettes sont identiques`], inutile: `l’âge du chauffeur (${age} ans)` }; },
      () => { const L = rnd(6, 12), l = rnd(4, 8), f = rnd(2, 5);
        return { texte: `Une salle mesure ${L} m de long et ${l} m de large. Elle a ${f} fenêtres. On veut carreler le sol.`, question: "Quelle est l’aire du sol à carreler ?", autres: ["Quel est le prix d’une fenêtre ?", "Quelle est la hauteur de la salle ?", "Combien de fenêtres faut-il ouvrir ?"], donnees: [`la longueur (${L} m)`, `la largeur (${l} m)`, `le fait qu’on carrelle le sol`], inutile: `le nombre de fenêtres (${f})` }; }
    ];
    const it = [];
    melange(mk).slice(0, 3).forEach((f) => {
      const s = f();
      it.push(qcm(`${s.texte} Quelle information est inutile pour répondre ?`, s.inutile, s.donnees, "Cette information ne sert pas à calculer ce qu’on cherche.", "Pour chaque information, demande-toi : en ai-je besoin pour calculer ?"));
      it.push(qcm(`${s.texte} Quelle est la question posée dans ce problème, si on cherche à calculer ?`, s.question, s.autres, "La question est ce qu’on cherche : c’est elle qui guide les calculs.", "Cherche la phrase qui demande un résultat."));
    });
    return melange(it);
  };

  GEN.modeliser = () => {
    const it = [];
    const T1 = rnd(20, 50) * 2, k1 = rnd(2, 5) * 2;
    it.push(qcm(`Deux frères ont ${T1} billes. Paul en a ${k1} de plus que Hugo. On note x le nombre de billes d’Hugo. Quelle équation traduit le problème ?`, `2x + ${k1} = ${T1}`, [`x + ${k1} = ${T1}`, `2x − ${k1} = ${T1}`, `x + ${k1}x = ${T1}`], `Hugo : x ; Paul : x + ${k1}. Ensemble : x + (x + ${k1}) = 2x + ${k1}.`, "Dessine deux barres : une pour Hugo, une un peu plus longue pour Paul."));
    it.push(qcm(`Dans le problème des billes (Paul en a ${k1} de plus que Hugo), on pose l’équation 2x + ${k1} = ${T1}. Que représente x ?`, "le nombre de billes d’Hugo", ["le nombre de billes de Paul", `le total de billes (${T1})`, `la différence entre les deux (${k1})`], `Dans « x + (x + ${k1}) », le premier x est Hugo et x + ${k1} est Paul.`, "Qui a « x » et qui a « x + " + k1 + " » ?"));
    const k2 = rnd(3, 8), T2 = rnd(20, 40) * 2 - k2 + (k2 % 2);
    it.push(qcm(`Marie a ${k2} ans de plus que sa sœur. À elles deux, elles ont ${T2 + k2 * 0} ans. On note x l’âge de la sœur. Quelle équation ?`, `x + (x + ${k2}) = ${T2}`, [`x + ${k2} = ${T2}`, `x × ${k2} = ${T2}`, `x − ${k2} = ${T2}`], `Sœur : x ; Marie : x + ${k2} ; total : x + (x + ${k2}).`, "Écris l’âge de chacune avec x."));
    const k3 = rnd(2, 6), P = 4 * rnd(5, 12) + 2 * k3;
    it.push(qcm(`Un rectangle a un périmètre de ${P} cm. Sa longueur dépasse sa largeur de ${k3} cm. On note x la largeur. Quelle équation ?`, `2x + 2(x + ${k3}) = ${P}`, [`x + x + ${k3} = ${P}`, `2x + ${k3} = ${P}`, `x(x + ${k3}) = ${P}`], `Longueur : x + ${k3}. Périmètre : 2 × largeur + 2 × longueur.`, "Le périmètre, c’est 2 largeurs + 2 longueurs."));
    const k4 = rnd(1, 3);
    it.push(qcm(`Un cahier coûte ${k4} € de plus qu’un stylo. On note x le prix d’un stylo. Quel est le prix de 2 cahiers ?`, `2(x + ${k4})`, [`2x + ${k4}`, `2x`, `x + ${2 * k4}`], `Un cahier : x + ${k4}. Deux cahiers : 2 × (x + ${k4}).`, "Commence par le prix d’un seul cahier."));
    it.push(qcm("Dans un problème, on pose « x = le prix d’une baguette ». Que faut-il toujours faire à la fin ?", "Calculer x, vérifier, puis écrire une phrase réponse", ["Écrire seulement la valeur de x", "Recommencer le problème", "Rien : l’équation suffit"], "On résout, on vérifie dans l’énoncé, puis on répond avec une phrase.", "Une bonne réponse vérifie et répond à la question posée."));
    return it;
  };

  GEN.repondre = () => {
    const it = [];
    const objets = [["cahiers", 1.5], ["stylos", 0.8], ["croissants", 1.1]];
    for (let i = 0; i < 2; i++) {
      const [o, p] = pick(objets), n1 = rnd(2, 4), n2 = rnd(5, 9);
      it.push(qcm(`${n1} ${o} coûtent ${fmt(n1 * p)} €. Combien coûtent ${n2} ${o} ? Choisis la réponse complète et correcte.`, `${n2} ${o} coûtent ${fmt(n2 * p)} €.`,
        [`${n2} ${o} coûtent ${fmt(p)} €.`, `${n2} ${o} coûtent ${fmt(n2 * p)}.`, `${n2} ${o} coûtent ${fmt((n1 + n2) * p)} €.`], `Prix d’un : ${fmt(p)} €, donc ${n2} × ${fmt(p)} = ${fmt(n2 * p)} €. On n’oublie pas l’unité.`, "Une phrase réponse reprend la question et donne l’unité."));
    }
    const v = pick([60, 80, 90]), t = pick([2, 3, 4]);
    it.push(qcm(`Une voiture roule à ${v} km/h pendant ${t} h. Quelle distance parcourt-elle ?`, `Elle parcourt ${v * t} km.`, [`Elle parcourt ${v * t} h.`, `Elle parcourt ${fmt(v / t)} km.`, `Elle parcourt ${v + t} km.`], `Distance = vitesse × temps = ${v} × ${t} = ${v * t} km.`, "Distance = vitesse × temps. L’unité d’une distance est le km."));
    const bank = [
      ["la masse d’un croissant", "60 g", ["60 kg", "6 kg", "600 g"]], ["la hauteur d’une porte", "2 m", ["20 m", "2 cm", "0,2 m"]],
      ["la contenance d’un mug", "250 mL", ["25 L", "2,5 mL", "250 L"]], ["le prix d’une baguette", "1 €", ["10 €", "0,01 €", "100 €"]],
      ["la vitesse d’un vélo en ville", "20 km/h", ["200 km/h", "2 km/h", "2 000 km/h"]], ["la durée d’un film", "1 h 45", ["10 min", "10 h", "3 jours"]]
    ];
    melange(bank).slice(0, 3).forEach(([q, b, a]) => it.push(qcm(`Quelle valeur est vraisemblable pour ${q} ?`, b, a, "On compare avec des objets ou des situations connues : l’ordre de grandeur doit être réaliste.", "Imagine l’objet dans ta main ou la situation dans la vie.")));
    return it;
  };

  // --- Parcours complémentaire : homothétie ---------------------------------------------------
  GEN.homothetie = () => {
    const it = [];
    let k = pick([2, 3, 1.5, 2.5]), L = pick([4, 6, 8, 10]);
    it.push(num(`Un rectangle est agrandi avec un rapport ${fmt(k)}. Sa longueur de ${L} cm devient…`, arrondi(L * k, 2), { unite: "cm", indice: "Les longueurs sont multipliées par le rapport.", expl: `${L} × ${fmt(k)} = ${fmt(L * k)} cm.` }));
    const r = pick([0.5, 0.25]), L2 = pick([12, 16, 20, 24]);
    it.push(num(`Une figure est réduite avec un rapport ${fmt(r)}. Un côté de ${L2} cm devient…`, arrondi(L2 * r, 2), { unite: "cm", indice: "Un rapport inférieur à 1 réduit la figure.", expl: `${L2} × ${fmt(r)} = ${fmt(L2 * r)} cm.` }));
    const c = rnd(2, 5), k2 = pick([2, 3]);
    it.push(num(`Un carré de côté ${c} cm est agrandi avec un rapport ${k2}. Quelle est la nouvelle aire ?`, (c * k2) * (c * k2), { unite: "cm²", indice: "Calcule d’abord le nouveau côté, puis l’aire.", expl: `Nouveau côté : ${c * k2} cm. Aire : ${c * k2} × ${c * k2} = ${(c * k2) * (c * k2)} cm².` }));
    const k3 = pick([3, 4, 5]);
    it.push(qcm(`On agrandit un rectangle avec un rapport ${k3}. Par combien son aire est-elle multipliée ?`, String(k3 * k3), [String(k3), String(2 * k3), String(k3 * k3 * k3)], `L’aire est multipliée par le carré du rapport : ${k3}² = ${k3 * k3}.`, "L’aire a deux dimensions : longueur et largeur sont toutes les deux multipliées."));
    it.push(qcm("Dans un agrandissement ou une réduction, que devient la mesure d’un angle ?", "elle ne change pas", ["elle est multipliée par le rapport", "elle est multipliée par le carré du rapport", "elle est divisée par le rapport"], "Les angles se conservent : la figure garde la même forme.", "Une photo agrandie a-t-elle des coins plus ouverts ?"));
    const A = pick([5, 8, 12]), k4 = pick([2, 3]);
    it.push(num(`Un triangle a une aire de ${A} cm². Il est agrandi avec un rapport ${k4}. Quelle est la nouvelle aire ?`, A * k4 * k4, { unite: "cm²", indice: "Aire × rapport².", expl: `${A} × ${k4}² = ${A} × ${k4 * k4} = ${A * k4 * k4} cm².` }));
    return it;
  };


  // --- Seconds jeux : compétences les plus fragiles du pôle -----------------------------------
  /** Équations (2) : « Chasse à l’erreur » + x des deux côtés + vérification par substitution. */
  GEN.equations2 = () => {
    const it = [];
    // Trouve l'erreur dans une résolution de ax + b = c
    const erreur = (kind) => {
      const a = rnd(2, 6), x = rnd(2, 9), b = rnd(2, 9), c = a * x + b;
      const L1 = `${a}x + ${b} = ${c}`;
      let L2 = `${a}x = ${c} − ${b}`, L3 = `${a}x = ${c - b}`, L4 = `x = ${c - b} ÷ ${a} = ${x}`, bonne = "Il n’y a pas d’erreur", expl = "Chaque ligne est correcte.";
      if (kind === 2) { L2 = `${a}x = ${c} + ${b}`; L3 = `${a}x = ${c + b}`; L4 = `x = ${c + b} ÷ ${a}`; bonne = "Ligne 2"; expl = `Pour supprimer + ${b}, on le retire des deux côtés : ${c} − ${b}, pas ${c} + ${b}.`; }
      if (kind === 3) { const faux = c - b + (rnd(0, 1) ? 1 : -1) * rnd(1, 3); L3 = `${a}x = ${faux}`; L4 = `x = ${faux} ÷ ${a}`; bonne = "Ligne 3"; expl = `${c} − ${b} = ${c - b}, pas ${faux}.`; }
      if (kind === 4) { L4 = `x = ${c - b} × ${a}`; bonne = "Ligne 4"; expl = `Pour passer de ${a}x à x, on divise par ${a} : ${c - b} ÷ ${a} = ${x}.`; }
      return qcm(`Voici une résolution : ${L1} ; ${L2} ; ${L3} ; ${L4}. Où est l’erreur ?`, bonne, ["Ligne 2", "Ligne 3", "Ligne 4", "Il n’y a pas d’erreur"], expl, "Vérifie chaque ligne l’une après l’autre, en refaisant le calcul.");
    };
    it.push(erreur(2), erreur(pick([3, 4])));
    // Solution ou pas ?
    const a = rnd(2, 6), x = rnd(2, 9), b = rnd(1, 9), ok = Math.random() < 0.5, essai = ok ? x : x + pick([-1, 1, 2]);
    it.push(qcm(`${essai} est-il solution de l’équation ${a}x + ${b} = ${a * x + b} ?`,
      ok ? `Oui : ${a} × ${essai} + ${b} = ${a * essai + b}` : `Non : ${a} × ${essai} + ${b} = ${a * essai + b}, pas ${a * x + b}`,
      [ok ? `Non : ${a} × ${essai} + ${b} ≠ ${a * x + b}` : `Oui : ${a} × ${essai} + ${b} = ${a * x + b}`],
      `On remplace x par ${essai} : ${a * essai + b}. ${ok ? "C’est bien " + (a * x + b) : "Ce n’est pas " + (a * x + b)}.`, "Remplace x par la valeur proposée et calcule le membre de gauche."));
    // x des deux côtés
    for (let i = 0; i < 3; i++) {
      const A = rnd(4, 9), C = rnd(1, A - 2), X = rnd(1, 10), B = rnd(1, 8), D = (A - C) * X + B;
      it.push(num(`Résous : ${A}x + ${B} = ${C}x + ${D}`, X, { meta: { A, B, C, D }, indice: `Regroupe les x du même côté : retire ${C}x des deux côtés.`, expl: `${A}x − ${C}x = ${D} − ${B}, donc ${A - C}x = ${D - B}, et x = ${X}.` }));
    }
    return it;
  };

  /** Pythagore (2) : à la calculatrice, résultats arrondis au dixième, choix de la bonne relation. */
  GEN.pythagore2 = () => {
    const it = [];
    const nonEntier = () => { for (;;) { const a = rnd(3, 12), b = rnd(3, 12); if (!Number.isInteger(Math.sqrt(a * a + b * b)) && a !== b) return [a, b]; } };
    const arr = (v) => Math.round(v * 10) / 10;
    let [a, b] = nonEntier();
    it.push(num(`Un triangle rectangle a deux côtés de l’angle droit de ${a} cm et ${b} cm. Quelle est la longueur de l’hypoténuse, arrondie au dixième ?`, arr(Math.sqrt(a * a + b * b)), { unite: "cm", tol: 0.05, meta: { a, b, h: true }, indice: "Hypoténuse² = a² + b², puis touche √ de la calculatrice.", expl: `${a}² + ${b}² = ${a * a + b * b}, et √${a * a + b * b} ≈ ${fmt(arr(Math.sqrt(a * a + b * b)))} cm.` }));
    [a, b] = nonEntier();
    it.push(num(`Une rampe forme un triangle rectangle avec un sol de ${a} m et une hauteur de ${b} m. Quelle est la longueur de la rampe, arrondie au dixième ?`, arr(Math.sqrt(a * a + b * b)), { unite: "m", tol: 0.05, meta: { a, b, h: true }, indice: "La rampe est l’hypoténuse.", expl: `√(${a}² + ${b}²) = √${a * a + b * b} ≈ ${fmt(arr(Math.sqrt(a * a + b * b)))} m.` }));
    let c, cote;
    for (;;) { c = rnd(8, 15); cote = rnd(3, c - 2); if (!Number.isInteger(Math.sqrt(c * c - cote * cote))) break; }
    it.push(num(`Dans un triangle rectangle, l’hypoténuse mesure ${c} cm et un côté de l’angle droit ${cote} cm. Quelle est la longueur de l’autre côté, arrondie au dixième ?`, arr(Math.sqrt(c * c - cote * cote)), { unite: "cm", tol: 0.05, meta: { a: cote, c, h: false }, indice: "Côté² = hypoténuse² − autre côté².", expl: `${c}² − ${cote}² = ${c * c - cote * cote}, et la racine carrée vaut environ ${fmt(arr(Math.sqrt(c * c - cote * cote)))} cm.` }));
    const w = pick([40, 50, 60, 70]), h = pick([24, 28, 32, 36]);
    it.push(num(`Un écran rectangulaire mesure ${w} cm de large et ${h} cm de haut. Quelle est la longueur de sa diagonale, arrondie au dixième ?`, arr(Math.sqrt(w * w + h * h)), { unite: "cm", tol: 0.05, meta: { a: w, b: h, h: true }, indice: "La diagonale est l’hypoténuse d’un triangle rectangle.", expl: `√(${w}² + ${h}²) = √${w * w + h * h} ≈ ${fmt(arr(Math.sqrt(w * w + h * h)))} cm.` }));
    const L = pick([["E", "F", "G"], ["M", "N", "P"], ["R", "S", "T"], ["A", "B", "C"]]);
    const [P, Q, R] = L;
    it.push(qcm(`Le triangle ${P}${Q}${R} est rectangle en ${Q}. Quelle égalité de Pythagore est correcte ?`, `${P}${R}² = ${P}${Q}² + ${Q}${R}²`,
      [`${P}${Q}² = ${P}${R}² + ${Q}${R}²`, `${Q}${R}² = ${P}${Q}² + ${P}${R}²`, `${P}${R} = ${P}${Q} + ${Q}${R}`], `L’hypoténuse est le côté opposé à l’angle droit : [${P}${R}]. Elle est seule d’un côté de l’égalité.`, "Repère d’abord l’hypoténuse : le côté en face de l’angle droit."));
    const L2 = pick([["K", "L", "M"], ["U", "V", "W"], ["D", "E", "F"]]);
    it.push(qcm(`Le triangle ${L2.join("")} est rectangle en ${L2[2]}. Quel côté est l’hypoténuse ?`, `[${L2[0]}${L2[1]}]`, [`[${L2[1]}${L2[2]}]`, `[${L2[0]}${L2[2]}]`], `L’angle droit est en ${L2[2]} ; l’hypoténuse est le côté qui lui fait face : [${L2[0]}${L2[1]}].`, "Le côté en face de l’angle droit ne touche pas son sommet."));
    return it;
  };

  /** Fractions (2) : comparer, convertir en décimal et en pourcentage, fraction d’une quantité. */
  GEN.fractions2 = () => {
    const it = [];
    for (let i = 0; i < 2; i++) {
      let n1, d1, n2, d2;
      do { d1 = rnd(2, 9); n1 = rnd(1, d1 - 1); d2 = rnd(2, 9); n2 = rnd(1, d2 - 1); } while (n1 * d2 === n2 * d1);
      const g1 = n1 * d2 > n2 * d1;
      it.push(qcm(`Quelle fraction est la plus grande : ${n1}/${d1} ou ${n2}/${d2} ?`, g1 ? `${n1}/${d1}` : `${n2}/${d2}`, [g1 ? `${n2}/${d2}` : `${n1}/${d1}`, "Elles sont égales"],
        `${n1}/${d1} ≈ ${fmt(Math.round(n1 / d1 * 100) / 100)} et ${n2}/${d2} ≈ ${fmt(Math.round(n2 / d2 * 100) / 100)}.`, "Mets-les au même dénominateur, ou calcule chaque fraction en nombre décimal."));
    }
    const dec = pick([[1, 2], [3, 4], [1, 4], [3, 5], [7, 10], [9, 20], [1, 5], [2, 5]]);
    it.push(num(`Écris ${dec[0]}/${dec[1]} en écriture décimale.`, arrondi(dec[0] / dec[1], 4), { indice: "Une fraction est une division : numérateur ÷ dénominateur.", expl: `${dec[0]} ÷ ${dec[1]} = ${fmt(dec[0] / dec[1])}.` }));
    const pc = pick([[1, 4], [2, 5], [3, 20], [7, 10], [3, 4], [4, 5]]);
    it.push(num(`Quel pourcentage représente la fraction ${pc[0]}/${pc[1]} ?`, arrondi(pc[0] * 100 / pc[1], 2), { unite: "%", indice: "Calcule la division puis multiplie par 100.", expl: `${pc[0]} ÷ ${pc[1]} = ${fmt(pc[0] / pc[1])}, soit ${fmt(pc[0] * 100 / pc[1])} %.` }));
    const q = pick([[3, 5, 25], [2, 3, 30], [3, 4, 20], [2, 5, 35], [5, 6, 24]]);
    it.push(num(`Dans une classe de ${q[2]} élèves, ${q[0]}/${q[1]} sont demi-pensionnaires. Combien d’élèves cela représente-t-il ?`, q[2] / q[1] * q[0], { indice: `Divise ${q[2]} par ${q[1]} puis multiplie par ${q[0]}.`, expl: `${q[2]} ÷ ${q[1]} = ${q[2] / q[1]}, puis × ${q[0]} = ${q[2] / q[1] * q[0]}.` }));
    let tot, part2;
    do { tot = pick([40, 60, 80, 100]); const [pn, pd] = pick([[1, 4], [3, 4], [1, 5], [2, 5], [1, 2], [3, 5], [1, 10]]); part2 = tot * pn / pd; } while (!Number.isInteger(part2));
    it.push(frac(`${part2} élèves sur ${tot} font du sport. Quelle fraction de la classe cela représente-t-il ? (irréductible)`, part2, tot, `${part2}/${tot}, simplifiée.`, "Écris la fraction partie/tout puis simplifie."));
    return it;
  };


  // --- Troisième vague : calcul littéral (2), Thalès (2), trigonométrie, arithmétique -----------
  const estPremier = (n) => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
  const facteursPremiers = (n) => { const f = {}; let m = n; for (let d = 2; d * d <= m; d++) while (m % d === 0) { f[d] = (f[d] || 0) + 1; m /= d; } if (m > 1) f[m] = (f[m] || 0) + 1; return f; };
  const ecritureFacteurs = (f) => Object.keys(f).map(Number).sort((a, b) => a - b).map((p) => (f[p] > 1 ? p + sup(f[p]) : String(p))).join(" × ");

  /** Calcul littéral (2) : factoriser, traduire en expression, programmes de calcul. */
  GEN.litteral2 = () => {
    const it = [];
    for (let i = 0; i < 2; i++) {
      const k = rnd(2, 6), a = rnd(1, 5), b = rnd(1, 9);
      it.push(qcm(`Factorise ${lin(k * a, k * b)} en mettant ${k} en facteur.`, `${k}(${lin(a, b)})`, [`${k}(${lin(k * a, k * b)})`, `${k}(${lin(a, k * b)})`, `${k}(${lin(k * a, b)})`],
        `${k} est un facteur commun : ${k} × ${fmt(a === 1 ? 1 : a)}x et ${k} × ${b}. Vérifie en redéveloppant : ${k}(${lin(a, b)}) = ${lin(k * a, k * b)}.`, "Cherche un nombre qui divise les deux termes, puis vérifie en redéveloppant."));
    }
    const traduire = [
      () => { const n = rnd(3, 9); return qcm(`Un cahier coûte x €. Quel est le prix de ${n} cahiers ?`, `${n}x`, [`x + ${n}`, `x ÷ ${n}`, `${n} − x`], `${n} fois le prix d’un cahier : ${n} × x.`, "Plusieurs articles au même prix : on multiplie."); },
      () => { const m = pick([10, 15, 20]), q = pick([2, 3, 4]); return qcm(`Un forfait coûte ${m} € par mois plus ${q} € par Go utilisé. On note x le nombre de Go. Quel est le prix du mois ?`, `${m} + ${q}x`, [`${m}x + ${q}`, `${m + q}x`, `${m} × ${q} + x`], `Une part fixe (${m} €) plus ${q} € pour chaque Go : ${m} + ${q}x.`, "Qu’est-ce qui est fixe ? Qu’est-ce qui dépend de x ?"); },
      () => { const k = rnd(2, 9); return qcm(`Léa a x ans. Sa sœur a ${k} ans de plus qu’elle. Quel est l’âge de sa sœur ?`, `x + ${k}`, [`x − ${k}`, `${k}x`, `${k} − x`], `« ${k} ans de plus » : on ajoute ${k} à x.`, "« De plus » veut dire qu’on ajoute."); },
      () => it_perimetre()
    ];
    const it_perimetre = () => qcm("Un carré a un côté de x cm. Quel est son périmètre ?", "4x", ["x + 4", "x²", "2x"], "Un carré a 4 côtés égaux : 4 × x.", "Combien un carré a-t-il de côtés égaux ?");
    melange(traduire).slice(0, 2).forEach((f) => it.push(f()));
    const m = rnd(2, 6), a = rnd(2, 9);
    it.push(Math.random() < 0.5
      ? qcm(`Programme de calcul : « Pense à un nombre x, multiplie-le par ${m}, puis ajoute ${a}. » Quelle expression obtient-on ?`, `${m}x + ${a}`, [`${m}(x + ${a})`, `${m + a}x`, `x + ${m * a}`], `x × ${m} donne ${m}x, puis on ajoute ${a}.`, "Suis le programme dans l’ordre, étape par étape.")
      : qcm(`Programme de calcul : « Pense à un nombre x, ajoute ${a}, puis multiplie le résultat par ${m}. » Quelle expression obtient-on ?`, `${m}(x + ${a})`, [`${m}x + ${a}`, `${a}(x + ${m})`, `x + ${a} × ${m}`], `On ajoute d’abord : x + ${a}, puis on multiplie tout le résultat : ${m}(x + ${a}). Les parenthèses sont indispensables.`, "Quand on multiplie tout le résultat, il faut des parenthèses."));
    const x = rnd(2, 9), mm = rnd(2, 6), aa = rnd(2, 9);
    it.push(num(`Programme de calcul : « Pense à ${x}, multiplie-le par ${mm}, puis ajoute ${aa}. » Quel est le résultat ?`, x * mm + aa, { indice: "Fais les opérations dans l’ordre du programme.", expl: `${x} × ${mm} = ${x * mm}, puis + ${aa} = ${x * mm + aa}.` }));
    return it;
  };

  /** Thalès (2) : ombres et maquettes. */
  GEN.thales2 = () => {
    const it = [];
    const ombre = () => { const rap = pick([2, 3, 4, 5]), o1 = pick([2, 3, 4]), h1 = pick([1.5, 2, 1, 1.2]); return { rap, o1, h1, o2: o1 * rap, H: arrondi(h1 * rap, 2) }; };
    let o = ombre();
    it.push(num(`À midi, un bâton de ${fmt(o.h1)} m projette une ombre de ${o.o1} m. Au même moment, un arbre projette une ombre de ${o.o2} m. Quelle est la hauteur de l’arbre ?`, o.H, { unite: "m", indice: "Les rayons du soleil sont parallèles : les deux triangles sont en situation de Thalès.", expl: `Rapport des ombres : ${o.o2} ÷ ${o.o1} = ${o.rap}. Hauteur : ${fmt(o.h1)} × ${o.rap} = ${fmt(o.H)} m.` }));
    o = ombre();
    it.push(num(`Un poteau de ${fmt(o.h1)} m projette une ombre de ${o.o1} m. Un immeuble projette au même moment une ombre de ${o.o2} m. Quelle est sa hauteur ?`, o.H, { unite: "m", indice: "Hauteur / ombre est la même pour les deux.", expl: `${o.o2} ÷ ${o.o1} = ${o.rap}, donc ${fmt(o.h1)} × ${o.rap} = ${fmt(o.H)} m.` }));
    const k = pick([2, 3, 4]), a = rnd(2, 5), c = rnd(2, 6);
    it.push(num(`(MN) // (BC). AM = ${a} cm, AB = ${a * k} cm, AN = ${c} cm. Quelle est la longueur AC ?`, c * k, { unite: "cm", meta: { k, a, m: c }, indice: "AM/AB = AN/AC. Cherche le rapport entre AB et AM.", expl: `AB ÷ AM = ${k}, donc AC = ${c} × ${k} = ${c * k} cm.` }));
    const E = pick([20, 25, 50]), H = pick([2, 3, 4]);
    it.push(num(`Une maquette est à l’échelle 1/${E}. Un bâtiment réel mesure ${H} m de haut. Quelle est la hauteur de la maquette en cm ?`, H * 100 / E, { unite: "cm", indice: `${H} m = ${H * 100} cm, puis divise par ${E}.`, expl: `${H * 100} ÷ ${E} = ${fmt(H * 100 / E)} cm.` }));
    it.push(qcm("Pour utiliser le théorème de Thalès dans un triangle, quelle condition est indispensable ?", "Deux droites parallèles", ["Deux droites perpendiculaires", "Un triangle isocèle", "Deux triangles de même aire"], "Thalès s’utilise quand une droite est parallèle à un côté du triangle.", "Pense à la droite (MN) et au côté [BC]."));
    it.push(qcm("(MN) // (BC) avec M sur [AB] et N sur [AC]. Quelle égalité est vraie ?", "AM/AB = MN/BC", ["AM/AB = BC/MN", "AM/MB = MN/BC", "AM/AN = AB/BC"], "Chaque rapport compare une longueur du petit triangle à la longueur correspondante du grand.", "Petit triangle en haut, grand triangle en bas de chaque rapport."));
    return it;
  };

  /** Trigonométrie : choisir la bonne relation, calculer un côté ou un angle (calculatrice en degrés). */
  GEN.trigo = () => {
    const it = [];
    const nom = () => pick([["E", "F", "G"], ["M", "N", "P"], ["R", "S", "T"], ["A", "B", "C"], ["K", "L", "Z"]]);
    const noms = (P, Q, R) => ({ adj: P + Q, opp: Q + R, hyp: P + R });
    const rel = (kind, P, Q, R) => {
      const c = noms(P, Q, R), tous = [["adj", "hyp"], ["opp", "hyp"], ["opp", "adj"], ["hyp", "adj"], ["hyp", "opp"], ["adj", "opp"]];
      const bonne = { cos: ["adj", "hyp"], sin: ["opp", "hyp"], tan: ["opp", "adj"] }[kind];
      const t = (p) => `${kind} = ${c[p[0]]}/${c[p[1]]}`;
      return qcm(`Le triangle ${P}${Q}${R} est rectangle en ${Q}. Pour l’angle en ${P}, quelle égalité est correcte ?`, t(bonne), tous.filter((p) => p.join() !== bonne.join()).map(t),
        `Pour l’angle en ${P} : adjacent = [${c.adj}], opposé = [${c.opp}], hypoténuse = [${c.hyp}]. ${{ cos: "cos = adjacent ÷ hypoténuse", sin: "sin = opposé ÷ hypoténuse", tan: "tan = opposé ÷ adjacent" }[kind]}.`,
        "Adjacent = côté qui touche l’angle (sans être l’hypoténuse). Opposé = côté en face de l’angle.");
    };
    const kinds = melange(["cos", "sin", "tan"]);
    let [P, Q, R] = nom(); it.push(rel(kinds[0], P, Q, R));
    [P, Q, R] = nom(); it.push(rel(kinds[1], P, Q, R));
    const sc = pick([
      ["Je connais l’hypoténuse et l’angle, je cherche le côté adjacent.", "le cosinus"],
      ["Je connais l’hypoténuse et l’angle, je cherche le côté opposé.", "le sinus"],
      ["Je connais le côté adjacent et l’angle, je cherche le côté opposé.", "la tangente"],
      ["Je connais le côté opposé et l’hypoténuse, je cherche l’angle.", "le sinus"]
    ]);
    it.push(qcm(`${sc[0]} Quelle relation dois-je utiliser ?`, sc[1], ["le cosinus", "le sinus", "la tangente"].filter((x) => x !== sc[1]), "On choisit la relation qui contient les deux côtés concernés (ou le côté et l’angle).", "Écris : je connais …, je cherche …, donc j’utilise …"));
    const ang = () => pick([20, 25, 30, 35, 40, 45, 50, 55, 60]), rad = (d) => d * Math.PI / 180;
    let A1 = ang(), H = pick([8, 10, 12, 15, 20]);
    it.push(num(`Dans un triangle rectangle, l’hypoténuse mesure ${H} cm et un angle aigu mesure ${A1}°. Quelle est la longueur du côté opposé à cet angle, arrondie au dixième ?`, Math.round(H * Math.sin(rad(A1)) * 10) / 10, { unite: "cm", tol: 0.05, meta: { op: "sin", H, ang: A1 }, indice: "sin = opposé ÷ hypoténuse, donc opposé = hypoténuse × sin(angle). Calculatrice en degrés.", expl: `${H} × sin(${A1}°) ≈ ${fmt(Math.round(H * Math.sin(rad(A1)) * 10) / 10)} cm.` }));
    A1 = ang(); H = pick([8, 10, 12, 15, 20]);
    it.push(num(`Dans un triangle rectangle, l’hypoténuse mesure ${H} cm et un angle aigu mesure ${A1}°. Quelle est la longueur du côté adjacent à cet angle, arrondie au dixième ?`, Math.round(H * Math.cos(rad(A1)) * 10) / 10, { unite: "cm", tol: 0.05, meta: { op: "cos", H, ang: A1 }, indice: "cos = adjacent ÷ hypoténuse, donc adjacent = hypoténuse × cos(angle).", expl: `${H} × cos(${A1}°) ≈ ${fmt(Math.round(H * Math.cos(rad(A1)) * 10) / 10)} cm.` }));
    const [o, a] = pick([[3, 4], [5, 12], [6, 8], [4, 5], [7, 10], [9, 12]]);
    it.push(num(`Dans un triangle rectangle, le côté opposé à l’angle α mesure ${o} cm et le côté adjacent ${a} cm. Quelle est la mesure de α, arrondie au degré ?`, Math.round(Math.atan(o / a) * 180 / Math.PI), { unite: "°", tol: 0.5, meta: { op: "atan", o, a }, indice: "tan α = opposé ÷ adjacent. Utilise la touche tan⁻¹ de la calculatrice, en degrés.", expl: `tan α = ${o}/${a} ≈ ${fmt(Math.round(o / a * 1000) / 1000)}, donc α ≈ ${Math.round(Math.atan(o / a) * 180 / Math.PI)}°.` }));
    return it;
  };

  /** Arithmétique : divisibilité, nombres premiers, PGCD, décomposition. */
  GEN.arith = () => {
    const it = [];
    const d = pick([3, 9, 4, 5]);
    const crit = { 3: "la somme des chiffres est divisible par 3", 9: "la somme des chiffres est divisible par 9", 4: "le nombre formé par les deux derniers chiffres est divisible par 4", 5: "le chiffre des unités est 0 ou 5" };
    let bonne, autres;
    do { bonne = d * rnd(Math.ceil(100 / d), Math.floor(900 / d)); autres = []; while (autres.length < 3) { const x = rnd(100, 900); if (x % d !== 0 && !autres.includes(x)) autres.push(x); } } while (false);
    it.push(qcm(`Quel nombre est divisible par ${d} ?`, String(bonne), autres.map(String), `${bonne} est divisible par ${d} : ${crit[d]}.`, `Critère de divisibilité par ${d} : ${crit[d]}.`));
    const prem = pick([13, 17, 19, 23, 29, 31, 37, 41, 43, 47]), comp = melange([21, 27, 33, 39, 49, 51, 57, 63, 69, 77, 87, 91]).slice(0, 3);
    it.push(qcm("Quel nombre est premier ?", String(prem), comp.map(String), `${prem} n’a que deux diviseurs : 1 et lui-même. Les autres ont un diviseur de plus (3, 7…).`, "Un nombre premier n’est divisible que par 1 et par lui-même."));
    let g = pick([2, 3, 4, 5, 6, 7, 8, 9]), p1, q1;
    do { p1 = rnd(2, 9); q1 = rnd(2, 9); } while (p1 === q1 || gcd(p1, q1) !== 1);
    it.push(num(`Calcule le PGCD de ${g * p1} et ${g * q1}.`, g, { meta: { a: g * p1, b: g * q1 }, indice: "Cherche le plus grand nombre qui divise les deux (liste leurs diviseurs).", expl: `${g * p1} = ${g} × ${p1} et ${g * q1} = ${g} × ${q1} ; ${p1} et ${q1} n’ont pas d’autre diviseur commun que 1, donc le PGCD est ${g}.` }));
    const n = pick([12, 18, 20, 24, 28, 30, 36]);
    const divs = []; for (let k = 1; k <= n; k++) if (n % k === 0) divs.push(k);
    it.push(num(`Combien le nombre ${n} a-t-il de diviseurs ?`, divs.length, { indice: "Cherche-les par paires : 1 × " + n + ", 2 × …", expl: `Les diviseurs de ${n} sont : ${divs.join(", ")}. Il y en a ${divs.length}.` }));
    const m = pick([12, 18, 20, 24, 30, 36, 40, 45, 50, 60, 72, 75, 90, 100]), f = facteursPremiers(m), bon = ecritureFacteurs(f), plusPetit = Math.min(...Object.keys(f).map(Number));
    const f2 = { ...f }; const premier = Object.keys(f2).map(Number)[0]; f2[premier] = f2[premier] + 1;
    const f3 = { ...f }; const dernier = Object.keys(f3).map(Number).pop(); delete f3[dernier]; f3[dernier === 2 ? 3 : 2] = (f3[dernier === 2 ? 3 : 2] || 0) + 1;
    it.push(qcm(`Décompose ${m} en produit de facteurs premiers.`, bon, [`${plusPetit} × ${m / plusPetit}`, ecritureFacteurs(f2), ecritureFacteurs(f3)], `${m} = ${bon}. Chaque facteur est un nombre premier.`, "Divise par 2 tant que c’est possible, puis par 3, puis par 5…"));
    const [pp, qq] = (() => { let a, b; do { b = rnd(3, 9); a = rnd(1, b - 1); } while (gcd(a, b) !== 1); return [a, b]; })(), kk = rnd(3, 9);
    it.push(frac(`Rends la fraction ${pp * kk}/${qq * kk} irréductible en utilisant le PGCD.`, pp * kk, qq * kk, `PGCD(${pp * kk}, ${qq * kk}) = ${kk}. On divise le haut et le bas par ${kk} : ${pp}/${qq}.`, "Divise le numérateur et le dénominateur par leur PGCD."));
    return it;
  };


  // --- Quatrième vague : proportionnalité (2 jeux), fréquences, indicateurs, vocabulaire ------------
  /** Proportionnalité (2) : reconnaître, compléter un tableau, TVA, vitesse. */
  GEN.proportionnalite2 = () => {
    const it = [];
    const prop = ["Le prix de n baguettes à 0,90 € l’une", "La distance parcourue à vitesse constante selon la durée", "Le prix de n kilos de pommes au prix du kilo", "La quantité de farine selon le nombre de personnes d’une recette"];
    const non = ["La taille d’un enfant selon son âge", "Le prix d’un forfait avec un abonnement fixe de 10 € plus 2 € par Go", "L’aire d’un carré selon la longueur de son côté", "L’âge de Paul selon l’âge de sa sœur"];
    const bonneS = pick(prop);
    it.push(qcm("Quelle situation est une situation de proportionnalité ?", bonneS, melange(non).slice(0, 3), "Dans une situation proportionnelle, si on double une quantité, l’autre double aussi.", "Si je double la quantité de départ, est-ce que l’autre double ?"));
    const tableau = (oui) => {
      const k = pick([2, 3, 4, 1.5, 2.5]), xs = melange([2, 4, 6, 8, 10]).slice(0, 3).sort((a, b) => a - b);
      const ys = xs.map((x) => arrondi(x * k, 2));
      if (!oui) ys[2] = ys[2] + pick([-2, -1, 1, 2]);
      return qcm(`Ce tableau est-il un tableau de proportionnalité ? x : ${xs.join(" ; ")} — y : ${ys.map(fmt).join(" ; ")}`,
        oui ? `Oui, le coefficient est ${fmt(k)}` : "Non, les quotients y ÷ x ne sont pas tous égaux",
        oui ? ["Non, les quotients y ÷ x ne sont pas tous égaux", `Oui, le coefficient est ${fmt(k + 1)}`] : [`Oui, le coefficient est ${fmt(ys[0] / xs[0])}`, "Oui, car y augmente quand x augmente"],
        oui ? `y ÷ x = ${fmt(k)} pour chaque colonne.` : `Les quotients valent ${xs.map((x, i) => fmt(Math.round(ys[i] / x * 100) / 100)).join(" ; ")} : ils ne sont pas tous égaux.`, "Calcule y ÷ x pour chaque colonne : le résultat doit être toujours le même.");
    };
    it.push(tableau(true), tableau(false));
    const k = pick([1.5, 2.5, 3, 4]), xs = [pick([2, 4]), pick([6, 8]), pick([10, 12])];
    it.push(num(`Tableau de proportionnalité : x vaut ${xs[0]} ; ${xs[1]} ; ${xs[2]} et y vaut ${fmt(xs[0] * k)} ; ${fmt(xs[1] * k)} ; ?. Quelle est la valeur qui manque ?`, arrondi(xs[2] * k, 2), { indice: `Cherche d’abord le coefficient : ${fmt(xs[0] * k)} ÷ ${xs[0]}.`, expl: `Coefficient : ${fmt(k)}. ${xs[2]} × ${fmt(k)} = ${fmt(xs[2] * k)}.` }));
    const HT = pick([50, 80, 120, 150, 200]);
    it.push(num(`Un article coûte ${HT} € hors taxe. La TVA est de 20 %. Quel est son prix TTC (toutes taxes comprises) ?`, arrondi(HT * 1.2, 2), { unite: "€", indice: "Ajouter 20 % revient à multiplier par 1,2.", expl: `${HT} × 1,2 = ${fmt(HT * 1.2)} €.` }));
    const v = pick([40, 60, 80, 90]), t = pick([[2, "2 h"], [1.5, "1 h 30 min"], [2.5, "2 h 30 min"], [0.5, "30 min"]]);
    it.push(num(`Un cycliste roule à ${v} km/h de façon constante. Quelle distance parcourt-il en ${t[1]} ?`, arrondi(v * t[0], 2), { unite: "km", indice: "Distance = vitesse × durée (la durée en heures).", expl: `${t[1]} = ${fmt(t[0])} h, donc ${v} × ${fmt(t[0])} = ${fmt(v * t[0])} km.` }));
    return it;
  };

  /** Recette / courses (2) : prix au kilo, adapter, comparer, coût total. */
  GEN.recette2 = () => {
    const it = [];
    const g = pick([200, 250, 300, 400]), pg = pick([1.5, 2, 3, 4.5]);
    it.push(num(`${g} g de fromage coûtent ${fmt(pg * g / 100)} €. Quel est le prix d’un kilo ?`, arrondi(pg * g / 100 * 1000 / g, 2), { unite: "€", indice: "1 kg = 1 000 g : combien de fois la quantité de départ dans 1 000 g ?", expl: `1 000 ÷ ${g} = ${fmt(1000 / g)} fois, donc ${fmt(pg * g / 100)} × ${fmt(1000 / g)} = ${fmt(pg * 10)} €.` }));
    const q = pick([[125, "farine"], [75, "sucre"], [250, "lait"]]), p6 = pick([[6, 18], [6, 9], [4, 10], [2, 6]]);
    it.push(num(`Pour ${p6[0]} crêpes, il faut ${q[0]} ${q[1] === "lait" ? "mL" : "g"} de ${q[1]}. Quelle quantité faut-il pour ${p6[1]} crêpes ?`, arrondi(q[0] * p6[1] / p6[0], 2), { unite: q[1] === "lait" ? "mL" : "g", indice: `Cherche pour 1 crêpe : ${q[0]} ÷ ${p6[0]}.`, expl: `${q[0]} × ${p6[1]} ÷ ${p6[0]} = ${fmt(q[0] * p6[1] / p6[0])}.` }));
    const q2 = pick([[200, "farine"], [120, "beurre"], [80, "sucre"], [400, "lait"]]), n = pick([2, 3, 6, 8]);
    it.push(num(`Une recette pour 4 personnes demande ${q2[0]} ${q2[1] === "lait" ? "mL" : "g"} de ${q2[1]}. Quelle quantité faut-il pour ${n} personnes ?`, arrondi(q2[0] * n / 4, 2), { unite: q2[1] === "lait" ? "mL" : "g", indice: "Pour 1 personne, divise par 4.", expl: `${q2[0]} ÷ 4 = ${fmt(q2[0] / 4)} par personne, donc × ${n} = ${fmt(q2[0] * n / 4)}.` }));
    const k1 = pick([1, 1.2, 1.5]), p1 = pick([3, 4, 5]), k2 = pick([0.5, 0.8, 1]), p2 = pick([6, 8, 10]);
    it.push(num(`Pour un repas, on achète ${fmt(k1)} kg de légumes à ${p1} € le kilo et ${fmt(k2)} kg de fromage à ${p2} € le kilo. Quel est le coût total ?`, arrondi(k1 * p1 + k2 * p2, 2), { unite: "€", indice: "Calcule chaque achat, puis additionne.", expl: `${fmt(k1)} × ${p1} = ${fmt(k1 * p1)} € et ${fmt(k2)} × ${p2} = ${fmt(k2 * p2)} €, soit ${fmt(k1 * p1 + k2 * p2)} €.` }));
    const A = { q: 250, p: pick([1.5, 2]) }, B = { q: 500, p: pick([2.5, 3.5]) };
    const kgA = A.p * 1000 / A.q, kgB = B.p * 1000 / B.q;
    if (Math.abs(kgA - kgB) < 0.01) B.p += 0.5;
    const a = A.p * 1000 / A.q, b = B.p * 1000 / B.q;
    it.push(qcm(`Un paquet de ${A.q} g coûte ${fmt(A.p)} € et un paquet de ${B.q} g coûte ${fmt(B.p)} €. Lequel est le moins cher au kilo ?`, a < b ? `Le paquet de ${A.q} g (${fmt(a)} €/kg)` : `Le paquet de ${B.q} g (${fmt(b)} €/kg)`,
      [a < b ? `Le paquet de ${B.q} g (${fmt(b)} €/kg)` : `Le paquet de ${A.q} g (${fmt(a)} €/kg)`, "Ils coûtent pareil au kilo"], `Prix au kilo : ${fmt(a)} € pour le premier, ${fmt(b)} € pour le second.`, "Ramène chaque prix à 1 kg pour comparer."));
    const pers = pick([[6, 3], [8, 2], [12, 3]]), qq = pick([240, 360, 480]);
    it.push(num(`Pour ${pers[0]} personnes, il faut ${qq} g de riz. Quelle quantité faut-il pour ${pers[1]} personnes ?`, arrondi(qq * pers[1] / pers[0], 2), { unite: "g", indice: "Moins de personnes : moins de riz. Passe par 1 personne.", expl: `${qq} ÷ ${pers[0]} = ${fmt(qq / pers[0])} par personne, × ${pers[1]} = ${fmt(qq * pers[1] / pers[0])} g.` }));
    return it;
  };

  /** Fréquences (2) : lire un tableau d’effectifs. */
  GEN.frequences2 = () => {
    const it = [];
    const sujets = [["Couleur préférée", ["bleu", "vert", "rouge", "noir"]], ["Moyen de transport", ["bus", "vélo", "à pied", "voiture"]], ["Sport pratiqué", ["foot", "danse", "natation", "basket"]]];
    const [titre, mods] = pick(sujets);
    const tot = pick([20, 25, 50]);
    let c; do { c = [rnd(2, tot / 2), rnd(2, tot / 2), rnd(2, tot / 2), 0]; c[3] = tot - c[0] - c[1] - c[2]; } while (c[3] < 2 || new Set(c).size < 4);
    const tableau = `${titre} : ${mods.map((m, i) => `${m} ${c[i]}`).join(", ")}.`;
    const pc = (i) => c[i] * 100 / tot;
    it.push(num(`${tableau} Quel est l’effectif total ?`, tot, { indice: "Additionne tous les effectifs.", expl: `${c.join(" + ")} = ${tot}.` }));
    const i = rnd(0, 3);
    it.push(num(`${tableau} Quelle est la fréquence (en %) de « ${mods[i]} » ?`, pc(i), { unite: "%", indice: `Fréquence = effectif ÷ effectif total, puis × 100.`, expl: `${c[i]} ÷ ${tot} × 100 = ${fmt(pc(i))} %.` }));
    const j = (i + 1) % 4;
    it.push(num(`${tableau} Quelle est la fréquence (en écriture décimale) de « ${mods[j]} » ?`, arrondi(c[j] / tot, 4), { tol: 0.0005, indice: "Divise l’effectif de la modalité par l’effectif total.", expl: `${c[j]} ÷ ${tot} = ${fmt(c[j] / tot)}.` }));
    const mx = c.indexOf(Math.max(...c));
    it.push(qcm(`${tableau} Quelle modalité a la plus grande fréquence ?`, mods[mx], mods.filter((_, k) => k !== mx), `Le plus grand effectif (${c[mx]}) donne la plus grande fréquence.`, "Cherche le plus grand effectif."));
    const N = pick([40, 50, 80, 100, 200]), pcn = pick([10, 20, 25, 30, 50]);
    it.push(num(`Dans un sondage de ${N} personnes, ${pcn} % répondent « oui ». Combien de personnes cela représente-t-il ?`, N * pcn / 100, { indice: `${pcn} % de ${N} = ${N} × ${pcn} ÷ 100.`, expl: `${N} × ${pcn} ÷ 100 = ${fmt(N * pcn / 100)}.` }));
    it.push(qcm("Quelle est la somme de toutes les fréquences d’une série ?", "100 % (ou 1)", ["10 %", "50 %", "Cela dépend de l’effectif total"], "Toutes les fréquences ensemble représentent l’ensemble des données : 100 %.", "Toutes les parts du camembert recollées ensemble forment le tout."));
    return it;
  };

  /** Indicateurs (2) : quel indicateur choisir, médiane avec effectifs, moyenne pondérée, valeur manquante. */
  GEN.indicateurs2 = () => {
    const it = [];
    it.push(qcm("On veut savoir quelle valeur partage la série en deux groupes de même effectif. Quel indicateur choisit-on ?", "La médiane", ["La moyenne", "L’étendue", "Le mode"], "La médiane sépare la série en deux moitiés : autant de valeurs en dessous qu’au-dessus.", "Pense à « la valeur du milieu »."));
    it.push(qcm("On veut savoir quelle pointure de chaussures a été le plus souvent vendue. Quel indicateur choisit-on ?", "Le mode", ["La moyenne", "La médiane", "L’étendue"], "Le mode est la valeur qui revient le plus souvent.", "Cherche la valeur la plus fréquente."));
    const med = () => { const n = 7, L = Array.from({ length: n }, () => rnd(5, 20)), S = [...L].sort((a, b) => a - b); return { L, S, m: S[3] }; };
    const o = med();
    it.push(num(`Notes de 7 élèves : ${o.L.join(" ; ")}. Quelle est la médiane ?`, o.m, { meta: { L: o.L }, indice: "Range les notes dans l’ordre croissant, puis prends celle du milieu.", expl: `Dans l’ordre : ${o.S.join(" ; ")}. La 4e valeur est ${o.m}.` }));
    const notes = [8, 10, 12, 14], eff = [rnd(1, 4), rnd(2, 5), rnd(2, 5), rnd(1, 4)], T = eff.reduce((a, b) => a + b, 0), som = notes.reduce((a, n, i) => a + n * eff[i], 0);
    it.push(num(`Notes d’une classe : ${eff.map((e, i) => `${e} élève${e > 1 ? "s" : ""} à ${notes[i]}`).join(", ")}. Quelle est la moyenne, arrondie au dixième ?`, arrondi(som / T, 1), { tol: 0.05, meta: { notes, eff }, indice: `Multiplie chaque note par son effectif, additionne, puis divise par ${T}.`, expl: `Somme : ${som}. ${som} ÷ ${T} ≈ ${fmt(arrondi(som / T, 1))}.` }));
    let n1, n2, manque, cible;
    do { n1 = rnd(8, 16); n2 = rnd(8, 16); manque = rnd(6, 18); cible = (n1 + n2 + manque) / 3; } while (!Number.isInteger(cible) || cible > 17);
    it.push(num(`Léa a eu ${n1} et ${n2}. Quelle note doit-elle obtenir au prochain devoir pour avoir une moyenne de ${cible} sur 3 notes ?`, manque, { meta: { manque }, indice: `Le total à atteindre est ${cible} × 3.`, expl: `${cible} × 3 = ${cible * 3} ; ${cible * 3} − ${n1} − ${n2} = ${manque}.` }));
    const sal = [1500, 1600, 1700, 1800, 9000];
    it.push(qcm(`Salaires d’une petite entreprise : ${sal.map(fmt).join(" ; ")} €. Quel indicateur décrit le mieux un salaire « habituel » ?`, "La médiane (1700 €)", ["La moyenne (3120 €)", "L’étendue (7500 €)", "Le plus grand salaire"], "Un seul très gros salaire tire la moyenne vers le haut ; la médiane reste représentative.", "Un salaire très élevé change-t-il beaucoup la moyenne ? Et la médiane ?"));
    return it;
  };

  /** Vocabulaire de géométrie (2) : figure mystère, notations, types d’angles. */
  GEN.vocabulaire2 = () => {
    const it = [];
    const FIG = [
      ["un carré", "quatre côtés de même longueur et quatre angles droits"],
      ["un rectangle", "quatre angles droits et deux côtés voisins de longueurs différentes"],
      ["un losange", "quatre côtés de même longueur mais aucun angle droit"],
      ["un parallélogramme", "des côtés opposés parallèles deux à deux, aucun angle droit et deux côtés voisins de longueurs différentes"],
      ["un triangle isocèle", "trois côtés dont exactement deux ont la même longueur"],
      ["un triangle équilatéral", "trois côtés de même longueur"],
      ["un triangle rectangle", "trois côtés et un angle droit"]
    ];
    melange(FIG).slice(0, 3).forEach(([nom, desc]) => it.push(qcm(`Quelle est la figure qui a : ${desc} ?`, nom, melange(FIG.filter((f) => f[0] !== nom)).slice(0, 3).map((f) => f[0]), `C’est ${nom} : ${desc}.`, "Compare les côtés puis les angles de chaque figure proposée.")));
    const NOT = [
      ["Comment note-t-on la droite qui passe par A et B ?", "(AB)", ["[AB]", "[AB)", "AB"]],
      ["Comment note-t-on le segment d’extrémités A et B ?", "[AB]", ["(AB)", "[AB)", "(AB]"]],
      ["Comment note-t-on la demi-droite d’origine A qui passe par B ?", "[AB)", ["(AB)", "[AB]", "(AB]"]],
      ["Comment note-t-on la longueur du segment [AB] ?", "AB", ["(AB)", "[AB]", "[AB)"]],
      ["Que signifie (d) // (d’) ?", "Les droites (d) et (d’) sont parallèles", ["Les droites (d) et (d’) sont perpendiculaires", "Les droites (d) et (d’) se coupent", "Les droites (d) et (d’) ont la même longueur"]],
      ["Que signifie (d) ⊥ (d’) ?", "Les droites (d) et (d’) sont perpendiculaires", ["Les droites (d) et (d’) sont parallèles", "Les droites (d) et (d’) sont égales", "Les droites (d) et (d’) sont courbes"]]
    ];
    melange(NOT).slice(0, 2).forEach(([q, b, o]) => it.push(qcm(q, b, o, `La bonne écriture est : ${b}.`, "Crochets = bout fermé, parenthèses = pas de bout.")));
    const deg = pick([25, 40, 60, 75, 90, 100, 120, 150, 180]);
    const nomAngle = deg < 90 ? "aigu" : deg === 90 ? "droit" : deg < 180 ? "obtus" : "plat";
    it.push(qcm(`Un angle de ${deg}° est…`, `un angle ${nomAngle}`, ["un angle aigu", "un angle droit", "un angle obtus", "un angle plat"].filter((x) => x !== `un angle ${nomAngle}`), `${deg}° ${deg < 90 ? "< 90°" : deg === 90 ? "= 90°" : deg < 180 ? "est entre 90° et 180°" : "= 180°"} : c’est un angle ${nomAngle}.`, "Compare avec l’angle droit (90°) et l’angle plat (180°)."));
    return it;
  };


  // --- Cinquième vague : écriture scientifique (2), périmètres/aires (2), parcours complémentaire --------
  /** Écriture scientifique (2) : reconnaître, comparer, multiplier, ordres de grandeur. */
  GEN.scientifique2 = () => {
    const it = [];
    const mant = () => { let M; do { M = rnd(11, 99); } while (M % 10 === 0); return M; };
    let M = mant(), e = pick([3, 4, 5, 6]);
    const m = fmt(M / 10);
    it.push(qcm("Laquelle de ces écritures est une écriture scientifique ?", `${m} × 10${sup(e)}`, [`${M} × 10${sup(e - 1)}`, `${fmt(M / 100)} × 10${sup(e + 1)}`, `${M * 10} × 10${sup(e - 2)}`],
      `Une écriture scientifique a un seul chiffre non nul avant la virgule : ${m} × 10${sup(e)}.`, "Il faut un nombre compris entre 1 et 10 (10 exclu) devant la puissance de 10."));
    const a1 = rnd(1, 9), b1 = rnd(1, 9), p1 = rnd(2, 3), p2 = p1 + rnd(2, 4);
    it.push(qcm(`Quel nombre est le plus petit : ${a1} × 10${sup(-p1)} ou ${b1} × 10${sup(-p2)} ?`, `${b1} × 10${sup(-p2)}`, [`${a1} × 10${sup(-p1)}`, "Ils sont égaux"],
      `Avec un exposant négatif, plus l’exposant est « négatif », plus le nombre est petit : ${-p2} < ${-p1}.`, "Compare d’abord les exposants. 10⁻⁵ est beaucoup plus petit que 10⁻²."));
    const [x, y] = pick([[2, 3], [2, 4], [3, 3], [1, 5], [2, 2], [3, 2]]), pe = rnd(2, 5), qe = rnd(-3, 4);
    it.push(num(`Calcule (${x} × 10${sup(pe)}) × (${y} × 10${sup(qe)}) et écris le résultat sous la forme ${x * y} × 10^n. Que vaut n ?`, pe + qe, { meta: { p: pe, q: qe }, indice: "On multiplie les nombres ensemble, et on ajoute les exposants : 10ᵃ × 10ᵇ = 10ᵃ⁺ᵇ.", expl: `${x} × ${y} = ${x * y} et ${pe} + (${qe}) = ${pe + qe}.` }));
    M = mant(); e = pick([3, 4, 5, 6, 7]);
    it.push(num(`En écriture scientifique, ${decimal(M, e - 1)} s’écrit ${fmt(M / 10)} × 10^n. Que vaut n ?`, e, { meta: { dec: decimal(M, e - 1), n: e }, indice: "Compte de combien de rangs il faut décaler la virgule pour obtenir un seul chiffre avant la virgule.", expl: `On décale la virgule de ${e} rangs : ${fmt(M / 10)} × 10${sup(e)}.` }));
    const [A, pw] = pick([[227, 6], [384, 3], [150, 6], [778, 5]]);
    it.push(num(`La distance d’une planète au Soleil est de ${A} × 10${sup(pw)} km. En écriture scientifique, cette distance s’écrit ${fmt(A / 100)} × 10^n. Que vaut n ?`, pw + 2, { meta: { A, pw }, indice: `${A} = ${fmt(A / 100)} × 100 = ${fmt(A / 100)} × 10².`, expl: `${A} × 10${sup(pw)} = ${fmt(A / 100)} × 10² × 10${sup(pw)} = ${fmt(A / 100)} × 10${sup(pw + 2)}.` }));
    const v = pick([30, 50, 70, 90]);
    it.push(num(`La distance de freinage sur route sèche est d = k × v², avec k = 4,8 × 10⁻³ (v en km/h, d en m). Quelle est la distance de freinage à ${v} km/h, arrondie au dixième ?`, Math.round(0.0048 * v * v * 10) / 10, { unite: "m", tol: 0.05, meta: { v }, indice: "4,8 × 10⁻³ = 0,0048. Calcule d’abord v², puis multiplie.", expl: `${v}² = ${v * v} et ${v * v} × 0,0048 ≈ ${fmt(Math.round(0.0048 * v * v * 10) / 10)} m.` }));
    return it;
  };

  /** Périmètres et aires (2) : unités, carrelage, peinture, trapèze, figures composées. */
  GEN.perimetreAire2 = () => {
    const it = [];
    it.push(qcm("Quelle unité utilise-t-on pour mesurer une aire ?", "le m²", ["le m", "le m³", "le L"], "Une aire mesure une surface : on utilise des unités de longueur au carré (m², cm²).", "Une surface se compte en carrés."));
    if (Math.random() < 0.5) { const k = pick([2, 3, 0.5, 1.5]); it.push(num(`Convertis ${fmt(k)} m² en cm².`, k * 10000, { unite: "cm²", indice: "1 m² = 100 cm × 100 cm = 10 000 cm².", expl: `${fmt(k)} × 10 000 = ${fmt(k * 10000)} cm².` })); }
    else { const v = pick([5000, 25000, 12000]); it.push(num(`Convertis ${fmt(v)} cm² en m².`, v / 10000, { unite: "m²", indice: "1 m² = 10 000 cm².", expl: `${fmt(v)} ÷ 10 000 = ${fmt(v / 10000)} m².` })); }
    const [L, l] = pick([[3, 2.7], [2.4, 3], [1.8, 2.7], [3.6, 2.7]]);
    it.push(num(`Une pièce rectangulaire mesure ${fmt(L)} m sur ${fmt(l)} m. On la carrèle avec des carreaux de 30 cm sur 30 cm. Combien de carreaux faut-il (sans perte) ?`, Math.round(L * l / 0.09), { indice: "Aire d’un carreau : 0,3 m × 0,3 m = 0,09 m². Divise l’aire de la pièce par celle d’un carreau.", expl: `Pièce : ${fmt(L)} × ${fmt(l)} = ${fmt(Math.round(L * l * 100) / 100)} m². ${fmt(Math.round(L * l * 100) / 100)} ÷ 0,09 = ${Math.round(L * l / 0.09)} carreaux.` }));
    const [w, h] = pick([[4, 2.5], [5, 2], [3, 2.5], [6, 2.5]]), r = pick([5, 8, 10]);
    it.push(num(`Un mur de ${fmt(w)} m sur ${fmt(h)} m doit être peint. Un litre de peinture couvre ${r} m². Combien de litres faut-il ?`, arrondi(w * h / r, 2), { unite: "L", indice: "Calcule l’aire du mur, puis divise par la surface couverte par un litre.", expl: `${fmt(w)} × ${fmt(h)} = ${fmt(w * h)} m², et ${fmt(w * h)} ÷ ${r} = ${fmt(w * h / r)} L.` }));
    if (Math.random() < 0.5) { const b = rnd(5, 12), hh = rnd(3, 8); it.push(num(`Un parallélogramme a une base de ${b} cm et une hauteur de ${hh} cm. Quelle est son aire ?`, b * hh, { unite: "cm²", indice: "Aire du parallélogramme : base × hauteur (la hauteur est perpendiculaire à la base).", expl: `${b} × ${hh} = ${b * hh} cm².` })); }
    else { let B = rnd(8, 14), b = rnd(3, 7), hh = rnd(3, 8); if (((B + b) * hh) % 2) hh++; it.push(num(`Un trapèze a pour grande base ${B} cm, petite base ${b} cm et hauteur ${hh} cm. Quelle est son aire ?`, (B + b) * hh / 2, { unite: "cm²", indice: "Aire du trapèze : (grande base + petite base) × hauteur ÷ 2.", expl: `(${B} + ${b}) × ${hh} ÷ 2 = ${(B + b) * hh / 2} cm².` })); }
    const A = rnd(20, 40), B2 = rnd(10, 20), sd = rnd(2, 5);
    it.push(num(`Un panneau rectangulaire de ${A} cm sur ${B2} cm est percé d’un trou carré de ${sd} cm de côté. Quelle est l’aire de la partie pleine ?`, A * B2 - sd * sd, { unite: "cm²", indice: "Aire du rectangle moins aire du trou.", expl: `${A} × ${B2} − ${sd} × ${sd} = ${A * B2} − ${sd * sd} = ${A * B2 - sd * sd} cm².` }));
    return it;
  };

  /** Équations avancées (parcours complémentaire) : x des deux côtés, solutions négatives ou décimales, équations produits. */
  GEN.equationsAv = () => {
    const it = [];
    const deuxCotes = (neg) => {
      for (;;) {
        const a = rnd(2, 9), c = rnd(1, 8), X = neg ? -rnd(1, 6) : rnd(1, 8), b = rnd(-9, 9);
        if (a === c) continue;
        const d = (a - c) * X + b;
        return num(`Résous : ${lin(a, b)} = ${lin(c, d)}`, X, { meta: { a, b, c, d, X }, indice: `Regroupe les x du même côté : retire ${c}x des deux côtés.`, expl: `${a}x − ${c}x = ${fmt(d)} − (${fmt(b)}), donc ${a - c}x = ${fmt(d - b)}, et x = ${fmt(X)}.` });
      }
    };
    it.push(deuxCotes(false), deuxCotes(true));
    const a = pick([2, 4, 6, 8]), X = pick([0.5, 1.5, 2.5]), b = rnd(1, 9);
    it.push(num(`Résous : ${a}x + ${b} = ${fmt(a * X + b)}`, X, { meta: { a, b, c: 0, d: arrondi(a * X + b, 2), X, dec: true }, indice: "La solution est un nombre décimal : garde la virgule.", expl: `${a}x = ${fmt(a * X + b)} − ${b} = ${fmt(a * X)}, donc x = ${fmt(X)}.` }));
    if (Math.random() < 0.5) {
      const p = rnd(1, 9), q = rnd(1, 9);
      it.push(qcm(`Quelles sont les solutions de (x + ${p})(x − ${q}) = 0 ?`, `−${p} et ${q}`, [`${p} et −${q}`, `−${p} et −${q}`, `${p} et ${q}`], `Un produit est nul si l’un des facteurs est nul : x + ${p} = 0 donne x = −${p}, et x − ${q} = 0 donne x = ${q}.`, "Un produit de facteurs est nul quand l’un des facteurs est nul."));
    } else {
      const k = rnd(2, 4), sv = rnd(1, 4), n = rnd(1, 6);
      it.push(qcm(`Quelles sont les solutions de (${k}x − ${k * sv})(x + ${n}) = 0 ?`, `${sv} et −${n}`, [`−${sv} et ${n}`, `${k * sv} et −${n}`, `${sv} et ${n}`], `${k}x − ${k * sv} = 0 donne x = ${sv}, et x + ${n} = 0 donne x = −${n}.`, "Mets chaque facteur égal à 0 et résous les deux équations."));
    }
    const Xn = -rnd(1, 5), a2 = rnd(2, 6), b2 = rnd(1, 9), faux = Xn + pick([-1, 1, 2]), ok = Math.random() < 0.5, essai = ok ? Xn : faux;
    it.push(qcm(`${fmt(essai)} est-il solution de l’équation ${a2}x + ${b2} = ${fmt(a2 * Xn + b2)} ?`,
      ok ? `Oui : ${a2} × (${fmt(essai)}) + ${b2} = ${fmt(a2 * essai + b2)}` : `Non : ${a2} × (${fmt(essai)}) + ${b2} = ${fmt(a2 * essai + b2)}, pas ${fmt(a2 * Xn + b2)}`,
      [ok ? `Non : ${a2} × (${fmt(essai)}) + ${b2} ≠ ${fmt(a2 * Xn + b2)}` : `Oui : ${a2} × (${fmt(essai)}) + ${b2} = ${fmt(a2 * Xn + b2)}`],
      `On remplace x par ${fmt(essai)} : ${a2} × (${fmt(essai)}) + ${b2} = ${fmt(a2 * essai + b2)}.`, "Remplace x par la valeur proposée en gardant les parenthèses autour du nombre négatif."));
    const a3 = rnd(2, 5), X3 = -rnd(1, 6), b3 = rnd(3, 12);
    it.push(num(`Un nombre multiplié par ${a3}, puis augmenté de ${b3}, donne ${fmt(a3 * X3 + b3)}. Quel est ce nombre ?`, X3, { indice: "Écris l’équation : " + a3 + "x + " + b3 + " = " + fmt(a3 * X3 + b3) + ".", expl: `${a3}x = ${fmt(a3 * X3 + b3)} − ${b3} = ${fmt(a3 * X3)}, donc x = ${fmt(X3)}.` }));
    return it;
  };

  /** Automatismes (parcours complémentaire) : carrés, racines, priorités, relatifs, cible. */
  GEN.automatismes = () => {
    const it = [];
    let n = rnd(11, 15);
    it.push(num(`Calcule : ${n}²`, n * n, { indice: `${n}² = ${n} × ${n}.`, expl: `${n} × ${n} = ${n * n}.` }));
    n = rnd(6, 15);
    it.push(num(`Que vaut √${n * n} ?`, n, { indice: "Quel nombre multiplié par lui-même donne " + n * n + " ?", expl: `${n} × ${n} = ${n * n}, donc √${n * n} = ${n}.` }));
    const a = rnd(2, 9), b = rnd(2, 5), c = rnd(2, 4);
    it.push(num(`Calcule : ${a} + ${b}² × ${c}`, a + b * b * c, { indice: "D’abord la puissance, puis la multiplication, puis l’addition.", expl: `${b}² = ${b * b}, ${b * b} × ${c} = ${b * b * c}, puis + ${a}.` }));
    const r1 = rnd(3, 9), r2 = rnd(3, 9);
    it.push(num(`Calcule : (−${r1}) × ${r2}`, -r1 * r2, { indice: "Négatif × positif = négatif.", expl: `${r1} × ${r2} = ${r1 * r2}, avec le signe moins : −${r1 * r2}.` }));
    const q = rnd(2, 9), d2 = rnd(2, 6);
    it.push(Math.random() < 0.5
      ? num(`Calcule : (−${q * d2}) ÷ (−${d2})`, q, { indice: "Négatif ÷ négatif = positif.", expl: `${q * d2} ÷ ${d2} = ${q}, et deux signes moins donnent un signe plus.` })
      : num(`Calcule : −${q} − (−${d2})`, d2 - q, { indice: "Soustraire un nombre négatif revient à ajouter son opposé.", expl: `−${q} + ${d2} = ${d2 - q}.` }));
    let u, v;
    do { u = rnd(3, 9); v = rnd(3, 9); } while (u === v);
    it.push(qcm(`Quel calcul donne ${u * v} avec les nombres ${u} et ${v} ?`, `${u} × ${v}`, [`${u} + ${v}`, `${u} × ${v} + ${v}`, `${u} × ${v} − ${u}`], `${u} × ${v} = ${u * v}.`, "Essaie chaque calcul proposé."));
    return it;
  };

  /** Raisonnement (parcours complémentaire) : déduire, tester, justifier. */
  GEN.raisonnement = () => {
    const it = [];
    const bb = rnd(3, 9), aa = bb + rnd(4, 15);
    it.push(num(`Deux nombres ont pour somme ${aa + bb} et pour différence ${aa - bb}. Quel est le plus grand des deux ?`, aa, { meta: { aa, bb }, indice: `Si on retire la différence à la somme, on obtient deux fois le plus petit : ${aa + bb} − ${aa - bb}.`, expl: `Le plus petit vaut (${aa + bb} − ${aa - bb}) ÷ 2 = ${bb}, donc le plus grand vaut ${aa}.` }));
    const u0 = rnd(2, 9);
    if (Math.random() < 0.5) { const r = rnd(2, 6), L = [u0, u0 + r, u0 + 2 * r, u0 + 3 * r]; it.push(num(`Continue la suite : ${L.join(" ; ")} ; ?`, u0 + 4 * r, { indice: "Cherche ce qu’on ajoute à chaque fois.", expl: `On ajoute ${r} à chaque terme : ${u0 + 3 * r} + ${r} = ${u0 + 4 * r}.` })); }
    else { const k = pick([2, 3]), L = [u0, u0 * k, u0 * k * k, u0 * k * k * k]; it.push(num(`Continue la suite : ${L.join(" ; ")} ; ?`, u0 * k * k * k * k, { indice: "Cherche par quoi on multiplie à chaque fois.", expl: `On multiplie par ${k} à chaque terme : ${L[3]} × ${k} = ${L[3] * k}.` })); }
    let d1, d2; do { d1 = rnd(1, 9); d2 = rnd(1, 9); } while (d1 === d2);
    it.push(qcm(`Un code à 3 chiffres : « ${d1} est dans le code mais mal placé » et « ${d2} n’est pas dans le code ». Que peut-on dire du chiffre ${d2} ?`, "On peut l’éliminer partout", [`Il est au début du code`, `Il est au milieu du code`, "On ne peut rien dire"], `Si ${d2} n’est pas dans le code, il ne peut être à aucune place.`, "Que veut dire « n’est pas dans le code » ?"));
    const S = pick([15, 18, 21]), x = rnd(3, S / 2 - 1), y = rnd(3, S / 2 - 1);
    it.push(num(`Dans un carré magique, chaque ligne a pour somme ${S}. Une ligne contient ${x}, ${y} et un nombre inconnu. Quel est ce nombre ?`, S - x - y, { indice: "Les trois nombres de la ligne doivent faire " + S + ".", expl: `${S} − ${x} − ${y} = ${S - x - y}.` }));
    const IMPL = [
      ["divisible par 10", "divisible par 5", [40, 70, 120], [15, 35, 25]],
      ["multiple de 4", "pair", [12, 20, 36], [6, 10, 18]],
      ["divisible par 9", "divisible par 3", [18, 27, 45], [6, 12, 15]]
    ];
    const [A, B, oui, non] = pick(IMPL);
    if (Math.random() < 0.5) { const n = pick(oui); it.push(qcm(`Si un nombre est ${A}, alors il est ${B}. Le nombre ${n} est ${A}. Peut-on affirmer qu’il est ${B} ?`, "Oui, c’est certain", ["Non, on ne peut pas l’affirmer", "Oui, mais seulement parfois"], `La règle s’applique : ${n} est ${A}, donc il est ${B}.`, "Applique la règle « si… alors… » dans le bon sens.")); }
    else { const n = pick(non); it.push(qcm(`Si un nombre est ${A}, alors il est ${B}. Le nombre ${n} est ${B}. Peut-on affirmer qu’il est ${A} ?`, "Non, on ne peut pas l’affirmer", ["Oui, c’est certain", "Oui, car la règle marche dans les deux sens"], `${n} est ${B}, mais il n’est pas ${A} : la règle ne marche pas dans l’autre sens.`, "Cherche un nombre qui est " + B + " sans être " + A + ".")); }
    const X = rnd(2, 12), a = rnd(2, 9);
    it.push(num(`Je pense à un nombre. Je le double, j’ajoute ${a}, et je trouve ${2 * X + a}. Quel est ce nombre ?`, X, { indice: "Fais le chemin inverse : retire " + a + ", puis divise par 2.", expl: `${2 * X + a} − ${a} = ${2 * X}, puis ${2 * X} ÷ 2 = ${X}.` }));
    return it;
  };

  /** Vocabulaire mathématique (parcours complémentaire) : le mot juste. */
  GEN.vocabMath = () => {
    const it = [];
    const a = rnd(2, 6), b = rnd(1, 9), c = rnd(10, 30);
    it.push(Math.random() < 0.5
      ? qcm(`${lin(a, b)} est…`, "une expression", ["une équation", "une solution", "un résultat"], "Il n’y a pas de signe « = » : c’est une expression.", "Y a-t-il un signe « = » ?")
      : qcm(`${lin(a, b)} = ${c} est…`, "une équation", ["une expression", "une solution", "une fraction"], "Il y a une égalité avec une inconnue : c’est une équation.", "Y a-t-il un signe « = » et une inconnue ?"));
    const d = rnd(3, 7), k = rnd(3, 9);
    it.push(Math.random() < 0.5
      ? qcm(`${d * k} est un … de ${d}.`, "multiple", ["diviseur", "quotient", "reste"], `${d * k} = ${d} × ${k} : c’est un multiple de ${d}.`, "On trouve un multiple en multipliant.")
      : qcm(`${d} est un … de ${d * k}.`, "diviseur", ["multiple", "produit", "reste"], `${d * k} = ${d} × ${k} : ${d} divise ${d * k}, c’est un diviseur.`, "Un diviseur divise sans reste."));
    const DEF = [
      ["Le côté le plus long d’un triangle rectangle", "l’hypoténuse"], ["La valeur qui partage une série en deux groupes de même effectif", "la médiane"],
      ["Un nombre qui divise un autre nombre sans reste", "un diviseur"], ["La valeur de x qui rend une égalité vraie", "une solution"],
      ["Le résultat d’une multiplication", "un produit"], ["La valeur qui apparaît le plus souvent dans une série", "le mode"]
    ];
    const [dd, mot] = pick(DEF);
    it.push(qcm(`Quel mot correspond à : « ${dd} » ?`, mot, melange(DEF.filter((x) => x[1] !== mot).map((x) => x[1])).slice(0, 3), `C’est ${mot}.`, "Relis la définition en cherchant le mot qui lui correspond."));
    const ops = melange([
      () => { const x = rnd(12, 30), y = rnd(3, 11); return num(`Calcule la différence de ${x} et ${y}.`, x - y, { indice: "La différence est le résultat d’une soustraction.", expl: `${x} − ${y} = ${x - y}.` }); },
      () => { const x = rnd(3, 9), y = rnd(3, 9); return num(`Calcule le produit de ${x} et ${y}.`, x * y, { indice: "Le produit est le résultat d’une multiplication.", expl: `${x} × ${y} = ${x * y}.` }); },
      () => { const x = rnd(3, 9), y = rnd(2, 9); return num(`Calcule le quotient de ${x * y} par ${y}.`, x, { indice: "Le quotient est le résultat d’une division.", expl: `${x * y} ÷ ${y} = ${x}.` }); },
      () => { const x = rnd(12, 30), y = rnd(3, 11); return num(`Calcule la somme de ${x} et ${y}.`, x + y, { indice: "La somme est le résultat d’une addition.", expl: `${x} + ${y} = ${x + y}.` }); }
    ]);
    it.push(ops[0](), ops[1]());
    const aa = rnd(2, 5), bb = rnd(1, 6), xx = rnd(2, 8);
    it.push(Math.random() < 0.5
      ? qcm(`Pour la fonction f(x) = ${lin(aa, bb)}, le nombre ${aa * xx + bb} est… de ${xx}.`, "l’image", ["l’antécédent", "la solution", "le coefficient"], `f(${xx}) = ${aa * xx + bb} : ${aa * xx + bb} est l’image de ${xx}.`, "L’image est le résultat obtenu en appliquant la fonction.")
      : qcm(`Pour la fonction f(x) = ${lin(aa, bb)}, le nombre ${xx} est… de ${aa * xx + bb}.`, "un antécédent", ["l’image", "un coefficient", "un produit"], `f(${xx}) = ${aa * xx + bb} : ${xx} est un antécédent de ${aa * xx + bb}.`, "L’antécédent est le nombre de départ."));
    return it;
  };

  // ==========================================================================
  // CATALOGUE : un jeu par compétence
  // ==========================================================================
  const JEUX_SERIE = [
    { id: "s-priorites", competence: "alg_calcul_numerique", titre: "Le bon ordre", sousTitre: "Priorités opératoires et nombres relatifs", gen: GEN.priorites, consigne: "Réponds par un nombre." },
    { id: "s-litteral", competence: "alg_calcul_litteral", titre: "Lettres en action", sousTitre: "Réduire, développer, remplacer x", gen: GEN.litteral, consigne: "Choisis la bonne écriture, ou réponds par un nombre." },
    { id: "s-equations", competence: "alg_equations", titre: "La balance mystère", sousTitre: "Résoudre des équations du premier degré", gen: GEN.equations, consigne: "Trouve x. Tu peux utiliser un coup de pouce." },
    { id: "s-proportionnalite", competence: "alg_proportionnalite", titre: "Le juste prix", sousTitre: "Quatrième proportionnelle, pourcentages, coefficient", gen: GEN.proportionnalite, consigne: "Réponds par un nombre (la virgule est acceptée)." },
    { id: "s-mise-equation", competence: "alg_mise_en_equation", titre: "Quelle équation ?", sousTitre: "Traduire un énoncé par une équation", gen: GEN.miseEnEquation, consigne: "Choisis l’équation qui traduit l’énoncé." },
    { id: "s-vocabulaire", competence: "geo_vocabulaire", titre: "Le mot juste", sousTitre: "Vocabulaire de géométrie", gen: GEN.vocabulaire, consigne: "Trouve le mot qui correspond à la définition." },
    { id: "s-perimetre-aire", competence: "geo_perimetre_aire", titre: "Tour ou surface ?", sousTitre: "Périmètres et aires des figures usuelles", gen: GEN.perimetreAire, consigne: "Réponds par un nombre. π = 3,14." },
    { id: "s-pythagore", competence: "geo_pythagore", titre: "Chasse à l’hypoténuse", sousTitre: "Théorème de Pythagore", gen: GEN.pythagore, consigne: "Les résultats sont des nombres entiers." },
    { id: "s-thales", competence: "geo_thales", titre: "Agrandir, réduire", sousTitre: "Proportionnalité géométrique et théorème de Thalès", gen: GEN.thales, consigne: "Réponds par un nombre ou choisis la bonne égalité." },
    { id: "s-reperage", competence: "geo_reperage", titre: "Bataille de coordonnées", sousTitre: "Repérage dans le plan", gen: GEN.reperage, consigne: "Lis les coordonnées avec soin : abscisse d’abord, ordonnée ensuite." },
    { id: "s-mesures", competence: "tp_mesures_volumes", titre: "Le verre doseur", sousTitre: "Conversions mL, cL, L, g, kg", gen: GEN.mesures, consigne: "Réponds par un nombre (sans l’unité)." },
    { id: "s-recette", competence: "tp_proportionnalite_recette", titre: "Recette à la carte", sousTitre: "Adapter une recette et calculer son coût", gen: GEN.recette, consigne: "Réponds par un nombre." },
    { id: "s-recipients", competence: "tp_volumes_recipients", titre: "Ça rentre dans le mug ?", sousTitre: "Volumes et contenance des récipients", gen: GEN.recipients, consigne: "1 cm³ = 1 mL. π = 3,14." },
    { id: "s-puissance-temps", competence: "tp_puissance_temps", titre: "Quatre-vingts secondes de plus", sousTitre: "Adapter le temps de cuisson à la puissance", gen: GEN.puissanceTemps, consigne: "Réponds en secondes." },
    { id: "s-fractions", competence: "num_fractions", titre: "Parts de gâteau", sousTitre: "Fractions : parts, simplification, addition", gen: GEN.fractions, consigne: "Écris les fractions sous la forme 3/4, irréductibles." },
    { id: "s-scientifique", competence: "num_scientifique", titre: "Petits et grands nombres", sousTitre: "Écriture scientifique et puissances de 10", gen: GEN.scientifique, consigne: "Choisis la bonne écriture." },
    { id: "s-frequences", competence: "don_frequences", titre: "L’urne et les céréales", sousTitre: "Effectifs, fréquences et pourcentages", gen: GEN.frequences, consigne: "Réponds par un nombre (la virgule est acceptée)." },
    { id: "s-indicateurs", competence: "don_indicateurs", titre: "Moyenne, médiane, étendue", sousTitre: "Indicateurs et lecture de diagrammes", gen: GEN.indicateurs, consigne: "Réponds par un nombre." },
    { id: "s-comprendre", competence: "res_comprendre", titre: "Le détective des énoncés", sousTitre: "Comprendre un énoncé : question et information inutile", gen: GEN.comprendre, consigne: "Lis l’énoncé en entier avant de répondre." },
    { id: "s-modeliser", competence: "res_modeliser", titre: "Du schéma à l’équation", sousTitre: "Choisir l’inconnue et poser l’équation", gen: GEN.modeliser, consigne: "Choisis la bonne proposition." },
    { id: "s-repondre", competence: "res_calculer_repondre", titre: "La phrase réponse", sousTitre: "Calculer, vérifier et répondre", gen: GEN.repondre, consigne: "Choisis la réponse complète et vraisemblable." },
    { id: "s-equations-2", competence: "alg_equations", titre: "Chasse à l’erreur", sousTitre: "Équations : trouver l’erreur, vérifier, x des deux côtés", gen: GEN.equations2, consigne: "Choisis la bonne proposition ou réponds par un nombre." },
    { id: "s-pythagore-2", competence: "geo_pythagore", titre: "Pythagore à la calculatrice", sousTitre: "Résultats arrondis au dixième, choix de la bonne relation", gen: GEN.pythagore2, consigne: "Utilise la touche √ de ta calculatrice. Arrondis au dixième (virgule acceptée)." },
    { id: "s-fractions-2", competence: "num_fractions", titre: "Fractions : comparer et convertir", sousTitre: "Comparer, écrire en décimal et en pourcentage, fraction d’une quantité", gen: GEN.fractions2, consigne: "Réponds par un nombre, une fraction irréductible (3/4) ou choisis la bonne proposition." },
    { id: "s-litteral-2", competence: "alg_calcul_litteral", titre: "Programmes de calcul", sousTitre: "Factoriser, traduire en expression, programmes de calcul", gen: GEN.litteral2, consigne: "Choisis la bonne écriture ou réponds par un nombre." },
    { id: "s-thales-2", competence: "geo_thales", titre: "Ombres et maquettes", sousTitre: "Thalès en situation : ombres, échelles, maquettes", gen: GEN.thales2, consigne: "Réponds par un nombre (la virgule est acceptée) ou choisis la bonne proposition." },
    { id: "s-trigonometrie", competence: "cmp_trigonometrie", titre: "Cosinus, sinus ou tangente ?", sousTitre: "Choisir la bonne relation, calculer un côté ou un angle", gen: GEN.trigo, consigne: "Mets ta calculatrice en mode degrés. Arrondis comme demandé." },
    { id: "s-arithmetique", competence: "cmp_arithmetique", titre: "Diviseurs, premiers et PGCD", sousTitre: "Critères de divisibilité, nombres premiers, PGCD, décomposition", gen: GEN.arith, consigne: "Choisis la bonne proposition ou réponds par un nombre ou une fraction irréductible." },
    { id: "s-proportionnalite-2", competence: "alg_proportionnalite", titre: "Proportionnel ou pas ?", sousTitre: "Reconnaître la proportionnalité, tableaux, TVA, vitesse", gen: GEN.proportionnalite2, consigne: "Choisis la bonne proposition ou réponds par un nombre." },
    { id: "s-recette-2", competence: "tp_proportionnalite_recette", titre: "Au marché", sousTitre: "Prix au kilo, adapter une recette, comparer, coût total", gen: GEN.recette2, consigne: "Réponds par un nombre (la virgule est acceptée) ou choisis la bonne proposition." },
    { id: "s-frequences-2", competence: "don_frequences", titre: "Lire un tableau d’effectifs", sousTitre: "Effectif total, fréquences, pourcentages", gen: GEN.frequences2, consigne: "Lis bien le tableau avant de répondre." },
    { id: "s-indicateurs-2", competence: "don_indicateurs", titre: "Quel indicateur choisir ?", sousTitre: "Médiane, moyenne avec effectifs, valeur manquante", gen: GEN.indicateurs2, consigne: "Choisis la bonne proposition ou réponds par un nombre." },
    { id: "s-vocabulaire-2", competence: "geo_vocabulaire", titre: "La figure mystère", sousTitre: "Figures, notations et types d’angles", gen: GEN.vocabulaire2, consigne: "Choisis la bonne proposition." },
    { id: "s-scientifique-2", competence: "num_scientifique", titre: "Calculer avec les puissances de 10", sousTitre: "Reconnaître, comparer, multiplier, ordres de grandeur", gen: GEN.scientifique2, consigne: "Choisis la bonne proposition ou réponds par un nombre." },
    { id: "s-perimetre-aire-2", competence: "geo_perimetre_aire", titre: "Carreaux, peinture et figures composées", sousTitre: "Unités d’aire, carrelage, peinture, trapèze, figures composées", gen: GEN.perimetreAire2, consigne: "Réponds par un nombre (la virgule est acceptée)." },
    { id: "s-equations-av", competence: "cmp_equations", titre: "Équations costaudes", sousTitre: "x des deux côtés, solutions négatives ou décimales, équations produits", gen: GEN.equationsAv, consigne: "Réponds par un nombre ou choisis la bonne proposition." },
    { id: "s-automatismes", competence: "cmp_automatismes", titre: "Automatismes en rafale", sousTitre: "Carrés, racines, priorités, relatifs", gen: GEN.automatismes, consigne: "Calcule de tête si tu peux, sinon pose le calcul." },
    { id: "s-raisonnement", competence: "cmp_raisonnement", titre: "Cerveau en éveil", sousTitre: "Suites, déductions, carré magique, nombre mystère", gen: GEN.raisonnement, consigne: "Réfléchis avant de répondre : le calcul n’est pas toujours le plus long." },
    { id: "s-vocabulaire-math", competence: "cmp_vocabulaire", titre: "Les mots des maths", sousTitre: "Expression ou équation, multiple ou diviseur, somme, produit, image", gen: GEN.vocabMath, consigne: "Choisis le mot juste ou réponds par un nombre." },
    { id: "s-homothetie", competence: "cmp_homothetie", titre: "Photocopieuse magique", sousTitre: "Homothétie, agrandissement et réduction", gen: GEN.homothetie, consigne: "Réponds par un nombre ou choisis la bonne proposition." }
  ];

  /** Relance le tirage tant que deux questions de la partie sont identiques. */
  JEUX_SERIE.forEach((j) => {
    const brut = j.gen;
    j.gen = function () {
      let items;
      for (let essai = 0; essai < 60; essai++) {
        items = brut();
        const textes = items.slice(0, 6).map((q) => q.texte);
        if (new Set(textes).size === textes.length) return items;
      }
      return items;
    };
  });

  const LIBELLES = {};
  if (typeof PARCOURS_DATA !== "undefined") PARCOURS_DATA.forEach((d) => d.competences.forEach((c) => { LIBELLES[c.id] = c.label; }));
  JEUX_SERIE.forEach((j) => {
    j.source = "Série de jeux du parcours MLDS — compétence : " + (LIBELLES[j.competence] || j.competence) + ". Les valeurs changent à chaque partie. Aucune note : seul ton résultat « du premier coup » est gardé dans ton historique.";
  });

  // ==========================================================================
  // INTERFACE
  // ==========================================================================
  const NB_PAR_PARTIE = 6;

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function bouton(texte, cls, fn) {
    const b = el("button", cls, texte);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }

  function rendreSerie(jeu, onBack) {
    const section = el("section", "serie");
    section.innerHTML = `<h1>${echap(jeu.titre)}</h1><p class="intro">${echap(jeu.sousTitre)} — ${echap(jeu.consigne)}</p>`;
    const zone = el("div", "jeu-bloc serie-zone");
    section.appendChild(zone);
    const pied = el("p", "jeu-source");
    pied.textContent = jeu.source;
    section.appendChild(pied);

    let items, i, bonnes, indices, trace;

    function demarrer() {
      items = jeu.gen().slice(0, NB_PAR_PARTIE);
      i = 0; bonnes = 0; indices = 0; trace = [];
      question();
    }

    function question() {
      const it = items[i];
      zone.innerHTML = "";
      zone.appendChild(el("p", "serie-progres", `Question ${i + 1} sur ${items.length}`));
      const enonce = el("p", "serie-enonce");
      enonce.textContent = it.texte;
      zone.appendChild(enonce);
      const retour = el("div", "serie-retour");
      retour.setAttribute("role", "status");
      retour.setAttribute("aria-live", "polite");
      const actions = el("div", "serie-actions");
      let indiceUtilise = false, repondu = false;

      const finir = (ok, saisie, msg) => {
        if (repondu) return;
        repondu = true;
        if (ok) bonnes++;
        trace.push({ ok: ok ? 1 : 0, indice: indiceUtilise ? 1 : 0 });
        zone.querySelectorAll("button.serie-choix, input.serie-saisie, button.serie-valider").forEach((n) => { n.disabled = true; });
        retour.className = "serie-retour " + (ok ? "serie-ok" : "serie-ko");
        retour.innerHTML = `<strong>${ok ? "✓ Bien joué." : "✗ Pas tout à fait."}</strong> ` +
          (ok ? "" : `La bonne réponse : <strong>${echap(reponseTexte(it))}</strong>. `) + (msg ? echap(msg) + " " : "") + (it.expl ? `<span class="serie-expl">${echap(it.expl)}</span>` : "");
        const suite = bouton(i + 1 < items.length ? "Question suivante →" : "Voir mon bilan →", "primary", () => { i++; if (i < items.length) question(); else bilan(); });
        actions.appendChild(suite);
        suite.focus();
      };

      if (it.type === "qcm") {
        const grille = el("div", "serie-choix-grille");
        melange([it.bonne, ...it.autres]).forEach((c) => {
          const b = bouton(c, "secondary serie-choix", () => finir(c === it.bonne, c));
          grille.appendChild(b);
        });
        zone.appendChild(grille);
      } else {
        const ligne = el("div", "serie-ligne");
        const champ = el("input", "jeu-input serie-saisie");
        champ.type = "text";
        champ.inputMode = it.type === "frac" ? "text" : "decimal";
        champ.autocomplete = "off";
        champ.setAttribute("aria-label", "Ta réponse");
        const valider = bouton("Valider", "primary serie-valider", () => {
          if (!champ.value.trim()) { retour.className = "serie-retour"; retour.textContent = "Écris ta réponse avant de valider."; champ.focus(); return; }
          const r = verifier(it, champ.value);
          finir(r.ok, champ.value, r.msg);
        });
        champ.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); valider.click(); } });
        ligne.appendChild(champ);
        if (it.unite) ligne.appendChild(el("span", "serie-unite", echap(it.unite)));
        ligne.appendChild(valider);
        zone.appendChild(ligne);
        setTimeout(() => champ.focus(), 0);
      }

      if (it.indice) {
        const bi = bouton("💡 Un coup de pouce", "secondary serie-indice", () => {
          if (indiceUtilise) return;
          indiceUtilise = true; indices++;
          bi.disabled = true;
          const p = el("p", "serie-coup");
          p.textContent = "Coup de pouce : " + it.indice;
          zone.insertBefore(p, retour);
        });
        actions.appendChild(bi);
      }
      zone.appendChild(retour);
      zone.appendChild(actions);
    }

    function bilan() {
      const total = items.length;
      zone.innerHTML = "";
      const pc = bonnes / total;
      const msg = pc >= 0.8 ? "Très bien : cette compétence est bien installée." : pc >= 0.5 ? "C’est en bonne voie : une autre partie te fera progresser." : "Ce n’est pas encore sûr, et c’est normal : reprends avec les coups de pouce.";
      zone.appendChild(el("h2", "serie-bilan", `${bonnes} bonne${bonnes > 1 ? "s" : ""} réponse${bonnes > 1 ? "s" : ""} sur ${total} du premier coup`));
      zone.appendChild(el("p", "", echap(msg) + (indices ? ` (${indices} coup${indices > 1 ? "s" : ""} de pouce utilisé${indices > 1 ? "s" : ""})` : "")));
      const statut = el("p", "serie-statut");
      statut.setAttribute("role", "status");
      zone.appendChild(statut);
      const cloud = window.MLDSCloud || null;
      if (cloud && cloud.session()) {
        statut.textContent = "Ajout à ton historique…";
        cloud.enregistrer("atelier", "jeu-" + jeu.id, "Jeu : " + jeu.titre, bonnes, total, { q: trace, indices, competence: jeu.competence }).then((ok) => {
          statut.textContent = ok ? "Ce résultat est ajouté à ton historique." : "Impossible d’enregistrer ce résultat pour le moment. Ton travail reste valable.";
        });
      } else if (cloud && cloud.disponible() && cloud.modePole()) {
        statut.textContent = "Ce résultat n’est PAS enregistré : identifie-toi (prénom et nom) pour suivre ta progression.";
      }
      const actions = el("div", "serie-actions");
      actions.appendChild(bouton("Rejouer avec de nouvelles valeurs", "primary", demarrer));
      actions.appendChild(bouton("← Retour aux jeux", "secondary", onBack));
      zone.appendChild(actions);
    }

    demarrer();
    return section;
  }


  // ==========================================================================
  // JEUX CONSEILLÉS (élèves du pôle) : calculés à partir du POSITIONNEMENT INITIAL
  // ==========================================================================
  /**
   * À partir des niveaux du premier positionnement ({ competence: "rouge"|"orange"|"vert" }),
   * liste les compétences qui demandent le plus d’entraînement et les jeux associés.
   * « aDecouvrir » = non maîtrisées (rouge), « aConsolider » = fragiles (orange).
   * Aucun classement par score, aucun délai : l’élève choisit à son rythme.
   */
  function conseils(niveaux) {
    const sortie = { aDecouvrir: [], aConsolider: [], maitrisees: 0, evaluees: 0 };
    if (!niveaux || typeof PARCOURS_DATA === "undefined") return sortie;
    PARCOURS_DATA.forEach((d) => d.competences.forEach((c) => {
      const n = niveaux[c.id];
      if (!n) return;
      sortie.evaluees++;
      if (n === "vert") { sortie.maitrisees++; return; }
      const ids = [];
      ["remobilisation", "consolidation"].forEach((t) => ((c.modules && c.modules[t] && c.modules[t].jeux) || []).forEach((id) => { if (!ids.includes(id)) ids.push(id); }));
      ids.sort((a, b) => (b.startsWith("s-") ? 1 : 0) - (a.startsWith("s-") ? 1 : 0));
      const jeux = ids.map((id) => (typeof JEUX_LISTE !== "undefined" ? JEUX_LISTE.find((j) => j.id === id) : null)).filter(Boolean).map((j) => ({ id: j.id, titre: j.titre }));
      if (!jeux.length) return;
      (n === "rouge" ? sortie.aDecouvrir : sortie.aConsolider).push({ id: c.id, label: c.label, jeux });
    }));
    return sortie;
  }

  /** Bloc « Des jeux pour toi » (élèves du pôle connectés). ouvrir(id) ouvre un jeu. Retourne null hors pôle. */
  function blocConseils(ouvrir) {
    const cloud = window.MLDSCloud || null;
    const session = cloud && cloud.session ? cloud.session() : null;
    if (!session || !session.pole) return null;
    const sec = el("section", "conseils");
    sec.setAttribute("aria-labelledby", "conseils-titre");
    sec.innerHTML = `<h2 id="conseils-titre">🎯 Des jeux pour toi, à ton rythme</h2>`;
    const corps = el("div", "conseils-corps", "<p>Je cherche les jeux qui te conviennent…</p>");
    sec.appendChild(corps);
    cloud.positionnementInitial().then((init) => {
      corps.innerHTML = "";
      if (!init || !init.niveaux) {
        corps.appendChild(el("p", "", "Fais d’abord ton positionnement : je te proposerai ensuite les jeux qui correspondent à ce que tu veux travailler."));
        return;
      }
      const c = conseils(init.niveaux);
      const date = new Date(init.date);
      const quand = isNaN(date) ? "" : " du " + date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
      corps.appendChild(el("p", "", `Ces jeux correspondent aux compétences qui demandaient le plus d’entraînement à ton premier positionnement${echap(quand)}. Choisis ceux que tu veux, dans l’ordre que tu veux : il n’y a ni note ni limite de temps.`));
      const groupe = (titre, liste) => {
        if (!liste.length) return;
        const g = el("div", "conseils-groupe");
        g.appendChild(el("h3", "", echap(titre)));
        liste.forEach((comp) => {
          const ligne = el("div", "conseils-ligne");
          ligne.appendChild(el("p", "conseils-comp", echap(comp.label)));
          const btns = el("div", "conseils-jeux");
          comp.jeux.forEach((j) => btns.appendChild(bouton("🎲 " + j.titre, "secondary", () => ouvrir(j.id))));
          ligne.appendChild(btns);
          g.appendChild(ligne);
        });
        corps.appendChild(g);
      };
      groupe("À découvrir en premier", c.aDecouvrir);
      groupe("Pour consolider", c.aConsolider);
      if (!c.aDecouvrir.length && !c.aConsolider.length) corps.appendChild(el("p", "", "Bravo : toutes les compétences évaluées étaient déjà maîtrisées. Tu peux jouer pour le plaisir !"));
    });
    return sec;
  }

  // ==========================================================================
  // ENREGISTREMENT ET RATTACHEMENT AUX MODULES
  // ==========================================================================
  if (typeof JEUX_LISTE !== "undefined" && typeof JEUX_RENDERERS !== "undefined") {
    JEUX_SERIE.forEach((jeu) => {
      if (!JEUX_LISTE.some((j) => j.id === jeu.id)) JEUX_LISTE.push({ id: jeu.id, titre: jeu.titre, sousTitre: jeu.sousTitre, source: jeu.source, competence: jeu.competence });
      JEUX_RENDERERS[jeu.id] = (onBack) => rendreSerie(jeu, onBack);
    });
  }
  if (typeof PARCOURS_DATA !== "undefined") {
    JEUX_SERIE.forEach((jeu) => {
      PARCOURS_DATA.forEach((d) => d.competences.forEach((c) => {
        if (c.id !== jeu.competence) return;
        ["remobilisation", "consolidation"].forEach((type) => {
          const m = c.modules && c.modules[type];
          if (!m) return;
          m.jeux = Array.isArray(m.jeux) ? m.jeux : [];
          if (!m.jeux.includes(jeu.id)) m.jeux.push(jeu.id);
        });
      }));
    });
  }

  window.MLDS_SERIE = { JEUX_SERIE, GEN, conseils, blocConseils, verifier, parseNum, fmt, reponseTexte, decimal, reduire };
})();
