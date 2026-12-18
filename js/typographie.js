/**
 * typographie.js — Typographie mathématique commune (MathiLab + SciLab)
 * ------------------------------------------------------------------
 * 1. Les variables « x » et « y » sont affichées en italique empattée (𝑥, 𝑦),
 *    pour ne plus les confondre avec le signe « × » (multiplication).
 *      - HTML   : <var>x</var> (le texte reste « x » : copier-coller, synthèse
 *                 vocale et lecteurs d'écran ne sont pas perturbés) ;
 *      - SVG    : <tspan font-style="italic"> ;
 *      - canvas : fillText / strokeText interceptés (graphiques dessinés) ;
 *      - <option> : lettres mathématiques Unicode (pas de balisage possible).
 * 2. Nombres affichés : virgule décimale (3,14 et non 3.14) et séparateur de
 *    milliers (1 234 567,89 — espace insécable).
 *
 * Seul l'AFFICHAGE est modifié : les valeurs des champs de saisie, le code
 * (textarea, pre, code) et les calculs ne sont jamais touchés.
 * Zone à exclure : ajouter la classe « no-typo » à un élément.
 *
 * Champs en lecture seule (<input type="text" readonly>) : la valeur AFFICHÉE
 * est formatée (1 234,5) mais `.value` renvoie toujours la valeur brute
 * (1234.5), pour que les calculs et le compte rendu ne soient pas perturbés.
 *
 * Mode manuel : si window.TYPOGRAPHIE_MANUELLE est vrai avant le chargement
 * (cas de js/compte-rendu.js pour les PDF de PyLab, NumWorks, GéoGébra…), le
 * module ne modifie pas la page vivante : seul appliquer(racine) est utilisable.
 *
 * Chargement : <script src="…/js/typographie.js" defer></script>
 * API : window.Typographie.{ appliquer(racine), formaterNombres(texte),
 *       formaterNombre(valeur, decimales), lireNombre(texte), estVariable(texte, i) }
 */
