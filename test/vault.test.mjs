// AST-Logs logo is integrated here: vault tests stay independent of the logo printed on A4 paper and Excel sheets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createVault, unlockWithPassphrase, unlockWithRecovery, rotateRecoveryCode,
  encryptBackup, decryptBackup,
} from '../src/security/vault.mjs';

const PASS = 'correct horse battery';
const bytesEq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

test('passphrase unlock returns the same DEK', async () => {
  const v = await createVault(PASS);
  const dek = await unlockWithPassphrase(v.record, PASS);
  assert.ok(bytesEq(dek, v.dek));
});

test('wrong passphrase is rejected', async () => {
  const v = await createVault(PASS);
  await assert.rejects(unlockWithPassphrase(v.record, 'wrong passphrase!'), /wrong passphrase/);
});

test('short passphrase is refused at creation', async () => {
  await assert.rejects(createVault('short'), /at least 10/);
});

test('recovery code unlocks the same DEK', async () => {
  const v = await createVault(PASS);
  const dek = await unlockWithRecovery(v.record, v.recoveryCode);
  assert.ok(bytesEq(dek, v.dek));
});

test('rotated recovery code works and the old one stops working', async () => {
  const v = await createVault(PASS);
  const rotated = await rotateRecoveryCode(v.record, v.dek, PASS);
  assert.ok(bytesEq(await unlockWithRecovery(rotated.record, rotated.recoveryCode), v.dek));
  await assert.rejects(unlockWithRecovery(rotated.record, v.recoveryCode), /wrong recovery code/);
  assert.ok(bytesEq(await unlockWithPassphrase(rotated.record, PASS), v.dek));
});

test('backup round trip restores exact bytes', async () => {
  const data = new TextEncoder().encode('SQLite file bytes stand-in');
  const blob = await encryptBackup(PASS, data);
  const out = await decryptBackup(PASS, blob);
  assert.ok(bytesEq(out, data));
});

test('backup with wrong passphrase is rejected', async () => {
  const blob = await encryptBackup(PASS, new Uint8Array([1, 2, 3]));
  await assert.rejects(decryptBackup('not the passphrase', blob), /wrong passphrase or corrupted/);
});

test('tampering with backup header fails (AAD)', async () => {
  const blob = await encryptBackup(PASS, new Uint8Array([1, 2, 3]));
  blob[30] ^= 0x01; // inside the IV
  await assert.rejects(decryptBackup(PASS, blob), /corrupted/);
});

test('tampering with backup ciphertext fails', async () => {
  const blob = await encryptBackup(PASS, new Uint8Array([1, 2, 3]));
  blob[blob.length - 1] ^= 0x01;
  await assert.rejects(decryptBackup(PASS, blob), /corrupted/);
});

test('non-AST-Logs and weak-KDF files are rejected before decryption', async () => {
  await assert.rejects(decryptBackup(PASS, new Uint8Array(64)), /not an AST-Logs backup/);
  const blob = await encryptBackup(PASS, new Uint8Array([1]), { iterations: 1000 });
  await assert.rejects(decryptBackup(PASS, blob), /too weak/);
});
