/* Pure-JS SHA-256 + Authenticated Stream Cipher (works on https://, localhost, and file://) */
(function (global) {
  'use strict';

  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Bytes(data) {
    const msg = data instanceof Uint8Array ? data : encoder.encode(String(data));
    const len = msg.length;
    const bitLenHi = Math.floor((len * 8) / 0x100000000);
    const bitLenLo = (len * 8) >>> 0;

    const paddedLen = Math.ceil((len + 9) / 64) * 64;
    const buf = new Uint8Array(paddedLen);
    buf.set(msg);
    buf[len] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(paddedLen - 8, bitLenHi, false);
    view.setUint32(paddedLen - 4, bitLenLo, false);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;

    const w = new Uint32Array(64);

    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((val, idx) => outView.setUint32(idx * 4, val, false));
    return out;
  }

  function toHex(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) {
      s += bytes[i].toString(16).padStart(2, '0');
    }
    return s;
  }

  function fromHex(hex) {
    const clean = String(hex || '').trim();
    if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
      throw new Error('Formato esadecimale non valido');
    }
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.substr(i * 2, 2), 16);
    }
    return out;
  }

  function constantTimeEqualHex(a, b) {
    const sa = String(a || '');
    const sb = String(b || '');
    if (sa.length !== sb.length || sa.length === 0) return false;
    let diff = 0;
    for (let i = 0; i < sa.length; i++) {
      diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
    }
    return diff === 0;
  }

  function toBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    if (typeof btoa === 'function') return btoa(bin);
    return Buffer.from(bytes).toString('base64');
  }

  function fromBase64(str) {
    if (typeof atob === 'function') {
      const bin = atob(str);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(str, 'base64'));
  }

  function concatBytes(...arrays) {
    const total = arrays.reduce((sum, a) => sum + a.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const arr of arrays) {
      out.set(arr, offset);
      offset += arr.length;
    }
    return out;
  }

  function deriveKey(password, saltStr, iterations = 4000) {
    const saltBytes = encoder.encode(saltStr);
    const pwdBytes = encoder.encode(password);
    let acc = sha256Bytes(concatBytes(saltBytes, pwdBytes));
    for (let i = 1; i < iterations; i++) {
      acc = sha256Bytes(concatBytes(acc, saltBytes, pwdBytes));
    }
    return acc;
  }

  function passwordVerifier(keyBytes) {
    return toHex(sha256Bytes(concatBytes(encoder.encode('fatum-verifier-v1:'), keyBytes)));
  }

  function randomBytes(n) {
    const out = new Uint8Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(out);
    } else {
      for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
    }
    return out;
  }

  function xorStream(inputBytes, keyBytes, ivBytes) {
    const out = new Uint8Array(inputBytes.length);
    const ctr = new Uint8Array(4);
    const ctrView = new DataView(ctr.buffer);
    let blockIdx = 0;
    for (let offset = 0; offset < inputBytes.length; offset += 32) {
      ctrView.setUint32(0, blockIdx++, false);
      const block = sha256Bytes(concatBytes(keyBytes, ivBytes, ctr));
      const end = Math.min(32, inputBytes.length - offset);
      for (let i = 0; i < end; i++) {
        out[offset + i] = inputBytes[offset + i] ^ block[i];
      }
    }
    return out;
  }

  function computeTag(keyBytes, ivBytes, ctBytes) {
    return sha256Bytes(concatBytes(encoder.encode('fatum-mac-v1:'), keyBytes, ivBytes, ctBytes)).subarray(0, 16);
  }

  function computeTagV2(keyBytes, ivBytes, ctBytes, contextStr) {
    return sha256Bytes(
      concatBytes(
        encoder.encode('fatum-mac-v2:'),
        encoder.encode(String(contextStr || '')),
        encoder.encode(':'),
        keyBytes,
        ivBytes,
        ctBytes
      )
    ).subarray(0, 16);
  }

  function encryptJSON(obj, keyBytes, customIv) {
    const plainBytes = encoder.encode(JSON.stringify(obj));
    const iv = customIv || randomBytes(16);
    const ct = xorStream(plainBytes, keyBytes, iv);
    const tag = computeTag(keyBytes, iv, ct);
    return {
      v: 1,
      iv: toBase64(iv),
      tag: toBase64(tag),
      ct: toBase64(ct)
    };
  }

  function decryptJSON(payload, keyBytes) {
    if (!payload || payload.v !== 1 || !payload.iv || !payload.tag || !payload.ct) {
      throw new Error('Formato payload non valido');
    }
    const iv = fromBase64(payload.iv);
    const tag = fromBase64(payload.tag);
    const ct = fromBase64(payload.ct);
    const expected = computeTag(keyBytes, iv, ct);
    let diff = 0;
    for (let i = 0; i < 16; i++) diff |= (tag[i] ^ expected[i]);
    if (diff !== 0) {
      throw new Error('Autenticazione dati fallita');
    }
    const plainBytes = xorStream(ct, keyBytes, iv);
    return JSON.parse(decoder.decode(plainBytes));
  }

  function encryptVaultBlob(obj, keyBytes, contextStr, customIv) {
    const plainBytes = encoder.encode(JSON.stringify(obj));
    const iv = customIv || randomBytes(16);
    const ct = xorStream(plainBytes, keyBytes, iv);
    const tag = computeTagV2(keyBytes, iv, ct, contextStr);
    return {
      v: 2,
      iv: toBase64(iv),
      tag: toBase64(tag),
      ct: toBase64(ct)
    };
  }

  function decryptVaultBlob(payload, keyBytes, contextStr) {
    if (!payload || payload.v !== 2 || !payload.iv || !payload.tag || !payload.ct) {
      throw new Error('Formato blob cifrato v2 non valido');
    }
    const iv = fromBase64(payload.iv);
    const tag = fromBase64(payload.tag);
    const ct = fromBase64(payload.ct);
    const expected = computeTagV2(keyBytes, iv, ct, contextStr);
    let diff = 0;
    for (let i = 0; i < 16; i++) diff |= (tag[i] ^ expected[i]);
    if (diff !== 0) {
      throw new Error('Verifica integrità fallita');
    }
    const plainBytes = xorStream(ct, keyBytes, iv);
    return JSON.parse(decoder.decode(plainBytes));
  }

  function computeUserHash(username, saltStr) {
    const norm = String(username || '').trim().toLowerCase();
    return toHex(
      sha256Bytes(
        concatBytes(
          encoder.encode('fatum-user-v2:'),
          encoder.encode(String(saltStr || '')),
          encoder.encode(':'),
          encoder.encode(norm)
        )
      )
    );
  }

  const api = {
    sha256Bytes,
    sha256Hex: (s) => toHex(sha256Bytes(s)),
    deriveKey,
    passwordVerifier,
    encryptJSON,
    decryptJSON,
    encryptVaultBlob,
    decryptVaultBlob,
    computeUserHash,
    randomBytes,
    randomHex: (n = 16) => toHex(randomBytes(n)),
    generateDEK: () => randomBytes(32),
    toHex,
    fromHex,
    constantTimeEqualHex
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.FatumCrypto = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