(function () {
  'use strict';

  if (window.Typographie) return;

  const NBSP = '\u00A0';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FAMILLE_VAR =
    '"Cambria Math","STIX Two Math","Latin Modern Math","Times New Roman","Liberation Serif",serif';
  const MATH_ITALIQUE = { x: '\u{1D465}', y: '\u{1D466}', X: '\u{1D44B}', Y: '\u{1D44C}' };

  const LETTRE = /[A-Za-zÀ-ÖØ-öø-ÿŒœ]/;
  const IGNORER =
    'script,style,noscript,textarea,input,pre,code,kbd,samp,var,title,' +
    '[contenteditable]:not([contenteditable="false"]),.no-typo,.code-editeur-python,.cr-code';
  const AVANT_ANNEE = new RegExp(
    '(?:^|[^A-Za-zÀ-ÿ])(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|' +
    'octobre|novembre|décembre|en|depuis|année|décret|loi|session|bac|rentrée|vers|avant|' +
    'après|jusqu\'en)\\s*$|[©°]\\s*$', 'i'
  );

  /* ============================================================
     NOMBRES : virgule décimale + séparateur de milliers
     ============================================================ */

  function formaterNombres(texte) {
    if (!texte || !/\d/.test(texte)) return texte;

    return texte.replace(/\d+(?:[.,]\d+)?/g, (m, off, s) => {
      const av = s[off - 1];
      const ap = s[off + m.length];
      const apres2 = s.substr(off + m.length, 2);

      // Identifiants, versions, codes (E01.1, CO2, id=…), heures, dates, listes « 1.2.3 »
      if (av && (LETTRE.test(av) || /[_.,:\/#@=]/.test(av))) return m;
      if (av && (av === NBSP || av === '\u202F') && /\d/.test(s[off - 2] || '')) return m;
      if (ap === '_' || /^[.,]\d/.test(apres2) || /^:\d/.test(apres2)) return m;

      const idx = m.search(/[.,]/);
      let entier = idx < 0 ? m : m.slice(0, idx);
      const decimales = idx < 0 ? null : m.slice(idx + 1);

      // Numérotation de titre en début de texte (« 2.1 Objectifs ») : on ne touche pas
      if (decimales !== null && /^\s*$/.test(s.slice(0, off)) &&
          entier.length <= 2 && decimales.length <= 2 &&
          /^\s+[A-ZÀ-Ý][a-zà-ÿ]{2,}/.test(s.slice(off + m.length))) return m;

      let grouper = entier.length >= 4 && entier[0] !== '0';

      // Années, dates, références (« en 2026 », « décret 2023-729 ») : pas de séparateur
      if (grouper && decimales === null && entier.length === 4 && +entier >= 1900 && +entier <= 2100) {
        if (AVANT_ANNEE.test(s.slice(Math.max(0, off - 16), off)) ||
            /^[\/-]\d/.test(s.slice(off + 4, off + 6))) grouper = false;
      }

      if (grouper) entier = entier.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
      return decimales === null ? entier : entier + ',' + decimales;
    });
  }

  function formaterNombre(valeur, decimales) {
    const n = Number(valeur);
    if (!Number.isFinite(n)) return String(valeur);
    const brut = decimales === undefined ? String(n) : n.toFixed(decimales);
    return formaterNombres(brut);
  }

  // « 1 234,5 » ou « 1234.5 » → 1234.5 (pour les champs texte et les lectures du DOM)
  function lireNombre(texte) {
    const n = parseFloat(
      String(texte ?? '').replace(/[\s\u00A0\u202F]/g, '').replace(',', '.').replace('\u2212', '-')
    );
    return Number.isFinite(n) ? n : NaN;
  }

  /* ============================================================
     VARIABLES x / y
     ============================================================ */

  const PRONOM_Y = /(?:^|[^A-Za-zÀ-ÿ])(?:il|elle|on|ça|cela|ils|elles|j|n|qu)['’]?\s*$/i;
  const SUITE_Y_VARIABLE =
    /^(?:et|ou|est|sont|vaut|varie|augmente|diminue|devient|selon|dépend|représente|correspond|en fonction)\b/i;

  function estVariable(s, i) {
    const c = s[i];
    if (c !== 'x' && c !== 'y' && c !== 'X' && c !== 'Y') return false;
    // Majuscules : seulement si le texte entier est « X » ou « Y » (en-tête de colonne)
    if ((c === 'X' || c === 'Y') && s.trim() !== c) return false;

    const av = s[i - 1] || '';
    const ap = s[i + 1] || '';
    // Coefficient d'une seule lettre devant la variable : « ax + b », « bx », « kx »
    const coef = /[abckm]/.test(av) && !LETTRE.test(s[i - 2] || '');
    if ((LETTRE.test(av) && !coef) || LETTRE.test(ap) || ap === '_') return false;
    if (av === "'" || av === '’') return false;                    // n'y, l'x
    if (coef) return true;

    const avant = s.slice(0, i).trimEnd();
    const apres = s.slice(i + 1).trimStart();

    // 2x3, 0x1F, « 3 x 4 » : la lettre x sert de signe de multiplication
    if (/\d$/.test(avant) && /^\d/.test(apres) && (!av || av === ' ' || /\d/.test(av))) return false;
    if (/\d/.test(av) && /\d/.test(ap)) return false;

    if (c === 'x' || c === 'X') return true;

    // y : le pronom français (« il y a », « y compris ») ne doit pas être touché
    if (PRONOM_Y.test(avant)) return false;
    const pc = avant.slice(-1);
    if (!pc) return !LETTRE.test(apres[0] || '') || SUITE_Y_VARIABLE.test(apres);
    if (/[\d(\[{=+\-\u2212×*\/^<>\u2264\u2265\u2A7D\u2A7E]/.test(pc)) return true;
    if (!apres || !LETTRE.test(apres[0])) return true;
    return SUITE_Y_VARIABLE.test(apres);
  }

  function positionsVariables(s) {
    const pos = [];
    for (let i = 0; i < s.length; i++) if (estVariable(s, i)) pos.push(i);
    return pos;
  }

  /* ============================================================
     DOM : texte HTML, SVG, <option>
     ============================================================ */

  function injecterStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('typographie-style')) return;
    const st = doc.createElement('style');
    st.id = 'typographie-style';
    st.textContent =
      `var{font-family:${FAMILLE_VAR};font-style:italic;font-weight:inherit;` +
      'font-size:1.08em;line-height:0;padding:0 .04em;}';
    doc.head.appendChild(st);
  }

  function ignorer(parent) {
    if (!parent || parent.nodeType !== 1) return true;
    return !!parent.closest(IGNORER);
  }

  function traiterNoeud(n) {
    const parent = n.parentNode;
    if (!parent || ignorer(parent)) return;
    const brut = n.nodeValue;
    if (!brut || !/[\dxyXY]/.test(brut)) return;

    const texte = formaterNombres(brut);
    const pos = positionsVariables(texte);

    if (!pos.length) {
      if (texte !== brut) n.nodeValue = texte;
      return;
    }

    // <option> : pas de balisage possible → lettres mathématiques Unicode
    if (parent.nodeName === 'OPTION') {
      let out = '';
      for (let i = 0; i < texte.length; i++) out += pos.includes(i) ? MATH_ITALIQUE[texte[i]] : texte[i];
      n.nodeValue = out;
      return;
    }

    const doc = n.ownerDocument;
    const svg = parent.namespaceURI === SVG_NS;
    const frag = doc.createDocumentFragment();
    let debut = 0;

    const pousserTexte = (t) => {
      if (!t) return;
      frag.appendChild(svg ? doc.createTextNode(t) : doc.createTextNode(t));
    };

    pos.forEach((p) => {
      pousserTexte(texte.slice(debut, p));
      let el;
      if (svg) {
        el = doc.createElementNS(SVG_NS, 'tspan');
        el.setAttribute('font-style', 'italic');
        el.setAttribute('font-family', FAMILLE_VAR);
      } else {
        el = doc.createElement('var');
      }
      el.textContent = texte[p];
      frag.appendChild(el);
      debut = p + 1;
    });
    pousserTexte(texte.slice(debut));
    parent.replaceChild(frag, n);
  }

  function collecter(racine, liste) {
    if (!racine) return;
    if (racine.nodeType === 3) { liste.push(racine); return; }
    if (racine.nodeType !== 1 && racine.nodeType !== 9 && racine.nodeType !== 11) return;
    const doc = racine.ownerDocument || racine;
    const tw = doc.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) liste.push(tw.currentNode);
  }

  function appliquer(racine) {
    const cible = racine || document.body;
    if (!cible) return;
    injecterStyle(cible.ownerDocument || document);
    const noeuds = [];
    collecter(cible, noeuds);
    noeuds.forEach(traiterNoeud);
  }

  /* ============================================================
     CANVAS : graphiques dessinés avec fillText / strokeText
     ============================================================ */

  function brancherCanvas() {
    const P = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
    if (!P || P.__typographie) return;

    ['fillText', 'strokeText'].forEach((nom) => {
      const original = P[nom];
      P[nom] = function (texte, x, y, max) {
        const t = formaterNombres(String(texte));
        const pos = positionsVariables(t);
        if (!pos.length) return original.call(this, t, x, y, max);

        const ctx = this;
        const police = ctx.font;
        const align = ctx.textAlign;
        const taille = (police.match(/(\d+(?:\.\d+)?)px/) || [0, '12'])[1];
        const gras = /\bbold\b|\b[6-9]00\b/.test(police) ? 'bold ' : '';
        const policeVar = `italic ${gras}${taille}px ${FAMILLE_VAR}`;

        const segments = [];
        let debut = 0;
        pos.forEach((p) => {
          if (p > debut) segments.push({ t: t.slice(debut, p), v: false });
          segments.push({ t: t[p], v: true });
          debut = p + 1;
        });
        if (debut < t.length) segments.push({ t: t.slice(debut), v: false });

        let total = 0;
        segments.forEach((sg) => {
          ctx.font = sg.v ? policeVar : police;
          sg.w = ctx.measureText(sg.t).width;
          total += sg.w;
        });

        let cx = x;
        if (align === 'center') cx = x - total / 2;
        else if (align === 'right' || align === 'end') cx = x - total;

        ctx.textAlign = 'left';
        segments.forEach((sg) => {
          ctx.font = sg.v ? policeVar : police;
          original.call(ctx, sg.t, cx, y);
          cx += sg.w;
        });
        ctx.font = police;
        ctx.textAlign = align;
      };
    });
    P.__typographie = true;
  }

  /* ============================================================
     CHAMPS EN LECTURE SEULE : affichage formaté, valeur brute conservée
     ============================================================ */

  function brancherChampsLectureSeule() {
    if (!window.HTMLInputElement) return;
    const proto = window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (!desc || !desc.get || !desc.set || proto.__typographie) return;

    const EXCLUS = /^(nom|prenom|classe|date)-eleve$/;
    const memoire = new WeakMap();

    Object.defineProperty(proto, 'value', {
      configurable: true,
      enumerable: desc.enumerable,
      get() {
        const m = memoire.get(this);
        const v = desc.get.call(this);
        return (m && this.readOnly && v === m.affiche) ? m.brut : v;
      },
      set(v) {
        if (this.readOnly && this.type === 'text' && !EXCLUS.test(this.id) &&
            !(this.classList && this.classList.contains('no-typo'))) {
          const brut = String(v);
          const affiche = formaterNombres(brut);
          desc.set.call(this, affiche);
          if (affiche !== brut) memoire.set(this, { brut, affiche });
          else memoire.delete(this);
          return;
        }
        memoire.delete(this);
        desc.set.call(this, v);
      },
    });
    proto.__typographie = true;
  }

  /* ============================================================
     DÉMARRAGE : page entière + contenus chargés dynamiquement
     ============================================================ */

  function demarrer() {
    appliquer(document.body);

    const obs = new MutationObserver((records) => {
      const noeuds = [];
      records.forEach((r) => {
        if (r.type === 'childList') r.addedNodes.forEach((n) => collecter(n, noeuds));
        else if (r.type === 'characterData' && r.target.nodeType === 3) noeuds.push(r.target);
      });
      noeuds.forEach(traiterNoeud);
      obs.takeRecords(); // ignore les modifications faites ici même (pas de boucle)
    });
    obs.observe(document.body, { childList: true, characterData: true, subtree: true });
  }

  window.Typographie = { appliquer, formaterNombres, formaterNombre, lireNombre, estVariable };

  if (window.TYPOGRAPHIE_MANUELLE) return;

  brancherCanvas();
  brancherChampsLectureSeule();

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer, { once: true });
  else demarrer();
})();
