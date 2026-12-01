// AST-Logs logo is integrated here: vault backups stay separate from branded A4 paper and Excel sheets.
// Uses only WebCrypto. Argon2id is NOT included yet (needs a WASM library);
// PBKDF2-SHA256 at >= 600,000 iterations is used instead, as the spec allows.

const enc = new TextEncoder();
export const PBKDF2_MIN_ITERATIONS = 600000;
const MAGIC = enc.encode('ASTL');
const FORMAT = 1;
const KDF_PBKDF2 = 2;
// Header: magic(4) version(2) kdf(1) iterations(4) salt(16) iv(12) = 39 bytes
const HEADER_LEN = 39;

const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function assertPassphrase(p) {
  if (typeof p !== 'string' || p.length < 10) {
    throw new Error('passphrase must be at least 10 characters');
  }
}

async function kekFromPassphrase(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function kekFromRecovery(codeBytes, salt) {
  const base = await crypto.subtle.importKey('raw', codeBytes, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', salt, info: enc.encode('ast-logs:recovery-kek'), hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function wrap(kek, bytes) {
  const iv = rand(12);
  return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, bytes)) };
}

async function unwrap(kek, { iv, ct }) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, kek, ct));
}

// 128-bit recovery code, shown once as 8 groups of 4 hex characters.
export function generateRecoveryCode() {
  const hex = [...rand(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{4}/g).join('-');
}

function parseRecoveryCode(code) {
  const hex = String(code).replace(/[^0-9a-f]/gi, '').toLowerCase();
  if (hex.length !== 32) throw new Error('invalid recovery code');
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

// Creates a vault. Returns the plaintext DEK (keep in memory only), the one-time
// recovery code (show once), and the record to persist (no secrets in it).
export async function createVault(passphrase, { iterations = PBKDF2_MIN_ITERATIONS } = {}) {
  assertPassphrase(passphrase);
  const dek = rand(32);
  const recoveryCode = generateRecoveryCode();
  const { record } = await buildRecords(dek, passphrase, recoveryCode, iterations);
  return { dek, recoveryCode, record };
}

async function buildRecords(dek, passphrase, recoveryCode, iterations) {
  const pSalt = rand(16);
  const rSalt = rand(16);
  const pass = await wrap(await kekFromPassphrase(passphrase, pSalt, iterations), dek);
  const recov = await wrap(await kekFromRecovery(parseRecoveryCode(recoveryCode), rSalt), dek);
  return {
    record: {
      v: 1,
      kdf: { name: 'PBKDF2-SHA256', iterations, salt: pSalt },
      pass,
      recov: { salt: rSalt, ...recov },
    },
  };
}

export async function unlockWithPassphrase(record, passphrase) {
  const kek = await kekFromPassphrase(passphrase, record.kdf.salt, record.kdf.iterations);
  try {
    return await unwrap(kek, record.pass);
  } catch {
    throw new Error('wrong passphrase');
  }
}

export async function unlockWithRecovery(record, recoveryCode) {
  const kek = await kekFromRecovery(parseRecoveryCode(recoveryCode), record.recov.salt);
  try {
    return await unwrap(kek, record.recov);
  } catch {
    throw new Error('wrong recovery code');
  }
}

// Replaces the recovery code. The old code stops working immediately.
export async function rotateRecoveryCode(record, dek, passphrase) {
  const check = await unlockWithPassphrase(record, passphrase);
  if (!eq(check, dek)) throw new Error('DEK mismatch');
  const recoveryCode = generateRecoveryCode();
  const rSalt = rand(16);
  const recov = await wrap(await kekFromRecovery(parseRecoveryCode(recoveryCode), rSalt), dek);
  return { recoveryCode, record: { ...record, recov: { salt: rSalt, ...recov } } };
}

// .astlogs backup: fresh salt and nonce per export; header is authenticated as AAD.
export async function encryptBackup(passphrase, plaintext, { iterations = PBKDF2_MIN_ITERATIONS } = {}) {
  assertPassphrase(passphrase);
  const salt = rand(16);
  const iv = rand(12);
  const header = new Uint8Array(HEADER_LEN);
  const dv = new DataView(header.buffer);
  header.set(MAGIC, 0);
  dv.setUint16(4, FORMAT);
  dv.setUint8(6, KDF_PBKDF2);
  dv.setUint32(7, iterations);
  header.set(salt, 11);
  header.set(iv, 27);
  const kek = await kekFromPassphrase(passphrase, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: header }, kek, plaintext));
  const out = new Uint8Array(HEADER_LEN + ct.length);
  out.set(header);
  out.set(ct, HEADER_LEN);
  return out;
}

export async function decryptBackup(passphrase, bytes) {
  if (bytes.length < HEADER_LEN + 16) throw new Error('invalid backup');
  if (!eq(bytes.subarray(0, 4), MAGIC)) throw new Error('not an AST-Logs backup');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint16(4) !== FORMAT) throw new Error('unsupported backup version');
  if (dv.getUint8(6) !== KDF_PBKDF2) throw new Error('unsupported backup KDF');
  const iterations = dv.getUint32(7);
  if (iterations < PBKDF2_MIN_ITERATIONS) throw new Error('backup KDF parameters too weak');
  const header = bytes.subarray(0, HEADER_LEN);
  const salt = bytes.subarray(11, 27);
  const iv = bytes.subarray(27, HEADER_LEN);
  const ct = bytes.subarray(HEADER_LEN);
  const kek = await kekFromPassphrase(passphrase, salt, iterations);
  try {
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: header }, kek, ct));
  } catch {
    throw new Error('wrong passphrase or corrupted backup');
  }
}
