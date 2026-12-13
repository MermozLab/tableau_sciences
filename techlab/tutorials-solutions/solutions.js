const DB_NAME = 'MermozTechLabSolutions';
const DB_VERSION = 1;
const STORE_NAME = 'corriges';

let db;
let isAdminMode = false;
let currentActiveId = null;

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
    const searchFilter = document.getElementById('filterSearch').value.toLowerCase().trim();

    const allDocs = await getAllSolutions();

    const filtered = allDocs.filter(doc => {
        const matchNiveau = niveauFilter === 'ALL' || doc.niveau === niveauFilter;
        const matchFiliere = filiereFilter === 'ALL' || doc.filiere === filiereFilter;
        const matchDomaine = domaineFilter === 'ALL' || 
                             doc.domaine === domaineFilter || 
                             doc.domaine.startsWith(domaineFilter);
        const matchSearch = !searchFilter || 
                            doc.chapitre.toLowerCase().includes(searchFilter) || 
                            doc.onglet.toLowerCase().includes(searchFilter);
        return matchNiveau && matchFiliere && matchDomaine && matchSearch;
    });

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
                <span class="badge">${doc.niveau}</span>
                <span class="badge">${doc.filiere}</span>
                <span class="badge ${badgeClass}">${doc.domaine}</span>
            </div>
            <div class="doc-chapitre">${escapeHtml(doc.chapitre)}</div>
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

        const newRecord = {
            niveau: document.getElementById('inputNiveau').value,
            filiere: document.getElementById('inputFiliere').value,
            domaine: document.getElementById('inputDomaine').value,
            chapitre: document.getElementById('inputChapitre').value.trim(),
            onglet: document.getElementById('inputOnglet').value.trim(),
            fileName: file.name,
            pdfData: arrayBuffer,
            createdAt: Date.now()
        };

        await addSolution(newRecord);
        e.target.reset();
        renderDocuments();
    });

    // Écouteurs sur les filtres
    ['filterNiveau', 'filterFiliere', 'filterDomaine'].forEach(id => {
        document.getElementById(id).addEventListener('change', renderDocuments);
    });
    document.getElementById('filterSearch').addEventListener('input', renderDocuments);

    // Export / Import
    document.getElementById('exportDbBtn').addEventListener('click', exportDatabase);
    document.getElementById('importDbInput').addEventListener('change', (e) => {
        if (e.target.files[0]) importDatabase(e.target.files[0]);
    });
});
