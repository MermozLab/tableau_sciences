const DB_NAME = 'MermozTechLabSolutions';
const DB_VERSION = 1;
const STORE_NAME = 'corriges';

let db;
let isAdminMode = false;
let currentActiveId = null;

// Libellés des filières (identifiants de js/filieres.js et de Supabase)
const FILIERES_LIBELLES = {
    remi: 'REMI — Réalisation d’ensembles mécaniques et industriels',
    gatl: 'GATL — Gestion administrative, transport et logistique',
    mcc: 'MCC — Métiers de la couture et de la confection',
    tci: 'TCI — Chaudronnerie industrielle',
    trpm: 'TRPM — Réalisation de produits mécaniques',
    agora: 'AGOrA — Gestion des organisations',
    log: 'LOG — Métiers de la logistique'
};

// Corrigés enregistrés avec les anciennes listes : conversion à la lecture
const ANCIENNES_VALEURS = {
    niveau: { '1ere': '1ère' },
    filiere: { 'Tronc Commun': 'Toutes', 'TCI / Chaudronnerie': 'tci' },
    domaine: {
        'Maths - Algèbre & Analyse': 'Maths - Algèbre',
        'Maths - Statistiques & Probabilités': 'Maths - Statistiques',
        'Maths - Algorithmique / Python': 'Maths - Algorithme',
        'Sciences - Optique & Acoustique': 'Sciences - Optique'
    }
};

function normaliser(doc) {
    const copie = { ...doc };
    for (const [champ, table] of Object.entries(ANCIENNES_VALEURS)) {
        copie[champ] = table[copie[champ]] || copie[champ];
    }
    return copie;
}

const chapitreParId = id => CATALOGUE.chapitres.find(c => c.id === id);
const libelleChapitre = c => `${c.id} — ${c.titre}`;
const estChoisi = v => v !== '' && v !== 'ALL';

// Couples (classe, filière) correspondant aux choix (non précisé = tous)
function couples(niveau, filiere) {
    return Object.entries(CATALOGUE.classes)
        .filter(([n]) => !estChoisi(niveau) || n === niveau)
        .flatMap(([n, filieres]) => Object.keys(filieres)
            .filter(f => !estChoisi(filiere) || filiere === 'Toutes' || f === filiere)
            .map(f => [n, f]));
}

// Onglets visibles : ceux de la classe, moins ceux que le site masque pour la filière
function ongletsDe(chapitre, niveau, filiere) {
    if (!chapitre) return [];
    const visibles = new Set();
    for (const [n, f] of couples(niveau, filiere)) {
        if (!CATALOGUE.classes[n][f].includes(chapitre.id)) continue;
        const masques = CATALOGUE.masques[`${n}-${f}`]?.[chapitre.id] || [];
        if (masques === '*') continue;
        chapitre.onglets
            .filter(o => (!o.niveaux || o.niveaux.includes(n)) && !masques.includes(o.id))
            .forEach(o => visibles.add(o.id));
    }
    return chapitre.onglets.filter(o => visibles.has(o.id));
}

// Chapitres ayant au moins un onglet visible
function chapitresDe(niveau, filiere) {
    return CATALOGUE.chapitres.filter(c => ongletsDe(c, niveau, filiere).length);
}

// Remplit une liste en conservant le choix courant s'il reste possible
function remplir(id, entete, choix) {
    const select = document.getElementById(id);
    const actuel = select.value;
    select.replaceChildren(...[...entete, ...choix].map(([valeur, texte]) => new Option(texte, valeur)));
    if ([...select.options].some(o => o.value === actuel)) select.value = actuel;
    return select.value;
}

// Listes en cascade : classe → filière → domaine → chapitre → onglet
function majListes(prefixe) {
    const saisie = prefixe === 'input';
    const vide = texte => [saisie ? ['', '-- Sélectionner --'] : ['ALL', texte]];
    const niveau = document.getElementById(`${prefixe}Niveau`).value;

    const filieres = [...new Set(Object.entries(CATALOGUE.classes)
        .filter(([n]) => !estChoisi(niveau) || n === niveau)
        .flatMap(([, f]) => Object.keys(f)))];
    const filiere = remplir(`${prefixe}Filiere`, vide('Toutes les filières'), [
        ...filieres.map(f => [f, FILIERES_LIBELLES[f]]),
        ...(saisie ? [['Toutes', 'Toutes les filières concernées']] : [])
    ]);

    const chapitres = chapitresDe(niveau, filiere);
    const domaines = [...new Set(chapitres.map(c => c.domaine))];
    const generaux = saisie ? [] : [['Maths', 'Tous - Mathématiques'], ['Sciences', 'Tous - Sciences']];
    const domaine = remplir(`${prefixe}Domaine`, vide('Tous les domaines'),
        [...generaux, ...domaines.map(d => [d, d])]);

    const chapitreId = remplir(`${prefixe}Chapitre`, vide('Tous les chapitres'), chapitres
        .filter(c => !estChoisi(domaine) || c.domaine.startsWith(domaine))
        .map(c => [c.id, libelleChapitre(c)]));

    remplir(`${prefixe}Onglet`, vide('Tous les onglets'),
        ongletsDe(chapitreParId(chapitreId), niveau, filiere).map(o => [o.id, o.libelle]));

    // À la saisie, chaque liste attend la précédente
    if (saisie) {
        const precedents = { Filiere: niveau, Domaine: filiere, Chapitre: domaine, Onglet: chapitreId };
        for (const [champ, valeur] of Object.entries(precedents)) {
            document.getElementById(`input${champ}`).disabled = !valeur;
        }
    }
}

