'use strict';

const appContent = document.getElementById('app-content');
const formCategory = document.getElementById('form-category');
const inputCategory = document.getElementById('input-category');
const PLUGIN_ID = 'checklist';
const STORAGE_KEY = 'state';

// Data awal diambil dari checklist.sqlite yang disertakan pengguna.
// ID internal item tetap unik; nomor yang terlihat tetap dihitung per kategori.
const INITIAL_STATE = {
  "schema": 1,
  "categories": [
    {"id": 1, "name": "1"},
    {"id": 2, "name": "2"}
  ],
  "items": [
    {"id": 1, "category_id": 1, "content": "1", "checked": 1},
    {"id": 2, "category_id": 1, "content": "2", "checked": 0},
    {"id": 3, "category_id": 1, "content": "3", "checked": 1},
    {"id": 4, "category_id": 2, "content": "1", "checked": 0},
    {"id": 6, "category_id": 2, "content": "2", "checked": 1},
    {"id": 7, "category_id": 2, "content": "3", "checked": 1}
  ],
  "nextCategoryId": 3,
  "nextItemId": 8
};

let state = null;

function normalizeState(value) {
  if (!value || typeof value !== 'object') throw new Error('Data checklist tidak valid');
  const categories = Array.isArray(value.categories) ? value.categories : [];
  const items = Array.isArray(value.items) ? value.items : [];
  const validCategoryIds = new Set();
  const normalizedCategories = [];
  for (const c of categories) {
    const id = Number(c.id);
    const name = String(c.name ?? '').trim();
    if (!Number.isSafeInteger(id) || id < 1 || !name || validCategoryIds.has(id)) continue;
    validCategoryIds.add(id);
    normalizedCategories.push({ id, name });
  }
  const seenItemIds = new Set();
  const normalizedItems = [];
  for (const item of items) {
    const id = Number(item.id);
    const categoryId = Number(item.category_id);
    const content = String(item.content ?? '').trim();
    if (!Number.isSafeInteger(id) || id < 1 || seenItemIds.has(id) || !validCategoryIds.has(categoryId) || !content) continue;
    seenItemIds.add(id);
    normalizedItems.push({ id, category_id: categoryId, content, checked: Number(item.checked) ? 1 : 0 });
  }
  return {
    schema: 1,
    categories: normalizedCategories,
    items: normalizedItems,
    nextCategoryId: Math.max(Number(value.nextCategoryId) || 1, ...normalizedCategories.map(x => x.id + 1), 1),
    nextItemId: Math.max(Number(value.nextItemId) || 1, ...normalizedItems.map(x => x.id + 1), 1)
  };
}

function parseNativeResult(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!parsed || parsed.ok !== true) throw new Error(parsed?.error || 'Operasi database gagal');
  return parsed.data;
}

function loadState() {
  // Database SQLite privat MySuite adalah sumber data utama.
  try {
    if (window.MySuiteNative && typeof window.MySuiteNative.checklistLoad === 'function') {
      const data = parseNativeResult(window.MySuiteNative.checklistLoad());
      if (data && data !== null) return normalizeState(data);
    }
  } catch (error) {
    console.warn('Database SQLite Checklist belum dapat dibaca:', error);
  }

  // Migrasi satu kali dari penyimpanan JSON versi sebelumnya.
  try {
    if (window.MySuite && typeof window.MySuite.getData === 'function') {
      const raw = window.MySuite.getData(PLUGIN_ID, STORAGE_KEY);
      if (raw && raw !== 'null') return normalizeState(JSON.parse(raw));
    }
  } catch (error) {
    console.warn('Migrasi data lama MySuite gagal:', error);
  }
  try {
    const raw = localStorage.getItem('checklist:state');
    if (raw) return normalizeState(JSON.parse(raw));
  } catch (error) {
    console.warn('Data lokal checklist tidak dapat dibaca:', error);
  }
  return normalizeState(INITIAL_STATE);
}

function persistState() {
  const serialized = JSON.stringify(state);
  if (window.MySuiteNative && typeof window.MySuiteNative.checklistSave === 'function') {
    parseNativeResult(window.MySuiteNative.checklistSave(serialized));
    return;
  }
  // Fallback hanya untuk menjalankan plugin di luar aplikasi MySuite.
  let savedByHost = false;
  try {
    if (window.MySuite && typeof window.MySuite.setData === 'function') {
      window.MySuite.setData(PLUGIN_ID, STORAGE_KEY, serialized);
      savedByHost = true;
    }
  } catch (error) {
    console.error('Penyimpanan MySuite gagal:', error);
  }
  try { localStorage.setItem('checklist:state', serialized); } catch (error) {
    if (!savedByHost) throw new Error('Penyimpanan tidak tersedia pada perangkat ini');
  }
}

