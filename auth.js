/* Multi-User RBAC & Envelope Encryption Vault (Super User + Read-Only Viewers) */
(function (global) {
  'use strict';

  const DEFAULT_ITERATIONS = 20000;
  const ROLE_SUPERADMIN = 'superadmin';
  const ROLE_VIEWER = 'viewer';

  function getCrypto() {
    if (typeof module !== 'undefined' && module.exports && !global.FatumCrypto) {
      return require('./crypto.js');
    }
    return global.FatumCrypto;
  }

  function normalizeUsername(username) {
    return String(username || '').trim().toLowerCase();
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${getCrypto().randomHex(4)}`;
  }

  function isV2Vault(obj) {
    return Boolean(
      obj &&
      obj.v === 2 &&
      obj.auth &&
      obj.auth.version === 2 &&
      Array.isArray(obj.auth.accounts) &&
      obj.payload &&
      obj.payload.v === 1 &&
      obj.payload.ct
    );
  }

  function isV1Seed(obj) {
    return Boolean(
      obj &&
      obj.salt &&
      obj.verifier &&
      obj.payload &&
      obj.payload.v === 1 &&
      obj.payload.ct
    );
  }

  /**
   * Build the public auth envelope from the Super User's admin keyring + DEK.
   * Zero usernames or display names are exposed in plaintext in auth.accounts.
   */
  function buildAuthEnvelope(keyring, dekBytes, superAdminUser) {
    const crypto = getCrypto();
    const dekHex = crypto.toHex(dekBytes);
    const activeUsers = keyring.users.filter((u) => u.active !== false);

    const accounts = activeUsers.map((u) => {
      const kekBytes = crypto.fromHex(u.kekHex);
      const verifier = crypto.passwordVerifier(kekBytes);
      const userHash = crypto.computeUserHash(u.username, u.salt);
      const wrapped = crypto.encryptVaultBlob(
        {
          id: u.id,
          username: u.username,
          displayName: u.displayName || u.username,
          role: u.role === ROLE_SUPERADMIN ? ROLE_SUPERADMIN : ROLE_VIEWER,
          dekHex
        },
        kekBytes,
        `wrap:${u.id}`
      );

      return {
        id: u.id,
        userHash,
        salt: u.salt,
        iterations: u.iterations || DEFAULT_ITERATIONS,
        verifier,
        wrapped
      };
    });

    const superKek = crypto.fromHex(superAdminUser.kekHex);
    const adminKeyring = crypto.encryptVaultBlob(
      keyring,
      superKek,
      `admin-keyring:${superAdminUser.id}`
    );

    return {
      version: 2,
      iterations: DEFAULT_ITERATIONS,
      superAdminId: superAdminUser.id,
      accounts,
      adminKeyring
    };
  }

  /**
   * Build a complete v2 vault object ready to save in localStorage, data.enc.json, or seed.js.
   */
  function buildV2Vault(state, keyring, dekBytes) {
    const crypto = getCrypto();
    const superAdmin = keyring.users.find((u) => u.role === ROLE_SUPERADMIN && u.active !== false);
    if (!superAdmin) {
      throw new Error('Nessun Super User attivo nel portachiavi');
    }
    const updatedAt = state.updatedAt || new Date().toISOString();
    const stateWithTimestamp = Object.assign({}, state, { updatedAt });
    const payload = crypto.encryptJSON(stateWithTimestamp, dekBytes);
    const auth = buildAuthEnvelope(keyring, dekBytes, superAdmin);

    return {
      v: 2,
      updatedAt,
      auth,
      payload
    };
  }

  /**
   * Initialize a brand-new v2 vault from existing state (migrating from legacy v1).
   */
  function initializeV2Vault(state, { username, displayName, password, initialViewer }) {
    const crypto = getCrypto();
    const cleanUser = normalizeUsername(username);
    if (!cleanUser || cleanUser.length < 2) {
      throw new Error('Inserisci un nome utente Super User valido (almeno 2 caratteri).');
    }
    if (!password || password.length < 4) {
      throw new Error('La password Super User deve avere almeno 4 caratteri.');
    }

    const dekBytes = crypto.generateDEK();
    const salt = crypto.randomHex(16);
    const kekBytes = crypto.deriveKey(password, salt, DEFAULT_ITERATIONS);
    const adminId = uid('usr');
    const now = new Date().toISOString();

    const adminRecord = {
      id: adminId,
      username: cleanUser,
      displayName: String(displayName || '').trim() || 'Super User',
      role: ROLE_SUPERADMIN,
      active: true,
      salt,
      iterations: DEFAULT_ITERATIONS,
      kekHex: crypto.toHex(kekBytes),
      createdAt: now,
      note: 'Amministratore principale'
    };

    const keyring = {
      version: 2,
      users: [adminRecord]
    };

    if (initialViewer && initialViewer.username && initialViewer.password) {
      addViewerToKeyring(keyring, initialViewer);
    }

    const vault = buildV2Vault(state, keyring, dekBytes);
    return {
      vault,
      keyring,
      dekBytes,
      session: {
        v: 2,
        isLegacy: false,
        role: ROLE_SUPERADMIN,
        userId: adminRecord.id,
        username: adminRecord.username,
        displayName: adminRecord.displayName,
        kekBytes,
        dekBytes
      }
    };
  }

  function addViewerToKeyring(keyring, { username, displayName, password, note }) {
    const crypto = getCrypto();
    const cleanUser = normalizeUsername(username);
    if (!cleanUser || cleanUser.length < 2) {
      throw new Error('Il nome utente deve avere almeno 2 caratteri.');
    }
    if (!password || password.length < 4) {
      throw new Error('La password deve avere almeno 4 caratteri.');
    }
    if (keyring.users.some((u) => normalizeUsername(u.username) === cleanUser)) {
      throw new Error(`Esiste già un utente con username "${cleanUser}".`);
    }

    const salt = crypto.randomHex(16);
    const kekBytes = crypto.deriveKey(password, salt, DEFAULT_ITERATIONS);
    const record = {
      id: uid('usr'),
      username: cleanUser,
      displayName: String(displayName || '').trim() || cleanUser,
      role: ROLE_VIEWER,
      active: true,
      salt,
      iterations: DEFAULT_ITERATIONS,
      kekHex: crypto.toHex(kekBytes),
      createdAt: new Date().toISOString(),
      note: String(note || '').trim()
    };
    keyring.users.push(record);
    return record;
  }

  function updateUserInKeyring(keyring, userId, updates) {
    const crypto = getCrypto();
    const user = keyring.users.find((u) => u.id === userId);
    if (!user) throw new Error('Utente non trovato.');

    let shouldRotateDek = false;

    if (typeof updates.username === 'string') {
      const cleanUser = normalizeUsername(updates.username);
      if (!cleanUser || cleanUser.length < 2) {
        throw new Error('Nome utente non valido (almeno 2 caratteri).');
      }
      if (keyring.users.some((u) => u.id !== userId && normalizeUsername(u.username) === cleanUser)) {
        throw new Error(`Esiste già un utente con username "${cleanUser}".`);
      }
      user.username = cleanUser;
    }

    if (typeof updates.displayName === 'string') {
      user.displayName = updates.displayName.trim() || user.username;
    }

    if (typeof updates.note === 'string') {
      user.note = updates.note.trim();
    }

    if (typeof updates.active === 'boolean') {
      if (user.role === ROLE_SUPERADMIN && !updates.active) {
        throw new Error('Non puoi disabilitare il Super User.');
      }
      if (user.active !== false && updates.active === false) {
        shouldRotateDek = true;
      }
      user.active = updates.active;
    }

    if (updates.newPassword) {
      if (updates.newPassword.length < 4) {
        throw new Error('La nuova password deve avere almeno 4 caratteri.');
      }
      const newSalt = crypto.randomHex(16);
      const newKek = crypto.deriveKey(updates.newPassword, newSalt, DEFAULT_ITERATIONS);
      user.salt = newSalt;
      user.iterations = DEFAULT_ITERATIONS;
      user.kekHex = crypto.toHex(newKek);
      user.passwordChangedAt = new Date().toISOString();
      if (user.role !== ROLE_SUPERADMIN) {
        shouldRotateDek = true;
      }
    }

    return { user, shouldRotateDek };
  }

  function removeUserFromKeyring(keyring, userId) {
    const user = keyring.users.find((u) => u.id === userId);
    if (!user) throw new Error('Utente non trovato.');
    if (user.role === ROLE_SUPERADMIN) {
      throw new Error('Non puoi eliminare il Super User.');
    }
    keyring.users = keyring.users.filter((u) => u.id !== userId);
    return { shouldRotateDek: true };
  }

  /**
   * Authenticate against a v2 vault using username + password.
   * If username is empty, tries matching password across accounts (useful for shared reader password).
   */
  function authenticateV2(vault, username, password) {
    const crypto = getCrypto();
    if (!isV2Vault(vault)) return null;

    const cleanUser = normalizeUsername(username);
    const pwd = String(password || '');
    if (!pwd) return null;

    const candidates = cleanUser
      ? vault.auth.accounts.filter((acc) => {
          const expectedHash = crypto.computeUserHash(cleanUser, acc.salt);
          return crypto.constantTimeEqualHex(expectedHash, acc.userHash);
        })
      : vault.auth.accounts;

    for (const acc of candidates) {
      const kekBytes = crypto.deriveKey(pwd, acc.salt, acc.iterations || vault.auth.iterations || DEFAULT_ITERATIONS);
      const verifier = crypto.passwordVerifier(kekBytes);
      if (!crypto.constantTimeEqualHex(verifier, acc.verifier)) {
        continue;
      }
      return openAccountWithKek(vault, acc, kekBytes);
    }

    return null;
  }

  /**
   * Restore a v2 session using stored userId + kekHex against the latest vault.
   * Guarantees revoked users are immediately locked out and role is always derived from the signed blob.
   */
  function restoreV2Session(vault, userId, kekHex) {
    const crypto = getCrypto();
    if (!isV2Vault(vault) || !userId || !kekHex) return null;
    const acc = vault.auth.accounts.find((a) => a.id === userId);
    if (!acc) return null;
    try {
      const kekBytes = crypto.fromHex(kekHex);
      const verifier = crypto.passwordVerifier(kekBytes);
      if (!crypto.constantTimeEqualHex(verifier, acc.verifier)) {
        return null;
      }
      return openAccountWithKek(vault, acc, kekBytes);
    } catch {
      return null;
    }
  }

  function openAccountWithKek(vault, acc, kekBytes) {
    const crypto = getCrypto();
    const unwrapped = crypto.decryptVaultBlob(acc.wrapped, kekBytes, `wrap:${acc.id}`);
    const dekBytes = crypto.fromHex(unwrapped.dekHex);
    const state = crypto.decryptJSON(vault.payload, dekBytes);

    let role = unwrapped.role === ROLE_SUPERADMIN ? ROLE_SUPERADMIN : ROLE_VIEWER;
    let keyring = null;

    if (role === ROLE_SUPERADMIN) {
      // Only a genuine Super User can decrypt adminKeyring
      try {
        keyring = crypto.decryptVaultBlob(
          vault.auth.adminKeyring,
          kekBytes,
          `admin-keyring:${unwrapped.id}`
        );
      } catch {
        // If keyring cannot be decrypted, downgrade defensively to viewer
        role = ROLE_VIEWER;
      }
    }

    return {
      state,
      keyring,
      session: {
        v: 2,
        isLegacy: false,
        role,
        userId: unwrapped.id,
        username: unwrapped.username,
        displayName: unwrapped.displayName || unwrapped.username,
        kekBytes,
        dekBytes
      }
    };
  }

  /**
   * Authenticate against legacy v1 FATUM_SEED (password-only -> Super User in legacy mode).
   */
  function authenticateV1Seed(seed, password) {
    const crypto = getCrypto();
    if (!isV1Seed(seed)) return null;
    const keyBytes = crypto.deriveKey(String(password || ''), seed.salt, seed.iterations || 4000);
    const verifier = crypto.passwordVerifier(keyBytes);
    if (!crypto.constantTimeEqualHex(verifier, seed.verifier)) {
      return null;
    }
    const state = crypto.decryptJSON(seed.payload, keyBytes);
    return {
      state,
      keyring: null,
      session: {
        v: 1,
        isLegacy: true,
        role: ROLE_SUPERADMIN,
        userId: 'legacy_superadmin',
        username: 'admin',
        displayName: 'Super User',
        kekBytes: keyBytes,
        dekBytes: keyBytes
      }
    };
  }

  function restoreV1Seed(seed, keyHex) {
    const crypto = getCrypto();
    if (!isV1Seed(seed) || !keyHex || keyHex.length !== 64) return null;
    try {
      const keyBytes = crypto.fromHex(keyHex);
      if (!crypto.constantTimeEqualHex(crypto.passwordVerifier(keyBytes), seed.verifier)) {
        return null;
      }
      const state = crypto.decryptJSON(seed.payload, keyBytes);
      return {
        state,
        keyring: null,
        session: {
          v: 1,
          isLegacy: true,
          role: ROLE_SUPERADMIN,
          userId: 'legacy_superadmin',
          username: 'admin',
          displayName: 'Super User',
          kekBytes: keyBytes,
          dekBytes: keyBytes
        }
      };
    } catch {
      return null;
    }
  }

  function generateSeedJsContent(vaultV2) {
    return `window.FATUM_SEED = ${JSON.stringify(vaultV2, null, 2)};\n`;
  }

  const api = {
    ROLE_SUPERADMIN,
    ROLE_VIEWER,
    DEFAULT_ITERATIONS,
    normalizeUsername,
    isV2Vault,
    isV1Seed,
    initializeV2Vault,
    buildV2Vault,
    addViewerToKeyring,
    updateUserInKeyring,
    removeUserFromKeyring,
    authenticateV2,
    restoreV2Session,
    authenticateV1Seed,
    restoreV1Seed,
    generateSeedJsContent
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.FatumAuth = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
