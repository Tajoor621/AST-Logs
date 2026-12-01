# AST-Logs core package

Implements the verifiable core of `AST-Logs_Spec_v1.1.md`: the accounting domain logic and the
vault/backup cryptography. Written as plain ES modules (`.mjs`) with no dependencies.

## Layout

```
src/domain/ledger.mjs     integer-money accounting: balances, statements, P&L,
                          commissions, voiding, receivables aging
src/security/vault.mjs    key hierarchy (passphrase + recovery code), recovery rotation,
                          authenticated .astlogs backup encrypt/decrypt
test/ledger.test.mjs      10 tests
test/vault.test.mjs       10 tests
```

## Run the tests

Requires Node 20 or newer (uses global `crypto.subtle`).

```
node --test test/ledger.test.mjs test/vault.test.mjs
```

Current result: 20 pass, 0 fail.

## Decisions made in this build

- **Argon2id is not used.** The spec allows PBKDF2-SHA256 at 600,000+ iterations. Argon2id needs
  a WASM library, which is added in the React/Vite build. The KDF is recorded in the record and
  backup header, so switching later needs a format version bump, not a rewrite.
- **Aging:** receipts are applied oldest-first. The opening balance is treated as oldest and
  reported in the 90+ bucket, since it has no date. Confirm this with the owner.
- **Commission** is a share in basis points (1% = 100) rounded to the minor unit.
- **Backup format** is `ASTL` magic, version 1, PBKDF2 parameters, salt, IV, then AES-GCM with the
  header as additional authenticated data. Backups below 600,000 iterations are refused.

## Not included (remaining work)

| Area | Status |
|---|---|
| Phase 0 spike: SQLCipher/SQLite3MC WASM in a Worker on OPFS, Capacitor WebView test | Not done. Requires a device and the WASM build. This is the go/no-go gate. |
| SQL persistence layer and migrations | Not done. The domain functions operate on arrays of entry objects. |
| Argon2id KDF | Not done (see decisions above). |
| React + TypeScript + Vite UI, Tailwind, PWA manifest and service worker | Not done. |
| Client, fare, receipt, expense, commission entry screens; ledger day book | Not done. |
| Statement PDF and CSV export (pdf-lib) | Not done. |
| Restore flow with overwrite confirmation and pre-restore local backup | Not done. |
| Optional HTTPS cloud upload | Not done. |
| Inactivity lock and lifecycle wiring | Logic spec only; not implemented in UI. |
| Capacitor Android and Electron/Windows builds | Not done. |
| External security review | Required before real client data. |

## Next step

Phase 0 must pass on the target devices before the persistence layer and UI are built on top of it.
