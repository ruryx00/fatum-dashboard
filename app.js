(function () {
  'use strict';

  const STORAGE_DATA_KEY = 'fatum_dashboard_state_v1';
  const STORAGE_AUTH_KEY = 'fatum_dashboard_auth_v1';
  const STORAGE_THEME_KEY = 'fatum_dashboard_theme_v1';
  const STORAGE_GH_KEY = 'fatum_dashboard_gh_v1';
  const GH_DATA_PATH = 'data.enc.json';

  const CATEGORIES = [
    { id: 'striscioni', label: 'Striscioni', color: '#e05a47' },
    { id: 'manifesti', label: 'Manifesti', color: '#e5a93c' },
    { id: 'formazione', label: 'Formazione', color: '#5294e8' },
    { id: 'eventi', label: 'Eventi & Iniziative', color: '#34b885' },
    { id: 'comunicazione', label: 'Comunicazione & Social', color: '#a274ed' },
    { id: 'organizzazione', label: 'Organizzazione & Logistica', color: '#3db8c6' }
  ];

  const MONTHS_META = [
    { key: '2026-12', label: 'Dicembre 2026', short: 'Dic 26', year: 2026, month: 11 },
    { key: '2027-01', label: 'Gennaio 2027', short: 'Gen 27', year: 2027, month: 0 },
    { key: '2027-02', label: 'Febbraio 2027', short: 'Feb 27', year: 2027, month: 1 },
    { key: '2027-03', label: 'Marzo 2027', short: 'Mar 27', year: 2027, month: 2 },
    { key: '2027-04', label: 'Aprile 2027', short: 'Apr 27', year: 2027, month: 3 },
    { key: '2027-05', label: 'Maggio 2027', short: 'Mag 27', year: 2027, month: 4 },
    { key: '2027-06', label: 'Giugno 2027', short: 'Giu 27', year: 2027, month: 5 },
    { key: '2027-07', label: 'Luglio 2027', short: 'Lug 27', year: 2027, month: 6 },
    { key: '2027-08', label: 'Agosto 2027', short: 'Ago 27', year: 2027, month: 7 },
    { key: '2027-09', label: 'Settembre 2027', short: 'Set 27', year: 2027, month: 8 },
    { key: '2027-10', label: 'Ottobre 2027', short: 'Ott 27', year: 2027, month: 9 },
    { key: '2027-11', label: 'Novembre 2027', short: 'Nov 27', year: 2027, month: 10 },
    { key: '2027-12', label: 'Dicembre 2027', short: 'Dic 27', year: 2027, month: 11 }
  ];

  const STATUS_LABELS = {
    todo: 'Da fare',
    in_progress: 'In corso',
    done: 'Completata'
  };

  const AVAIL_LABELS = {
    confirmed: 'Disponibile',
    partial: 'Parziale',
    pending: 'In attesa',
    no_reply: 'Nessuna risposta',
    unavailable: 'Assente / Fuori'
  };

  let sessionKey = null;
  let state = null;
  let currentView = 'list';
  let groupBy = 'month';
  let activeCategory = 'all';
  let activeMonthFilter = 'all';
  let activeStatusFilter = 'all';
  let searchQuery = '';
  let calMonthKey = '2027-01';
  let selectedCalDate = '';

  const $ = (id) => document.getElementById(id);

  function catById(id) {
    return CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];
  }

  function monthMetaByKey(key) {
    return MONTHS_META.find((m) => m.key === key) || MONTHS_META[1];
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatItalianDate(iso) {
    if (!iso) return '';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    const months = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const d = parseInt(parts[2], 10);
    const m = parseInt(parts[1], 10) - 1;
    return `${d} ${months[m] || parts[1]} ${parts[0]}`;
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function showToast(msg) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  /* ==================== THEME ==================== */
  function syncThemeColorMeta(theme) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f5f2eb' : '#0e1014');
  }

  function initTheme() {
    const saved = localStorage.getItem(STORAGE_THEME_KEY) || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    syncThemeColorMeta(saved);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_THEME_KEY, next);
    syncThemeColorMeta(next);
  }

  function updateFilterBadge() {
    let count = 0;
    if (activeMonthFilter !== 'all') count++;
    if (activeStatusFilter !== 'all') count++;
    if (groupBy !== 'month') count++;
    const badge = $('filter-badge');
    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
  }

  /* ==================== AUTH & STORAGE ==================== */
  function unlockWithPassword(password, remember) {
    const seed = window.FATUM_SEED;
    const keyBytes = window.FatumCrypto.deriveKey(password, seed.salt, seed.iterations);
    const verifier = window.FatumCrypto.passwordVerifier(keyBytes);
    if (verifier !== seed.verifier) {
      return false;
    }
    sessionKey = keyBytes;
    const keyHex = window.FatumCrypto.toHex(keyBytes);
    if (remember) {
      localStorage.setItem(STORAGE_AUTH_KEY, keyHex);
      sessionStorage.removeItem(STORAGE_AUTH_KEY);
    } else {
      sessionStorage.setItem(STORAGE_AUTH_KEY, keyHex);
      localStorage.removeItem(STORAGE_AUTH_KEY);
    }
    loadState();
    enterDashboard();
    return true;
  }

  function hexToBytes(hex) {
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(hex.substr(i * 2, 2), 16);
    }
    return out;
  }

  function tryRestoreSession() {
    const savedHex = localStorage.getItem(STORAGE_AUTH_KEY) || sessionStorage.getItem(STORAGE_AUTH_KEY);
    if (!savedHex || savedHex.length !== 64) return false;
    try {
      const keyBytes = hexToBytes(savedHex);
      if (window.FatumCrypto.passwordVerifier(keyBytes) !== window.FATUM_SEED.verifier) {
        return false;
      }
      sessionKey = keyBytes;
      loadState();
      enterDashboard();
      return true;
    } catch {
      return false;
    }
  }

  function loadSeedState() {
    return window.FatumCrypto.decryptJSON(window.FATUM_SEED.payload, sessionKey);
  }

  function loadState() {
    const raw = localStorage.getItem(STORAGE_DATA_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === 1 && parsed.ct) {
          state = window.FatumCrypto.decryptJSON(parsed, sessionKey);
          return;
        }
        if (parsed && Array.isArray(parsed.tasks)) {
          state = parsed;
          return;
        }
      } catch {
        // Fallback to seed
      }
    }
    state = loadSeedState();
    saveState(false);
  }

  function saveState(notify = true) {
    if (!state || !sessionKey) return;
    state.updatedAt = new Date().toISOString();
    const encrypted = window.FatumCrypto.encryptJSON(state, sessionKey);
    localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encrypted));
    if (notify) showToast('Modifiche salvate');
  }

  function logout() {
    sessionKey = null;
    state = null;
    localStorage.removeItem(STORAGE_AUTH_KEY);
    sessionStorage.removeItem(STORAGE_AUTH_KEY);
    $('app').hidden = true;
    $('lock-screen').hidden = false;
    $('lock-password').value = '';
    $('lock-error').hidden = true;
    $('lock-password').focus();
  }

  /* ==================== OPTIONAL GITHUB SYNC ==================== */
  function getGhConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_GH_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    // Auto-detect owner/repo if hosted on *.github.io/<repo>/
    const host = window.location.hostname;
    let owner = '';
    let repo = '';
    if (host.endsWith('.github.io')) {
      owner = host.replace('.github.io', '');
      const segs = window.location.pathname.split('/').filter(Boolean);
      repo = segs[0] || host;
    }
    return { owner, repo, branch: 'main', token: '' };
  }

  function updateSyncQuickButton() {
    const cfg = getGhConfig();
    $('btn-sync-quick').hidden = !(cfg.owner && cfg.repo && cfg.token);
  }

  async function pullFromGitHub(silent = false) {
    const cfg = getGhConfig();
    if (!cfg.owner || !cfg.repo) {
      if (!silent) setSyncStatus('Inserisci Owner e Repository GitHub.');
      return;
    }
    try {
      const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${GH_DATA_PATH}?ref=${encodeURIComponent(cfg.branch || 'main')}`;
      const headers = { Accept: 'application/vnd.github+json' };
      if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 404) {
        if (!silent) setSyncStatus('Nessun file sincronizzato trovato sul repository. Usa "Pubblica modifiche" per crearlo.');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const decoded = atob(json.content.replace(/\n/g, ''));
      const encPayload = JSON.parse(decoded);
      const remoteState = window.FatumCrypto.decryptJSON(encPayload, sessionKey);
      if (!silent || !state.updatedAt || (remoteState.updatedAt && remoteState.updatedAt > state.updatedAt)) {
        state = remoteState;
        localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encPayload));
        renderAll();
        if (!silent) {
          setSyncStatus('Dati ricaricati correttamente da GitHub.');
          showToast('Sincronizzato da GitHub');
        }
      }
    } catch (err) {
      if (!silent) setSyncStatus(`Errore caricamento GitHub: ${err.message}`);
    }
  }

  async function pushToGitHub() {
    const cfg = getGhConfig();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      setSyncStatus('Compila Owner, Repository e GitHub Token prima di pubblicare.');
      return;
    }
    setSyncStatus('Pubblicazione su GitHub in corso...');
    try {
      const apiBase = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${GH_DATA_PATH}`;
      const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json'
      };
      let sha = undefined;
      const checkRes = await fetch(`${apiBase}?ref=${encodeURIComponent(cfg.branch || 'main')}`, { headers, cache: 'no-store' });
      if (checkRes.ok) {
        const existing = await checkRes.json();
        sha = existing.sha;
      }
      state.updatedAt = new Date().toISOString();
      const encrypted = window.FatumCrypto.encryptJSON(state, sessionKey);
      localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encrypted));
      const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(encrypted, null, 2))));
      const putRes = await fetch(apiBase, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          message: `Aggiornamento dashboard FATUM (${new Date().toLocaleDateString('it-IT')})`,
          content: contentB64,
          branch: cfg.branch || 'main',
          sha
        })
      });
      if (!putRes.ok) {
        const errData = await putRes.json().catch(() => ({}));
        throw new Error(errData.message || `HTTP ${putRes.status}`);
      }
      setSyncStatus('Modifiche pubblicate su GitHub! Saranno visibili a tutto il gruppo.');
      showToast('Pubblicato su GitHub');
    } catch (err) {
      setSyncStatus(`Errore pubblicazione: ${err.message}`);
    }
  }

  function setSyncStatus(msg) {
    const el = $('gh-sync-status');
    if (el) el.textContent = msg;
  }

  /* ==================== ENTER DASHBOARD ==================== */
  function enterDashboard() {
    $('lock-screen').hidden = true;
    $('app').hidden = false;
    populateStaticSelects();
    updateSyncQuickButton();
    renderAll();
    // Try silent fetch of shared data.enc.json if hosted on GitHub Pages
    tryFetchSharedRemoteFile();
  }

  async function tryFetchSharedRemoteFile() {
    try {
      const res = await fetch(`${GH_DATA_PATH}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const encPayload = await res.json();
      const remoteState = window.FatumCrypto.decryptJSON(encPayload, sessionKey);
      if (remoteState && remoteState.updatedAt && (!state.updatedAt || remoteState.updatedAt > state.updatedAt)) {
        state = remoteState;
        localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encPayload));
        renderAll();
        showToast('Aggiornato con gli ultimi dati condivisi');
      }
    } catch {
      // Optional shared file not present yet — ignore cleanly
    }
  }

  function populateStaticSelects() {
    const filterMonth = $('filter-month');
    const taskMonth = $('task-month');
    const taskCategory = $('task-category');

    filterMonth.innerHTML = '<option value="all">Tutti i mesi</option>' +
      MONTHS_META.map((m) => `<option value="${m.key}">${m.label}</option>`).join('');

    taskMonth.innerHTML = MONTHS_META.map((m) => `<option value="${m.key}">${m.label}</option>`).join('');
    taskCategory.innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('');
  }

  /* ==================== FILTERING ==================== */
  function getFilteredTasks() {
    const q = searchQuery.trim().toLowerCase();
    return state.tasks.filter((t) => {
      if (activeCategory !== 'all' && t.category !== activeCategory) return false;
      if (activeMonthFilter !== 'all' && t.month !== activeMonthFilter) return false;
      if (activeStatusFilter !== 'all' && t.status !== activeStatusFilter) return false;
      if (q) {
        const theme = (state.months[t.month]?.theme || '').toLowerCase();
        const hay = `${t.title} ${t.quote || ''} ${t.notes || ''} ${t.assignee || ''} ${theme} ${catById(t.category).label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function sortTasks(tasks) {
    return [...tasks].sort((a, b) => {
      if (a.month !== b.month) return a.month.localeCompare(b.month);
      if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
      if (a.date && !b.date) return -1;
      if (!a.date && b.date) return 1;
      return a.title.localeCompare(b.title);
    });
  }

  /* ==================== RENDERING ==================== */
  function renderAll() {
    renderStats();
    renderCategoryPills();
    renderListView();
    renderCalendarView();
    renderBannersView();
    renderTeamView();
  }

  function renderStats() {
    const total = state.tasks.length;
    const done = state.tasks.filter((t) => t.status === 'done').length;
    const inProg = state.tasks.filter((t) => t.status === 'in_progress').length;
    const banners = state.tasks.filter((t) => t.category === 'striscioni').length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const confirmedMembers = state.availability.members.filter((m) => m.status === 'confirmed').length;

    $('stats-grid').innerHTML = `
      <div class="stat-card">
        <span class="stat-label">Avanzamento Totale</span>
        <div class="stat-value-row">
          <span class="stat-value">${pct}%</span>
          <span class="stat-sub">${done} / ${total} completate</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Attività in Corso</span>
        <div class="stat-value-row">
          <span class="stat-value" style="color:var(--warning)">${inProg}</span>
          <span class="stat-sub">${total - done - inProg} da avviare</span>
        </div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Striscioni in Piano</span>
        <div class="stat-value-row">
          <span class="stat-value" style="color:var(--cat-striscioni)">${banners}</span>
          <span class="stat-sub">Gen–Giu 2027</span>
        </div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Sondaggio 6 Dicembre</span>
        <div class="stat-value-row">
          <span class="stat-value" style="color:var(--success)">${confirmedMembers}</span>
          <span class="stat-sub">confermati su ${state.availability.members.length}</span>
        </div>
      </div>
    `;
  }

  function renderCategoryPills() {
    const counts = { all: state.tasks.length };
    CATEGORIES.forEach((c) => (counts[c.id] = 0));
    state.tasks.forEach((t) => {
      if (counts[t.category] !== undefined) counts[t.category]++;
    });

    const pills = [
      `<button type="button" class="cat-pill ${activeCategory === 'all' ? 'active' : ''}" data-cat="all">Tutte (${counts.all})</button>`,
      ...CATEGORIES.map((c) => `
        <button type="button" class="cat-pill ${activeCategory === c.id ? 'active' : ''}" data-cat="${c.id}">
          <span class="cat-dot" style="background:${c.color}"></span>
          <span>${c.label} (${counts[c.id]})</span>
        </button>
      `)
    ];
    $('category-pills').innerHTML = pills.join('');
  }

  function renderTaskRow(task, showMonthBadge = false) {
    const cat = catById(task.category);
    const isDone = task.status === 'done';
    const monthInfo = monthMetaByKey(task.month);
    const dateTag = task.date
      ? `<span class="tag tag-date">${escapeHtml(formatItalianDate(task.date))}</span>`
      : (showMonthBadge ? `<span class="tag tag-date">${escapeHtml(monthInfo.short)}</span>` : '');

    return `
      <div class="task-item ${isDone ? 'is-done' : ''}" data-task-id="${escapeHtml(task.id)}">
        <button type="button" class="task-check ${isDone ? 'checked' : ''}" data-action="toggle-done" title="${isDone ? 'Segna da fare' : 'Segna completata'}" aria-label="Cambia stato completamento">
          ${isDone ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
        </button>
        <div class="task-body">
          <div class="task-head">
            <span class="task-title" data-action="edit-task">${escapeHtml(task.title)}</span>
            ${dateTag}
            <span class="tag" style="background:${cat.color}22;color:${cat.color};border-color:${cat.color}55">${escapeHtml(cat.label)}</span>
          </div>
          ${task.quote ? `<blockquote class="task-quote">${escapeHtml(task.quote)}</blockquote>` : ''}
          ${(task.assignee || task.notes) ? `
            <div class="task-details">
              ${task.assignee ? `<span><strong>Referenti:</strong> ${escapeHtml(task.assignee)}</span>` : ''}
              ${task.notes ? `<span><strong>Note:</strong> ${escapeHtml(task.notes)}</span>` : ''}
            </div>
          ` : ''}
        </div>
        <div class="task-actions">
          <select class="status-select-inline" data-action="status-change" aria-label="Stato attività">
            <option value="todo" ${task.status === 'todo' ? 'selected' : ''}>Da fare</option>
            <option value="in_progress" ${task.status === 'in_progress' ? 'selected' : ''}>In corso</option>
            <option value="done" ${task.status === 'done' ? 'selected' : ''}>Completata</option>
          </select>
          <button type="button" class="icon-btn" data-action="edit-task" title="Modifica attività" aria-label="Modifica">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderListView() {
    const container = $('view-list');
    const tasks = sortTasks(getFilteredTasks());

    if (!tasks.length) {
      container.innerHTML = `
        <div class="empty-state">
          <p>Nessuna attività corrisponde ai filtri selezionati.</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-empty-add">+ Crea nuova attività</button>
        </div>
      `;
      const btn = $('btn-empty-add');
      if (btn) btn.addEventListener('click', () => openTaskModal());
      return;
    }

    if (groupBy === 'month') {
      const grouped = new Map();
      tasks.forEach((t) => {
        if (!grouped.has(t.month)) grouped.set(t.month, []);
        grouped.get(t.month).push(t);
      });

      const sections = [];
      for (const m of MONTHS_META) {
        const list = grouped.get(m.key);
        if (!list || !list.length) continue;
        const themeObj = state.months[m.key] || { theme: '', description: '' };
        const doneCount = list.filter((t) => t.status === 'done').length;

        sections.push(`
          <article class="group-section">
            <div class="group-header">
              <div class="group-title-area">
                <span class="group-month-label">${escapeHtml(m.label)}</span>
                <h2 class="brand-serif group-theme-title">${escapeHtml(themeObj.theme || 'Senza tema assegnato')}</h2>
              </div>
              <div class="group-meta">
                <span class="count-pill">${doneCount}/${list.length} completate</span>
                <button type="button" class="btn btn-ghost btn-xs" data-edit-month="${m.key}" title="Modifica tema mensile">Modifica tema</button>
                <button type="button" class="btn btn-ghost btn-xs" data-add-month="${m.key}">+ Attività</button>
              </div>
            </div>
            <div class="task-list">
              ${list.map((t) => renderTaskRow(t, false)).join('')}
            </div>
          </article>
        `);
      }
      container.innerHTML = `<div class="group-stack">${sections.join('')}</div>`;
    } else {
      const sections = CATEGORIES.map((cat) => {
        const list = tasks.filter((t) => t.category === cat.id);
        if (!list.length) return '';
        const doneCount = list.filter((t) => t.status === 'done').length;
        return `
          <article class="group-section">
            <div class="group-header" style="background:linear-gradient(90deg, ${cat.color}22, transparent 65%)">
              <div class="group-title-area">
                <span class="cat-dot" style="background:${cat.color};width:11px;height:11px"></span>
                <h2 class="brand-serif group-theme-title">${escapeHtml(cat.label)}</h2>
              </div>
              <div class="group-meta">
                <span class="count-pill">${doneCount}/${list.length} completate</span>
                <button type="button" class="btn btn-ghost btn-xs" data-add-cat="${cat.id}">+ Attività</button>
              </div>
            </div>
            <div class="task-list">
              ${list.map((t) => renderTaskRow(t, true)).join('')}
            </div>
          </article>
        `;
      }).filter(Boolean);

      container.innerHTML = `<div class="group-stack">${sections.join('')}</div>`;
    }
  }

  /* ==================== CALENDAR VIEW ==================== */
  function renderCalendarView() {
    const meta = monthMetaByKey(calMonthKey);
    const themeObj = state.months[calMonthKey] || {};
    $('cal-month-title').textContent = meta.label;
    $('cal-month-theme').textContent = themeObj.theme ? `Tema: ${themeObj.theme}` : 'Nessun tema impostato';

    // Quick month chips (Dic 26 + Gen-Giu 27 + any other month that has tasks)
    const monthsWithTasks = new Set(state.tasks.map((t) => t.month));
    const quickMonths = MONTHS_META.filter((m, idx) => idx <= 6 || monthsWithTasks.has(m.key) || m.key === calMonthKey);
    $('cal-quick-months').innerHTML = quickMonths.map((m) => `
      <button type="button" class="month-chip ${m.key === calMonthKey ? 'active' : ''}" data-cal-month="${m.key}">${m.short}</button>
    `).join('');

    const year = meta.year;
    const month = meta.month;
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday-first offset (0 = Mon ... 6 = Sun)
    const startOffset = (firstDay.getDay() + 6) % 7;

    const monthTasks = state.tasks.filter((t) => t.month === calMonthKey);
    const byDate = new Map();
    const undated = [];
    const dated = [];

    monthTasks.forEach((t) => {
      if (t.date) {
        dated.push(t);
        if (!byDate.has(t.date)) byDate.set(t.date, []);
        byDate.get(t.date).push(t);
      } else {
        undated.push(t);
      }
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    // Keep selectedCalDate inside current month; default to first dated task or 1st of month
    if (!selectedCalDate || !selectedCalDate.startsWith(calMonthKey)) {
      const sortedDates = [...byDate.keys()].sort();
      selectedCalDate = sortedDates[0] || `${year}-${String(month + 1).padStart(2, '0')}-01`;
    }
    const cells = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push('<div class="cal-cell is-empty"></div>');
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayTasks = byDate.get(iso) || [];
      const isToday = iso === todayIso;
      const isSelected = iso === selectedCalDate;
      const chips = dayTasks.map((t) => {
        const cat = catById(t.category);
        return `
          <div class="cal-event-chip ${t.status === 'done' ? 'is-done' : ''}"
               style="border-left-color:${cat.color}"
               data-cal-task="${escapeHtml(t.id)}"
               title="${escapeHtml(t.title)}${t.quote ? ' — ' + escapeHtml(t.quote) : ''}">
            ${escapeHtml(t.title)}
          </div>
        `;
      }).join('');

      const dots = dayTasks.slice(0, 4).map((t) => {
        const cat = catById(t.category);
        return `<span class="cal-dot ${t.status === 'done' ? 'is-done' : ''}" style="background:${cat.color}"></span>`;
      }).join('');

      cells.push(`
        <div class="cal-cell ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''} ${dayTasks.length ? 'has-events' : ''}" data-cal-date="${iso}">
          <div class="cal-day-num">
            <span>${day}</span>
            <span class="cal-day-add" title="Aggiungi in questa data">+</span>
          </div>
          ${chips}
          ${dots ? `<div class="cal-dots" aria-hidden="true">${dots}</div>` : ''}
        </div>
      `);
    }

    const totalCells = startOffset + daysInMonth;
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let i = 0; i < trailing; i++) {
      cells.push('<div class="cal-cell is-empty"></div>');
    }

    $('cal-grid').innerHTML = cells.join('');

    // Selected day agenda panel (mobile-first readability)
    const selectedTasks = byDate.get(selectedCalDate) || [];
    $('cal-selected-day-title').textContent = formatItalianDate(selectedCalDate);
    $('cal-selected-day-list').innerHTML = selectedTasks.length
      ? selectedTasks.map((t) => {
          const cat = catById(t.category);
          return `
            <div class="undated-card" style="border-left-color:${cat.color}" data-cal-task="${escapeHtml(t.id)}">
              <div class="undated-title">${escapeHtml(t.title)}</div>
              ${t.quote ? `<div class="undated-quote">${escapeHtml(t.quote)}</div>` : ''}
              <div class="undated-meta">
                <span style="color:${cat.color}">${escapeHtml(cat.label)}</span>
                <span>${STATUS_LABELS[t.status]}</span>
              </div>
            </div>
          `;
        }).join('')
      : '<p class="side-hint">Nessuna attività fissata per questo giorno. Tocca "+ Aggiungi" per crearne una.</p>';

    // Sidebar undated
    $('cal-undated-list').innerHTML = undated.length
      ? undated.map((t) => {
          const cat = catById(t.category);
          return `
            <div class="undated-card" style="border-left-color:${cat.color}" data-cal-task="${escapeHtml(t.id)}">
              <div class="undated-title">${escapeHtml(t.title)}</div>
              <div class="undated-meta">
                <span>${escapeHtml(cat.label)}</span>
                <span>${STATUS_LABELS[t.status]}</span>
              </div>
            </div>
          `;
        }).join('')
      : '<p class="side-hint">Tutte le attività di questo mese hanno già una data fissata.</p>';

    // Sidebar dated (across current month, or upcoming)
    dated.sort((a, b) => a.date.localeCompare(b.date));
    $('cal-dated-list').innerHTML = dated.length
      ? dated.map((t) => {
          const cat = catById(t.category);
          return `
            <div class="undated-card" style="border-left-color:${cat.color}" data-cal-task="${escapeHtml(t.id)}">
              <div class="undated-title">${escapeHtml(t.title)}</div>
              <div class="undated-meta">
                <strong style="color:var(--accent)">${escapeHtml(formatItalianDate(t.date))}</strong>
                <span>${escapeHtml(cat.label)}</span>
              </div>
            </div>
          `;
        }).join('')
      : '<p class="side-hint">Nessuna data fissata in questo mese. Clicca un giorno nel calendario per aggiungerla.</p>';
  }

  /* ==================== BANNERS VIEW ==================== */
  function renderBannersView() {
    const container = $('view-banners');
    const banners = sortTasks(
      state.tasks.filter((t) => t.category === 'striscioni' || (t.quote && t.quote.trim().length > 0))
    );

    if (!banners.length) {
      container.innerHTML = '<div class="empty-state">Nessuno striscione o frase presente.</div>';
      return;
    }

    container.innerHTML = `
      <div class="banners-grid">
        ${banners.map((t) => {
          const m = monthMetaByKey(t.month);
          const theme = state.months[t.month]?.theme || '';
          return `
            <article class="banner-card">
              <div>
                <div class="banner-top">
                  <span class="group-month-label">${escapeHtml(m.label)}</span>
                  <span class="tag tag-status-${t.status}">${STATUS_LABELS[t.status]}</span>
                </div>
                <p style="margin:10px 0 4px;font-size:12.5px;color:var(--accent);font-weight:600">
                  ${escapeHtml(theme)}${t.date ? ' • ' + escapeHtml(formatItalianDate(t.date)) : ''}
                </p>
                <div class="banner-quote">${escapeHtml(t.quote || t.title)}</div>
                ${t.notes ? `<p style="margin:8px 0 0;font-size:12.5px;color:var(--text-muted)">${escapeHtml(t.notes)}</p>` : ''}
              </div>
              <div class="banner-footer">
                <span>${escapeHtml(t.title)}</span>
                <button type="button" class="btn btn-ghost btn-xs" data-banner-edit="${escapeHtml(t.id)}">Modifica</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  /* ==================== TEAM / 6 DICEMBRE VIEW ==================== */
  function renderTeamView() {
    const container = $('view-team');
    const av = state.availability;

    container.innerHTML = `
      <div class="team-header-card">
        <div>
          <span class="group-month-label">Dicembre 2026</span>
          <h2 class="brand-serif" style="margin-top:8px">${escapeHtml(av.title)}</h2>
          <p>${escapeHtml(av.description)}</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-member">+ Aggiungi militante</button>
      </div>
      <div class="members-grid">
        ${av.members.map((m) => `
          <article class="member-card" data-member-id="${escapeHtml(m.id)}">
            <div class="member-top">
              <div class="member-avatar-row">
                <div class="member-avatar">${escapeHtml((m.name || '?').charAt(0).toUpperCase())}</div>
                <div>
                  <div class="member-name">${escapeHtml(m.name)}</div>
                  <span class="tag avail-${m.status}">${AVAIL_LABELS[m.status] || m.status}</span>
                </div>
              </div>
              <button type="button" class="icon-btn" data-edit-member="${escapeHtml(m.id)}" title="Modifica disponibilità" aria-label="Modifica">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>
            </div>
            <div class="member-note">${escapeHtml(m.note || 'Nessuna nota inserita')}</div>
          </article>
        `).join('')}
      </div>
    `;

    $('btn-add-member').addEventListener('click', () => openMemberModal());
  }

  /* ==================== MODALS ==================== */
  function openModal(id) {
    $(id).hidden = false;
  }

  function closeModal(id) {
    $(id).hidden = true;
  }

  function openTaskModal(task = null, defaults = {}) {
    $('task-modal-title').textContent = task ? 'Modifica Attività' : 'Nuova Attività';
    $('task-id').value = task ? task.id : '';
    $('task-title').value = task ? task.title : '';
    $('task-month').value = task ? task.month : (defaults.month || (activeMonthFilter !== 'all' ? activeMonthFilter : '2027-01'));
    $('task-date').value = task ? (task.date || '') : (defaults.date || '');
    $('task-category').value = task ? task.category : (defaults.category || 'eventi');
    $('task-status').value = task ? task.status : 'todo';
    $('task-quote').value = task ? (task.quote || '') : '';
    $('task-assignee').value = task ? (task.assignee || '') : '';
    $('task-notes').value = task ? (task.notes || '') : '';
    $('btn-delete-task').hidden = !task;
    openModal('task-modal');
    setTimeout(() => $('task-title').focus(), 40);
  }

  function openMonthModal(monthKey) {
    const meta = monthMetaByKey(monthKey);
    const current = state.months[monthKey] || { theme: '', description: '' };
    $('month-modal-title').textContent = `Tema — ${meta.label}`;
    $('month-key').value = monthKey;
    $('month-theme-input').value = current.theme || '';
    $('month-desc-input').value = current.description || '';
    openModal('month-modal');
    setTimeout(() => $('month-theme-input').focus(), 40);
  }

  function openMemberModal(member = null) {
    $('member-modal-title').textContent = member ? `Modifica — ${member.name}` : 'Aggiungi Militante';
    $('member-id').value = member ? member.id : '';
    $('member-name').value = member ? member.name : '';
    $('member-status').value = member ? member.status : 'pending';
    $('member-note').value = member ? (member.note || '') : '';
    $('btn-delete-member').hidden = !member;
    openModal('member-modal');
    setTimeout(() => $('member-name').focus(), 40);
  }

  function openSettingsModal() {
    const cfg = getGhConfig();
    $('gh-owner').value = cfg.owner || '';
    $('gh-repo').value = cfg.repo || '';
    $('gh-branch').value = cfg.branch || 'main';
    $('gh-token').value = cfg.token || '';
    setSyncStatus('');
    openModal('settings-modal');
  }

  /* ==================== EXPORT / IMPORT ==================== */
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function exportJSON() {
    downloadFile(
      `fatum-calendarizzazione-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 2),
      'application/json'
    );
    showToast('File JSON esportato');
  }

  function exportMarkdown() {
    const lines = ['# FATUM — Calendarizzazione 2026–2027', ''];
    for (const m of MONTHS_META) {
      const mTasks = sortTasks(state.tasks.filter((t) => t.month === m.key));
      if (!mTasks.length) continue;
      const theme = state.months[m.key]?.theme;
      lines.push(`## ${m.label}${theme ? ' — ' + theme : ''}`);
      mTasks.forEach((t) => {
        const box = t.status === 'done' ? '[x]' : '[ ]';
        const dateStr = t.date ? ` (${formatItalianDate(t.date)})` : '';
        const cat = catById(t.category).label;
        lines.push(`- ${box} **${t.title}**${dateStr} _[${cat}]_`);
        if (t.quote) lines.push(`  > ${t.quote.replace(/\n/g, '\n  > ')}`);
        if (t.assignee) lines.push(`  - Referenti: ${t.assignee}`);
        if (t.notes) lines.push(`  - Note: ${t.notes}`);
      });
      lines.push('');
    }
    lines.push(`## ${state.availability.title}`);
    state.availability.members.forEach((m) => {
      lines.push(`- **${m.name}** (${AVAIL_LABELS[m.status] || m.status}): ${m.note || '-'}`);
    });
    lines.push('');
    downloadFile(
      `fatum-calendarizzazione-${new Date().toISOString().slice(0, 10)}.md`,
      lines.join('\n'),
      'text/markdown;charset=utf-8'
    );
    showToast('File Markdown esportato');
  }

  function importJSONFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.tasks) || !parsed.months) {
          throw new Error('Struttura JSON non valida');
        }
        state = parsed;
        if (!state.availability) {
          state.availability = loadSeedState().availability;
        }
        saveState(false);
        renderAll();
        closeModal('settings-modal');
        showToast('Dati importati con successo');
      } catch (err) {
        showToast(`Errore importazione: ${err.message}`);
      }
    };
    reader.readAsText(file);
  }

  /* ==================== EVENTS BINDING ==================== */
  function bindEvents() {
    // Lock form
    $('lock-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const pwd = $('lock-password').value.trim();
      const remember = $('remember-session').checked;
      if (!unlockWithPassword(pwd, remember)) {
        $('lock-error').textContent = 'Password errata. Riprova.';
        $('lock-error').hidden = false;
        const card = $('lock-card');
        card.classList.remove('shake');
        void card.offsetWidth;
        card.classList.add('shake');
        $('lock-password').select();
      }
    });

    $('toggle-pass').addEventListener('click', () => {
      const inp = $('lock-password');
      inp.type = inp.type === 'password' ? 'text' : 'password';
      inp.focus();
    });

    // Topbar & FAB
    $('btn-add-task').addEventListener('click', () => openTaskModal());
    $('fab-add-task').addEventListener('click', () => {
      if (currentView === 'calendar') {
        openTaskModal(null, { month: calMonthKey, date: selectedCalDate || '' });
      } else if (currentView === 'team') {
        openMemberModal();
      } else {
        openTaskModal();
      }
    });
    $('btn-theme').addEventListener('click', toggleTheme);
    $('btn-settings').addEventListener('click', openSettingsModal);
    $('btn-logout').addEventListener('click', logout);
    $('btn-sync-quick').addEventListener('click', () => pushToGitHub());

    // Mobile filter drawer toggle
    $('btn-toggle-filters').addEventListener('click', () => {
      const panel = $('filters-panel');
      const isOpen = panel.classList.toggle('filters-open');
      $('btn-toggle-filters').setAttribute('aria-expanded', String(isOpen));
    });

    // View tabs
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        currentView = tab.dataset.view;
        document.querySelectorAll('.nav-tab').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('.view-section').forEach((sec) => {
          sec.hidden = sec.id !== `view-${currentView}`;
        });
        $('filters-panel').hidden = currentView !== 'list';
      });
    });

    // Filters
    $('search-input').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderListView();
    });
    $('filter-month').addEventListener('change', (e) => {
      activeMonthFilter = e.target.value;
      updateFilterBadge();
      renderListView();
    });
    $('filter-status').addEventListener('change', (e) => {
      activeStatusFilter = e.target.value;
      updateFilterBadge();
      renderListView();
    });
    $('group-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      groupBy = btn.dataset.group;
      $('group-toggle').querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      updateFilterBadge();
      renderListView();
    });
    $('category-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('.cat-pill');
      if (!pill) return;
      activeCategory = pill.dataset.cat;
      renderCategoryPills();
      renderListView();
    });

    // Delegated List View actions
    $('view-list').addEventListener('click', (e) => {
      const editMonthBtn = e.target.closest('[data-edit-month]');
      if (editMonthBtn) {
        openMonthModal(editMonthBtn.dataset.editMonth);
        return;
      }
      const addMonthBtn = e.target.closest('[data-add-month]');
      if (addMonthBtn) {
        openTaskModal(null, { month: addMonthBtn.dataset.addMonth });
        return;
      }
      const addCatBtn = e.target.closest('[data-add-cat]');
      if (addCatBtn) {
        openTaskModal(null, { category: addCatBtn.dataset.addCat });
        return;
      }
      const row = e.target.closest('.task-item');
      if (!row) return;
      const task = state.tasks.find((t) => t.id === row.dataset.taskId);
      if (!task) return;

      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      if (actionEl.dataset.action === 'toggle-done') {
        task.status = task.status === 'done' ? 'todo' : 'done';
        saveState();
        renderAll();
      } else if (actionEl.dataset.action === 'edit-task') {
        openTaskModal(task);
      }
    });

    $('view-list').addEventListener('change', (e) => {
      const sel = e.target.closest('[data-action="status-change"]');
      if (!sel) return;
      const row = sel.closest('.task-item');
      const task = state.tasks.find((t) => t.id === row.dataset.taskId);
      if (!task) return;
      task.status = sel.value;
      saveState();
      renderAll();
    });

    // Calendar navigation & clicks
    $('cal-prev').addEventListener('click', () => {
      const idx = MONTHS_META.findIndex((m) => m.key === calMonthKey);
      if (idx > 0) {
        calMonthKey = MONTHS_META[idx - 1].key;
        renderCalendarView();
      }
    });
    $('cal-next').addEventListener('click', () => {
      const idx = MONTHS_META.findIndex((m) => m.key === calMonthKey);
      if (idx < MONTHS_META.length - 1) {
        calMonthKey = MONTHS_META[idx + 1].key;
        renderCalendarView();
      }
    });
    $('cal-quick-months').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-cal-month]');
      if (!chip) return;
      calMonthKey = chip.dataset.calMonth;
      renderCalendarView();
    });
    $('btn-add-cal-month').addEventListener('click', () => openTaskModal(null, { month: calMonthKey }));
    $('btn-add-selected-day').addEventListener('click', () => {
      openTaskModal(null, { month: calMonthKey, date: selectedCalDate || '' });
    });

    $('view-calendar').addEventListener('click', (e) => {
      const taskChip = e.target.closest('[data-cal-task]');
      if (taskChip) {
        const task = state.tasks.find((t) => t.id === taskChip.dataset.calTask);
        if (task) openTaskModal(task);
        return;
      }
      const cell = e.target.closest('[data-cal-date]');
      if (cell) {
        const iso = cell.dataset.calDate;
        const isMobile = window.matchMedia('(max-width: 720px)').matches;
        if (isMobile) {
          if (selectedCalDate === iso) {
            openTaskModal(null, { month: iso.slice(0, 7), date: iso });
          } else {
            selectedCalDate = iso;
            renderCalendarView();
          }
        } else {
          selectedCalDate = iso;
          openTaskModal(null, { month: iso.slice(0, 7), date: iso });
        }
      }
    });

    // Banners edit
    $('view-banners').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-banner-edit]');
      if (!btn) return;
      const task = state.tasks.find((t) => t.id === btn.dataset.bannerEdit);
      if (task) openTaskModal(task);
    });

    // Team edit
    $('view-team').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-member]');
      if (!btn) return;
      const member = state.availability.members.find((m) => m.id === btn.dataset.editMember);
      if (member) openMemberModal(member);
    });

    // Task form submit & delete
    $('task-date').addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && val.length >= 7) {
        const mk = val.slice(0, 7);
        if (MONTHS_META.some((m) => m.key === mk)) {
          $('task-month').value = mk;
        }
      }
    });

    $('task-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('task-id').value;
      const dateVal = $('task-date').value.trim();
      const monthVal = dateVal && MONTHS_META.some((m) => m.key === dateVal.slice(0, 7))
        ? dateVal.slice(0, 7)
        : $('task-month').value;

      const payload = {
        id: id || uid('task'),
        title: $('task-title').value.trim(),
        month: monthVal,
        date: dateVal || '',
        category: $('task-category').value,
        status: $('task-status').value,
        quote: $('task-quote').value.trim(),
        assignee: $('task-assignee').value.trim(),
        notes: $('task-notes').value.trim()
      };

      if (id) {
        const idx = state.tasks.findIndex((t) => t.id === id);
        if (idx !== -1) state.tasks[idx] = payload;
      } else {
        state.tasks.push(payload);
      }
      saveState();
      closeModal('task-modal');
      renderAll();
    });

    $('btn-delete-task').addEventListener('click', () => {
      const id = $('task-id').value;
      if (!id) return;
      if (!confirm('Eliminare definitivamente questa attività?')) return;
      state.tasks = state.tasks.filter((t) => t.id !== id);
      saveState();
      closeModal('task-modal');
      renderAll();
    });

    // Month form submit
    $('month-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const mk = $('month-key').value;
      state.months[mk] = {
        theme: $('month-theme-input').value.trim(),
        description: $('month-desc-input').value.trim()
      };
      saveState();
      closeModal('month-modal');
      renderAll();
    });

    // Member form submit & delete
    $('member-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = $('member-id').value;
      const payload = {
        id: id || uid('mem'),
        name: $('member-name').value.trim(),
        status: $('member-status').value,
        note: $('member-note').value.trim()
      };
      if (id) {
        const idx = state.availability.members.findIndex((m) => m.id === id);
        if (idx !== -1) state.availability.members[idx] = payload;
      } else {
        state.availability.members.push(payload);
      }
      saveState();
      closeModal('member-modal');
      renderAll();
    });

    $('btn-delete-member').addEventListener('click', () => {
      const id = $('member-id').value;
      if (!id) return;
      if (!confirm('Rimuovere questa persona dalla lista?')) return;
      state.availability.members = state.availability.members.filter((m) => m.id !== id);
      saveState();
      closeModal('member-modal');
      renderAll();
    });

    // Settings actions
    $('btn-export-json').addEventListener('click', exportJSON);
    $('btn-export-md').addEventListener('click', exportMarkdown);
    $('input-import-json').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importJSONFile(f);
      e.target.value = '';
    });

    $('btn-gh-save').addEventListener('click', () => {
      const cfg = {
        owner: $('gh-owner').value.trim(),
        repo: $('gh-repo').value.trim(),
        branch: $('gh-branch').value.trim() || 'main',
        token: $('gh-token').value.trim()
      };
      localStorage.setItem(STORAGE_GH_KEY, JSON.stringify(cfg));
      updateSyncQuickButton();
      setSyncStatus('Configurazione salvata sul dispositivo.');
      showToast('Configurazione GitHub salvata');
    });

    $('btn-gh-push').addEventListener('click', () => {
      $('btn-gh-save').click();
      pushToGitHub();
    });

    $('btn-gh-pull').addEventListener('click', () => {
      $('btn-gh-save').click();
      pullFromGitHub(false);
    });

    $('btn-reset-data').addEventListener('click', () => {
      if (!confirm('Ripristinare tutte le attività ai dati originali del file Markdown? Le modifiche locali non esportate andranno perse.')) return;
      state = loadSeedState();
      saveState(false);
      closeModal('settings-modal');
      renderAll();
      showToast('Dati originali ripristinati');
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.hidden = true;
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-overlay').forEach((m) => (m.hidden = true));
      }
    });
  }

  /* ==================== INIT ==================== */
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    bindEvents();
    if (!tryRestoreSession()) {
      $('lock-screen').hidden = false;
      $('app').hidden = true;
    }
  });
})();
