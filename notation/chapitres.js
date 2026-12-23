/* /notation — Moyenne par chapitre (chapitres.html)
   Chapitres : tous les TD de /mathilab et tous les TP de /laboratory (voir chapitres-config.js).
   Sources : notation_copies + notation_reponses (copies analysées),
             quiz_sessions via notation_quiz() (PlayMaths / PlaySciences),
             notation_affectations (rattachement manuel d'une copie à un onglet),
             notation_cotations_manuelles (Absent / Dispensé / niveau corrigé). */
(() => {
  'use strict';
  const CFG = window.CHAPITRES_CONFIG;
  const sb = window.supabase.createClient(CFG.supabase.url, CFG.supabase.key,
    { auth: { persistSession: true, storageKey: CFG.storageKey } });

  /* ---------- utilitaires ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const cleBrute = (prenom, nom) => norm(`${prenom} ${nom}`).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');
  /* CFG.alias : fusionne un nom mal saisi avec le bon (clé brute → clé de l'élève), ex. « alaine charlotte » → « alaine bouscasse charlotte » */
  const cleEleve = (prenom, nom) => { const k = cleBrute(prenom, nom); return (CFG.alias || {})[k] || k; };
  const titre = s => String(s || '').trim().toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const fmt = (n, d = 1) => (n == null || Number.isNaN(n)) ? '–' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const moy = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const dateFr = d => { const x = d ? new Date(d) : null; return x && !isNaN(x) ? x.toLocaleDateString('fr-FR') : ''; };
  const niveauCle = s => { const n = norm(s); return /2(nde|de)|seconde/.test(n) ? '2nde' : /1(ere|re)|premiere/.test(n) ? '1ere' : /tle|term/.test(n) ? 'tle' : ''; };
  const niveauDeClasse = cl => { const c = String(cl || '').toUpperCase().replace(/\s+/g, ''); return /^2/.test(c) ? '2nde' : /^1/.test(c) ? '1ere' : /^T/.test(c) ? 'tle' : ''; };
  const NIVEAU_LIB = { '2nde': '2nde', '1ere': '1ère', tle: 'Terminale' };
  const symboles = { '4': '+', '3': '', '2': '', '1': '', A: 'A', N: '', D: 'd' };
  const libNiveau = v => (CFG.niveaux.find(n => n.v === v) || {}).label || v;
  const sym = v => `<span class="sym sym-${v}" aria-hidden="true">${symboles[v] ?? ''}</span>`;

  const state = {
    chap: null, copies: [], roster: [], notesMan: new Map(), forcees: new Map(), pm: {}, manuel: new Map(), aff: new Map(), eleves: [], infoCopies: [],
    horsConfig: [], vue: 'moyennes', tri: { col: 'nom', dir: 1 },
    opt: { agg: 'best', nonValides: false, pmSeul: false, classe: '', q: '' },
    ouverts: new Set(), erreurPm: null, affOuvert: null, affGroupe: true
  };

  /* ---------- préparation des chapitres (onglets → composantes) ---------- */
  const STOP = new Set(['avec', 'pour', 'dans', 'entre', 'sont', 'leur', 'plus', 'tous', 'tout', 'cette', 'comme', 'mais', 'donc', 'vers', 'sous', 'chez', 'dont', 'sans', 'quel', 'quelle', 'des', 'les', 'une', 'depuis', 'partir']);
  const radicaux = s => [...new Set(norm(s).split(/[^a-z0-9]+/).filter(t => t.length >= 4 && !STOP.has(t) && !/^\d/.test(t)).map(t => t.slice(0, 7)))];

  function preparer(chap) {
    if (chap.composantes) return chap;
    const comps = chap.onglets.map(([id, lib, o = {}]) => ({
      id: 'o:' + id, type: 'onglet', court: lib, libelle: lib, motifs: radicaux(lib + ' ' + id.replace(/-/g, ' ')),
      niveaux: o.niveaux || [], requis: !o.facultatif
    }));
    /* Productions des élèves (Tableur, PyLab, NumWorks…) : valorisation, jamais « à faire » ; note = moyenne de toutes les productions du chapitre (voir valorisation.js) */
    comps.push({ id: 'o:productions', type: 'onglet', court: 'Productions', libelle: 'Productions des élèves (Tableur, PyLab, NumWorks) — valorisation', motifs: [], niveaux: [], requis: false, valorisation: true });
    if (chap.puzzle) comps.push({ id: 'puzzle', type: 'puzzle', court: 'Puzzle', libelle: 'Activités Puzzle (sujets ' + chap.puzzle.sujets.join(', ') + ')', sujets: chap.puzzle.sujets, sujetsRequis: chap.puzzle.requis, niveaux: [], requis: true });
    if (chap.quiz) {
      const nomQuiz = chap.quiz.categorie === 'playmaths' ? 'PlayMaths' : 'PlaySciences';
      comps.push({ id: 'quiz', type: 'quiz', court: `${nomQuiz} ${chap.quiz.code}`, libelle: `Quiz ${nomQuiz} ${chap.quiz.code}`, categorie: chap.quiz.categorie, code: chap.quiz.code, niveaux: chap.quiz.niveaux || [], requis: true });
    }
    const progs = (CFG.pylab || {})[chap.id];
    if (progs && progs.length) {
      const i = comps.length;
      comps.splice(i, 0, { id: 'o:pylab', type: 'onglet', court: 'Programmes PyLab', libelle: 'Programmes PyLab (' + progs.join(', ') + ')', motifs: [], niveaux: [], requis: false, pylab: true });
    }
    const codesAuto = (CFG.automatismes || {})[chap.id];
    if (codesAuto && codesAuto.length) comps.push({ id: 'auto', type: 'auto', court: 'Automatismes', libelle: 'Automatismes ' + codesAuto.join(', '), codes: codesAuto, niveaux: [], requis: false });
    chap.composantes = comps;
    return chap;
  }
  CFG.chapitres.forEach(preparer);
  const chapitreDe = c => CFG.chapitres.find(ch => ch.filtre.code_td === c.code_td && ch.filtre.domaines.some(a => norm(c.domaine).includes(norm(a))));
  const slotLibelle = (chap, slot) => {
    if (slot === 'ignore') return 'Ne pas compter';
    if (slot.startsWith('puzzle:')) return 'Puzzle · sujet ' + slot.slice(7);
    return (chap.composantes.find(d => d.id === slot) || {}).libelle || slot;
  };

  /* ---------- connexion enseignant ---------- */
  const setStatut = (t, err) => { const el = $('#statut'); el.textContent = t || ''; el.className = 'message' + (err ? ' erreur' : ''); };

  async function demarrer() {
    const { data: { session } } = await sb.auth.getSession();
    afficher(!!session);
    sb.auth.onAuthStateChange((_e, s) => { const connecte = !!s; if (connecte !== !$('#panneau-principal').hidden) afficher(connecte); });
  }
  function afficher(connecte) {
    $('#panneau-connexion').hidden = connecte;
    $('#panneau-principal').hidden = !connecte;
    $('#btn-deconnexion').hidden = !connecte;
    if (connecte) { initControles(); charger(); }
  }
  $('#form-connexion').addEventListener('submit', async ev => {
    ev.preventDefault();
    const m = $('#cx-message'); m.className = 'message'; m.textContent = 'Connexion…';
    const { error } = await sb.auth.signInWithPassword({ email: $('#cx-email').value.trim(), password: $('#cx-mdp').value });
    if (error) { m.className = 'message erreur'; m.textContent = 'Connexion refusée : vérifiez l’e-mail et le mot de passe.'; }
  });
  $('#cx-lien').addEventListener('click', async () => {
    const m = $('#cx-message'); const email = $('#cx-email').value.trim();
    if (!email) { m.className = 'message erreur'; m.textContent = 'Saisissez d’abord votre adresse e-mail.'; return; }
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.href.split('#')[0] } });
    m.className = 'message' + (error ? ' erreur' : '');
    m.textContent = error ? 'Envoi impossible : ' + error.message : 'Lien envoyé : ouvrez-le depuis cet appareil.';
  });
  $('#btn-deconnexion').addEventListener('click', () => sb.auth.signOut());

  /* ---------- lecture des données ---------- */
  async function lireTout(construireRequete) {
    const out = []; const pas = 500;
    for (let debut = 0; ; debut += pas) {
      const { data, error } = await construireRequete().range(debut, debut + pas - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < pas) break;
    }
    return out;
  }

  async function lireCopies(chap) {
    const lots = await lireTout(() => sb.from('notation_copies')
      .select('id,created_at,nom_fichier,matiere,domaine,code_td,niveau,classe,nom,prenom,date_copie,problematique,note_sur_10,statut,notation_reponses(code,competence,enonce,reponse,cotation_ia,cotation_prof)')
      .eq('code_td', chap.filtre.code_td).order('created_at').order('id'));
    return lots.filter(c => chap.filtre.domaines.some(a => norm(c.domaine).includes(norm(a))));
  }

  /* copies d'un domaine / TD que la configuration ne connaît pas (nom de domaine inattendu, nouveau TD) */
  async function lireHorsConfig() {
    try {
      const l = await lireTout(() => sb.from('notation_copies').select('id,domaine,code_td').order('id'));
      const m = new Map();
      for (const c of l) if (!chapitreDe(c)) { const k = `${c.domaine || '?'} · ${c.code_td || '?'}`; m.set(k, (m.get(k) || 0) + 1); }
      return [...m.entries()].map(([k, n]) => `${k} (${n})`);
    } catch { return []; }
  }

  async function charger() {
    const chap = state.chap;
    setStatut('Chargement des notes…');
    try {
      state.copies = await lireCopies(chap);
      state.pm = {}; state.erreurPm = null;
      for (const def of chap.composantes.filter(c => c.type === 'quiz')) {
        const { data, error } = await sb.rpc('notation_quiz', { p_categorie: def.categorie, p_code: def.code });
        if (error) { state.erreurPm = error.message; state.pm[def.id] = []; } else state.pm[def.id] = data || [];
      }
      /* Automatismes (PlayLab) rattachés au chapitre : même principe que PlayMaths, meilleure note retenue */
      for (const def of chap.composantes.filter(c => c.type === 'auto')) {
        const { data, error } = await sb.rpc('notation_automatismes', { p_codes: def.codes });
        if (error) { state.erreurPm = error.message; state.pm[def.id] = []; } else state.pm[def.id] = data || [];
      }
      /* élèves attendus pour ce chapitre (classe + filière), pré-remplis dans Supabase */
      state.roster = [];
      try {
        state.roster = await lireTout(() => sb.from('notation_chapitre_eleves').select('eleve_cle,nom,prenom,classe,filiere').eq('chapitre', chap.id).order('nom').order('prenom'));
      } catch (e) { state.erreurPm = state.erreurPm || ('Liste des élèves attendus illisible : ' + (e.message || e)); }
      const [{ data: man, error: errMan }, { data: aff, error: errAff }, { data: nman, error: errNman }, { data: forc, error: errForc }] = await Promise.all([
        sb.from('notation_cotations_manuelles').select('*').eq('chapitre', chap.id),
        sb.from('notation_affectations').select('copie_id,composante').eq('chapitre', chap.id),
        sb.from('notation_notes_manuelles').select('eleve_cle,composante,note_10,absent').eq('chapitre', chap.id),
        sb.from('notation_cotations_forcees').select('eleve_cle,note_20').eq('chapitre', chap.id)
      ]);
      state.manuel = new Map(); state.aff = new Map(); state.notesMan = new Map(); state.forcees = new Map();
      if (errForc) state.erreurPm = state.erreurPm || ('Cotations forcées illisibles : ' + errForc.message + ' (table notation_cotations_forcees, voir sql/notation_cotations_forcees.sql)');
      else (forc || []).forEach(f => state.forcees.set(f.eleve_cle, f.note_20));
      if (errNman) state.erreurPm = state.erreurPm || ('Notes saisies à la main illisibles : ' + errNman.message);
      else (nman || []).forEach(m => state.notesMan.set(`${m.eleve_cle}|${m.composante}`, m.absent ? 'A' : Number(m.note_10)));
      if (!errMan) (man || []).forEach(m => state.manuel.set(`${m.eleve_cle}|${m.competence}`, m.valeur));
      if (!errAff) (aff || []).forEach(a => state.aff.set(a.copie_id, a.composante));
      state.horsConfig = await lireHorsConfig();
      setStatut('');
      construire(); rendre();
    } catch (e) {
      setStatut('Lecture impossible : ' + (e.message || e) + '. Vérifiez que le compte connecté est bien le compte enseignant.', true);
    }
  }

  /* ---------- rattachement automatique des copies aux composantes ---------- */
  function classer(chap, c) {
    const pz = chap.composantes.find(d => d.type === 'puzzle');
    const pb = norm(c.problematique), fichier = norm(c.nom_fichier);
    const reps = [...(c.notation_reponses || [])].sort((a, b) => String(a.code).localeCompare(String(b.code)));
    const texteRep = norm(reps.map(r => r.enonce).join(' '));
    if (pz) {
      let m = pb.match(/^\s*sujet\s*([a-z])\b/) || fichier.match(/sujet\s*([a-z])\b/);
      if (m) return 'puzzle:' + m[1].toUpperCase();
      if (/sujet traite par votre groupe/.test(texteRep) || /\bpuzzle\b/.test(pb + ' ' + fichier)) {
        const q1 = norm(reps[0]?.reponse || '').match(/^\W*(?:sujet\s*)?([a-z])\b/);
        return 'puzzle:' + (q1 && pz.sujets.map(s => s.toLowerCase()).includes(q1[1]) ? q1[1].toUpperCase() : '?');
      }
    }
    const pl = chap.composantes.find(x => x.pylab);
    if (pl && /pylab|programme python|\.py\b/.test(pb + ' ' + fichier + ' ' + texteRep.slice(0, 400))) return pl.id;
    const onglets = chap.composantes.filter(x => x.type === 'onglet' && !x.pylab && !x.valorisation);
    if (onglets.length === 1) return onglets[0].id;
    const autres = norm(texteRep + ' ' + fichier);
    let meilleur = null, best = 0;
    for (const d of onglets) {
      const compte = t => d.motifs.reduce((n, r) => n + (new RegExp('\\b' + r).test(t) ? 1 : 0), 0);
      const s = 2 * compte(pb) + compte(autres);
      if (s > best) { best = s; meilleur = d.id; }
    }
    return meilleur;
  }

  const dernier = l => [...l].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  function retenues(liste, agg) {
    const v = liste.filter(c => c.note_sur_10 != null);
    if (!v.length) return [];
    if (agg === 'mean') return v;
    if (agg === 'last') return [dernier(v)];
    const max = Math.max(...v.map(c => Number(c.note_sur_10)));
    return [dernier(v.filter(c => Number(c.note_sur_10) === max))];
  }
  const noteListe = (liste, agg) => {
    const r = retenues(liste, agg);
    if (!r.length) return null;
    return agg === 'mean' ? moy(r.map(c => Number(c.note_sur_10))) : Number(r[0].note_sur_10);
  };

  /* ---------- construction des lignes élèves ---------- */
  function construire() {
    const chap = state.chap, o = state.opt;
    const map = new Map();
    const obtenir = (prenom, nom) => {
      const k = cleEleve(prenom, nom); if (!k) return null;
      if (!map.has(k)) map.set(k, { cle: k, variantes: new Map(), classes: new Map(), niveaux: new Map(), slots: {}, pm: {}, nbCopies: 0, vuPm: null });
      return map.get(k);
    };
    state.infoCopies = []; let ignoreesAValider = 0;

    /* tous les élèves attendus (classe / filière), même sans copie ni quiz : les cases restent « à faire » */
    for (const r of state.roster || []) {
      const e = obtenir(r.prenom, r.nom); if (!e) continue;
      e.rosterNom = `${String(r.nom || '').trim().toUpperCase()} ${titre(r.prenom)}`;
      e.rosterClasse = String(r.classe || '').toUpperCase().replace(/\s+/g, '');
      e.filiere = r.filiere || '';
    }

    for (const c of state.copies) {
      const auto = classer(chap, c), manuel = state.aff.get(c.id) || null;
      const slot = manuel || auto;
      state.infoCopies.push({ c, auto, manuel, slot });
      if (!o.nonValides && c.statut !== 'valide') { ignoreesAValider++; continue; }
      if (slot === 'ignore' || !slot) continue;
      const e = obtenir(c.prenom, c.nom); if (!e) continue;
      (e.slots[slot] ||= []).push(c);
      e.nbCopies++;
      const nomAff = `${String(c.nom || '').trim().toUpperCase()} ${titre(c.prenom)}`;
      e.variantes.set(nomAff, (e.variantes.get(nomAff) || 0) + 1);
      const cl = String(c.classe || '').toUpperCase().replace(/\s+/g, '');
      if (cl) e.classes.set(cl, (e.classes.get(cl) || 0) + 1);
      const nv = niveauCle(c.niveau); if (nv) e.niveaux.set(nv, (e.niveaux.get(nv) || 0) + 1);
    }

    for (const def of chap.composantes.filter(c => c.type === 'quiz' || c.type === 'auto')) {
      for (const s of state.pm[def.id] || []) {
        const k = cleEleve(s.prenom, s.nom); if (!k) continue;
        let e = map.get(k);
        if (!e) { if (!o.pmSeul) continue; e = obtenir(s.prenom, s.nom); }
        (e.pm[def.id] ||= []).push({ note_sur_10: s.note_10, created_at: s.ended_at || s.started_at, quiz: s.quiz });
        if (!e.variantes.size) e.vuPm = `${String(s.nom || '').trim().toUpperCase()} ${titre(s.prenom)}`;
      }
    }

    state.eleves = [...map.values()].map(e => {
      e.nom = [...e.variantes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || e.rosterNom || e.vuPm || e.cle;
      e.classe = e.rosterClasse || [...e.classes.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] || '';
      e.niveau = niveauDeClasse(e.rosterClasse) || [...e.niveaux.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || niveauDeClasse(e.classe);
      e.res = calculer(e);
      return e;
    });
    state.ignoreesAValider = ignoreesAValider;

    const sel = $('#f-classe'), courante = sel.value;
    const classes = [...new Set(state.eleves.map(e => e.classe).filter(Boolean))].sort();
    sel.innerHTML = '<option value="">Toutes</option>' + classes.map(c => `<option>${esc(c)}</option>`).join('');
    sel.value = classes.includes(courante) ? courante : '';
    state.opt.classe = sel.value;
  }

  function detailCopies(liste) {
    if (!liste.length) return 'aucune copie';
    return [...liste].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map(c =>
      `${c.note_sur_10 == null ? 'non notée' : fmt(Number(c.note_sur_10), 1) + '/10'}${c.date_copie ? ' · ' + dateFr(c.date_copie) : ''}${c.nom_fichier ? ' · ' + esc(c.nom_fichier) : ''}${c.statut && c.statut !== 'valide' ? ' (à valider)' : ''}`
    ).join(' ; ');
  }

  function niveauDepuis(avg) {
    if (avg == null) return 'N';
    const s = CFG.seuils;
    return avg >= s.tbm ? '4' : avg >= s.satisfaisante ? '3' : avg >= s.fragile ? '2' : '1';
  }

  /* Cohérence compétences ↔ note : décale la cotation moyenne de chaque compétence (échelle 0 à 2) pour que leur moyenne
     rejoigne la note /20 ÷ 10. Le profil (points forts / points faibles) est conservé ; les valeurs butent sur 0 et 2 ;
     le décalage est plafonné à CFG.coherence.ecartMax pour ne pas contredire les copies analysées. */
  function aligner(avgs, cible, ecartMax) {
    const codes = Object.keys(avgs).filter(k => avgs[k] != null);
    if (!codes.length) return { vals: { ...avgs }, delta: 0, plafonne: false };
    const fin = Object.fromEntries(codes.map(k => [k, avgs[k]]));
    const m0 = moy(codes.map(k => fin[k]));
    const voulu = cible - m0;
    let reste = Math.max(-ecartMax, Math.min(ecartMax, voulu));
    for (let i = 0; i < 8 && Math.abs(reste) >= 0.005; i++) {
      const libres = codes.filter(k => reste > 0 ? fin[k] < 2 : fin[k] > 0);
      if (!libres.length) break;
      const part = reste * codes.length / libres.length;
      let applique = 0;
      for (const k of libres) { const n = Math.max(0, Math.min(2, fin[k] + part)); applique += n - fin[k]; fin[k] = n; }
      reste -= applique / codes.length;
    }
    return { vals: { ...avgs, ...fin }, delta: moy(codes.map(k => fin[k])) - m0, plafonne: Math.abs(voulu) > ecartMax + 0.005 };
  }

  function calculer(e) {
    const chap = state.chap, agg = state.opt.agg;
    const comps = chap.composantes.map(def => {
      let r;
      if (def.type === 'onglet') {
        const l = e.slots[def.id] || []; const note = noteListe(l, def.valorisation ? 'mean' : agg);   // Productions : moyenne de toutes les productions de l'élève sur le chapitre
        r = { note, complet: note != null, reste: def.court, detail: detailCopies(l) };
      } else if (def.type === 'puzzle') {
        const lettres = [...new Set([...def.sujets, ...Object.keys(e.slots).filter(k => k.startsWith('puzzle:')).map(k => k.slice(7))])];
        const sujets = lettres.map(s => {
          const l = e.slots['puzzle:' + s] || [], auto = noteListe(l, agg), man = state.notesMan.get(`${e.cle}|puzzle:${s}`);
          const absent = man === 'A', saisie = man != null && !absent && !Number.isNaN(man);   // note saisie à la main pour ce sujet (clic sur A / B / C)
          return { s, l, auto, absent, saisie, note: absent ? null : saisie ? man : auto };
        });
        const faits = sujets.filter(x => x.note != null);
        const manque = Math.max(0, def.sujetsRequis - faits.length);
        r = { sujets, note: faits.length ? moy(faits.map(x => x.note)) : null, complet: manque === 0, manque,
          reste: manque ? `${def.court} (${manque} sujet${manque > 1 ? 's' : ''})` : '',
          detail: sujets.filter(x => x.l.length || x.saisie || x.absent).map(x => `sujet ${x.s} : ` + (x.absent ? 'absent (A)' : x.saisie ? `note saisie à la main : ${fmt(x.note, 1)}/10` + (x.l.length ? ` (calcul automatique : ${detailCopies(x.l)})` : '') : detailCopies(x.l))).join(' — ') || 'aucune copie' };
      } else {
        const l = e.pm[def.id] || []; const note = noteListe(l, def.type === 'auto' ? 'best' : agg);
        r = { note, complet: note != null, reste: def.court,
          detail: l.length ? l.map(x => `${fmt(Number(x.note_sur_10), 0)}/10 · ${dateFr(x.created_at)}${x.quiz ? ' · ' + esc(x.quiz) : ''}`).join(' ; ') : 'aucune tentative terminée' };
      }
      r.def = def;
      const saisie = state.notesMan.get(`${e.cle}|${def.id}`);
      r.absent = saisie === 'A';                                // « A » : élève absent, composante non comptée
      r.saisie = saisie != null && !r.absent && !Number.isNaN(saisie);
      if (r.absent) {
        r.note = null; r.complet = true; r.manque = 0; r.reste = '';
        r.detail = 'absent (A) : composante non comptée dans la moyenne';
      } else if (r.saisie) {
        const auto = r.note;
        r.note = saisie; r.complet = true; r.manque = 0; r.reste = '';
        r.detail = `note saisie à la main : ${fmt(saisie, 1)}/10` + (auto != null ? ` (calcul automatique : ${fmt(auto, 1)}/10)` : '');
      }
      const niveauOk = !def.niveaux.length || !e.niveau || def.niveaux.includes(e.niveau);
      r.na = r.note == null && !niveauOk && !r.absent;                       // onglet / quiz d'une autre classe
      r.facultatif = r.note == null && niveauOk && !def.requis && !r.absent;  // jamais « à faire »
      r.compte = r.note != null || (niveauOk && def.requis && !r.absent);
      if (!r.compte) { r.complet = true; r.reste = ''; }
      return r;
    });
    (window.MermozValorisation || { appliquer() {} }).appliquer(comps, (CFG.productions || {}).mode);
    const comptes = comps.filter(c => c.compte);
    const avecNote = comps.filter(c => c.note != null && (!c.def.valorisation || c.valorisee));
    const prov = avecNote.length ? moy(avecNote.map(c => c.note)) * 2 : null;
    const sansReste = comptes.length ? comptes.reduce((s, c) => s + (c.note || 0), 0) / comptes.length * 2 : null;
    const nbFait = comptes.filter(c => c.complet).length;

    /* compétences : moyenne des cotations (prof, sinon IA) sur les copies retenues */
    const vals = Object.fromEntries(CFG.competences.map(c => [c.code, []]));
    const prodNonRetenue = comps.some(r => r.def.valorisation && r.note != null && !r.valorisee);
    for (const [slot, liste] of Object.entries(e.slots)) {
      if (slot === 'o:productions' && prodNonRetenue) continue;     // production non valorisée : ne pèse pas sur les compétences
      for (const c of retenues(liste, slot === 'o:productions' ? 'mean' : agg)) for (const r of c.notation_reponses || []) {
        const v = r.cotation_prof ?? r.cotation_ia;
        if (v != null && vals[r.competence]) vals[r.competence].push(Number(v));
      }
    }
    /* Série complète (ou provisoire acceptée par « Forcer la cotation ») : les compétences sont alignées sur la note /20 */
    const complete = comptes.length > 0 && nbFait === comptes.length;
    const forcee = !complete && prov != null && state.forcees.has(e.cle);
    const coh = CFG.coherence || { actif: true, ecartMax: 1 };
    const bruts = Object.fromEntries(CFG.competences.map(c => [c.code, moy(vals[c.code])]));
    const alignement = (complete || forcee) && coh.actif !== false && prov != null ? aligner(bruts, prov / 10, coh.ecartMax ?? 1) : null;
    const competences = {};
    for (const c of CFG.competences) {
      const brut = bruts[c.code];
      /* Compétence sans réponse cotée : complétée avec la cotation correspondant à la moyenne (note /20 ÷ 10) */
      const completee = !!alignement && brut == null;
      const avg = completee ? prov / 10 : alignement ? alignement.vals[c.code] : brut;
      const manuel = state.manuel.get(`${e.cle}|${c.code}`);
      competences[c.code] = { avg, brut, n: vals[c.code].length, auto: niveauDepuis(avg), niveau: manuel || niveauDepuis(avg), manuel: !!manuel, completee,
        aligne: !!alignement && brut != null && Math.abs(avg - brut) >= 0.005 };
    }
    return { comps, prov, sansReste, nbFait, total: comptes.length, complete, forcee,
      statut: complete ? 'complete' : forcee ? 'forcee' : 'provisoire',
      alignement: alignement ? { delta: alignement.delta, plafonne: alignement.plafonne } : null,
      reste: comptes.filter(c => !c.complet).map(c => c.reste), competences };
  }

  /* ---------- filtrage / tri ---------- */
  function visibles() {
    const o = state.opt, q = norm(o.q).trim();
    let l = state.eleves.filter(e => (!o.classe || e.classe === o.classe) && (!q || norm(e.nom).includes(q)));
    const { col, dir } = state.tri;
    const val = e => col === 'classe' ? e.classe : col === 'avancement' ? (e.res.total ? e.res.nbFait / e.res.total : 0) : col === 'note' ? (e.res.prov ?? -1) : null;
    l.sort((a, b) => {
      if (col === 'nom' || val(a) === val(b)) return dir * a.nom.localeCompare(b.nom, 'fr');
      return dir * (typeof val(a) === 'string' ? val(a).localeCompare(val(b), 'fr') : val(a) - val(b));
    });
    return l;
  }

  /* ---------- rendu ---------- */
  function enteteTri(col, libelle, cls = '') {
    const actif = state.tri.col === col;
    return `<th class="${cls}" scope="col" aria-sort="${actif ? (state.tri.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="tri" data-tri="${col}">${libelle}</button></th>`;
  }

  function cellule(c, e) {
    const cible = `${esc(e.cle)}|${esc(c.def.id)}`;
    const noteBtn = (txt, cls, titre) => `<button type="button" class="${cls}" data-note="${cible}" title="${titre}">${txt}</button>`;
    if (c.absent) return `<td>${noteBtn('A', 'btn-note btn-absent', 'Absent — non compté dans la moyenne. Cliquer pour modifier')}</td>`;
    if (c.na) return `<td><span class="petit" title="Concerne une autre classe">— autre niveau</span></td>`;
    if (c.facultatif) return `<td>${noteBtn('facultatif', 'petit btn-note', 'Facultatif — cliquer pour saisir une note à la main')}</td>`;
    const valeur = c.note != null ? `<span class="note fait">${fmt(c.note, 1)}<small>/10</small></span>${c.saisie ? ' <span class="stylo" aria-hidden="true">✎</span>' : ''}` : '';
    if (c.def.type === 'puzzle') {
      const chips = c.sujets.filter(x => x.note != null || x.absent || c.def.sujets.includes(x.s)).map(x => {
        const cs = `${esc(e.cle)}|puzzle:${esc(x.s)}`;
        const [cls, txt, titre] = x.absent ? ['absent', `${esc(x.s)} : abs.`, `Sujet ${esc(x.s)} — absent. Cliquer pour modifier`]
          : x.note != null ? [x.saisie ? 'saisie' : '', `${esc(x.s)} : ${fmt(x.note, 1)}${x.saisie ? ' ✎' : ''}`, x.saisie ? `Sujet ${esc(x.s)} — note saisie à la main. Cliquer pour modifier ou supprimer` : `Sujet ${esc(x.s)} — cliquer pour remplacer par une note saisie à la main`]
          : ['vide', `${esc(x.s)} –`, `Sujet ${esc(x.s)} non réalisé — cliquer pour saisir la note à la main`];
        return `<button type="button" class="chip btn-note ${cls}" data-note="${cs}" title="${titre}">${txt}</button>`;
      }).join('');
      const etat = c.complet ? '' : `<br>${noteBtn(`${c.manque} sujet${c.manque > 1 ? 's' : ''} à faire`, 'afaire btn-note', 'Cliquer pour saisir la note du puzzle à la main')}`;
      const val = c.note != null ? `<br>${noteBtn(valeur, 'btn-note btn-valeur' + (c.saisie ? ' saisie' : ''), 'Cliquer pour modifier la note')}` : '';
      return `<td>${chips}${val}${etat}</td>`;
    }
    const marque = !c.def.valorisation || c.note == null ? '' : (c.valorisee
      ? ' <span class="stylo" title="Valorisation retenue dans la moyenne" aria-label="valorisation retenue">★</span>'
      : ' <span class="petit" title="Cette production ne dépasse pas la moyenne du chapitre : elle ne la fait pas baisser">non retenue</span>');
    return c.note != null
      ? `<td>${noteBtn(valeur, 'btn-note btn-valeur' + (c.saisie ? ' saisie' : ''), c.saisie ? 'Note saisie à la main — cliquer pour modifier ou supprimer' : 'Cliquer pour remplacer par une note saisie à la main')}${marque}</td>`
      : `<td>${noteBtn('À faire', 'afaire btn-note', 'Cliquer pour saisir la note à la main')}</td>`;
  }

  function ligneDetail(e, colspan) {
    const li = e.res.comps.filter(c => c.compte || c.note != null || c.absent).map(c => `<li><strong>${esc(c.def.libelle)}</strong> : ${c.detail}</li>`).join('');
    const co = CFG.competences.map(c => { const x = e.res.competences[c.code]; return `${esc(c.nom)} : ${x.avg == null ? 'non évalué' : fmt(x.avg, 2) + '/2'}${x.aligne ? ' (copies : ' + fmt(x.brut, 2) + ', alignée sur la note)' : ''}${x.completee ? ' (complétée d’après la moyenne)' : ''}${x.manuel ? ' (corrigé : ' + esc(libNiveau(x.niveau)) + ')' : ''}`; }).join(' · ');
    return `<tr class="detail"><td colspan="${colspan}"><ul>${li}</ul><p class="petit">Classe ${esc(NIVEAU_LIB[e.niveau] || 'non détectée')} — cotation moyenne par compétence : ${co}</p></td></tr>`;
  }

  function rendreMoyennes(liste) {
    /* La colonne « Productions » n'apparaît que si une production (ou une note saisie) existe dans ce chapitre */
    const tous = state.chap.composantes;
    const aProd = state.eleves.some(e => (e.slots['o:productions'] || []).length || state.notesMan.has(`${e.cle}|o:productions`));
    const vis = tous.map((d, i) => i).filter(i => !tous[i].valorisation || aProd);
    const comps = vis.map(i => tous[i]);
    const colspan = comps.length + 5;
    const lignes = liste.map(e => {
      const r = e.res, ouvert = state.ouverts.has(e.cle);
      const note = r.prov == null ? '–' : `<span class="note20">${fmt(r.prov, 1)}</span><small>/20</small>`;
      const sous = r.complete ? '<br><span class="badge ok">✓ Moyenne complète</span>'
        : r.prov == null ? ''
        : r.forcee ? `<br><span class="badge force" title="Moyenne calculée sur l’existant ; les compétences sont alignées sur cette note">Cotation forcée</span><br><span class="petit">${fmt(r.sansReste, 1)} si le reste = 0</span><br><button type="button" class="btn-forcer defaire" data-defaire="${esc(e.cle)}">Annuler le forçage</button>`
        : `<br><span class="badge cours">Provisoire</span><br><span class="petit">${fmt(r.sansReste, 1)} si le reste = 0</span><br><button type="button" class="btn-forcer" data-forcer="${esc(e.cle)}" title="Accepter la moyenne actuelle (${fmt(r.prov, 1)}/20) et aligner les compétences dessus">Forcer la cotation</button>`;
      return `<tr>
        <td><button type="button" class="nom" data-detail="${esc(e.cle)}" aria-expanded="${ouvert}">${esc(e.nom)}</button></td>
        <td>${esc(e.classe) || '–'}</td>
        ${vis.map(i => cellule(r.comps[i], e)).join('')}
        <td>${r.total ? `<span class="barre-prog" aria-hidden="true"><i style="width:${r.nbFait / r.total * 100}%"></i></span>${r.nbFait}/${r.total}` : '–'}</td>
        <td>${note}${sous}</td>
        <td class="gauche">${r.reste.length ? r.reste.map(esc).join(', ') : '<span class="badge ok">Rien — complet</span>'}</td>
      </tr>${ouvert ? ligneDetail(e, colspan) : ''}`;
    }).join('');

    const pied = vis.map(i => {
      const notes = liste.map(e => e.res.comps[i]).filter(r => r.note != null && (!r.def.valorisation || r.valorisee)).map(r => r.note);
      return `<td>${notes.length ? fmt(moy(notes), 1) + '<small>/10</small><br><span class="petit">' + notes.length + '/' + liste.length + ' élèves</span>' : '–'}</td>`;
    }).join('');
    const provs = liste.map(e => e.res.prov).filter(n => n != null);
    return `<table>
      <thead><tr>${enteteTri('nom', 'Élève')}${enteteTri('classe', 'Classe')}
        ${comps.map(d => `<th scope="col" class="comp" title="${esc(d.libelle)}">${esc(d.court)}<br><span class="petit">/10${d.niveaux.length ? ' · ' + d.niveaux.map(n => NIVEAU_LIB[n]).join('/') : ''}</span></th>`).join('')}
        ${enteteTri('avancement', 'Avancement')}${enteteTri('note', 'Moyenne /20')}<th scope="col" class="gauche">Reste à faire</th></tr></thead>
      <tbody>${lignes || `<tr><td colspan="${colspan}">Aucun élève à afficher.</td></tr>`}</tbody>
      <tfoot><tr><td>Moyenne de la classe</td><td>${liste.length} él.</td>${pied}<td>–</td><td>${provs.length ? fmt(moy(provs), 1) + '<small>/20</small>' : '–'}</td><td></td></tr></tfoot>
    </table>`;
  }

  /* état de la cotation d'un élève (onglet Compétences) */
  function cotationCompetences(e) {
    const r = e.res;
    if (r.prov == null) return '<span class="petit">–</span>';
    if (r.complete) return `<span class="badge ok" title="Niveaux alignés sur la note de ${fmt(r.prov, 1)}/20">✓ cohérente avec ${fmt(r.prov, 1)}/20</span>`;
    if (r.forcee) return `<span class="badge force">Cotation forcée</span><br><span class="petit">sur ${fmt(r.prov, 1)}/20</span><br><button type="button" class="btn-forcer defaire" data-defaire="${esc(e.cle)}">Annuler</button>`;
    return `<span class="badge cours">Provisoire</span><br><span class="petit">niveaux d’après les copies seules</span><br><button type="button" class="btn-forcer" data-forcer="${esc(e.cle)}" title="Accepter la moyenne actuelle (${fmt(r.prov, 1)}/20) et aligner les compétences dessus">Forcer la cotation</button>`;
  }

  function rendreCompetences(liste) {
    const colspan = CFG.competences.length + 3;
    const lignes = liste.map(e => {
      const ouvert = state.ouverts.has(e.cle);
      return `<tr>
        <td><button type="button" class="nom" data-detail="${esc(e.cle)}" aria-expanded="${ouvert}">${esc(e.nom)}</button></td>
        <td>${esc(e.classe) || '–'}</td>
        ${CFG.competences.map(c => { const x = e.res.competences[c.code];
          return `<td><button type="button" class="cellule-niv${x.manuel ? ' manuel' : ''}" data-niveau="${esc(e.cle)}|${c.code}" title="${esc(c.nom)} : ${esc(libNiveau(x.niveau))}${x.avg != null ? ' (' + fmt(x.avg, 2) + '/2' + (x.aligne ? ', copies : ' + fmt(x.brut, 2) + ', alignée sur la note' : '') + (x.completee ? ', complétée d’après la moyenne' : '') + ')' : ''}${x.manuel ? ' — saisi à la main' : ''}. Cliquer pour modifier." aria-haspopup="menu">${sym(x.niveau)}<span class="val">${x.niveau}</span><span class="petit">${esc(libNiveau(x.niveau))}</span></button></td>`; }).join('')}
        <td>${cotationCompetences(e)}</td>
      </tr>${ouvert ? ligneDetail(e, colspan) : ''}`;
    }).join('');
    const pied = CFG.competences.map(c => {
      const avgs = liste.map(e => e.res.competences[c.code]).filter(x => x.avg != null && !['A', 'D'].includes(x.niveau)).map(x => x.avg);
      const m = moy(avgs), n = niveauDepuis(m);
      return `<td>${m == null ? '–' : `${sym(n)} ${fmt(m, 2)}/2<br><span class="petit">${avgs.length} élèves</span>`}</td>`;
    }).join('');
    return `<table>
      <thead><tr>${enteteTri('nom', 'Élève')}${enteteTri('classe', 'Classe')}
        ${CFG.competences.map(c => `<th scope="col">${esc(c.nom)}<br><span class="petit">${c.code}</span></th>`).join('')}<th scope="col">Cotation</th></tr></thead>
      <tbody>${lignes || `<tr><td colspan="${colspan}">Aucun élève à afficher.</td></tr>`}</tbody>
      <tfoot><tr><td>Moyenne de la classe</td><td>${liste.length} él.</td>${pied}<td></td></tr></tfoot>
    </table>`;
  }

  /* ---------- rattachement des copies (détection automatique + correction manuelle) ---------- */
  function rendreAffectations() {
    const chap = state.chap;
    const el = $('#affectations');
    if (!state.infoCopies.length) { el.innerHTML = ''; return; }
    const options = [
      ...chap.composantes.filter(d => d.type === 'onglet').map(d => [d.id, d.libelle]),
      ...(chap.composantes.find(d => d.type === 'puzzle') ? [...chap.composantes.find(d => d.type === 'puzzle').sujets, '?'].map(s => ['puzzle:' + s, 'Puzzle · sujet ' + s]) : []),
      ['ignore', 'Ne pas compter cette copie']
    ];
    const inconnues = state.infoCopies.filter(x => !x.slot).length;
    const lignes = [...state.infoCopies].sort((a, b) => (!!a.slot - !!b.slot) || String(a.c.nom).localeCompare(String(b.c.nom), 'fr')).map(({ c, auto, manuel }) => `
      <tr class="${!auto && !manuel ? 'inconnue' : ''}">
        <td class="gauche">${esc(String(c.nom).toUpperCase())} ${esc(titre(c.prenom))}</td>
        <td class="gauche petit">${esc(c.nom_fichier || '')}</td>
        <td class="gauche petit">${esc((c.problematique || '').slice(0, 90))}</td>
        <td><label class="sr-only" for="aff-${esc(c.id)}">Rattachement de la copie de ${esc(c.prenom)} ${esc(c.nom)}</label>
          <select id="aff-${esc(c.id)}" data-copie="${esc(c.id)}">
            <option value="auto" ${manuel ? '' : 'selected'}>${auto ? 'Automatique : ' + esc(slotLibelle(chap, auto)) : '⚠ Non reconnue — à choisir'}</option>
            ${options.map(([v, l]) => `<option value="${esc(v)}" ${manuel === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select></td></tr>`).join('');
    const ouvert = state.affOuvert ?? inconnues > 0;
    el.innerHTML = `<details class="carte" ${ouvert ? 'open' : ''}>
      <summary><strong>Rattachement des copies aux onglets</strong> (${state.infoCopies.length} copie${state.infoCopies.length > 1 ? 's' : ''}${inconnues ? `, <span class="rouge">${inconnues} non reconnue${inconnues > 1 ? 's' : ''}</span>` : ''})</summary>
      <p class="petit">Chaque copie est rattachée automatiquement à un onglet d’après sa problématique et ses questions. Corrigez ici si besoin : le choix manuel est conservé.</p>
      <label class="case"><input type="checkbox" id="aff-groupe" ${state.affGroupe ? 'checked' : ''}> Appliquer le choix à toutes les copies ayant la même problématique</label>
      <div class="tableau-conteneur sans-bord"><table class="aff"><thead><tr><th class="gauche">Élève</th><th class="gauche">Fichier</th><th class="gauche">Problématique</th><th>Rattachée à</th></tr></thead><tbody>${lignes}</tbody></table></div>
    </details>`;
  }
  $('#affectations').addEventListener('toggle', e => { if (e.target.tagName === 'DETAILS') state.affOuvert = e.target.open; }, true);
  $('#affectations').addEventListener('change', async ev => {
    if (ev.target.id === 'aff-groupe') { state.affGroupe = ev.target.checked; return; }
    const s = ev.target.closest('select[data-copie]'); if (!s) return;
    const id = s.dataset.copie, v = s.value, q = sb.from('notation_affectations');
    const cible = state.infoCopies.find(x => x.c.id === id);
    const pb = norm(cible?.c.problematique).trim();
    const groupe = $('#aff-groupe')?.checked && pb;
    const ids = groupe ? state.infoCopies.filter(x => norm(x.c.problematique).trim() === pb).map(x => x.c.id) : [id];
    const maintenant = new Date().toISOString();
    const { error } = v === 'auto' ? await q.delete().in('copie_id', ids)
      : await q.upsert(ids.map(i => ({ copie_id: i, chapitre: state.chap.id, composante: v, updated_at: maintenant })), { onConflict: 'copie_id' });
    if (error) { setStatut('Enregistrement impossible : ' + error.message, true); return; }
    ids.forEach(i => v === 'auto' ? state.aff.delete(i) : state.aff.set(i, v));
    construire(); rendre();
  });

  function rendre() {
    const chap = state.chap, liste = visibles();
    $('#titre-page').textContent = `Moyenne du chapitre ${chap.id} — ${chap.titre}`;
    $('#zone').innerHTML = state.vue === 'moyennes' ? rendreMoyennes(liste) : rendreCompetences(liste);
    rendreAffectations();

    const al = [];
    if (state.erreurPm) al.push(`<div class="alerte erreur"><strong>Notes des quiz indisponibles</strong> : ${esc(state.erreurPm)}. Vérifiez que la fonction <code>notation_quiz</code> existe (sql/notation_chapitres.sql) et que vous êtes connecté avec le compte enseignant.</div>`);
    if (state.ignoreesAValider) al.push(`<div class="alerte">${state.ignoreesAValider} copie(s) « à valider » ne sont pas comptées. Validez-les dans l’analyse des copies ou cochez « Inclure les copies à valider ».</div>`);
    const inconnues = state.infoCopies.filter(x => !x.slot).length;
    if (inconnues) al.push(`<div class="alerte"><strong>${inconnues} copie(s) n’ont pu être rattachées à un onglet</strong> : choisissez l’onglet dans « Rattachement des copies » sous le tableau.</div>`);
    if (state.horsConfig.length) al.push(`<div class="alerte">Copies enregistrées dont le chapitre n’est pas dans la configuration : ${state.horsConfig.map(esc).join(' ; ')}. Vérifiez le nom du domaine et le code du TD/TP (chapitres-config.js).</div>`);
    $('#alertes').innerHTML = al.join('');

    const pz = chap.composantes.find(c => c.type === 'puzzle');
    $('#aide').innerHTML = state.vue === 'moyennes'
      ? `<p><strong>Calcul :</strong> chaque composante est notée sur 10 ; la note finale sur 20 est la moyenne des composantes concernées × 2. « Provisoire » = moyenne des seules activités déjà faites ; « si le reste = 0 » compte les activités manquantes comme 0. Les onglets d’une autre classe (« autre niveau ») et les onglets facultatifs ne sont pas exigés. ★ Productions : la note de la composante est la moyenne de toutes les productions de l’élève sur le chapitre (Tableur, PyLab, NumWorks, GéoGébra, y compris les annexes des comptes rendus : réalisation, démarche, conclusion) ; elle valorise le chapitre — elle compte dans la moyenne seulement si elle dépasse la moyenne des autres composantes. Saisir « A » à la place d’une note (clic sur la case) = élève absent : la composante n’est ni comptée ni « à faire ».${pz ? ` Puzzle : cliquer sur A, B ou C pour saisir à la main la note d’un sujet ; moyenne des sujets réalisés, ${pz.sujetsRequis} sujet(s) à réaliser au minimum.` : ''}</p>`
      : `<p><strong>Cohérence avec la note</strong> : quand la série est complète, la cotation moyenne de chaque compétence (copies analysées) est décalée d’une même valeur pour que leur moyenne corresponde à la note /20 ÷ 10 ; le profil (forces / faiblesses) est conservé, l’écart est plafonné à ±${(CFG.coherence || {}).ecartMax ?? 1} et un niveau corrigé à la main reste prioritaire. Une compétence sans réponse cotée est complétée d’après la moyenne. Tant que la moyenne est provisoire, les niveaux viennent des seules copies ; « Forcer la cotation » accepte la moyenne actuelle, aligne et complète les compétences (réversible).</p><p><strong>Niveaux</strong> (cotation moyenne 0 à 2 sur toutes les copies du chapitre) : ${sym('4')} 4 ≥ ${CFG.seuils.tbm} · ${sym('3')} 3 ≥ ${CFG.seuils.satisfaisante} · ${sym('2')} 2 ≥ ${CFG.seuils.fragile} · ${sym('1')} 1 en dessous · ${sym('N')} N = aucune réponse cotée (tant que la moyenne est provisoire). Cliquez sur un niveau pour le corriger ou indiquer Absent / Dispensé.</p>`;
  }

  /* ---------- menu de correction d'un niveau ---------- */
  const menu = $('#menu-niveau'); let cibleMenu = null;
  function ouvrirMenu(btn) {
    cibleMenu = btn.dataset.niveau;
    const [cle, comp] = cibleMenu.split('|'); const e = state.eleves.find(x => x.cle === cle); const x = e.res.competences[comp];
    menu.innerHTML = `<div class="tete">${esc(e.nom)} — ${esc(CFG.competences.find(c => c.code === comp).nom)}</div>
      <button type="button" role="menuitem" data-choix="auto"><span></span><span>Automatique (${esc(libNiveau(x.auto))})</span><span></span></button>` +
      CFG.niveaux.map(n => `<button type="button" role="menuitem" data-choix="${n.v}">${sym(n.v)}<span>${esc(n.label)}</span><strong>${n.v}</strong></button>`).join('');
    const r = btn.getBoundingClientRect();
    menu.hidden = false;
    menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 8) + 'px';
    menu.style.top = Math.min(r.bottom + 4, innerHeight - menu.offsetHeight - 8) + 'px';
    menu.querySelector('button').focus();
  }
  const fermerMenu = () => { menu.hidden = true; cibleMenu = null; };
  menu.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-choix]'); if (!b || !cibleMenu) return;
    const [cle, comp] = cibleMenu.split('|'); const choix = b.dataset.choix;
    const e = state.eleves.find(x => x.cle === cle); fermerMenu();
    const q = sb.from('notation_cotations_manuelles');
    const { error } = choix === 'auto'
      ? await q.delete().match({ eleve_cle: cle, chapitre: state.chap.id, competence: comp })
      : await q.upsert({ eleve_cle: cle, chapitre: state.chap.id, competence: comp, valeur: choix, eleve_nom: e.nom, updated_at: new Date().toISOString() }, { onConflict: 'eleve_cle,chapitre,competence' });
    if (error) { setStatut('Enregistrement impossible : ' + error.message, true); return; }
    if (choix === 'auto') state.manuel.delete(`${cle}|${comp}`); else state.manuel.set(`${cle}|${comp}`, choix);
    e.res = calculer(e); rendre();
  });
  document.addEventListener('click', ev => { if (!menu.hidden && !menu.contains(ev.target) && !ev.target.closest('[data-niveau]')) fermerMenu(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !menu.hidden) fermerMenu(); });

  /* ---------- saisie manuelle d'une note /10 (clic sur « À faire ») ---------- */
  const boite = document.createElement('div');
  boite.id = 'menu-note'; boite.className = 'menu-niveau menu-note'; boite.setAttribute('role', 'dialog'); boite.hidden = true;
  document.body.appendChild(boite);
  let cibleNote = null;
  const fermerNote = () => { boite.hidden = true; cibleNote = null; };
  function ouvrirNote(btn) {
    cibleNote = btn.dataset.note;
    const [cle, comp] = cibleNote.split('|'); const e = state.eleves.find(x => x.cle === cle); if (!e) return;
    const def = state.chap.composantes.find(c => c.id === comp); const existante = state.notesMan.get(cibleNote);
    boite.innerHTML = `<div class="tete">${esc(e.nom)} — ${esc(def ? def.libelle : comp.startsWith('puzzle:') ? 'Puzzle · sujet ' + comp.slice(7) : comp)}</div>
      <label class="champ-note">Note sur 10 (ou A si absent)
        <input type="text" inputmode="decimal" id="note-saisie" autocomplete="off" placeholder="ex. 7,5 ou A" value="${existante != null ? esc(String(existante).replace('.', ',')) : ''}"></label>
      <p class="petit" id="note-erreur" role="alert" hidden></p>
      <div class="actions-note">
        <button type="button" data-note-action="ok" class="primaire">Enregistrer</button>
        <button type="button" data-note-action="absent">Absent (A)</button>
        ${existante != null ? '<button type="button" data-note-action="suppr">Supprimer la saisie</button>' : ''}
        <button type="button" data-note-action="annuler">Annuler</button>
      </div>`;
    const r = btn.getBoundingClientRect();
    boite.hidden = false;
    boite.style.left = Math.max(8, Math.min(r.left, innerWidth - boite.offsetWidth - 8)) + 'px';
    boite.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - boite.offsetHeight - 8)) + 'px';
    const champ = boite.querySelector('#note-saisie'); champ.focus(); champ.select();
  }
  async function enregistrerNote(supprimer, absent = false) {
    if (!cibleNote) return;
    const [cle, comp] = cibleNote.split('|'); const e = state.eleves.find(x => x.cle === cle); if (!e) return;
    const q = sb.from('notation_notes_manuelles'); let valeur = null;
    if (!supprimer) {
      const brut = boite.querySelector('#note-saisie').value.trim().replace(',', '.');
      if (absent || /^(a|abs|absent)$/i.test(brut)) { absent = true; valeur = 'A'; }
      else {
        valeur = brut === '' ? NaN : Number(brut);
        if (!Number.isFinite(valeur) || valeur < 0 || valeur > 10) {
          const err = boite.querySelector('#note-erreur'); err.textContent = 'Saisissez un nombre entre 0 et 10, ou A si l’élève est absent.'; err.hidden = false; return;
        }
        valeur = Math.round(valeur * 100) / 100;
      }
    }
    const cible = cibleNote; fermerNote();
    const { error } = supprimer
      ? await q.delete().match({ eleve_cle: cle, chapitre: state.chap.id, composante: comp })
      : await q.upsert({ eleve_cle: cle, chapitre: state.chap.id, composante: comp, note_10: absent ? null : valeur, absent, eleve_nom: e.nom, updated_at: new Date().toISOString() }, { onConflict: 'eleve_cle,chapitre,composante' });
    if (error) { setStatut('Enregistrement impossible : ' + error.message, true); return; }
    if (supprimer) state.notesMan.delete(cible); else state.notesMan.set(cible, valeur);
    e.res = calculer(e); rendre();
  }
  boite.addEventListener('click', ev => {
    const a = ev.target.closest('[data-note-action]'); if (!a) return;
    const act = a.dataset.noteAction;
    if (act === 'annuler') fermerNote(); else enregistrerNote(act === 'suppr', act === 'absent');
  });
  boite.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'note-saisie') { ev.preventDefault(); enregistrerNote(false); } });
  document.addEventListener('click', ev => { if (!boite.hidden && !boite.contains(ev.target) && !ev.target.closest('[data-note]')) fermerNote(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !boite.hidden) fermerNote(); });

  /* ---------- « Forcer la cotation » : accepter la moyenne provisoire (existant) et aligner les compétences ---------- */
  async function forcerCotation(cles, defaire = false) {
    cles = cles.filter(Boolean); if (!cles.length) return;
    const q = sb.from('notation_cotations_forcees'), chapitre = state.chap.id, maintenant = new Date().toISOString();
    const parCle = new Map(state.eleves.map(x => [x.cle, x]));
    const { error } = defaire
      ? await q.delete().eq('chapitre', chapitre).in('eleve_cle', cles)
      : await q.upsert(cles.map(c => ({ eleve_cle: c, chapitre, eleve_nom: parCle.get(c)?.nom || null,
          note_20: parCle.get(c)?.res.prov == null ? null : Math.round(parCle.get(c).res.prov * 100) / 100, forcee_le: maintenant })), { onConflict: 'eleve_cle,chapitre' });
    if (error) { setStatut('Enregistrement impossible : ' + error.message, true); return; }
    for (const c of cles) {
      if (defaire) state.forcees.delete(c); else state.forcees.set(c, parCle.get(c)?.res.prov ?? null);
      const e = parCle.get(c); if (e) e.res = calculer(e);
    }
    setStatut(''); rendre();
  }
  $('#btn-forcer-tout').addEventListener('click', () => {
    const cibles = visibles().filter(e => e.res.statut === 'provisoire' && e.res.prov != null);
    if (!cibles.length) { setStatut('Aucune moyenne provisoire à forcer dans la sélection affichée.'); return; }
    if (!confirm(`Forcer la cotation de ${cibles.length} élève${cibles.length > 1 ? 's' : ''} (chapitre ${state.chap.id}${state.opt.classe ? ', classe ' + state.opt.classe : ''}) ?\nLa moyenne actuelle sera acceptée et les compétences alignées dessus. Réversible élève par élève.`)) return;
    forcerCotation(cibles.map(e => e.cle));
  });

  /* ---------- interactions ---------- */
  $('#zone').addEventListener('click', ev => {
    const fo = ev.target.closest('[data-forcer]'); if (fo) return forcerCotation([fo.dataset.forcer]);
    const de = ev.target.closest('[data-defaire]'); if (de) return forcerCotation([de.dataset.defaire], true);
    const t = ev.target.closest('[data-tri]');
    if (t) { const col = t.dataset.tri; state.tri = { col, dir: state.tri.col === col ? -state.tri.dir : 1 }; return rendre(); }
    const d = ev.target.closest('[data-detail]');
    if (d) { const k = d.dataset.detail; state.ouverts.has(k) ? state.ouverts.delete(k) : state.ouverts.add(k); return rendre(); }
    const n = ev.target.closest('[data-niveau]'); if (n) return ouvrirMenu(n);
    const sn = ev.target.closest('[data-note]'); if (sn) ouvrirNote(sn);
  });

  function changerVue(v) {
    state.vue = v;
    $('#tab-moyennes').setAttribute('aria-selected', v === 'moyennes');
    $('#tab-competences').setAttribute('aria-selected', v === 'competences');
    rendre();
  }
  $('#tab-moyennes').addEventListener('click', () => changerVue('moyennes'));
  $('#tab-competences').addEventListener('click', () => changerVue('competences'));

  function choisirChapitre(id, { maj = true } = {}) {
    const chap = CFG.chapitres.find(c => c.id === id) || CFG.chapitres[0];
    state.chap = chap; state.ouverts.clear(); state.affOuvert = null;
    $('#f-chapitre').value = chap.id;
    try { history.replaceState(null, '', '#' + chap.id); } catch { /* ignoré */ }
    if (maj) charger();
  }

  let initFait = false;
  function initControles() {
    if (initFait) return; initFait = true;
    const groupes = [...new Set(CFG.chapitres.map(c => c.groupe))];
    $('#f-chapitre').innerHTML = groupes.map(g => `<optgroup label="${esc(g)}">${CFG.chapitres.filter(c => c.groupe === g).map(c => `<option value="${esc(c.id)}">${esc(c.id)} — ${esc(c.titre)}</option>`).join('')}</optgroup>`).join('');
    const depart = decodeURIComponent(location.hash.replace('#', ''));
    state.chap = CFG.chapitres.find(c => c.id === depart) || CFG.chapitres.find(c => c.id === 'G01') || CFG.chapitres[0];
    $('#f-chapitre').value = state.chap.id;
    $('#f-chapitre').addEventListener('change', e => choisirChapitre(e.target.value));
    $('#f-classe').addEventListener('change', e => { state.opt.classe = e.target.value; rendre(); });
    $('#f-recherche').addEventListener('input', e => { state.opt.q = e.target.value; rendre(); });
    $('#f-agg').addEventListener('change', e => { state.opt.agg = e.target.value; construire(); rendre(); });
    $('#f-nonvalides').addEventListener('change', e => { state.opt.nonValides = e.target.checked; construire(); rendre(); });
    $('#f-pmseul').addEventListener('change', e => { state.opt.pmSeul = e.target.checked; construire(); rendre(); });
    $('#btn-actualiser').addEventListener('click', charger);
    $('#btn-imprimer').addEventListener('click', () => window.print());
    $('#btn-csv').addEventListener('click', exporterCsv);
  }

  /* ---------- export CSV (Excel : séparateur « ; », virgule décimale) ---------- */
  function exporterCsv() {
    const chap = state.chap, liste = visibles();
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const nb = v => v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ',');
    const tete = ['Élève', 'Classe', ...chap.composantes.map(d => `${d.libelle} /10`), 'Activités faites', 'Moyenne provisoire /20', 'Note /20 (reste = 0)', 'Reste à faire', 'Cotation', ...CFG.competences.map(c => `${c.nom} (niveau)`)];
    const lignes = liste.map(e => [e.nom, e.classe, ...e.res.comps.map(c => c.absent ? 'A' : (c.def.valorisation && c.note != null && !c.valorisee ? nb(c.note) + ' (non retenue)' : nb(c.note))), `${e.res.nbFait}/${e.res.total}`, nb(e.res.prov), nb(e.res.sansReste), e.res.reste.join(', '), { complete: 'complète', forcee: 'forcée', provisoire: 'provisoire' }[e.res.statut], ...CFG.competences.map(c => e.res.competences[c.code].niveau)]);
    const csv = '\ufeff' + [tete, ...lignes].map(l => l.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `notation_${chap.id}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  demarrer();
})();