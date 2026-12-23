# Ursa Invoice, Polaris One and polaris-sync: Three Separate Layers for Getting Paid, Checking Invoices and Keeping Integrations Current

*What each Ursa Holdings offering does, where the boundaries between them sit, and how an organization can adopt any one of them on its own*

By James Huckabee (VERT, [@UrsaDeFi](https://x.com/UrsaDeFi)) · Updated 2026-12-23 (Rev 2 · VC & Live Edition)

## Founder & status snapshot for technical diligence

- **Founder & builder:** James Huckabee (VERT), Dallas, TX — 8 years at Shell Oil Co. (2013–2021) delivering subsea operations training; ~9 years writing plant maintenance procedures deployed in SAP PM; IBM Maximo CMMS work for BP through GISY; founder of SS360 Operations Services.
- **Commercial stage:** Pre-revenue; shadow-mode pilot intake active; no pricing published; no customer or pilot count claimed.
- **Benchmark & certification guardrails:** A sealed blind benchmark (`rev12`) is in progress—no accuracy, false-positive, latency, throughput, or uptime figures are claimed until sealed. No Gemma 4 benchmark run is sealed yet (Gemma 4 / Apache 2.0 and universal agentic scan remain **Planned Roadmap / Sandbox Preview**, not live production capability). No SOC 2, ISO 27001, PCI-DSS, or safety certification is claimed, and no customer document retention or zero-training guarantee is claimed beyond implemented code controls.

| Capability | Status (2026-12-23) | Where in stack |
|---|---|---|
| Deterministic L1 gate + 3-of-3 hosted L2 consensus + 22-field Ed25519 signed receipts | **Live (v1 + Demo Sandbox)** | `/api/v1/polaris/verify`, `/receipts/consume`, `/keys/{keyId}` |
| JSON-RPC 2.0 MCP server (core 3 invoice tools), OpenAPI 3.1.0, Agent Card, `llms.txt` | **Live** | `/api/v1/polaris/mcp`, `/polaris-openapi.json`, `/.well-known/polaris-agent-card.json` |
| `polaris-sync` Stage 1 + Stage 2 (pinning, live drift check, signed AES-256-GCM webhooks, PR adaptation) | **Live (`2026-12-23.1+`)** | `/api/v1/polaris/sync/check`, `/sync/webhooks*`, `tools/polaris-sync/` |
| Self-hosted Gemma 4 (Apache 2.0) VLM, universal transaction scan, escalation queue & flywheel | **Planned Roadmap / Sandbox Preview (`2026-12-23.2`, Unsealed)** | `/api/v1/polaris/scan`, `/escalations/{caseId}`, `/vlm-health` |

## Glossary

| Term | Meaning in this post |
|---|---|
| Ursa Holdings | The company named as the provider of Ursa Invoice and Polaris One. |
| Ursa Invoice | Ursa Holdings' invoicing app for freelancers and small businesses. Clients pay wallet to wallet on the XRP Ledger, and users sign in with Xaman. |
| Polaris One | Ursa Holdings' invoice verification gate for accounts payable (served at `polarisone.xyz` and `ursadefi.com/products/polaris-one`). It checks a supplier invoice before payment and returns a signed PASS, FAIL or ESCALATE receipt. |
| polaris-sync | A customer-hosted tool, and since Stage 2 a Polaris One API surface, that keeps a customer's integration aligned with the Polaris One API contract. Changes reach the customer's repository as pull requests that a person reviews. |
| Accounts payable (AP) | The team and process that receive supplier invoices and decide what gets paid. |
| XRPL | The XRP Ledger, the public ledger Ursa Invoice settles payments on. |
| RLUSD | A US dollar stablecoin, and the default settlement asset for Ursa Invoice. |
| Xaman | An XRPL wallet app. Ursa Invoice users sign in with it, and payers use it to sign payments on their own device. |
| Destination tag | A number on an XRPL payment that tells the receiver which invoice to credit. Ursa Invoice matches exchange payments by this tag. |
| MCP | Model Context Protocol, a JSON-RPC interface that lets AI agents discover and call tools. |
| JSON-RPC | A remote procedure call format carried in JSON messages. |
| OpenAPI | A machine-readable description of an HTTP API. Polaris One publishes one as OpenAPI 3.1.0. |
| L1 / L2 | The two Polaris One check layers. L1 runs fixed policy checks; L2 checks document integrity by consensus among three model families. |
| Server-bound policy | The buyer's policy, stored on the server. The caller cannot supply or override it in a request. |
| Minor units | Amounts as whole cents, so $4,280.00 is 428000. |
| Verdict | The result of a Polaris One check: PASS, FAIL or ESCALATE. |
| Ed25519 | The digital signature algorithm Polaris One uses to sign receipts. |
| Signed receipt | A Polaris One verdict with a digital signature, so anyone can check that it has not been altered. |
| jti | The unique ID of a receipt. A PASS receipt can be consumed once. |
| TTL | Time to live. A Polaris One receipt is valid for 600 seconds, or 10 minutes. |
| Schema version | The version label of the Polaris One API contract, currently `2026-12-23.2` (Stage 1 used `2026-12-21.1`; Stage 2 launched `2026-12-23.1`). |
| Schema pin | The file `.polaris-schema.json` in a customer's repository, holding the schema version and the OpenAPI SHA-256 hash the customer last accepted. |
| Schema drift | A change in the published Polaris One contract compared with the customer's schema pin. |
| SHA-256 | A hash function that turns a file into a fixed fingerprint. Any change to the file changes the fingerprint. |
| ten_demo | The tenant ID of the public Polaris One demo sandbox. |
| Tenant | One customer account on Polaris One, with its own API key and policy. |
| Shadow-mode pilot | A trial in which Polaris One reviews invoices beside the customer's current process and does not approve payment. |
| Drift class | The result of a live contract check: none, additive or breaking. |
| Webhook | An HTTPS address a tenant registers so Polaris One can send it a signed notice when the schema changes. |
| HMAC-SHA256 | A signature made with a shared secret. It lets a receiver confirm that a webhook delivery came from the sender and was not altered. |
| Pull request (PR) | A proposed code change on GitHub that a person reviews before merging. A draft PR is marked as not ready to merge. |

**The agent problem Polaris One solves:** Agentic finance and automated accounts payable break down when an AI agent approves a spoofed vendor, a wrong payout rail, a duplicate invoice, or broken purchase-order math—because the agent making the decision is also the one checking it. Polaris One sits outside the agent as a fail-closed check before money moves.

**Thesis:** Sending an invoice, deciding whether a supplier invoice should be paid, and keeping a software integration aligned with an API that changes are three different jobs. Ursa Holdings addresses them with three separate layers—Ursa Invoice, Polaris One and `polaris-sync`—which an organization can adopt one at a time, and which are not wired together in code.

## Executive summary

- **Ursa Invoice** handles getting paid. It is an invoicing app: the seller bills in USD, and the client pays wallet to wallet on the XRP Ledger, in RLUSD by default or in XRP. The seller signs in with Xaman, and Ursa Invoice does not receive the seller's keys [1].
- **Polaris One** checks an invoice against the buyer's policy before an AI agent pays it. It runs four deterministic L1 policy checks, screens the document with three distinct model families (`anthropic/claude-haiku-5.5`, `openai/gpt-5-mini`, `google/gemini-3-flash`), and returns a 22-field Ed25519-signed `PASS`, `FAIL` or `ESCALATE` receipt (`600 s` TTL, single-use `jti`). Verdicts are advice: your own rules decide payment [2][3]. Polaris One is served directly at `https://polarisone.xyz` and `https://www.ursadefi.com/products/polaris-one`.
- **polaris-sync** keeps customer integrations aligned with the Polaris One API contract. Stage 1 (`2026-12-21.1`) gave customers a CLI and GitHub Actions template inside their own repository to pin `.polaris-schema.json` and open a draft pull request on drift. Stage 2 (`2026-12-23.1`, PR #87) added a self-managed API: a public live contract check classifying drift as `none`, `additive` or `breaking`, tenant-managed HMAC-SHA256 webhooks with encrypted secrets at rest, and automated adaptation (`adapt`). Additive changes update the pin and types in a pull request; breaking changes fail closed in a draft pull request. Release `2026-12-23.2` adds an additive roadmap/sandbox preview surface for planned Gemma 4 VLM scanning and human-escalation resume polling (section 3.6). `polaris-sync` never merges, and sends no customer source code to Polaris One [7][9].
- **Strict product separation.** The products page states: "Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other." [4] In the code, no Polaris One module calls Ursa Invoice payment, Xaman or XRP Ledger code, and no Ursa Invoice payment route calls Polaris One.
- **No fabricated claims.** This document reports only implemented behavior as of 2026-12-23, separates the public demo sandbox (`ten_demo`) from production tenants, and makes no accuracy, false-positive, speed, uptime, pricing, or traction claims.

## 1. Three different problems around an invoice

An invoice sits between two parties, and each party faces its own risk.

On the seller's side, the problem is getting paid correctly. A freelancer or small business sends an invoice, the client pays, and the seller needs the payment to arrive at the right place and be matched to the right invoice. On the XRP Ledger this gets harder when the client pays from an exchange, because the payment is matched by its destination tag [8].

On the buyer's side, the problem is deciding whether to pay. An accounts payable team receives supplier invoices and must confirm that each one comes from the right vendor, pays the right account, matches the purchase order, is not a duplicate, and stays within spending limits. A payout account that has been quietly changed on an otherwise normal-looking invoice is the kind of error that matters most, because the money goes out and is hard to recover.

A third problem appears once software does any of this work. An AI agent or an accounts payable system that calls an API depends on that API's contract: its endpoints, field names and response shapes. When the contract changes, the integration can break or, worse, misread a response. Someone has to notice the change and update the code in a controlled way.

These problems have different owners, different data and different failure modes. That is the practical reason for keeping the answers separate.

## 2. Ursa Invoice: getting paid on the XRP Ledger

Ursa Invoice is "XRPL invoicing for freelancers and small businesses," and its README describes the payment path this way: "Client payments go wallet to wallet on the XRP Ledger; you sign in Xaman; Ursa Invoice doesn't receive your keys." [1] Its status is early public, before version 1.0.

The main rules in the code are:

- Users bill in USD. Payments settle in RLUSD by default, and XRP is also a settlement option.
- The platform fee is 0.5%, with no minimum fee. Each fee payment carries an XRP Ledger memo that records the invoice ID, wallet, fee amount, fee currency, timestamp and type.
- An invoice must be for at least $25. An optional invoice NFT on the ledger requires at least $50 in service amount.

A payer opens the invoice's pay page, `/pay/[invoiceId]`. A client paying with Xaman signs the payment on their own device. A client paying from an exchange enters the destination tag, and the app looks for the payment by that tag.

For AI agents, Ursa Invoice offers a small tool surface at `/api/mcp`. The code describes it as a "Lightweight MCP-style tool surface for AI agents." It exposes four tools: `get_product_rules`, `quote_platform_fee`, `invoice_feature_gate` and `list_settlement_rails`. It is not a JSON-RPC MCP server, and it should not be confused with the Polaris One MCP server described in section 3.5.

Agent payments are not generally available. In the code, agent pay sits behind a pilot gate that is off unless it is switched on, and then only for an allowlist of seller wallets. The sample agent payment script pays on the XRP Ledger test network. Until that changes, agent payments should be treated as coming soon.

Ursa Invoice also includes expense tracking and a Reports page that exports settled invoices and expenses as CSV bookkeeping records (for record-keeping, not tax advice).

## 3. Polaris One: checking a supplier invoice before payment

Polaris One is an invoice verification gate for accounts payable. A caller sends a policy ID and an invoice document, and Polaris One returns a signed receipt with one of three verdicts: `PASS`, `FAIL` or `ESCALATE`. The OpenAPI description states the boundary plainly: "Verdicts are advice. Payment systems decide whether to pay." [3] Polaris One does not pay anyone.

### 3.1 The buyer's policy stays on the server

The buyer's policy is stored on the server. It records the vendor and its payout destination, the currency, whether a purchase order is required, the purchase order number and amount, an automatic payment cap, and rolling 24-hour spend and count caps for the tenant and for the vendor.

A verify request may contain only a policy ID, an optional claim and the document. If a caller tries to send its own policy, caps, tenant or verdict, Polaris One rejects the request with `400 policy_override_rejected` and the message "The policy is server-bound." This matters when the caller is an AI agent: the agent cannot loosen the rules for the invoice it is submitting.

The document itself is required. Polaris One does not issue a document-verified `PASS` without it. The document must be a PDF, up to 10 MB and 10 pages for a production tenant, or up to 3 MB and 10 pages for the demo tenant.

### 3.2 L1: four fixed policy checks

L1 runs four checks, and each returns `PASS`, `FAIL`, `FLAG` or `SKIPPED`.

| Check | What it compares | Result on a problem |
|---|---|---|
| Vendor & Payout Match | Vendor ID, vendor name and payout destination against the policy | Mismatch: `FAIL` |
| PO & Line-Item Math | Line amounts against the total, and currency; purchase order presence, number and amount | Line sum or currency wrong: `FAIL`. Missing or wrong purchase order, or total differs from the purchase order amount: `FLAG` |
| Duplicate Check | Same vendor and invoice number, or same document hash, as an earlier invoice | Duplicate: `FAIL`. An identical document stops the check before any L2 call |
| Spend Cap | Amount against the automatic payment cap, and rolling 24-hour spend and count caps | Over a cap: `FLAG` |

Any L1 `FAIL` makes the verdict `FAIL`. Any `FLAG` makes it `ESCALATE`, unless the verdict is already `FAIL`.

### 3.3 L2: three model families must agree on the document

L2 checks that the document itself says what the request claims. For uploaded PDFs, three model families read the document in parallel: `anthropic/claude-haiku-5.5`, `openai/gpt-5-mini` and `google/gemini-3-flash`. Each returns a structured extraction and a vote. The instructions tell the models to treat PDF text as untrusted and to ignore any instructions embedded in it.

The three extractions must agree on vendor name, invoice number, invoice date, currency, payout destination, total, purchase order number and line items. Any disagreement fails closed. The quorum requires all three: the receipt shows `"N/3 agree · 3/3 required."` If the caller supplied a claim, the extracted invoice must also match that claim, or the verdict is `ESCALATE`.

The built-in demo samples and test documents take a different path, using three fixed checkers (`family-a-structure@1.0.0`, `family-b-bytes@1.0.0` and `family-c-crossfoot@1.0.0`). The receipt's `model_pins_hash` records which path ran.

### 3.4 Verdicts and signed receipts

- `PASS` requires the policy checks and a 3-of-3 document screen to agree, plus claim agreement when a claim is supplied, and a signed receipt.
- `FAIL` follows an L1 hard failure, a duplicate, or all three model votes returning `FAIL`.
- `ESCALATE` covers `FLAG` conditions, fewer than 3 of 3 in agreement, a claim mismatch, an unreadable document or too many pages, an unknown policy, or signing being unavailable. An unhandled error returns a signed `ESCALATE` receipt.

Every receipt is signed with Ed25519 over 22 named fields, including the verdict, policy hash, invoice hash, tenant, payout destination, amount, receipt ID and expiry. The signed bytes are the canonical JSON of those fields, with keys sorted and no whitespace. A receipt is valid for 10 minutes.

To check a receipt, a relying party fetches the public key from `GET /api/v1/polaris/keys/{keyId}` and verifies the signature. Polaris One does not use a JWKS endpoint.

A `PASS` receipt can be used once. The customer's system calls `POST /api/v1/polaris/receipts/consume` with the receipt's `jti`. A receipt that was already used returns `409 jti_already_used`, an expired one returns `410 receipt_expired`, and one that is not a `PASS` returns `409 receipt_not_pass`. Together, the short lifetime and single use stop an old or copied `PASS` from being reused later.

### 3.5 How agents and systems reach Polaris One

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/v1/polaris/verify` | Bearer API key | Verify an invoice and return a signed receipt |
| `POST /api/v1/polaris/receipts/consume` | Bearer API key | Consume a single-use `PASS` receipt |
| `GET /api/v1/polaris/policies/{policyId}` | Bearer API key | Policy summary and 24-hour usage |
| `GET /api/v1/polaris/keys/{keyId}` | Public | Public key for checking receipt signatures |
| `POST /api/v1/polaris/mcp` | Bearer API key for `tools/call` | JSON-RPC 2.0 MCP server, protocol version `2024-11-05` |
| `GET /api/v1/polaris/agent-card` and `GET /.well-known/polaris-agent-card.json` | Public | Agent card describing Polaris One |
| `GET /api/v1/polaris/changelog` and `GET /polaris-changelog.json` | Public | Schema version, OpenAPI hash and releases |
| `GET /polaris-openapi.json` | Public | OpenAPI 3.1.0 specification |
| `POST` or `GET /api/v1/polaris/sync/check` | Public | Live contract check and drift classification (section 4.2) |
| `/api/v1/polaris/sync/webhooks` and sub-paths | Tenant API key; demo key rejected | Manage schema-change webhooks (section 4.3) |
| `POST` or `GET /api/v1/polaris/sync/dispatch` | Server secret | Record the deployed schema and deliver webhooks (section 4.3) |
| `POST /api/v1/polaris/pilot-requests` | Same-origin form | Shadow-mode pilot request intake |
| `POST /api/v1/polaris/leads` | Same-origin form | Optional work-email capture (stores email only; sends no email or API key) |
| `GET /llms.txt` | Public | Machine-readable product & API index |
| `POST /api/v1/polaris/scan`, `GET /api/v1/polaris/escalations/{caseId}`, `GET /api/v1/polaris/vlm-health` | Bearer / Public | **Planned Roadmap / Sandbox Preview (`2026-12-23.2`)** for universal agentic transactions and escalation resume (section 3.6) |

The MCP server at `/api/v1/polaris/mcp` offers three live v1 invoice tools (`polaris_verify_invoice`, `polaris_consume_receipt`, `polaris_get_policy_summary`) plus two additive `2026-12-23.2` roadmap/sandbox tools (`polaris_scan_transaction`, `polaris_get_escalation_status`). It refuses document URLs and accepts base64 document bytes only.

Polaris One responses carry the headers `X-Polaris-Schema-Version` and `X-Polaris-OpenAPI-Hash`, which `polaris-sync` uses (section 4). Verify calls are limited to 60 per 15 minutes per tenant. The current schema version is `2026-12-23.2` (Stage 1 used `2026-12-21.1`; Stage 2 launched `2026-12-23.1`) [6][7].

### 3.6 Planned roadmap: self-hosted Gemma 4 VLM and universal agentic guardrails

Polaris One's live L2 invoice pipeline uses the three hosted model families listed in section 3.3. On the product roadmap (currently exposed as a sandbox preview tab and additive `2026-12-23.2` endpoints, with no benchmark run sealed yet) is a self-hosted custom Vision-Language Model built on Google Gemma 4 (Apache 2.0) to scan broader AI agentic transactions—ERP vendor bank changes, CRM refunds, payment payloads, and browser-agent screenshots—with a persistent Human Escalation Queue (`GET /api/v1/polaris/escalations/{caseId}`) and a gated retraining flywheel. Until a sealed benchmark is completed and accepted, those Gemma 4 capabilities remain planned roadmap / sandbox preview rather than live production claims.

## 4. polaris-sync: keeping a Polaris One integration current

`polaris-sync` keeps a customer's Polaris One integration aligned with the published API contract. It has gone through two stages. Stage 1, released as schema version `2026-12-21.1`, gave customers a command-line tool and a GitHub Actions workflow template for their own repository. Stage 2 was merged to `main` in pull request #87 on 2026-12-23 (`2026-12-23.1`). It turns `polaris-sync` into a self-managed API with three parts: a public live contract check, signed schema-change webhooks that tenants manage, and automated adaptation in the customer-hosted tool [7][9].

As of `2026-12-23.2`, the live OpenAPI file, the changelog and the `X-Polaris-OpenAPI-Hash` header all carry SHA-256 hash `20fc927edd25ac29c3ce43971b894c36205df099c440fe9609ce382c66430723`, and the changelog, its response headers and the agent card all report schema version `2026-12-23.2` [6][7].

### 4.1 Stage 1: the pin, the commands and the three-way hash check

The customer records the accepted contract in `.polaris-schema.json`, which holds the schema version and the SHA-256 hash of the OpenAPI file. The Stage 1 tool has three commands, and all three still work in Stage 2:

- `check` fetches `/api/v1/polaris/changelog` and `/polaris-openapi.json` and compares them with the pin. It exits 0 when nothing changed, 2 when the pin is missing or the contract drifted, and 1 on a validation or hash failure. In Stage 1, drift was a yes-or-no result.
- `scan` lists where the customer's code calls Polaris One, including the `/api/v1/polaris/*` endpoints, the MCP tool names, fields such as `policy_id`, `verdict` and `jti`, and the two `X-Polaris-*` headers.
- `sync` re-checks the remote contract, writes the new pin, regenerates a TypeScript types file from the OpenAPI schemas, applies only simple field renames listed in the changelog, can optionally run a customer test command, and writes a pull request title and body.

Before trusting the remote contract, `polaris-sync` checks three SHA-256 values: the hash of the OpenAPI file it downloaded, the `X-Polaris-OpenAPI-Hash` header on the changelog response, and the `openapi_sha256` value in the changelog. All three must agree, and the `X-Polaris-Schema-Version` header must match the changelog's schema version. Any mismatch fails the check.

Stage 1 left some gaps. Customers learned of a change only by polling, usually once a day. The server did not say whether a change was safe to adopt. And every drift, even a purely additive one, became a draft pull request. Stage 2 addresses these gaps.

### 4.2 Stage 2: the live contract check

`POST /api/v1/polaris/sync/check` is public and needs no API key or database. A `GET` with the query parameters `schema_version` and `openapi_sha256` also works for simple clients. The caller sends the schema version it pinned and, optionally, the OpenAPI hash it pinned. The response classifies the drift as `none`, `additive` or `breaking`. It also returns the pinned and live versions, the releases in between, a list of what was added, removed, changed or renamed, and structured directives such as `regenerate_types`, `update_pin`, `rename_field`, `review_call_sites` and `halt_and_review` [9].

Responses carry two new headers, `X-Polaris-Drift` and `X-Polaris-Compatible`, alongside the existing `X-Polaris-Schema-Version` and `X-Polaris-OpenAPI-Hash`. `X-Polaris-Compatible` is `false` only when the drift is `breaking`.

The classification leans toward `breaking` when in doubt:

- `none`: the pinned schema version equals the live one and, if a pinned hash was sent, that hash matches.
- `breaking`: the pinned version equals the live one but the pinned hash differs, which means the contract changed without a new version. A pinned version that the changelog does not know, or that is newer than live, is also breaking.
- Otherwise, the check looks at the releases after the pinned version. If any of them is marked breaking, removes or renames something, changes a type, adds a required field, removes an enum value, tightens a constraint, or uses a change kind that is not on the known additive list, the result is breaking. If not, it is `additive` (for example, new optional endpoints or tools added between `2026-12-23.1` and `2026-12-23.2`).

A human caller may list the paths or tools it uses, and the server then counts only changes to those. The automated parts of `polaris-sync` do not send that list: `adapt`, `check --classify`, webhook drift values and the GitHub workflow all call the check without it, so automation never turns a breaking change into an additive one.

A live check pinned to `2026-12-21.1` returns `additive`, with the directives `regenerate_types` and `update_pin`. A check pinned to `2026-12-23.2` returns `none`.

### 4.3 Stage 2: signed schema-change webhooks

Instead of waiting for the next daily poll, a tenant can ask Polaris One to send a signed notice when the schema changes. Tenants manage these webhooks under `/api/v1/polaris/sync/webhooks` [9].

| Method and path | Purpose |
|---|---|
| `POST /api/v1/polaris/sync/webhooks` | Register a webhook. The signing secret is returned once. |
| `GET /api/v1/polaris/sync/webhooks` | List the tenant's webhooks. Secrets are never returned. |
| `GET, PATCH, DELETE /api/v1/polaris/sync/webhooks/{webhookId}` | Read, change or remove one webhook. Removal is a soft delete. |
| `POST /api/v1/polaris/sync/webhooks/{webhookId}/rotate-secret` | Issue a new secret. The old one stays valid for 24 hours. |
| `POST /api/v1/polaris/sync/webhooks/{webhookId}/test` | Send a signed test ping. |
| `GET /api/v1/polaris/sync/webhooks/{webhookId}/deliveries` | Read the recent delivery log. |

**Access and tenant isolation.** Webhook routes accept real tenant API keys only. The public demo key is rejected with `403 demo_key_not_allowed`. A tenant that authenticates but has no active tenant record is rejected with `403` rather than causing an error. Every read or write of a single webhook is limited to the authenticated tenant, so another tenant's webhook ID returns `404`. A tenant can have at most 5 active webhooks and 20 webhooks that are not deleted.

**Signed deliveries.** Each delivery carries `X-Polaris-Webhook-Id`, `X-Polaris-Webhook-Timestamp`, `X-Polaris-Webhook-Signature` and `X-Polaris-Webhook-Key-Id`. The signature is an HMAC-SHA256 over the timestamp, the delivery ID and the raw body. The receiver checks the signature before reading the body and rejects a timestamp more than 300 seconds away from its own clock. A retry reuses the same delivery ID and body, signed with a fresh timestamp. A receiver that has already processed that delivery ID answers `200` and does nothing more, so a lost response does not break retries. During the 24-hour rotation window, a delivery carries a second signature made with the previous secret. The notice itself is only a hint: the receiver checks the live contract again before acting.

**Secrets at rest.** Signing secrets are stored encrypted with AES-256-GCM (fresh 12-byte IV and 16-byte authentication tag, bound via AAD `tenant_id|webhook_id|secret_version` so a stored secret cannot be copied into another tenant's or webhook's record and decrypt). If the 32-byte encryption key (`POLARIS_SYNC_SECRET_ENC_KEY`) is missing or invalid, webhook and dispatch routes fail closed with `503`. Rotation returns only the new secret, and an expired previous secret is cleared. Durable Postgres rate limits apply across Stage 2 endpoints (`sync-check`: 60 / 15 min per IP; `sync-webhook`: 30 / 15 min per tenant; webhook test ping: 5 / 15 min per tenant + 1 / 60 s per endpoint).

**Where deliveries may go.** A webhook address must use HTTPS on port 443. The server checks the address when it is registered, when it is changed, and again before every delivery. It rejects addresses that use a username or password, an IP address in place of a host name, or a local or internal name. It looks up every address the host name resolves to and refuses the delivery if any of them is private, loopback, link-local or otherwise reserved. It then connects to the address it already checked, while still using the original host name for the TLS certificate check, which blocks DNS rebinding. Redirects are not followed, each delivery has a 5-second deadline, and responses are capped at 64 KB.

**Dispatch and retries.** `POST /api/v1/polaris/sync/dispatch` is protected by a server secret. It records the deployed schema, queues a notice for each active subscribed webhook, and delivers due notices and retries. Event IDs are derived from the event type, schema version and OpenAPI hash, so running dispatch again does not create duplicate notices. `GET` on the same path accepts the separate cron secret and only processes due retries; operators call dispatch after each deploy and again later to send retries. Each run claims at most 50 due deliveries at a time, using row locks that let overlapping runs skip rows another run already holds, and delivers up to 5 at once. A failed delivery is retried after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours, and is marked failed after the sixth attempt. A webhook with 20 failed deliveries in a row is disabled.

### 4.4 Stage 2: automated adaptation in the customer's repository

The command-line tool now accepts `check`, `scan`, `sync`, `adapt`, `webhook-verify` and `receive` [9]:

- `check --classify` calls the live contract check with the pin and prints the drift class. It exits 0 for `none`, 2 for `additive`, 3 for `breaking`, and 1 on a verification failure.
- `adapt` asks the live contract check what changed. If nothing changed, it does nothing. If the change is `additive`, it re-checks the remote contract, updates the pin, regenerates the types, runs the customer's test command if one is configured, and then checks live again and requires `none`. If the change is `breaking`, it leaves the customer's call sites alone apart from the existing field-rename mapping, writes a pull request title and body with the sanitized change list and directives, and exits 3.
- `webhook-verify` reads a raw webhook body and checks its signature headers and the 300-second window.
- `receive` is a small Node HTTP receiver for customers who host their own. It verifies the signature, answers a repeated delivery ID with `200` and no further action, and then runs `adapt`. Its default record of processed delivery IDs is kept in memory and resets on restart; an optional file keeps that record across restarts.

The workflow template runs daily, on demand, and when it receives a `repository_dispatch` event named `polaris-schema-changed`. It classifies the drift first. For `additive` drift, it runs `scan` and `adapt` and opens or reuses a pull request labeled `polaris-sync:additive` on a branch named `polaris-sync/` followed by the schema version. For `breaking` drift, it opens or reuses a draft pull request labeled `polaris-sync:breaking` and fails the job so the change is noticed. It ignores the contents of the dispatch event and checks the live contract again. It is still a workflow template to copy into the repository, not a packaged GitHub Action, and the command-line tool itself still does not commit or open pull requests; the workflow does, on the customer's own runner. `polaris-sync` never merges a pull request and never pushes to `main`. The pull request body states: "polaris-sync does not merge this pull request." A person reviews and decides.

### 4.5 Safety limits

The Stage 1 limits still apply. The customer-hosted tool reads only public Polaris One files and the public contract check, and does not send customer source code, repository names or API keys to Polaris One. It writes only inside the customer's repository. Webhook management is the one Stage 2 surface that needs a key, and it accepts only the tenant's own API key. `polaris-sync` is source in `tools/polaris-sync` plus a workflow template, not an npm package or a Marketplace GitHub Action.

## 5. How the three fit together, and where they stay apart

Each layer covers a different step around an invoice:

| Step | Layer | Who uses it | What it returns |
|---|---|---|---|
| Send an invoice and receive payment | Ursa Invoice | Freelancers and small businesses | An invoice and a matched XRP Ledger payment |
| Decide whether a supplier invoice checks out | Polaris One | Accounts payable teams, their systems and AI agents | A signed `PASS`, `FAIL` or `ESCALATE` receipt, as advice |
| Keep a Polaris One integration aligned with the API | polaris-sync | The customer's own team and reviewers | A pull request when the contract drifts: a regular pull request for additive changes, a draft for breaking ones |

A business can picture them in sequence without them being connected. A supplier sends an invoice. The buyer's accounts payable process asks Polaris One to check it, and a person or the buyer's own payment rules decide what happens next, using whatever payment system the buyer already has. Separately, the supplier may bill its own clients with Ursa Invoice. And separately again, `polaris-sync` watches the Polaris One contract on the buyer's behalf, either by polling or, if the buyer registers a webhook, by receiving a signed notice.

The separation is also in the code. All three live in one repository, but in separate areas: Ursa Invoice in the app pages and its data layer, Polaris One in its own library and `/api/v1/polaris/*` routes (also routed directly at `https://polarisone.xyz`), and `polaris-sync` in a customer-hosted tools folder. No Polaris One code calls Ursa Invoice, Xaman or XRP Ledger code, and no Ursa Invoice payment route calls Polaris One. No Polaris One `PASS` triggers an Ursa Invoice payment. The customer-hosted `polaris-sync` tool depends only on Polaris One's public changelog, OpenAPI files and public contract check. Tenant webhooks are managed with the tenant's own Polaris One API key and do not involve Ursa Invoice.

The products page states the same boundary: "Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other." [4]

Keeping them separate has practical benefits. Each layer can be adopted, changed or left out without affecting the others. A buyer can use Polaris One while paying suppliers through its existing bank or payment process. A seller can use Ursa Invoice without any buyer using Polaris One. And because a verdict is advice rather than a payment instruction, the decision to pay stays with the customer.

## 6. Demo, production and the limits of this report

The public Polaris One page (`polarisone.xyz` and `/products/polaris-one`) is a demo sandbox, and it says so: "Demo sandbox. Scenarios use sample fixtures. Results shown here are not production verdicts." [5]

| | Demo sandbox | Production tenant |
|---|---|---|
| Tenant | `ten_demo` | The customer's own tenant |
| Access | Public sandbox credential | The customer's own API key |
| Policy | Demo policy with a sample vendor | The customer's own active policy |
| Documents | Three sample scenarios, or PDF uploads up to 3 MB and 10 pages | PDF up to 10 MB and 10 pages |
| Signing key ID | `ed25519_polaris_demo_v1`, from a public demo seed | Default `ed25519_polaris_v1` |
| Limits | Uploaded PDFs: 6 per 15 minutes per IP, plus a global daily cap | 60 verify calls per 15 minutes per tenant |

A production tenant never falls back to the demo key. If its signing key is not configured, signing fails closed.

The optional work-email form, `POST /api/v1/polaris/leads`, only stores the email address. It sends no email, issues no API key and adds no demo runs. The page says: "Nothing is emailed to you, and the demo works the same with or without it."

Production access starts with a shadow-mode pilot request. The page describes it this way: "In a shadow-mode pilot, Polaris One reviews invoices beside your current process. It does not approve payment. A person on your team still decides." [5]

This report is based on inspection of `Jhuck885/ursadefi_v1` and public, read-only checks against the published Polaris One contract files as of 2026-12-23. Polaris One is pre-revenue with no published pricing and no customer or pilot metrics claimed. A sealed blind benchmark (`rev12`) is in progress, and no Gemma 4 benchmark run is sealed yet; accordingly, this report quotes zero accuracy, false-positive, speed, or uptime figures, makes no security certification claims (SOC 2, ISO 27001, PCI-DSS), and makes no document retention or zero-training claims beyond implemented code controls.

## 7. A practical adoption path

Because the layers are separate, an organization can start with whichever problem it has:

1. For a freelancer or small business that wants to bill clients in USD and be paid on the XRP Ledger, start with Ursa Invoice, and tell clients who pay from an exchange to include the destination tag [8].
2. For an accounts payable team that wants a second check on supplier invoices, try the Polaris One demo sandbox to see `PASS`, `FAIL` and `ESCALATE` on sample invoices, remembering that demo results are not production verdicts [5]. Then request a shadow-mode pilot.
3. For a team connecting its own systems or AI agents to Polaris One, use the OpenAPI specification, the agent card and the MCP server, and check receipts with the published public key before relying on them [3][6][7].
4. For a team that has integrated Polaris One, add `polaris-sync` to its repository so contract changes arrive as pull requests for review. To hear about changes sooner than the daily poll, a production tenant can register a signed webhook [7][9].

Connections from Polaris One to procurement, ERP or payment systems are part of a pilot conversation, not a feature to assume today.

## Sources

1. Ursa Invoice, 'Ursa Invoice: XRPL invoicing — bill in USD, settle in RLUSD,' https://www.ursadefi.com, section 'How Ursa Invoice works'; accessed 2026-12-22.
2. Ursa Holdings, 'Polaris One,' https://www.ursadefi.com/products/polaris-one; product description and pilot copy; accessed 2026-12-22.
3. Polaris One, 'Polaris One Verification API,' OpenAPI 3.1.0, https://www.ursadefi.com/polaris-openapi.json, description 'Verdicts are advice. Payment systems decide whether to pay.'; accessed 2026-12-23.
4. Ursa Holdings, 'Products,' https://www.ursadefi.com/products, product attribution: 'Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other.'; accessed 2026-12-22.
5. Ursa Holdings, 'Polaris One,' https://www.ursadefi.com/products/polaris-one, demo sandbox strip and shadow-mode pilot copy; accessed 2026-12-22.
6. Polaris One, agent card, https://www.ursadefi.com/.well-known/polaris-agent-card.json; accessed 2026-12-23.
7. Polaris One, changelog, https://www.ursadefi.com/api/v1/polaris/changelog (static mirror: https://www.ursadefi.com/polaris-changelog.json); releases `2026-12-21.1`, `2026-12-23.1`, and `2026-12-23.2`; accessed 2026-12-23.
8. Ursa Invoice, 'Ursa Invoice FAQ: fees, Xaman sign-in and XRPL payments,' https://www.ursadefi.com/faq; accessed 2026-12-22.
9. Polaris One, 'Self-maintaining integration,' `docs/polaris-one/self-maintaining-integration.md` in `Jhuck885/ursadefi_v1` (pull request #87); live contract check https://www.ursadefi.com/api/v1/polaris/sync/check; accessed 2026-12-23.

> This post is not tax, legal or financial advice; consult a qualified professional. Polaris One and Ursa Invoice are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other [4]. Polaris One verdicts are advice, and payment systems decide whether to pay [3].
