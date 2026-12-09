# AST-Logs — Private Fleet & Accounts

AST-Logs is a zero-cost, client-side accounting and taxi fleet workbook designed for static hosting (including GitHub Pages). Data is stored in the browser's IndexedDB and encrypted before it is written. There is no account system, cloud database, analytics, or paid API.

## Features

- **Encrypted local vault:** passphrase-based key derivation, one-time recovery code, recovery rotation, inactivity lock.
- **Accounting basics:** client list, opening balances, fare entries, receipts, categorized expenses, optional driver commission, voiding with audit trail.
- **Ledger:** recent transaction list, type filter, and search. A wrong date, amount, or note can be corrected; a taxi correction updates the driver share with it. Voided entries remain visible but are excluded from financial totals.
- **Reports:** period-based P&L, receivables aging, client statements and receipt files. The client statement is a live cash book (Date, Notes, Cash In, Cash Out, Balance) for the selected dates, including inactive clients, defaulting to every trip. Its running balance is cash in minus cash out and matches the client balance with the sign flipped. The same book is clean A4 paper or an Excel sheet. Receipts stay one slip per payment. The AST-Logs logo is integrated on every file, and the same A4 or Excel choice is available when sharing.
- **Taxi Fleet module:** vehicle registry, driver registry, driver-to-vehicle assignment, daily or individual taxi revenue, trip count and distance notes, driver-share calculation, fleet-share calculation, taxi revenue history and CSV export.
- **Backups:** encrypted `.astlogs` export and passphrase-protected restore. Restore keeps a local pre-restore copy, and Settings can put that copy back.
- **Data check:** on unlock and before every save, the books are checked automatically. Amounts, dates, client links, taxi shares, and the statement-to-balance reconciliation must agree. Errors are refused and the rejected edit is discarded, so the open books stay on the last good copy. Voiding still saves, so a bad row can be removed. Warnings, such as a credit balance, an impossible date, or a future date, are shown and still saved.
- **Digital signature:** the vault keeps an ECDSA P-256 key. Statement and receipt files, A4 or Excel, are signed with it. Settings can verify a file and will accept it only when the signature matches this vault. The AST-Logs logo stays on the file.
- **Audit chain:** every successful save adds one signed block linked to the block before it. The block stores a hash of the books and a signature from the vault key. Editing an amount, a note, or an older block makes the chain fail the next check. The log stays inside the encrypted vault and is not published to a public network. Settings can download the public log or copy the chain tip.
- **Offline install:** web app manifest, icon, and service-worker cache for the static app shell. The worker revalidates with the network, stores only a complete response, and uses the last good copy when the network is slow or down. A failed script is not replaced with the HTML page.
- **Responsive UI:** works on mobile and desktop, with system light/dark appearance.

## Taxi commission example

For AED 360.00 gross taxi revenue and a 60% driver share, AST-Logs records AED 216.00 driver commission and AED 144.00 fleet share. Driver commission is posted as an expense in the P&L. Taxi fare records are marked separately from client fares, so they do not change a client receivable balance.

## Hosting

Static site: publish the repository root through GitHub Pages. The app uses relative paths and requires HTTPS for WebCrypto on browsers (GitHub Pages supplies HTTPS). No build process or external dependency is required.

## Local test commands

Requires Node.js 20+ (Node 22 recommended):

```bash
npm test
npm run check
```

The test suite covers ledger calculations, automatic data checks, digital signatures, the signed audit chain, vault encryption/recovery/backup integrity, taxi commission, and branded A4 paper plus Excel exports. The AST-Logs logo is integrated in the app shell and on every statement and receipt file.

## Data and security notes

- The vault protects stored app data using WebCrypto AES-GCM. Keep the recovery code separate and secure; it is shown once on vault creation and when rotated.
- Encrypted backups still require their original backup passphrase to restore.
- Browser storage can be cleared by the user, browser policies, device cleanup, or low-storage conditions. Make regular encrypted backups.
- This build uses PBKDF2-SHA256 at 600,000 iterations, as the supported fallback; it does not yet implement Argon2id or SQLCipher/SQLite persistence.
- No cloud sync or multi-user/role permissions are provided. Do not treat the app as audited or certified financial/security software. Verify totals and keep independent backups before using it for real business records.
- This app is not a substitute for jurisdiction-specific tax/accounting advice.

## Scope intentionally kept simple

No reservation engine, dispatch GPS, payment gateway, payroll, bank reconciliation, cloud collaboration, or rental-car contracts. The Taxi Fleet area focuses on fleet records, assignments, revenue and driver-share accounting.
