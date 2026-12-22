(function () {
  'use strict';

  const STORAGE_DATA_KEY = 'fatum_dashboard_state_v1';
  const STORAGE_VAULT_V2_KEY = 'fatum_dashboard_vault_v2';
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

  let currentSession = null; // { v, isLegacy, role, userId, username, displayName, kekBytes, dekBytes }
  let adminKeyring = null;   // Only decrypted for Super User in v2
  let activeVaultV2 = null;  // Active v2 vault in memory
  let remoteVaultV2 = null;  // Latest remote v2 vault fetched from data.enc.json
  let hasUnpublishedChanges = false;
  let editingUserId = null;
  let editingSuperAdmin = false;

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

  function isSuperUser() {
    return Boolean(currentSession && currentSession.role === window.FatumAuth.ROLE_SUPERADMIN);
  }

  function requireSuperUser(silent = false) {
    if (isSuperUser()) return true;
    if (!silent) showToast('Modalità sola lettura: solo il Super User può modificare i dati');
    return false;
  }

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

  function formatTimestamp(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('it-IT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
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
    }, 2800);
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

  /* ==================== VAULT DISCOVERY & STORAGE ==================== */
  function getLocalV2Vault() {
    try {
      const raw = localStorage.getItem(STORAGE_VAULT_V2_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return window.FatumAuth.isV2Vault(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function getSeedV2Vault() {
    return window.FatumAuth.isV2Vault(window.FATUM_SEED) ? window.FATUM_SEED : null;
  }

  function resolveBestV2Vault(preferRemote = false) {
    const seedV2 = getSeedV2Vault();
    const localV2 = getLocalV2Vault();
    const candidates = preferRemote
      ? [remoteVaultV2, seedV2, localV2].filter(Boolean)
      : [remoteVaultV2, localV2, seedV2].filter(Boolean);

    if (!candidates.length) return null;
    if (preferRemote && remoteVaultV2) return remoteVaultV2;

    candidates.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return candidates[0];
  }

  async function fetchRemoteFileRaw() {
    try {
      const res = await fetch(`${GH_DATA_PATH}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function updateLockScreenModeUI() {
    const v2 = resolveBestV2Vault(false);
    const userGroup = $('lock-username-group');
    const hint = $('lock-mode-hint');
    const userInput = $('lock-username');
    const pwdInput = $('lock-password');

    if (v2) {
      userGroup.hidden = false;
      hint.textContent = 'Inserisci nome utente e password assegnati dal Super User.';
      if (!userInput.value) userInput.focus();
    } else {
      userGroup.hidden = true;
      hint.textContent = 'Modalità iniziale: inserisci la password principale per accedere come Super User.';
      pwdInput.focus();
    }
  }

  function persistSession(remember) {
    if (!currentSession) return;
    let serialized;
    if (currentSession.isLegacy) {
      serialized = window.FatumCrypto.toHex(currentSession.dekBytes);
    } else {
      serialized = JSON.stringify({
        v: 2,
        userId: currentSession.userId,
        kekHex: window.FatumCrypto.toHex(currentSession.kekBytes)
      });
    }
    if (remember) {
      localStorage.setItem(STORAGE_AUTH_KEY, serialized);
      sessionStorage.removeItem(STORAGE_AUTH_KEY);
    } else {
      sessionStorage.setItem(STORAGE_AUTH_KEY, serialized);
      localStorage.removeItem(STORAGE_AUTH_KEY);
    }
  }

  function isSessionRemembered() {
    return Boolean(localStorage.getItem(STORAGE_AUTH_KEY));
  }

  function unlockWithCredentials(username, password, remember) {
    const localV2 = getLocalV2Vault();
    const seedV2 = getSeedV2Vault();

    // Order of v2 vaults to try: freshest first, then fallback to other v2 copies if present
    const v2Candidates = [];
    const bestV2 = resolveBestV2Vault(false);
    if (bestV2) v2Candidates.push(bestV2);
    [remoteVaultV2, localV2, seedV2].forEach((v) => {
      if (v && !v2Candidates.includes(v)) v2Candidates.push(v);
    });

    if (v2Candidates.length > 0) {
      for (const vault of v2Candidates) {
        const res = window.FatumAuth.authenticateV2(vault, username, password);
        if (res) {
          // If authenticated as viewer against a stale local draft while a remote vault exists,
          // enforce authentication against the authoritative remote vault instead!
          if (res.session.role !== window.FatumAuth.ROLE_SUPERADMIN && remoteVaultV2 && vault !== remoteVaultV2) {
            const remoteCheck = window.FatumAuth.authenticateV2(remoteVaultV2, username, password);
            if (!remoteCheck) return false;
            currentSession = remoteCheck.session;
            adminKeyring = null;
            activeVaultV2 = remoteVaultV2;
            state = remoteCheck.state;
          } else {
            currentSession = res.session;
            adminKeyring = res.keyring;
            activeVaultV2 = vault;
            state = res.state;
          }

          hasUnpublishedChanges = Boolean(
            isSuperUser() &&
            localV2 &&
            (!remoteVaultV2 || String(localV2.updatedAt || '') > String(remoteVaultV2.updatedAt || ''))
          );
          persistSession(remember);
          enterDashboard();
          return true;
        }
      }
      return false;
    }

    // Legacy v1 fallback (only when no v2 vault exists yet)
    const v1Res = window.FatumAuth.authenticateV1Seed(window.FATUM_SEED, password);
    if (!v1Res) return false;

    currentSession = v1Res.session;
    adminKeyring = null;
    activeVaultV2 = null;
    loadLegacyLocalState(v1Res.state);
    persistSession(remember);
    enterDashboard();
    return true;
  }

  function tryRestoreSession() {
    const raw = localStorage.getItem(STORAGE_AUTH_KEY) || sessionStorage.getItem(STORAGE_AUTH_KEY);
    if (!raw) return false;

    // Try v2 session first
    if (raw.startsWith('{')) {
      try {
        const saved = JSON.parse(raw);
        if (saved && saved.v === 2 && saved.userId && saved.kekHex) {
          const localV2 = getLocalV2Vault();
          const bestV2 = resolveBestV2Vault(false);
          if (!bestV2) return false;

          let res = window.FatumAuth.restoreV2Session(bestV2, saved.userId, saved.kekHex);
          let chosenVault = bestV2;
          if (!res && remoteVaultV2 && remoteVaultV2 !== bestV2) {
            res = window.FatumAuth.restoreV2Session(remoteVaultV2, saved.userId, saved.kekHex);
            chosenVault = remoteVaultV2;
          }
          if (!res) {
            clearStoredSession();
            return false;
          }

          // Enforce remote authority for viewers
          if (res.session.role !== window.FatumAuth.ROLE_SUPERADMIN && remoteVaultV2 && chosenVault !== remoteVaultV2) {
            const remoteRes = window.FatumAuth.restoreV2Session(remoteVaultV2, saved.userId, saved.kekHex);
            if (!remoteRes) {
              clearStoredSession();
              return false;
            }
            res = remoteRes;
            chosenVault = remoteVaultV2;
          }

          currentSession = res.session;
          adminKeyring = res.keyring;
          activeVaultV2 = chosenVault;
          state = res.state;
          hasUnpublishedChanges = Boolean(
            isSuperUser() &&
            localV2 &&
            (!remoteVaultV2 || String(localV2.updatedAt || '') > String(remoteVaultV2.updatedAt || ''))
          );
          enterDashboard();
          return true;
        }
      } catch {
        clearStoredSession();
        return false;
      }
    }

    // Legacy v1 hex session (only allowed if no v2 vault has replaced it)
    if (resolveBestV2Vault(false)) {
      clearStoredSession();
      return false;
    }

    const v1Res = window.FatumAuth.restoreV1Seed(window.FATUM_SEED, raw);
    if (!v1Res) return false;

    currentSession = v1Res.session;
    adminKeyring = null;
    activeVaultV2 = null;
    loadLegacyLocalState(v1Res.state);
    enterDashboard();
    return true;
  }

  function clearStoredSession() {
    localStorage.removeItem(STORAGE_AUTH_KEY);
    sessionStorage.removeItem(STORAGE_AUTH_KEY);
  }

  function loadSeedState() {
    if (window.FatumAuth.isV2Vault(window.FATUM_SEED) && currentSession) {
      return window.FatumCrypto.decryptJSON(window.FATUM_SEED.payload, currentSession.dekBytes);
    }
    if (window.FatumAuth.isV1Seed(window.FATUM_SEED) && currentSession && currentSession.isLegacy) {
      return window.FatumCrypto.decryptJSON(window.FATUM_SEED.payload, currentSession.dekBytes);
    }
    return null;
  }

  function loadLegacyLocalState(fallbackState) {
    const raw = localStorage.getItem(STORAGE_DATA_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.v === 1 && parsed.ct) {
          state = window.FatumCrypto.decryptJSON(parsed, currentSession.dekBytes);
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
    state = fallbackState;
    saveState(false);
  }

  function saveState(notify = true) {
    if (!state || !currentSession) return;
    if (!requireSuperUser(true)) return;

    state.updatedAt = new Date().toISOString();

    if (currentSession.isLegacy) {
      const encrypted = window.FatumCrypto.encryptJSON(state, currentSession.dekBytes);
      localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encrypted));
    } else {
      activeVaultV2 = window.FatumAuth.buildV2Vault(state, adminKeyring, currentSession.dekBytes);
      localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(activeVaultV2));
      hasUnpublishedChanges = true;
      renderRoleBanner();
    }

    if (notify) showToast('Modifiche salvate');
  }

  function logout() {
    currentSession = null;
    adminKeyring = null;
    state = null;
    hasUnpublishedChanges = false;
    editingUserId = null;
    editingSuperAdmin = false;
    clearStoredSession();
    document.body.classList.remove('is-readonly');
    document.querySelectorAll('.modal-overlay').forEach((m) => (m.hidden = true));
    $('app').hidden = true;
    $('lock-screen').hidden = false;
    $('lock-username').value = '';
    $('lock-password').value = '';
    $('lock-error').hidden = true;
    updateLockScreenModeUI();
  }

  /* ==================== OPTIONAL GITHUB SYNC ==================== */
  function getGhConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_GH_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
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
    $('btn-sync-quick').hidden = !(isSuperUser() && cfg.owner && cfg.repo && cfg.token);
  }

  async function refreshFromRemote(silent = false) {
    if (!currentSession) return;
    const raw = await fetchRemoteFileRaw();
    if (!raw) {
      if (!silent) showToast('Nessun file pubblicato trovato sul server');
      return;
    }

    try {
      if (window.FatumAuth.isV2Vault(raw)) {
        remoteVaultV2 = raw;
        if (currentSession.isLegacy) {
          if (!silent) showToast('Rilevato archivio multi-utente remoto: effettua di nuovo il login');
          logout();
          return;
        }
        const check = window.FatumAuth.restoreV2Session(
          raw,
          currentSession.userId,
          window.FatumCrypto.toHex(currentSession.kekBytes)
        );
        if (!check) {
          showToast('Il tuo accesso è stato revocato o aggiornato dal Super User.');
          logout();
          return;
        }

        const isNewer = !state.updatedAt || (check.state.updatedAt && check.state.updatedAt > state.updatedAt);
        if (!silent || isNewer) {
          currentSession = check.session;
          adminKeyring = check.keyring;
          activeVaultV2 = raw;
          state = check.state;
          if (isSuperUser()) {
            localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(raw));
            hasUnpublishedChanges = false;
          }
          applyRoleUI();
          renderAll();
          if (!silent || isNewer) {
            showToast('Dati aggiornati dall\'ultima pubblicazione');
          }
        }
      } else if (raw.v === 1 && raw.ct && currentSession.isLegacy) {
        const remoteState = window.FatumCrypto.decryptJSON(raw, currentSession.dekBytes);
        if (!silent || !state.updatedAt || (remoteState.updatedAt && remoteState.updatedAt > state.updatedAt)) {
          state = remoteState;
          localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(raw));
          renderAll();
          showToast('Aggiornato con gli ultimi dati condivisi');
        }
      }
    } catch (err) {
      if (!silent) showToast(`Impossibile leggere i dati remoti: ${err.message}`);
    }
  }

  async function pullFromGitHub(silent = false) {
    if (!requireSuperUser()) return;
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
        if (!silent) setSyncStatus('Nessun file sincronizzato trovato sul repository. Usa "Pubblica su GitHub" per crearlo.');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const decoded = decodeURIComponent(escape(atob(json.content.replace(/\n/g, ''))));
      const parsed = JSON.parse(decoded);

      if (window.FatumAuth.isV2Vault(parsed)) {
        remoteVaultV2 = parsed;
        if (currentSession.isLegacy) {
          setSyncStatus('Su GitHub è presente un archivio v2 multi-utente. Effettua il login con le credenziali v2.');
          return;
        }
        const check = window.FatumAuth.restoreV2Session(
          parsed,
          currentSession.userId,
          window.FatumCrypto.toHex(currentSession.kekBytes)
        );
        if (!check) throw new Error('Credenziali non valide per il file su GitHub');
        currentSession = check.session;
        adminKeyring = check.keyring;
        activeVaultV2 = parsed;
        state = check.state;
        localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(parsed));
        hasUnpublishedChanges = false;
        applyRoleUI();
        renderAll();
      } else {
        const remoteState = window.FatumCrypto.decryptJSON(parsed, currentSession.dekBytes);
        state = remoteState;
        localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(parsed));
        renderAll();
      }

      if (!silent) {
        setSyncStatus('Dati ricaricati correttamente da GitHub.');
        showToast('Sincronizzato da GitHub');
      }
    } catch (err) {
      if (!silent) setSyncStatus(`Errore caricamento GitHub: ${err.message}`);
    }
  }

  function buildPublishableDataPayload() {
    state.updatedAt = new Date().toISOString();
    if (currentSession.isLegacy) {
      const encrypted = window.FatumCrypto.encryptJSON(state, currentSession.dekBytes);
      localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(encrypted));
      return encrypted;
    }
    activeVaultV2 = window.FatumAuth.buildV2Vault(state, adminKeyring, currentSession.dekBytes);
    localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(activeVaultV2));
    return activeVaultV2;
  }

  async function pushToGitHub() {
    if (!requireSuperUser()) return;
    const cfg = getGhConfig();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      setSyncStatus('Compila Owner, Repository e GitHub Token prima di pubblicare.');
      showToast('Configura prima il GitHub Token nelle Impostazioni');
      openSettingsModal();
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

      const publishObj = buildPublishableDataPayload();
      const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(publishObj, null, 2))));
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
      if (window.FatumAuth.isV2Vault(publishObj)) {
        remoteVaultV2 = publishObj;
      }
      hasUnpublishedChanges = false;
      renderRoleBanner();
      setSyncStatus('Modifiche e utenti pubblicati su GitHub! Saranno visibili ai lettori entro ~1 minuto.');
      showToast('Pubblicato su GitHub');
    } catch (err) {
      setSyncStatus(`Errore pubblicazione: ${err.message}`);
      showToast(`Errore pubblicazione: ${err.message}`);
    }
  }

  function setSyncStatus(msg) {
    const el = $('gh-sync-status');
    if (el) el.textContent = msg;
  }

  /* ==================== ROLE UI & ENTER DASHBOARD ==================== */
  function applyRoleUI() {
    const admin = isSuperUser();
    document.body.classList.toggle('is-readonly', !admin);

    document.querySelectorAll('[data-admin-only]').forEach((el) => {
      el.hidden = !admin;
    });

    $('btn-users').hidden = !admin;
    $('btn-refresh-remote').hidden = admin;
    $('settings-viewer-block').hidden = admin;

    const badge = $('role-badge');
    badge.hidden = false;
    if (admin) {
      badge.className = 'role-badge role-superadmin';
      badge.title = `Accesso Super User (${currentSession.username})`;
      badge.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        <span class="role-badge-text">Super User</span>
      `;
    } else {
      badge.className = 'role-badge role-viewer';
      badge.title = `${currentSession.displayName} (@${currentSession.username}) — Solo lettura`;
      badge.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        <span class="role-badge-text">${escapeHtml(currentSession.displayName)} · Solo lettura</span>
      `;
    }

    const hint = $('cal-undated-hint');
    if (hint) {
      hint.textContent = admin
        ? "Clicca un'attività per modificarla o assegnarle una data sul calendario."
        : "Clicca un'attività per consultarne i dettagli.";
    }

    updateSyncQuickButton();
    renderRoleBanner();
  }

  function renderRoleBanner() {
    const banner = $('role-banner');
    if (!banner || !currentSession) return;

    if (!isSuperUser()) {
      const updated = state && state.updatedAt ? ` · Aggiornato: ${formatTimestamp(state.updatedAt)}` : '';
      banner.className = 'role-banner banner-viewer';
      banner.hidden = false;
      banner.innerHTML = `
        <div class="role-banner-copy">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#6aa7f5" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          <div>
            <strong>Modalità solo lettura</strong> (${escapeHtml(currentSession.displayName)})${escapeHtml(updated)}
          </div>
        </div>
        <div class="role-banner-actions">
          <button type="button" class="btn btn-ghost btn-xs" id="btn-banner-refresh">Aggiorna dati</button>
        </div>
      `;
      $('btn-banner-refresh').addEventListener('click', () => refreshFromRemote(false));
      return;
    }

    if (currentSession.isLegacy) {
      banner.className = 'role-banner banner-legacy';
      banner.hidden = false;
      banner.innerHTML = `
        <div class="role-banner-copy">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--accent)" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <div>
            <strong>Accesso con password unica (legacy):</strong> attiva la gestione utenti per impostare il tuo profilo Super User e creare accessi in sola lettura.
          </div>
        </div>
        <div class="role-banner-actions">
          <button type="button" class="btn btn-primary btn-xs" id="btn-banner-setup-users">Configura Utenti</button>
        </div>
      `;
      $('btn-banner-setup-users').addEventListener('click', openUsersModal);
      return;
    }

    if (hasUnpublishedChanges) {
      const cfg = getGhConfig();
      const canPush = Boolean(cfg.owner && cfg.repo && cfg.token);
      banner.className = 'role-banner banner-dirty';
      banner.hidden = false;
      banner.innerHTML = `
        <div class="role-banner-copy">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--warning)" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <div>
            <strong>Modifiche locali non ancora pubblicate:</strong> pubblica su GitHub (o scarica <code>data.enc.json</code>) per renderle visibili ai lettori.
          </div>
        </div>
        <div class="role-banner-actions">
          ${canPush
            ? '<button type="button" class="btn btn-primary btn-xs" id="btn-banner-push">Pubblica ora</button>'
            : '<button type="button" class="btn btn-secondary btn-xs" id="btn-banner-export-enc">Scarica data.enc.json</button>'
          }
          <button type="button" class="btn btn-ghost btn-xs" id="btn-banner-open-sync">Impostazioni Sync</button>
        </div>
      `;
      const pushBtn = $('btn-banner-push');
      if (pushBtn) pushBtn.addEventListener('click', pushToGitHub);
      const encBtn = $('btn-banner-export-enc');
      if (encBtn) encBtn.addEventListener('click', exportEncryptedDataJson);
      $('btn-banner-open-sync').addEventListener('click', openSettingsModal);
      return;
    }

    banner.hidden = true;
  }

  function enterDashboard() {
    $('lock-screen').hidden = true;
    $('app').hidden = false;
    populateStaticSelects();
    applyRoleUI();
    renderAll();
    // Silent check for newer published data
    if (!hasUnpublishedChanges) {
      refreshFromRemote(true);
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
    const admin = isSuperUser();
    const cat = catById(task.category);
    const isDone = task.status === 'done';
    const monthInfo = monthMetaByKey(task.month);
    const dateTag = task.date
      ? `<span class="tag tag-date">${escapeHtml(formatItalianDate(task.date))}</span>`
      : (showMonthBadge ? `<span class="tag tag-date">${escapeHtml(monthInfo.short)}</span>` : '');

    const checkIcon = isDone
      ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>'
      : '';

    const checkEl = admin
      ? `<button type="button" class="task-check ${isDone ? 'checked' : ''}" data-action="toggle-done" title="${isDone ? 'Segna da fare' : 'Segna completata'}" aria-label="Cambia stato completamento">${checkIcon}</button>`
      : `<span class="task-check ${isDone ? 'checked' : ''}" aria-hidden="true">${checkIcon}</span>`;

    const actionsHtml = admin
      ? `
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
      `
      : `
        <div class="task-actions">
          <span class="tag tag-status-${escapeHtml(task.status)}">${escapeHtml(STATUS_LABELS[task.status] || task.status)}</span>
        </div>
      `;

    return `
      <div class="task-item ${isDone ? 'is-done' : ''}" data-task-id="${escapeHtml(task.id)}">
        ${checkEl}
        <div class="task-body">
          <div class="task-head">
            <span class="task-title" data-action="${admin ? 'edit-task' : 'view-task'}">${escapeHtml(task.title)}</span>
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
        ${actionsHtml}
      </div>
    `;
  }

  function renderListView() {
    const admin = isSuperUser();
    const container = $('view-list');
    const tasks = sortTasks(getFilteredTasks());

    if (!tasks.length) {
      container.innerHTML = `
        <div class="empty-state">
          <p>Nessuna attività corrisponde ai filtri selezionati.</p>
          ${admin ? '<button type="button" class="btn btn-primary btn-sm" id="btn-empty-add">+ Crea nuova attività</button>' : ''}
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
                ${admin ? `
                  <button type="button" class="btn btn-ghost btn-xs" data-edit-month="${m.key}" title="Modifica tema mensile">Modifica tema</button>
                  <button type="button" class="btn btn-ghost btn-xs" data-add-month="${m.key}">+ Attività</button>
                ` : ''}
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
                ${admin ? `<button type="button" class="btn btn-ghost btn-xs" data-add-cat="${cat.id}">+ Attività</button>` : ''}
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
    const admin = isSuperUser();
    const meta = monthMetaByKey(calMonthKey);
    const themeObj = state.months[calMonthKey] || {};
    $('cal-month-title').textContent = meta.label;
    $('cal-month-theme').textContent = themeObj.theme ? `Tema: ${themeObj.theme}` : 'Nessun tema impostato';

    const monthsWithTasks = new Set(state.tasks.map((t) => t.month));
    const quickMonths = MONTHS_META.filter((m, idx) => idx <= 6 || monthsWithTasks.has(m.key) || m.key === calMonthKey);
    $('cal-quick-months').innerHTML = quickMonths.map((m) => `
      <button type="button" class="month-chip ${m.key === calMonthKey ? 'active' : ''}" data-cal-month="${m.key}">${m.short}</button>
    `).join('');

    const year = meta.year;
    const month = meta.month;
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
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
            ${admin ? '<span class="cal-day-add" title="Aggiungi in questa data">+</span>' : ''}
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
      : `<p class="side-hint">${admin ? 'Nessuna attività fissata per questo giorno. Tocca "+ Aggiungi" per crearne una.' : 'Nessuna attività fissata per questo giorno.'}</p>`;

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
      : `<p class="side-hint">${admin ? 'Nessuna data fissata in questo mese. Clicca un giorno nel calendario per aggiungerla.' : 'Nessuna data fissata in questo mese.'}</p>`;
  }

  /* ==================== BANNERS VIEW ==================== */
  function renderBannersView() {
    const admin = isSuperUser();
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
                ${admin
                  ? `<button type="button" class="btn btn-ghost btn-xs" data-banner-edit="${escapeHtml(t.id)}">Modifica</button>`
                  : `<button type="button" class="btn btn-ghost btn-xs" data-banner-view="${escapeHtml(t.id)}">Dettagli</button>`
                }
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  /* ==================== TEAM / 6 DICEMBRE VIEW ==================== */
  function renderTeamView() {
    const admin = isSuperUser();
    const container = $('view-team');
    const av = state.availability;

    container.innerHTML = `
      <div class="team-header-card">
        <div>
          <span class="group-month-label">Dicembre 2026</span>
          <h2 class="brand-serif" style="margin-top:8px">${escapeHtml(av.title)}</h2>
          <p>${escapeHtml(av.description)}</p>
        </div>
        ${admin ? '<button type="button" class="btn btn-primary" id="btn-add-member">+ Aggiungi militante</button>' : ''}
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
              ${admin ? `
                <button type="button" class="icon-btn" data-edit-member="${escapeHtml(m.id)}" title="Modifica disponibilità" aria-label="Modifica">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
              ` : ''}
            </div>
            <div class="member-note">${escapeHtml(m.note || 'Nessuna nota inserita')}</div>
          </article>
        `).join('')}
      </div>
    `;

    const addBtn = $('btn-add-member');
    if (addBtn) addBtn.addEventListener('click', () => openMemberModal());
  }

  /* ==================== MODALS ==================== */
  function openModal(id) {
    $(id).hidden = false;
  }

  function closeModal(id) {
    $(id).hidden = true;
  }

  function openTaskDetailModal(task) {
    if (!task) return;
    const cat = catById(task.category);
    const m = monthMetaByKey(task.month);
    const theme = state.months[task.month]?.theme || '';

    $('task-detail-title').textContent = task.title;
    $('task-detail-body').innerHTML = `
      <div class="detail-meta-row">
        <span class="tag" style="background:${cat.color}22;color:${cat.color};border-color:${cat.color}55">${escapeHtml(cat.label)}</span>
        <span class="tag tag-status-${escapeHtml(task.status)}">${escapeHtml(STATUS_LABELS[task.status] || task.status)}</span>
        <span class="tag tag-date">${escapeHtml(task.date ? formatItalianDate(task.date) : m.label)}</span>
      </div>
      ${theme ? `<div class="detail-field"><span class="detail-field-label">Tema del mese</span>${escapeHtml(theme)}</div>` : ''}
      ${task.quote ? `<blockquote class="detail-quote">${escapeHtml(task.quote)}</blockquote>` : ''}
      ${task.assignee ? `<div class="detail-field"><span class="detail-field-label">Referenti / Coinvolti</span>${escapeHtml(task.assignee)}</div>` : ''}
      ${task.notes ? `<div class="detail-field"><span class="detail-field-label">Note operative</span>${escapeHtml(task.notes)}</div>` : ''}
      <div class="modal-footer">
        <span class="side-hint" style="margin:0">Consultazione in sola lettura</span>
        <button type="button" class="btn btn-secondary btn-sm" data-close="task-detail-modal">Chiudi</button>
      </div>
    `;
    $('task-detail-body').querySelector('[data-close="task-detail-modal"]').addEventListener('click', () => closeModal('task-detail-modal'));
    openModal('task-detail-modal');
  }

  function openTaskModal(task = null, defaults = {}) {
    if (!requireSuperUser()) {
      if (task) openTaskDetailModal(task);
      return;
    }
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
    if (!requireSuperUser()) return;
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
    if (!requireSuperUser()) return;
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
    if (isSuperUser()) {
      const cfg = getGhConfig();
      $('gh-owner').value = cfg.owner || '';
      $('gh-repo').value = cfg.repo || '';
      $('gh-branch').value = cfg.branch || 'main';
      $('gh-token').value = cfg.token || '';
      setSyncStatus('');
    }
    openModal('settings-modal');
  }

  /* ==================== USER MANAGEMENT MODAL (SUPER USER) ==================== */
  function openUsersModal() {
    if (!requireSuperUser()) return;
    editingUserId = null;
    editingSuperAdmin = false;
    renderUsersModal();
    openModal('users-modal');
  }

  function rebuildAndSaveV2Vault(rotateDek = false) {
    if (!requireSuperUser() || currentSession.isLegacy || !adminKeyring) return;
    if (rotateDek) {
      currentSession.dekBytes = window.FatumCrypto.generateDEK();
    }
    state.updatedAt = new Date().toISOString();
    activeVaultV2 = window.FatumAuth.buildV2Vault(state, adminKeyring, currentSession.dekBytes);
    localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(activeVaultV2));
    hasUnpublishedChanges = true;
    persistSession(isSessionRemembered());
    applyRoleUI();
  }

  function renderUsersModal() {
    const body = $('users-modal-body');
    if (!body || !isSuperUser()) return;

    if (currentSession.isLegacy) {
      body.innerHTML = `
        <div class="helper-callout">
          <strong>Come funziona il nuovo sistema a ruoli:</strong><br/>
          &bull; <strong>Super User (tu):</strong> controlli dati, utenti, password e pubblicazione su GitHub.<br/>
          &bull; <strong>Lettori (solo lettura):</strong> accedono con credenziali separate e cifratura a busta dedicata; possono consultare tutto ma non possono modificare, aggiungere, eliminare né accedere alla gestione utenti.<br/>
          &bull; Nessun nome utente o dato compare in chiaro nel repository pubblico.
        </div>

        <form id="form-init-v2" class="settings-block">
          <h3>1. Configura il tuo profilo Super User</h3>
          <div class="form-row">
            <div class="form-group">
              <label for="init-admin-user">Username Super User *</label>
              <input type="text" id="init-admin-user" class="input" value="ruryx00" required autocapitalize="none" spellcheck="false" />
            </div>
            <div class="form-group">
              <label for="init-admin-name">Nome visualizzato</label>
              <input type="text" id="init-admin-name" class="input" value="Super User" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="init-admin-pass">Password Super User *</label>
              <input type="password" id="init-admin-pass" class="input" placeholder="Minimo 4 caratteri" required minlength="4" />
            </div>
            <div class="form-group">
              <label for="init-admin-pass2">Conferma Password *</label>
              <input type="password" id="init-admin-pass2" class="input" placeholder="Ripeti password" required minlength="4" />
            </div>
          </div>

          <h3 style="margin-top:6px">2. Primo accesso Solo Lettura (opzionale)</h3>
          <label class="remember-row">
            <input type="checkbox" id="init-create-viewer" checked />
            <span>Crea subito un account in sola lettura per il gruppo</span>
          </label>
          <div id="init-viewer-fields" class="form-row">
            <div class="form-group">
              <label for="init-viewer-user">Username Lettore</label>
              <input type="text" id="init-viewer-user" class="input" value="militanti" autocapitalize="none" spellcheck="false" />
            </div>
            <div class="form-group">
              <label for="init-viewer-pass">Password Lettore</label>
              <input type="password" id="init-viewer-pass" class="input" placeholder="Password diversa dalla tua" />
            </div>
          </div>

          <p id="init-v2-error" class="lock-error" hidden></p>
          <div class="btn-row" style="margin-top:4px">
            <button type="submit" class="btn btn-primary">Attiva Gestione Utenti (v2)</button>
            <button type="button" class="btn btn-ghost" data-close="users-modal">Annulla</button>
          </div>
        </form>
      `;

      const chk = $('init-create-viewer');
      const vFields = $('init-viewer-fields');
      chk.addEventListener('change', () => {
        vFields.hidden = !chk.checked;
      });
      body.querySelector('[data-close="users-modal"]').addEventListener('click', () => closeModal('users-modal'));

      $('form-init-v2').addEventListener('submit', (e) => {
        e.preventDefault();
        const errEl = $('init-v2-error');
        errEl.hidden = true;
        const adminUser = $('init-admin-user').value.trim();
        const adminName = $('init-admin-name').value.trim();
        const p1 = $('init-admin-pass').value;
        const p2 = $('init-admin-pass2').value;

        if (p1 !== p2) {
          errEl.textContent = 'Le due password Super User non coincidono.';
          errEl.hidden = false;
          return;
        }

        let initialViewer = null;
        if (chk.checked) {
          const vUser = $('init-viewer-user').value.trim();
          const vPass = $('init-viewer-pass').value;
          if (!vUser || vPass.length < 4) {
            errEl.textContent = 'Inserisci username e password (almeno 4 caratteri) per il lettore, oppure deseleziona la casella.';
            errEl.hidden = false;
            return;
          }
          if (vUser.toLowerCase() === adminUser.toLowerCase()) {
            errEl.textContent = 'Lo username del lettore deve essere diverso da quello del Super User.';
            errEl.hidden = false;
            return;
          }
          initialViewer = {
            username: vUser,
            displayName: 'Militanti',
            password: vPass,
            note: 'Accesso condiviso in sola lettura'
          };
        }

        try {
          const remember = isSessionRemembered();
          const initRes = window.FatumAuth.initializeV2Vault(state, {
            username: adminUser,
            displayName: adminName,
            password: p1,
            initialViewer
          });
          currentSession = initRes.session;
          adminKeyring = initRes.keyring;
          activeVaultV2 = initRes.vault;
          localStorage.setItem(STORAGE_VAULT_V2_KEY, JSON.stringify(activeVaultV2));
          hasUnpublishedChanges = true;
          persistSession(remember);
          applyRoleUI();
          renderUsersModal();
          showToast('Gestione utenti attivata! Ora pubblica su GitHub o scarica i file.');
        } catch (err) {
          errEl.textContent = err.message;
          errEl.hidden = false;
        }
      });
      return;
    }

    // V2 Active Management UI
    const superAdmin = adminKeyring.users.find((u) => u.role === window.FatumAuth.ROLE_SUPERADMIN);
    const viewers = adminKeyring.users.filter((u) => u.role !== window.FatumAuth.ROLE_SUPERADMIN);
    const activeViewersCount = viewers.filter((u) => u.active !== false).length;

    body.innerHTML = `
      <div class="settings-block">
        <h3>Super User (Amministratore)</h3>
        <div class="user-card is-superadmin">
          <div class="user-card-info">
            <div class="member-avatar">${escapeHtml((superAdmin.displayName || 'S').charAt(0).toUpperCase())}</div>
            <div class="user-card-text">
              <div class="user-card-name">
                <span>${escapeHtml(superAdmin.displayName)}</span>
                <span class="tag" style="background:var(--accent-soft);color:var(--accent);border-color:var(--border-strong)">Super User</span>
              </div>
              <div class="user-card-sub">@${escapeHtml(superAdmin.username)} &bull; Lettura, scrittura, gestione utenti e pubblicazione</div>
            </div>
          </div>
          <div class="user-card-actions">
            <button type="button" class="btn btn-secondary btn-xs" id="btn-toggle-edit-admin">${editingSuperAdmin ? 'Chiudi' : 'Modifica credenziali'}</button>
          </div>
        </div>
        ${editingSuperAdmin ? `
          <form id="form-edit-superadmin" class="user-inline-form">
            <div class="form-row">
              <div class="form-group">
                <label for="edit-sa-user">Username Super User *</label>
                <input type="text" id="edit-sa-user" class="input" value="${escapeHtml(superAdmin.username)}" required autocapitalize="none" spellcheck="false" />
              </div>
              <div class="form-group">
                <label for="edit-sa-name">Nome visualizzato</label>
                <input type="text" id="edit-sa-name" class="input" value="${escapeHtml(superAdmin.displayName)}" />
              </div>
            </div>
            <div class="form-group">
              <label for="edit-sa-pass">Nuova password (lascia vuoto per non cambiarla)</label>
              <input type="password" id="edit-sa-pass" class="input" placeholder="Nuova password Super User..." />
            </div>
            <div class="btn-row">
              <button type="submit" class="btn btn-primary btn-sm">Salva profilo Super User</button>
            </div>
          </form>
        ` : ''}
      </div>

      <div class="settings-block">
        <h3>Utenti in Sola Lettura (${activeViewersCount} attivi su ${viewers.length})</h3>
        <p class="settings-desc">Questi utenti possono visualizzare calendario, attività, striscioni e disponibilità, ma <strong>non possono modificare nulla</strong>. Disabilitando o eliminando un utente la chiave dei dati (DEK) viene ruotata automaticamente.</p>
        <div class="users-list">
          ${viewers.length ? viewers.map((u) => {
            const isActive = u.active !== false;
            const isEditing = editingUserId === u.id;
            return `
              <div>
                <div class="user-card ${isActive ? '' : 'is-inactive'}">
                  <div class="user-card-info">
                    <div class="member-avatar">${escapeHtml((u.displayName || u.username || '?').charAt(0).toUpperCase())}</div>
                    <div class="user-card-text">
                      <div class="user-card-name">
                        <span>${escapeHtml(u.displayName || u.username)}</span>
                        <span class="tag ${isActive ? 'status-pill-active' : 'status-pill-disabled'}">${isActive ? 'Attivo' : 'Disabilitato'}</span>
                        <span class="tag avail-pending">Solo lettura</span>
                      </div>
                      <div class="user-card-sub">@${escapeHtml(u.username)}${u.note ? ' &bull; ' + escapeHtml(u.note) : ''}</div>
                    </div>
                  </div>
                  <div class="user-card-actions">
                    <button type="button" class="btn btn-ghost btn-xs" data-user-edit="${escapeHtml(u.id)}">${isEditing ? 'Chiudi' : 'Modifica'}</button>
                    <button type="button" class="btn btn-secondary btn-xs" data-user-toggle="${escapeHtml(u.id)}">${isActive ? 'Disabilita' : 'Riattiva'}</button>
                    <button type="button" class="btn btn-danger btn-xs" data-user-delete="${escapeHtml(u.id)}">Elimina</button>
                  </div>
                </div>
                ${isEditing ? `
                  <form class="user-inline-form" data-edit-user-form="${escapeHtml(u.id)}">
                    <div class="form-row">
                      <div class="form-group">
                        <label>Username *</label>
                        <input type="text" name="username" class="input" value="${escapeHtml(u.username)}" required autocapitalize="none" spellcheck="false" />
                      </div>
                      <div class="form-group">
                        <label>Nome visualizzato</label>
                        <input type="text" name="displayName" class="input" value="${escapeHtml(u.displayName || '')}" />
                      </div>
                    </div>
                    <div class="form-row">
                      <div class="form-group">
                        <label>Nuova password (opzionale)</label>
                        <input type="password" name="newPassword" class="input" placeholder="Lascia vuoto per mantenere" />
                      </div>
                      <div class="form-group">
                        <label>Note</label>
                        <input type="text" name="note" class="input" value="${escapeHtml(u.note || '')}" placeholder="Es. Sezione / ruolo" />
                      </div>
                    </div>
                    <div class="btn-row">
                      <button type="submit" class="btn btn-primary btn-sm">Salva modifiche</button>
                    </div>
                  </form>
                ` : ''}
              </div>
            `;
          }).join('') : '<p class="side-hint" style="margin:0">Nessun utente in sola lettura creato. Aggiungine uno qui sotto.</p>'}
        </div>
      </div>

      <form id="form-add-viewer" class="settings-block">
        <h3>Aggiungi Nuovo Utente (Solo Lettura)</h3>
        <div class="form-row">
          <div class="form-group">
            <label for="new-viewer-user">Username *</label>
            <input type="text" id="new-viewer-user" class="input" placeholder="Es. marco o militanti" required autocapitalize="none" spellcheck="false" />
          </div>
          <div class="form-group">
            <label for="new-viewer-name">Nome visualizzato</label>
            <input type="text" id="new-viewer-name" class="input" placeholder="Es. Marco" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="new-viewer-pass">Password *</label>
            <input type="password" id="new-viewer-pass" class="input" placeholder="Minimo 4 caratteri" required minlength="4" />
          </div>
          <div class="form-group">
            <label for="new-viewer-note">Note (opzionale)</label>
            <input type="text" id="new-viewer-note" class="input" placeholder="Es. Militante / ospite" />
          </div>
        </div>
        <p id="add-viewer-error" class="lock-error" hidden></p>
        <div class="btn-row">
          <button type="submit" class="btn btn-primary btn-sm">+ Crea utente sola lettura</button>
        </div>
      </form>

      <div class="settings-block">
        <h3>Pubblicazione &amp; Sicurezza</h3>
        <p class="settings-desc">Dopo aver creato, modificato o revocato un utente, pubblica su GitHub (oppure carica manualmente <code>data.enc.json</code> / <code>seed.js</code> nel repository) affinché i lettori ricevano gli accessi aggiornati.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary btn-sm" id="btn-users-push">Pubblica su GitHub</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-users-dl-enc">Scarica data.enc.json</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-users-dl-seed">Scarica seed.js (v2)</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-users-rotate">Ruota chiave dati (DEK)</button>
        </div>
      </div>
    `;

    // Bind events inside users modal
    $('btn-toggle-edit-admin').addEventListener('click', () => {
      editingSuperAdmin = !editingSuperAdmin;
      renderUsersModal();
    });

    const saForm = $('form-edit-superadmin');
    if (saForm) {
      saForm.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const username = $('edit-sa-user').value.trim();
          const displayName = $('edit-sa-name').value.trim();
          const newPassword = $('edit-sa-pass').value;
          const { user } = window.FatumAuth.updateUserInKeyring(adminKeyring, superAdmin.id, {
            username,
            displayName,
            newPassword: newPassword || undefined
          });
          currentSession.username = user.username;
          currentSession.displayName = user.displayName;
          currentSession.kekBytes = window.FatumCrypto.fromHex(user.kekHex);
          editingSuperAdmin = false;
          rebuildAndSaveV2Vault(false);
          renderUsersModal();
          showToast('Profilo Super User aggiornato');
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    body.querySelectorAll('[data-user-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.userEdit;
        editingUserId = editingUserId === id ? null : id;
        renderUsersModal();
      });
    });

    body.querySelectorAll('[data-user-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.userToggle;
        const target = adminKeyring.users.find((u) => u.id === id);
        if (!target) return;
        const nextActive = target.active === false;
        try {
          const { shouldRotateDek } = window.FatumAuth.updateUserInKeyring(adminKeyring, id, { active: nextActive });
          rebuildAndSaveV2Vault(shouldRotateDek);
          renderUsersModal();
          showToast(nextActive ? `Utente @${target.username} riattivato` : `Utente @${target.username} disabilitato e chiave ruotata`);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    body.querySelectorAll('[data-user-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.userDelete;
        const target = adminKeyring.users.find((u) => u.id === id);
        if (!target) return;
        if (!confirm(`Eliminare definitivamente l'utente "${target.displayName}" (@${target.username})? La chiave dati verrà ruotata automaticamente.`)) {
          return;
        }
        try {
          const { shouldRotateDek } = window.FatumAuth.removeUserFromKeyring(adminKeyring, id);
          if (editingUserId === id) editingUserId = null;
          rebuildAndSaveV2Vault(shouldRotateDek);
          renderUsersModal();
          showToast(`Utente @${target.username} eliminato e chiave dati ruotata`);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    body.querySelectorAll('[data-edit-user-form]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = form.dataset.editUserForm;
        const fd = new FormData(form);
        try {
          const { shouldRotateDek } = window.FatumAuth.updateUserInKeyring(adminKeyring, id, {
            username: String(fd.get('username') || ''),
            displayName: String(fd.get('displayName') || ''),
            newPassword: String(fd.get('newPassword') || '') || undefined,
            note: String(fd.get('note') || '')
          });
          editingUserId = null;
          rebuildAndSaveV2Vault(shouldRotateDek);
          renderUsersModal();
          showToast('Utente aggiornato');
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    $('form-add-viewer').addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = $('add-viewer-error');
      errEl.hidden = true;
      try {
        const rec = window.FatumAuth.addViewerToKeyring(adminKeyring, {
          username: $('new-viewer-user').value,
          displayName: $('new-viewer-name').value,
          password: $('new-viewer-pass').value,
          note: $('new-viewer-note').value
        });
        rebuildAndSaveV2Vault(false);
        renderUsersModal();
        showToast(`Utente sola lettura @${rec.username} creato`);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      }
    });

    $('btn-users-push').addEventListener('click', pushToGitHub);
    $('btn-users-dl-enc').addEventListener('click', exportEncryptedDataJson);
    $('btn-users-dl-seed').addEventListener('click', exportSeedJsV2);
    $('btn-users-rotate').addEventListener('click', () => {
      if (!confirm('Ruotare la chiave di cifratura dati (DEK)? Gli utenti attivi continueranno ad accedere con la stessa password dopo la pubblicazione.')) return;
      rebuildAndSaveV2Vault(true);
      showToast('Chiave dati (DEK) ruotata: pubblica o scarica data.enc.json');
    });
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
    if (!requireSuperUser()) return;
    downloadFile(
      `fatum-calendarizzazione-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 2),
      'application/json'
    );
    showToast('File JSON esportato');
  }

  function exportEncryptedDataJson() {
    if (!requireSuperUser()) return;
    const publishObj = buildPublishableDataPayload();
    downloadFile('data.enc.json', JSON.stringify(publishObj, null, 2), 'application/json');
    showToast('File data.enc.json scaricato');
  }

  function exportSeedJsV2() {
    if (!requireSuperUser()) return;
    if (currentSession.isLegacy) {
      showToast('Attiva prima la Gestione Utenti (v2) per generare seed.js multi-utente');
      openUsersModal();
      return;
    }
    const publishObj = buildPublishableDataPayload();
    downloadFile('seed.js', window.FatumAuth.generateSeedJsContent(publishObj), 'application/javascript;charset=utf-8');
    showToast('File seed.js (v2) scaricato');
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
    if (!requireSuperUser()) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.tasks) || !parsed.months) {
          throw new Error('Struttura JSON non valida');
        }
        state = parsed;
        if (!state.availability) {
          const fallback = loadSeedState();
          state.availability = (fallback && fallback.availability) || { title: 'Disponibilità', description: '', members: [] };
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
      const username = $('lock-username').value.trim();
      const pwd = $('lock-password').value.trim();
      const remember = $('remember-session').checked;
      if (!unlockWithCredentials(username, pwd, remember)) {
        $('lock-error').textContent = resolveBestV2Vault(false)
          ? 'Credenziali non valide o account disabilitato. Riprova.'
          : 'Password errata. Riprova.';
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
    $('btn-users').addEventListener('click', openUsersModal);
    $('btn-refresh-remote').addEventListener('click', () => refreshFromRemote(false));
    $('fab-add-task').addEventListener('click', () => {
      if (!requireSuperUser()) return;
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
        if (!requireSuperUser()) return;
        openMonthModal(editMonthBtn.dataset.editMonth);
        return;
      }
      const addMonthBtn = e.target.closest('[data-add-month]');
      if (addMonthBtn) {
        if (!requireSuperUser()) return;
        openTaskModal(null, { month: addMonthBtn.dataset.addMonth });
        return;
      }
      const addCatBtn = e.target.closest('[data-add-cat]');
      if (addCatBtn) {
        if (!requireSuperUser()) return;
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
        if (!requireSuperUser()) return;
        task.status = task.status === 'done' ? 'todo' : 'done';
        saveState();
        renderAll();
      } else if (actionEl.dataset.action === 'edit-task') {
        if (isSuperUser()) openTaskModal(task);
        else openTaskDetailModal(task);
      } else if (actionEl.dataset.action === 'view-task') {
        openTaskDetailModal(task);
      }
    });

    $('view-list').addEventListener('change', (e) => {
      const sel = e.target.closest('[data-action="status-change"]');
      if (!sel) return;
      if (!requireSuperUser()) {
        renderListView();
        return;
      }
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
        if (task) {
          if (isSuperUser()) openTaskModal(task);
          else openTaskDetailModal(task);
        }
        return;
      }
      const cell = e.target.closest('[data-cal-date]');
      if (cell) {
        const iso = cell.dataset.calDate;
        if (!isSuperUser()) {
          selectedCalDate = iso;
          renderCalendarView();
          return;
        }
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

    // Banners edit / view
    $('view-banners').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-banner-edit]');
      if (editBtn) {
        const task = state.tasks.find((t) => t.id === editBtn.dataset.bannerEdit);
        if (task) {
          if (isSuperUser()) openTaskModal(task);
          else openTaskDetailModal(task);
        }
        return;
      }
      const viewBtn = e.target.closest('[data-banner-view]');
      if (viewBtn) {
        const task = state.tasks.find((t) => t.id === viewBtn.dataset.bannerView);
        if (task) openTaskDetailModal(task);
      }
    });

    // Team edit
    $('view-team').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-member]');
      if (!btn || !requireSuperUser()) return;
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
      if (!requireSuperUser()) return;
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
      if (!requireSuperUser()) return;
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
      if (!requireSuperUser()) return;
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
      if (!requireSuperUser()) return;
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
      if (!requireSuperUser()) return;
      const id = $('member-id').value;
      if (!id) return;
      if (!confirm('Rimuovere questa persona dalla lista?')) return;
      state.availability.members = state.availability.members.filter((m) => m.id !== id);
      saveState();
      closeModal('member-modal');
      renderAll();
    });

    // Settings actions (Viewer)
    $('btn-viewer-refresh').addEventListener('click', () => {
      closeModal('settings-modal');
      refreshFromRemote(false);
    });
    $('btn-viewer-export-md').addEventListener('click', exportMarkdown);

    // Settings actions (Super User)
    $('btn-export-json').addEventListener('click', exportJSON);
    $('btn-export-md').addEventListener('click', exportMarkdown);
    $('btn-export-enc').addEventListener('click', exportEncryptedDataJson);
    $('btn-export-seed').addEventListener('click', exportSeedJsV2);
    $('input-import-json').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importJSONFile(f);
      e.target.value = '';
    });

    $('btn-gh-save').addEventListener('click', () => {
      if (!requireSuperUser()) return;
      const cfg = {
        owner: $('gh-owner').value.trim(),
        repo: $('gh-repo').value.trim(),
        branch: $('gh-branch').value.trim() || 'main',
        token: $('gh-token').value.trim()
      };
      localStorage.setItem(STORAGE_GH_KEY, JSON.stringify(cfg));
      updateSyncQuickButton();
      renderRoleBanner();
      setSyncStatus('Configurazione salvata sul dispositivo.');
      showToast('Configurazione GitHub salvata');
    });

    $('btn-gh-push').addEventListener('click', () => {
      if (!requireSuperUser()) return;
      $('btn-gh-save').click();
      pushToGitHub();
    });

    $('btn-gh-pull').addEventListener('click', () => {
      if (!requireSuperUser()) return;
      $('btn-gh-save').click();
      pullFromGitHub(false);
    });

    $('btn-reset-data').addEventListener('click', () => {
      if (!requireSuperUser()) return;
      if (!confirm('Ripristinare tutte le attività ai dati originali del file seed.js? Le modifiche locali non esportate andranno perse.')) return;
      const seedState = loadSeedState();
      if (!seedState) {
        showToast('Impossibile ripristinare da seed.js (chiave diversa dal seed originale)');
        return;
      }
      state = seedState;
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
  document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    bindEvents();

    // Check if a published remote v2 vault exists before showing login / restoring session
    const remoteRaw = await fetchRemoteFileRaw();
    if (window.FatumAuth.isV2Vault(remoteRaw)) {
      remoteVaultV2 = remoteRaw;
    }

    if (!tryRestoreSession()) {
      $('lock-screen').hidden = false;
      $('app').hidden = true;
      updateLockScreenModeUI();
    }
  });
})();
