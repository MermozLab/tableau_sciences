// ===== À MODIFIER : Supabase > Project Settings > API =====
const SUPABASE_URL = 'https://obsqakmhtvfuwnoxoksr.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9ic3Fha21odHZmdXdub3hva3NyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk5MDMxOTIsImV4cCI6MjA5NTQ3OTE5Mn0.RAH1vUei0p4jm4awjJg4z4ZaVOuS39mAnbG-hNLyXuU';
// ===========================================================

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function dire(texte, erreur = false) {
  const m = $('msg');
  m.textContent = texte;
  m.className = erreur ? 'err' : '';
}

/* ---------- Connexion ---------- */
async function afficherEtat() {
  const { data } = await sb.auth.getSession();
  const connecte = !!data.session;
  $('vueConnexion').hidden = connecte;
  $('vueApp').hidden = !connecte;
  $('btnSortie').hidden = !connecte;
  if (connecte) { await chargerDomaines(); await rechercher(); }
}

$('btnEntree').onclick = async () => {
  dire('Connexion en cours…');
  const { error } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('mdp').value });
  if (error) return dire('Connexion impossible : vérifie l\'e-mail et le mot de passe.', true);
  dire('');
  afficherEtat();
};
$('btnSortie').onclick = async () => { await sb.auth.signOut(); afficherEtat(); };

/* ---------- Onglets ---------- */
function onglet(depot) {
  $('vueRech').hidden = depot;
  $('vueDepot').hidden = !depot;
  $('ongRech').setAttribute('aria-selected', String(!depot));
  $('ongDepot').setAttribute('aria-selected', String(depot));
}
$('ongRech').onclick = () => onglet(false);
$('ongDepot').onclick = () => onglet(true);

/* ---------- Domaines ---------- */
async function chargerDomaines() {
  const { data } = await sb.from('corriges').select('domaine');
  const liste = [...new Set((data || []).map(d => d.domaine))].sort((a, b) => a.localeCompare(b, 'fr'));
  const courant = $('fDomaine').value;
  $('fDomaine').innerHTML = '<option value="">Tous</option>' + liste.map(d => `<option>${esc(d)}</option>`).join('');
  $('fDomaine').value = liste.includes(courant) ? courant : '';
  $('domaines').innerHTML = liste.map(d => `<option value="${esc(d)}">`).join('');
}

/* ---------- Recherche ---------- */
async function rechercher() {
  let req = sb.from('corriges')
    .select('id,domaine,chapitre,niveau,type,annee,fichier')
    .order('domaine').order('chapitre');
  if ($('fDomaine').value) req = req.eq('domaine', $('fDomaine').value);
  const txt = $('q').value.trim();
  if (txt) req = req.textSearch('recherche', txt, { config: 'french', type: 'websearch' });
  const { data, error } = await req;
  if (error) return dire('Recherche impossible : ' + error.message, true);
  $('compte').textContent = data.length + (data.length > 1 ? ' corrigés' : ' corrigé');
  $('liste').innerHTML = data.length ? data.map(c => `
    <div class="res">
      <div>
        <h3>${esc(c.chapitre)}</h3>
        <div class="meta"><span class="badge">${esc(c.domaine)}</span>${[c.type, c.niveau, c.annee].filter(Boolean).map(esc).join(', ')}</div>
      </div>
      <div class="actions">
        <button data-ouvrir="${esc(c.fichier)}">Ouvrir</button>
        <button class="danger" data-suppr="${esc(c.id)}" data-fichier="${esc(c.fichier)}" aria-label="Supprimer ${esc(c.chapitre)}">Supprimer</button>
      </div>
    </div>`).join('') : '<p class="meta">Aucun corrigé. Dépose ton premier PDF dans l\'onglet « Déposer un corrigé ».</p>';
}

let delai;
$('q').oninput = () => { clearTimeout(delai); delai = setTimeout(rechercher, 300); };
$('fDomaine').onchange = rechercher;

$('liste').onclick = async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.ouvrir) {
    const w = window.open('', '_blank');
    const { data, error } = await sb.storage.from('corriges').createSignedUrl(b.dataset.ouvrir, 120);
    if (error) { if (w) w.close(); return dire('Ouverture impossible : ' + error.message, true); }
    if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
  } else if (b.dataset.suppr) {
    if (!confirm('Supprimer définitivement ce corrigé ?')) return;
    await sb.storage.from('corriges').remove([b.dataset.fichier]);
    const { error } = await sb.from('corriges').delete().eq('id', b.dataset.suppr);
    if (error) return dire('Suppression impossible : ' + error.message, true);
    dire('Corrigé supprimé.');
    await chargerDomaines(); rechercher();
  }
};

/* ---------- Dépôt ---------- */
async function extraireTexte(fichier) {
  const pdf = await pdfjsLib.getDocument({ data: await fichier.arrayBuffer() }).promise;
  let texte = '';
  for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
    const page = await pdf.getPage(i);
    const contenu = await page.getTextContent();
    texte += contenu.items.map(x => x.str).join(' ') + '\n';
    if (texte.length > 200000) break;
  }
  return texte.replace(/\u0000/g, '').slice(0, 200000);
}

const nomSur = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_');

$('btnDepot').onclick = async () => {
  const f = $('fichier').files[0];
  const domaine = $('domaine').value.trim();
  const chapitre = $('chapitre').value.trim();
  if (!f || f.type !== 'application/pdf') return dire('Choisis un fichier PDF.', true);
  if (!domaine || !chapitre) return dire('Renseigne le domaine et le titre du chapitre.', true);

  $('btnDepot').disabled = true;
  try {
    dire('Lecture du PDF…');
    let contenu = '';
    try { contenu = await extraireTexte(f); } catch (_) { /* PDF scanné : pas de texte */ }

    dire('Envoi du fichier…');
    const chemin = `${nomSur(domaine)}/${Date.now()}-${nomSur(f.name)}`;
    const up = await sb.storage.from('corriges').upload(chemin, f, { contentType: 'application/pdf' });
    if (up.error) throw up.error;

    const ins = await sb.from('corriges').insert({
      domaine, chapitre, contenu,
      niveau: $('niveau').value.trim() || null,
      type: $('type').value,
      annee: $('annee').value.trim() || null,
      fichier: chemin, nom_original: f.name
    });
    if (ins.error) { await sb.storage.from('corriges').remove([chemin]); throw ins.error; }

    dire('Corrigé enregistré' + (contenu.trim() ? '.' : ' (aucun texte lisible dans ce PDF : recherche par titre uniquement).'));
    $('fichier').value = ''; $('chapitre').value = '';
    await chargerDomaines(); rechercher();
  } catch (e) {
    dire('Échec du dépôt : ' + e.message, true);
  } finally {
    $('btnDepot').disabled = false;
  }
};

afficherEtat();