function importChecklistDatabase() {
  if (!window.MySuiteNative || typeof window.MySuiteNative.checklistImport !== 'function') {
    alert('Impor SQLite hanya tersedia di aplikasi MySuite versi yang mendukung.');
    return;
  }
  window.MySuiteNative.checklistImport('onChecklistImported');
}

window.onChecklistImported = function (payload) {
  try {
    const imported = parseNativeResult(payload);
    state = normalizeState(imported);
    render();
    alert('Database checklist.sqlite berhasil diimpor.');
  } catch (error) {
    alert(error?.message || 'Impor database gagal. Data sebelumnya tetap digunakan.');
  }
};

function exportChecklistDatabase() {
  try {
    if (!window.MySuiteNative || typeof window.MySuiteNative.checklistExport !== 'function') {
      throw new Error('Ekspor SQLite hanya tersedia di aplikasi MySuite.');
    }
    const saved = parseNativeResult(window.MySuiteNative.checklistExport());
    alert(`${saved?.name || 'checklist.sqlite'} berhasil disimpan di folder Downloads.`);
  } catch (error) {
    alert(error?.message || 'Ekspor database gagal.');
  }
}

// API lokal menggantikan endpoint Express. Semua perubahan disimpan ke data plugin MySuite.
const API = {
  async getCategories() { return state.categories.slice().sort((a, b) => a.id - b.id); },
  async getItems() { return state.items.slice().sort((a, b) => a.id - b.id); },
  async addCategory(name) {
    const clean = String(name ?? '').trim();
    if (!clean) throw new Error('Nama kategori wajib diisi');
    state.categories.push({ id: state.nextCategoryId++, name: clean });
    persistState();
  },
  async delCategory(id) {
    const categoryId = Number(id);
    state.categories = state.categories.filter(c => c.id !== categoryId);
    state.items = state.items.filter(i => i.category_id !== categoryId);
    persistState();
  },
  async addItem(categoryId, content) {
    const catId = Number(categoryId);
    const clean = String(content ?? '').trim();
    if (!state.categories.some(c => c.id === catId)) throw new Error('Kategori tidak ditemukan');
    if (!clean) throw new Error('Tugas wajib diisi');
    state.items.push({ id: state.nextItemId++, category_id: catId, content: clean, checked: 0 });
    persistState();
  },
  async toggleItem(id) {
    const item = state.items.find(i => i.id === Number(id));
    if (!item) throw new Error('Tugas tidak ditemukan');
    item.checked = item.checked ? 0 : 1;
    persistState();
  },
  async editItem(id, content) {
    const item = state.items.find(i => i.id === Number(id));
    const clean = String(content ?? '').trim();
    if (!item) throw new Error('Tugas tidak ditemukan');
    if (!clean) throw new Error('Tugas tidak boleh kosong');
    item.content = clean;
    persistState();
  },
  async delItem(id) {
    const before = state.items.length;
    state.items = state.items.filter(i => i.id !== Number(id));
    if (state.items.length === before) throw new Error('Tugas tidak ditemukan');
    persistState();
  }
};

