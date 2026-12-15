# Internal mobile signature capture

This is an authenticated account's own handwritten mark recorded against a project and document category. It does not sign a specific document file or change its workflow, create a provider request, or provide a qualified signature, certificate, or trusted timestamp. Do not use this flow to record a customer or coworker's signature.

- `GET /api/signatures/internal/projects` lists the caller's assigned projects within their company.
- `POST /api/signatures/internal/captures` accepts `projectId`, `documentType` (`handover`, `delivery`, `acceptance`, `damage`), `signatureDataUrl` (8-bit RGB/RGBA non-interlaced canvas PNG, ≤512 KiB decoded, ≤1600×600), and `signedAt` (UTC device-reported ISO timestamp, no more than five minutes ahead). It requires a UUID v4 `Idempotency-Key` header. Signer and company information come from the authenticated account; caller-supplied identity and provider body fields are rejected. The mobile client sends `X-Capture-Account` as an additional account precondition (`userId:companyId`); a mismatch is rejected.
- The `signatures.capture_own` capability defaults to the field roles `MONTER`, `VEDOUCI` and the tenant director `REDITEL`. `ADMINISTRACE` needs an explicit grant; `SUPERADMIN` cannot use the internal flow. All callers need an approved account in an active company and their own current project assignment, including on replay. These defaults are independent of `signatures.request`.
- The first write returns `201`; identical replays return `200` with the same receipt ID; reusing the key with different data returns `409`. Keys are scoped to company and signer. The capture and audit insert commit together, and the audit stores the server receipt time and image hash, not the image. Project and signer references block hard deletion while retained capture records still reference them.
- Open the signature screen online once to cache assigned projects locally. After tapping **Uložit interní podpis**, the app stores the image and original key in IndexedDB before sending. Retry from **Sync** after reconnecting in the same account, company, and API server. Server errors leave the record pending. Clearing app storage removes local evidence not yet synced.

## Local verification

From the repository root, run the API suite against a disposable PostgreSQL cluster and the mobile queue tests with Node 22:

```sh
pg_virtualenv sh -c 'createdb zoom_signature_test && node --test apps/backend/test/internal-signatures.integration.mjs'
node --experimental-test-coverage --test-coverage-include='**/internal-signature.js' --test apps/mobile/src/lib/internal-signature.test.js
npm --prefix apps/mobile run build
```