// Initialisation IndexedDB
function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (e) => {
            db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
            }
        };
        request.onsuccess = (e) => {
            db = e.target.result;
            resolve(db);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

// Ajout d'un document PDF
function addSolution(record) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.add(record);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// Récupération de tous les documents
function getAllSolutions() {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// Suppression d'un document
function deleteSolution(id) {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
    });
}

// Rendu de la liste filtrée
async function renderDocuments() {
    const listContainer = document.getElementById('documentsList');
    const niveauFilter = document.getElementById('filterNiveau').value;
    const filiereFilter = document.getElementById('filterFiliere').value;
    const domaineFilter = document.getElementById('filterDomaine').value;
    const chapitreFilter = document.getElementById('filterChapitre').value;
    const ongletFilter = document.getElementById('filterOnglet').value;
    const searchFilter = document.getElementById('filterSearch').value.toLowerCase().trim();

    const allDocs = (await getAllSolutions()).map(normaliser);

    const filtered = allDocs.filter(doc => {
        const matchNiveau = niveauFilter === 'ALL' || doc.niveau === niveauFilter ||
                            doc.niveau === 'Tous niveaux';
        // « Toutes » : limité aux filières qui suivent réellement le chapitre
        const matchFiliere = filiereFilter === 'ALL' || doc.filiere === filiereFilter ||
            (doc.filiere === 'Toutes' && (!doc.chapitreId ||
             ongletsDe(chapitreParId(doc.chapitreId), doc.niveau, filiereFilter).some(o => o.id === doc.ongletId)));
        const matchDomaine = domaineFilter === 'ALL' || doc.domaine.startsWith(domaineFilter);
        const matchChapitre = chapitreFilter === 'ALL' || doc.chapitreId === chapitreFilter;
        const matchOnglet = ongletFilter === 'ALL' || doc.ongletId === ongletFilter;
        const matchSearch = !searchFilter ||
                            doc.chapitre.toLowerCase().includes(searchFilter) ||
                            doc.onglet.toLowerCase().includes(searchFilter);
        return matchNiveau && matchFiliere && matchDomaine && matchChapitre && matchOnglet && matchSearch;
    });

    // Ordre de « Moyenne par chapitre » : chapitre, puis onglet
    const rang = doc => {
        const i = CATALOGUE.chapitres.findIndex(c => c.id === doc.chapitreId);
        if (i < 0) return Number.MAX_SAFE_INTEGER;
        return i * 100 + CATALOGUE.chapitres[i].onglets.findIndex(o => o.id === doc.ongletId);
    };
    filtered.sort((x, y) => rang(x) - rang(y));

    listContainer.innerHTML = '';

    if (filtered.length === 0) {
        listContainer.innerHTML = `
            <div style="text-align:center; color:#64748b; padding: 2rem 1rem; font-size:0.9rem;">
                Aucun corrigé trouvé pour ces critères.
            </div>`;
        return;
    }

    filtered.forEach(doc => {
        const isMaths = doc.domaine.startsWith('Maths');
        const badgeClass = isMaths ? 'badge-maths' : 'badge-sciences';

        const card = document.createElement('div');
        card.className = `doc-card ${doc.id === currentActiveId ? 'active' : ''}`;
        card.innerHTML = `
            <div class="doc-badges">
                <span class="badge">${escapeHtml(doc.niveau)}</span>
                <span class="badge">${escapeHtml(doc.filiere === 'Toutes' ? 'Toutes filières' : doc.filiere.toUpperCase())}</span>
                <span class="badge ${badgeClass}">${escapeHtml(doc.domaine)}</span>
            </div>
            <div class="doc-chapitre">${escapeHtml(doc.chapitreId ? `${doc.chapitreId} — ${doc.chapitre}` : doc.chapitre)}</div>
            <div class="doc-onglet"><i class="fa-solid fa-file-pdf" style="color:#ef4444;"></i> ${escapeHtml(doc.onglet)}</div>
            ${isAdminMode ? `<button class="btn btn-danger delete-btn" data-id="${doc.id}" title="Supprimer"><i class="fa-solid fa-trash"></i></button>` : ''}
        `;

        card.addEventListener('click', (e) => {
            if (e.target.closest('.delete-btn')) return;
            openPdfViewer(doc);
            document.querySelectorAll('.doc-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
        });

        if (isAdminMode) {
            card.querySelector('.delete-btn').addEventListener('click', async () => {
                if (confirm(`Supprimer le corrigé "${doc.onglet}" ?`)) {
                    await deleteSolution(doc.id);
                    if (currentActiveId === doc.id) {
                        document.getElementById('pdfFrame').classList.add('hidden');
                        document.getElementById('viewerPlaceholder').classList.remove('hidden');
                    }
                    renderDocuments();
                }
            });
        }

        listContainer.appendChild(card);
    });
}

// Affichage du PDF dans l'iframe
function openPdfViewer(doc) {
    currentActiveId = doc.id;
    const frame = document.getElementById('pdfFrame');
    const placeholder = document.getElementById('viewerPlaceholder');

    // Création d'une URL temporaire à partir du Blob PDF stocké
    const blob = new Blob([doc.pdfData], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    frame.src = url;
    placeholder.classList.add('hidden');
    frame.classList.remove('hidden');
}

// Échappement HTML sécurisé
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// Export JSON (avec conversion Base64 des PDF pour sauvegarde)
async function exportDatabase() {
    const docs = await getAllSolutions();
    const exportData = await Promise.all(docs.map(async (doc) => {
        const base64 = await arrayBufferToBase64(doc.pdfData);
        return { ...doc, pdfData: base64 };
    }));

    const blob = new Blob([JSON.stringify(exportData)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `techlab_corriges_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
}

// Import JSON
async function importDatabase(file) {
    const text = await file.text();
    const items = JSON.parse(text);
    for (const item of items) {
        const buffer = base64ToArrayBuffer(item.pdfData);
        delete item.id;
        await addSolution({ ...item, pdfData: buffer });
    }
    renderDocuments();
    alert(`${items.length} corrigé(s) importé(s) avec succès.`);
}

function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

function base64ToArrayBuffer(base64) {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
}

// Événements DOM
document.addEventListener('DOMContentLoaded', async () => {
    majListes('filter');
    majListes('input');
    await initDB();
    renderDocuments();

    // Bascule Mode Enseignant (Optionnel : ajouter un code PIN simple)
    document.getElementById('toggleAdminBtn').addEventListener('click', () => {
        if (!isAdminMode) {
            const code = prompt("Code enseignant (laisser vide ou saisir 'mermoz') :");
            if (code !== null && (code === '' || code.toLowerCase() === 'mermoz')) {
                isAdminMode = true;
                document.getElementById('adminPanel').classList.remove('hidden');
                document.getElementById('toggleAdminBtn').innerHTML = '<i class="fa-solid fa-unlock"></i> Fermer Mode Enseignant';
                renderDocuments();
            }
        } else {
            isAdminMode = false;
            document.getElementById('adminPanel').classList.add('hidden');
            document.getElementById('toggleAdminBtn').innerHTML = '<i class="fa-solid fa-lock"></i> Mode Enseignant (Ajout PDF)';
            renderDocuments();
        }
    });

    // Soumission du formulaire d'upload
    document.getElementById('uploadForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fileInput = document.getElementById('inputFile');
        const file = fileInput.files[0];
        if (!file) return;

        const arrayBuffer = await file.arrayBuffer();

        const niveau = document.getElementById('inputNiveau').value;
        const chapitre = chapitreParId(document.getElementById('inputChapitre').value);
        const ongletId = document.getElementById('inputOnglet').value;
        const filiere = document.getElementById('inputFiliere').value;
        const onglet = ongletsDe(chapitre, niveau, filiere).find(o => o.id === ongletId);
        if (!onglet) return;

        const newRecord = {
            niveau,
            filiere,
            domaine: chapitre.domaine,
            chapitreId: chapitre.id,
            chapitre: chapitre.titre,
            ongletId,
            onglet: onglet.libelle,
            fileName: file.name,
            pdfData: arrayBuffer,
            createdAt: Date.now()
        };

        // Un seul corrigé par classe, filière et onglet
        const existant = (await getAllSolutions()).find(d =>
            ['niveau', 'filiere', 'chapitreId', 'ongletId'].every(k => d[k] === newRecord[k]));
        if (existant && !confirm(`Un corrigé existe déjà pour « ${onglet.libelle} ». Le remplacer ?`)) return;

        await addSolution(newRecord);
        if (existant) await deleteSolution(existant.id);

        // Classe, filière et chapitre restent choisis pour enchaîner les onglets
        document.getElementById('inputOnglet').value = '';
        fileInput.value = '';
        renderDocuments();
    });

    // Écouteurs sur les listes et les filtres
    ['Niveau', 'Filiere', 'Domaine', 'Chapitre'].forEach(champ => {
        document.getElementById(`input${champ}`).addEventListener('change', () => majListes('input'));
    });
    ['Niveau', 'Filiere', 'Domaine', 'Chapitre', 'Onglet'].forEach(champ => {
        document.getElementById(`filter${champ}`).addEventListener('change', () => {
            majListes('filter');
            renderDocuments();
        });
    });
    document.getElementById('filterSearch').addEventListener('input', renderDocuments);

    // Export / Import
    document.getElementById('exportDbBtn').addEventListener('click', exportDatabase);
    document.getElementById('importDbInput').addEventListener('change', (e) => {
        if (e.target.files[0]) importDatabase(e.target.files[0]);
    });
});