// --- RENDER UI (struktur dan class visual dipertahankan dari aplikasi asli) ---
async function render() {
  try {
    const [categories, items] = await Promise.all([API.getCategories(), API.getItems()]);
    if (categories.length === 0) {
      appContent.innerHTML = `<div class="empty-state" style="background:#fff; padding:40px; border-radius:10px; border:1px solid #e5e7eb;">Belum ada kategori. Silakan tambah di atas.</div>`;
      return;
    }
    let html = '';
    categories.forEach((cat, catIndex) => {
      const catItems = items.filter(i => i.category_id === cat.id);
      html += `<div class="excel-container" style="animation-delay: ${catIndex * 0.1}s">
        <div class="category-title-bar">
          <span><svg width="18" height="18" viewBox="0 0 24 24" style="color:var(--primary)"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>${escapeHtml(cat.name)}</span>
          <button class="btn-icon danger" onclick="deleteCategory(${cat.id})" title="Hapus Kategori"><svg><use href="#icon-trash"></use></svg></button>
        </div>
        <div class="excel-table">
          <div class="table-header"><div style="width: 50px; text-align: center;">No</div><div>Status</div><div>Tugas</div><div>Aksi</div></div>`;
      if (catItems.length === 0) html += `<div class="empty-state" style="border-bottom:1px solid var(--grid-border);">Belum ada tugas.</div>`;
      catItems.forEach((item, itemIndex) => {
        const checkedClass = item.checked ? 'checked' : '';
        const delay = (itemIndex * 0.05) + (catIndex * 0.1);
        html += `<div class="table-row ${checkedClass}" id="item-${item.id}" style="animation-delay: ${delay}s">
          <div class="cell-no">${itemIndex + 1}</div>
          <div class="cell-check"><button class="checkbox-btn" onclick="toggleItem(${item.id})" title="Tandai Selesai"><svg><use href="#icon-check"></use></svg></button></div>
          <div class="cell-text">${escapeHtml(item.content)}</div>
          <div class="cell-action"><div class="item-actions">
            <button class="btn-icon" onclick="toggleEdit(${item.id})" title="Edit"><svg><use href="#icon-edit"></use></svg></button>
            <button class="btn-icon danger" onclick="deleteItem(${item.id})" title="Hapus"><svg><use href="#icon-trash"></use></svg></button>
          </div></div>
          <form class="edit-form" onsubmit="saveEdit(event, ${item.id})">
            <input type="text" name="content" value="${escapeHtml(item.content)}" required autocomplete="off">
            <button type="submit">Simpan</button><button type="button" class="btn-cancel" onclick="toggleEdit(${item.id})">Batal</button>
          </form>
        </div>`;
      });
      html += `<div class="add-row"><div class="cell-no"></div><div class="cell-check" style="justify-content:center;"><svg style="color:#cbd5e1; width:18px; height:18px;"><use href="#icon-plus"></use></svg></div>
        <div><form class="add-item-form" onsubmit="addItem(event, ${cat.id})" style="width:100%; margin:0;"><input type="text" name="content" class="add-input" placeholder="Ketik tugas baru lalu Enter..." required autocomplete="off"></form></div>
        <div style="justify-content:center;"><button class="btn-icon" style="background:var(--primary); color:white;" onclick="this.closest('.add-row').querySelector('form').requestSubmit()"><svg><use href="#icon-plus"></use></svg></button></div>
      </div></div></div>`;
    });
    appContent.innerHTML = html;
  } catch (err) {
    console.error(err);
    appContent.innerHTML = `<div class="empty-state" style="color:var(--danger);">Gagal memuat data checklist: ${escapeHtml(err.message || 'Kesalahan tidak diketahui')}</div>`;
  }
}

formCategory.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = inputCategory.value.trim();
  if (!name) return;
  try { await API.addCategory(name); inputCategory.value = ''; await render(); }
  catch (error) { showError(error); }
});

async function deleteCategory(id) {
  if (!confirm('Hapus kategori ini beserta semua tugasnya?')) return;
  try { await API.delCategory(id); await render(); } catch (error) { showError(error); }
}
async function addItem(e, catId) {
  e.preventDefault();
  const input = e.target.querySelector('input[name="content"]');
  const content = input.value.trim();
  if (!content) return;
  try { await API.addItem(catId, content); input.value = ''; await render(); }
  catch (error) { showError(error); }
}
async function toggleItem(id) { try { await API.toggleItem(id); await render(); } catch (error) { showError(error); } }
async function deleteItem(id) { try { await API.delItem(id); await render(); } catch (error) { showError(error); } }
function toggleEdit(id) {
  const itemEl = document.getElementById('item-' + id);
  if (!itemEl) return;
  const inputEl = itemEl.querySelector('input[name="content"]');
  itemEl.classList.toggle('editing');
  if (itemEl.classList.contains('editing')) { inputEl.focus(); inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length); }
}
async function saveEdit(e, id) {
  e.preventDefault();
  const input = e.target.querySelector('input[name="content"]');
  const content = input.value.trim();
  if (!content) return;
  try { await API.editItem(id, content); await render(); } catch (error) { showError(error); }
}
function escapeHtml(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return String(text ?? '').replace(/[&<>"']/g, m => map[m]);
}
function showError(error) {
  console.error(error);
  const message = String(error?.message || 'Operasi gagal');
  appContent.insertAdjacentHTML('afterbegin', `<div class="empty-state" style="color:var(--danger);">${escapeHtml(message)}</div>`);
}

// Inisialisasi satu kali; perubahan berikutnya tersimpan pada database data MySuite.
state = loadState();
try { persistState(); } catch (error) { console.warn('Data belum dapat disimpan:', error); }
render();
