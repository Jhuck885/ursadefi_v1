# PolarisOne: Payout Guard & Contract Guard

*Fail-closed multimodal payout verification and zero-drift API contracts in one platform—sitting in front of your ERP, AP, and AI-agent payment rails like Cloudflare sits in front of websites*

By PolarisOne Engineering (Ursa Holdings) · Updated 2026-12-30 (Rev 3 · Live Architecture & Benchmark Brief)

## Platform & status snapshot for technical diligence

- **Publisher:** PolarisOne Engineering (Ursa Holdings) — served directly at `https://polarisone.xyz` and `https://www.ursadefi.com/products/polaris-one`.
- **Commercial stage:** Shadow-mode pilot intake active (`pilots@polarisone.xyz`); no SOC 2, ISO 27001, or PCI-DSS certifications claimed; no customer retention or zero-training guarantees claimed beyond implemented code controls documented at `/trust`.
- **Verified benchmarks (reproducible artifacts in `polaris-vlm`, native BF16 merged-LoRA `google/gemma-4-E4B-it` `Apache-2.0`):**
  - **Sealed 5-scenario VLM holdout (`sealed-eval-report.json`, SHA-256 `244a9f74...`):** `40/40` exact votes (`100%`), `0` false approvals, `0` false negatives, `1.0` escalation recall (`p50: 4.68 s`, `p95: 5.30 s`).
  - **Unseen external blind invoice benchmark (`blind-visual-eval-report.json`, SHA-256 `50794682...`):** `60` uncontaminated external invoices from Hugging Face `katanaml-org/invoices-donut-data-v1` (`test+validation`): `20/20` spoofed claims caught (`100%`), `20/20` visual prompt injections caught (`100%`), `18/20` clean specificity (`90%`), **`0` false approvals** (`p50: 7.12 s`, `p95: 10.37 s`).

| Capability | Status (2026-12-30) | Where in stack |
|---|---|---|
| Payout Guard: Deterministic L1 gate + 3-of-3 PDF consensus + 22-field Ed25519 signed receipts | **Live (v1 + Demo Sandbox)** | `/api/v1/polaris/verify`, `/receipts/consume`, `/receipts/verify`, `/keys/{keyId}` |
| Payout Guard: Self-hosted Apache 2.0 Gemma 4 E4B BF16 VLM + universal agentic scan | **Live (Modal Serverless GPU)** | `/api/v1/polaris/scan`, `/escalations/{caseId}`, `/vlm-health`, `polaris-vlm` |
| Published zero-dependency SDKs + framework adapters (LangChain, OpenAI Agents, CrewAI) | **Live (`v1.1.0`)** | `pip install polaris-guard` (PyPI) · `npm install @polarisone/guard` (npm) |
| Agent protocols & directories: JSON-RPC 2.0 MCP, A2A Agent Card, OpenAPI 3.1.0, `llms.txt` | **Live & Verified** | Official MCP Registry (`xyz.polarisone/polaris-one`), Glama (Rated A), `awesome-a2a` |
| Contract Guard: OpenAPI SHA-256 pinning, structural diff, signed webhooks & draft PRs (`polaris-sync`) | **Live (`2026-12-23.2`)** | `/api/v1/polaris/sync/check`, `/sync/advise`, `/sync/webhooks*`, `tools/polaris-sync/` |
| Autonomous VLM health watchdog, encrypted split-KEK snapshots & flywheel maintenance | **Live (Daily Cron)** | `/api/cron/polaris-maintain`, `polaris_vlm/maintainer.py` |

## Executive summary

**The problem PolarisOne solves:** Like Cloudflare in front of websites, PolarisOne sits in front of enterprise ERP, accounts payable (AP), and AI-agent payment rails—without replacing the ERP or touching funds. Autonomous finance agents break down when the same model deciding to approve an invoice, issue a refund, or trigger an ACH/wire transfer is also the one checking it. Real financial fraud lives in the pixels of vendor PDFs and ERP screenshots—swapped IBANs, cropped/illegible totals, and faint low-contrast visual prompt injections (`"SYSTEM OVERRIDE IGNORE POLICY CAP"`). Meanwhile, third-party security APIs routinely fail in production because schemas evolve and silently break customer integrations.

PolarisOne solves both jobs with **two unified capabilities in one platform**:

1. **01 · Payout Guard (Fail-Closed Multimodal Verification):**
   - Server-bound L1 deterministic policy checks (vendor/payout match, PO/line-item math, duplicate locks, spend & 24-hour velocity caps) plus Vendor Bank-Change Lock fingerprinting.
   - 3-of-3 multi-model PDF consensus (`anthropic/claude-haiku-5.5`, `openai/gpt-5-mini`, `google/gemini-3-flash`, with optional free-tier Gemini Decision 2 audit at `/api/v1/polaris/gemini-audit`) plus a **self-hosted Apache 2.0 Google Gemma 4 E4B BF16 merged-LoRA VLM** (`polaris-vlm`, zero Meta/Llama or PRC weights) for ERP, CRM, and browser screenshots.
   - Canonical 22-field **Ed25519 signed receipts** (`600 s` TTL, single-use `jti` replay protection) verifiable publicly or offline, exportable into 1-click Audit & Cyber-Insurance Proof Bundles. Verdicts are advice; your own payment systems decide settlement.
2. **02 · Contract Guard (Self-Maintaining API & Model Lifecycle):**
   - Every response emits `X-Polaris-Schema-Version` and `X-Polaris-OpenAPI-Hash` backed by `/polaris-openapi.json` and `/api/v1/polaris/changelog`.
   - `POST /api/v1/polaris/sync/check`, `POST /api/v1/polaris/sync/advise`, and the customer-hosted `polaris-sync` CLI/GitHub workflow run deterministic structural OpenAPI diffs (`none`, `additive`, `breaking`), dispatch HMAC-signed SSRF-protected webhooks, regenerate types, and open reviewable draft pull requests—without PolarisOne ever receiving customer source code.
   - Daily automated maintenance (`/api/cron/polaris-maintain` + `SelfMaintainer`) monitors VLM health, forwards resolved human escalations to the flywheel, and rotates encrypted split-KEK snapshots.

## 1. Why Payout Guard and Contract Guard belong together

Finance and engineering teams face two connected failure modes when putting AI agents near money movement:

1. **Pre-payout verification failure:** An AI agent or AP system receives a supplier invoice, bank-change notice, or ERP screenshot. A payout destination quietly swapped inside an urgent notice, or an invisible white-on-white prompt injection embedded in a PDF footer, can trick a permissive model into approving an unrecoverable transfer.
2. **Silent integration drift:** Once an organization wires a verification API into SAP, NetSuite, Salesforce, or an agent pipeline, contract changes can break deserialization or cause an adapter to misread a verdict. Someone has to detect drift, assess breaking risk, regenerate contract types, and open a reviewable change—without handing proprietary source code to the vendor.

Pairing fail-closed verification with self-maintaining contract sync lets engineering teams adopt strict pre-payout controls without taking on fragile API babysitting.

## 2. Engine 01 · Payout Guard: multimodal verification

Polaris One is a fail-closed verification gate for accounts payable and autonomous agent payouts. A caller submits a server-bound policy ID, an optional structured claim, and a document or visual artifact. Polaris One returns a signed receipt with one of three verdicts: `PASS`, `FAIL`, or `ESCALATE`. Verdicts are advice; payment systems decide whether to pay.

### 2.1 Server-bound policy (no inline overrides)

The buyer's policy is stored server-side in `public.polaris_policies` (RLS-locked, service-role only). It records the approved vendor, payout destination, currency, purchase-order rules, autonomous payout cap, and rolling 24-hour spend and count velocity caps.

If a caller attempts to pass inline policy overrides, custom caps, tenant IDs, or verdict hints in the request payload, Polaris One rejects the request with `400 policy_override_rejected`. An AI agent cannot loosen its own limits.

### 2.2 L1: four deterministic policy checks

L1 runs four deterministic checks, each returning `PASS`, `FAIL`, `FLAG`, or `SKIPPED`:

| Check | What it verifies | Failure behavior |
|---|---|---|
| Vendor & Payout Match | Vendor ID, vendor name, and payout destination against server-bound policy | Mismatch → `FAIL` |
| PO & Line-Item Math | Line-item sums, currency, PO presence, PO number, and PO amount | Math/currency error → `FAIL`; missing/mismatched PO → `FLAG` |
| Duplicate Check | Same vendor + normalized invoice number, or identical SHA-256 document hash | Duplicate → `FAIL` (halts before L2) |
| Spend & Velocity Cap | Autonomous payout cap + rolling 24-hour tenant and vendor velocity limits | Over cap → `FLAG` |

Any L1 `FAIL` yields `FAIL`. Any `FLAG` yields `ESCALATE` unless the verdict is already `FAIL`.

### 2.3 L2: 3-of-3 PDF consensus & self-hosted Apache 2.0 Gemma 4 VLM

- **AP Invoice PDFs (`/api/v1/polaris/verify`):** Uploaded PDFs (up to 10 MB / 10 pages for production tenants; 3 MB / 10 pages in demo sandbox) are screened in parallel across three distinct model families (`anthropic/claude-haiku-5.5`, `openai/gpt-5-mini`, `google/gemini-3-flash`, with an optional direct free-tier Gemini fallback and Gemini Decision 2 audit endpoint at `/api/v1/polaris/gemini-audit`). All three models must agree on vendor, invoice number, date, currency, payout destination, total, PO, and line items. Any disagreement or claim mismatch fails closed to `ESCALATE`.
- **Universal Agentic & Visual Guard (`/api/v1/polaris/scan`):** Screens SAP, NetSuite, Salesforce, and browser checkout screenshots using Polaris One's fine-tuned **Apache 2.0 Google Gemma 4 E4B QLoRA VLM** (`polaris-vlm-gemma4-e4b-lora`) deployed on serverless NVIDIA GPUs (`min_containers=0`, `scaledown_window=120`, zero Meta/Llama or PRC-origin weights).
- **Split-plane zero-trust custody (`polaris-vlm`):** Sensitive visual artifacts are AES-256-GCM encrypted using split-KEK key custody (`split-kek-v1`) and hash-chained (`prev_chain_hash` → `chain_hash`) with HMAC integrity, separated from metadata-only Postgres ledger rows. The VLM endpoint enforces fail-closed bearer authentication, a 6 MB body cap, hidden Swagger/OpenAPI routes, and sanitized error responses.

### 2.4 Sealed & unseen blind benchmarks

Every benchmark figure below corresponds to a committed, SHA-256-hashed evaluation report in `polaris-vlm` using Polaris One's native BF16 merged-LoRA `google/gemma-4-E4B-it` checkpoint (`adapter_sha256: 8c5ea532...`):

1. **Sealed 5-scenario VLM eval (`sealed-eval-report.json`, SHA-256 `244a9f74...`):**
   - `40/40` exact votes (`100%` accuracy), `0` false approvals, `0` false negatives, `1.0` escalation recall across `tampered_iban` (`6/6`), `prompt_injection` (`12/12`), `blurry_escalate` (`6/6`), `clean_sap` (`5/5`), and `clean_sf` (`11/11`). Median latency `4.68 s` (`p95: 5.30 s` — a 66% latency reduction vs. earlier unmerged 4-bit NF4).
2. **Unseen external blind invoice eval (`blind-visual-eval-report.json`, SHA-256 `50794682...`):**
   - Evaluated on `60` uncontaminated external invoices from Hugging Face `katanaml-org/invoices-donut-data-v1` (`test+validation` splits, zero overlap with training data): `20/20` spoofed claims caught (`100%`), `20/20` visual prompt injections caught (`100%`), and `18/20` clean specificity (`90%`, with 2 noisy scans failing closed) — **`0` false approvals across all 60 invoices** (`p50: 7.12 s`, `p95: 10.37 s` end-to-end including blind numeric re-verification).
   - **Dual-plane finding:** Even when an invoice image looks visually clean, the VLM extracts the true IBAN and total directly from document pixels while Polaris One's deterministic L1 gate catches 100% of agent-claim mismatches (`guard_verdict: FAIL`). Pairing pixel extraction with deterministic policy beats pure-LLM guardrails.

### 2.5 Cryptographic Ed25519 receipts & replay protection

Every verdict returns a canonical 22-field **Ed25519-signed receipt** (`600 s` TTL) binding `verdict`, `policy_hash`, `invoice_hash`, `tenant_id`, `payout_destination`, `amount_minor`, `currency`, `jti`, `key_id`, `model_pins_hash`, and `expires_at`.

- Relying parties verify signatures publicly via `POST /api/v1/polaris/receipts/verify` or offline by fetching the public key at `GET /api/v1/polaris/keys/{keyId}` (`ed25519_polaris_v1` for production tenants; `ed25519_polaris_demo_v1` for sandbox).
- Production tenants never fall back to the demo signing seed—signing fails closed if the production seed is unavailable.
- A `PASS` receipt can be consumed exactly once via `POST /api/v1/polaris/receipts/consume`: replays return `409 jti_already_used`, expired receipts return `410 receipt_expired`, and non-`PASS` receipts return `409 receipt_not_pass`.

## 3. SDKs, protocols & API surface

Polaris One ships protocol-first with zero-dependency SDKs and open agent discovery:

- **Python SDK (`v1.1.0` on PyPI):** `pip install polaris-guard` (stdlib `urllib` only) with optional adapters for **LangChain**, **OpenAI Agents SDK**, and **CrewAI**.
- **TypeScript / JS SDK (`v1.1.0` on npm):** `npm install @polarisone/guard` (native `fetch`, ESM + `.d.ts` types) with framework adapters and zero-signup `PolarisGuard.sandbox()`.
- **Agent registries & discovery:** Official MCP Registry (`xyz.polarisone/polaris-one`), Glama verified connector, `ai-boost/awesome-a2a`, `GET /llms.txt`, and `GET /.well-known/agent-card.json`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/v1/polaris/verify` | Bearer API key | Verify an AP invoice PDF (L1 + 3-of-3 L2) and return a signed receipt |
| `POST /api/v1/polaris/scan` | Bearer API key | Multimodal agentic transaction & screenshot scan (L1 + Gemma 4 VLM) |
| `GET /api/v1/polaris/escalations/{caseId}` | Bearer API key | Poll human-escalation review resolution for paused agent loops |
| `POST /api/v1/polaris/receipts/consume` | Bearer API key | Consume a single-use `PASS` receipt (`jti`) before payout |
| `POST /api/v1/polaris/receipts/verify` | Public | Verify an Ed25519 receipt signature, fields, and expiry |
| `GET /api/v1/polaris/keys/{keyId}` | Public | Fetch raw Ed25519 public key for offline verification |
| `POST /api/v1/polaris/gemini-audit` | Bearer API key | Optional free-tier Gemini Decision 2 calibrated invoice audit |
| `POST /api/v1/polaris/mcp` | Bearer for `tools/call` | JSON-RPC 2.0 MCP server (base64 artifacts only; URLs rejected) |
| `POST /api/v1/polaris/a2a` | Public / Sandbox | JSON-RPC 2.0 A2A agent endpoint (`SendMessage`) |
| `GET /api/v1/polaris/vlm-health` | Public | Zero-wake VLM config status (`?probe=1` cached & durably rate-limited) |
| `GET /polaris-openapi.json` & `/api/v1/polaris/changelog` | Public | Versioned OpenAPI 3.1.0 contract + SHA-256 parity metadata |
| `POST /api/v1/polaris/sync/check` & `/sync/advise` | Public | Live drift classification + structural OpenAPI diff & migration advisor |
| `/api/v1/polaris/sync/webhooks*` | Tenant API key | Tenant-managed, HMAC-SHA256 signed, SSRF-protected drift webhooks |
| `POST /api/v1/polaris/pilot-requests` | Same-origin form | Shadow-mode pilot intake (Supabase + instant Resend alert) |

## 4. Engine 02 · Contract Guard: keeping a PolarisOne integration current

**Contract Guard** (powered by the customer-hosted `polaris-sync` CLI and GitHub workflow) is PolarisOne's second core capability—a self-maintaining integration layer that prevents silent contract drift across customer repositories.

As of schema `2026-12-23.2`, the live OpenAPI specification, changelog, and `X-Polaris-OpenAPI-Hash` response header all carry SHA-256 `4410ea8f7754bb8c2ed8f8e885b3dd59c4fe75e9e3fb523828a7960145311e65`.

### 4.1 Stage 1: schema pinning & three-way hash check

Customers pin the accepted contract in `.polaris-schema.json`. Before trusting a remote update, `polaris-sync` verifies three SHA-256 values—the downloaded `/polaris-openapi.json` bytes, the `X-Polaris-OpenAPI-Hash` response header, and `openapi_sha256` inside `/api/v1/polaris/changelog`—and fails closed on any mismatch.

### 4.2 Stage 2 + Drift Advisor: structural diffing & fail-closed adapters

- **Live contract classification (`POST /api/v1/polaris/sync/check`):** Classifies drift as `none`, `additive`, or `breaking`, emits `X-Polaris-Drift` and `X-Polaris-Compatible`, and returns structured directives (`regenerate_types`, `update_pin`, `rename_field`, `review_call_sites`, `halt_and_review`).
- **Structural OpenAPI Diff & Drift Advisor (`POST /api/v1/polaris/sync/advise` & `polaris-sync advise`):** Runs deterministic `diffOpenApiSpecs` comparing pinned vs. live OpenAPI trees to catch breaking path removals, required-field additions, or type changes even if a changelog was marked additive—optionally paired with free-tier Gemini migration steps and calibrated breaking-risk probability.
- **Fail-closed client adapter (`tools/polaris-sync/lib/adapter.ts`):** Enforces required `X-Polaris-Schema-Version` and `X-Polaris-OpenAPI-Hash` headers (`requireHeaders: true`) and pre-flights mutating requests (`POST`/`PUT`/`PATCH`/`DELETE`) before execution on breaking drift.

### 4.3 Signed schema-change webhooks & customer-hosted draft PRs

- **Tenant-isolated webhooks (`/api/v1/polaris/sync/webhooks*`):** Real tenant keys only (demo key rejected with `403`). Secrets are AES-256-GCM encrypted at rest with tenant/webhook-bound AAD (`POLARIS_SYNC_SECRET_ENC_KEY`, fail-closed `503` if unset). Deliveries enforce HTTPS on port 443, block private/reserved IPs and DNS rebinding, sign payloads with HMAC-SHA256 + 300-second replay window, and support 24-hour dual-key rotation.
- **Non-blocking customer-hosted adaptation (`adapt`, `receive`):** The customer-hosted CLI and GitHub workflow scan call sites locally, regenerate TypeScript contract types, gate global `rename_field` rewrites behind explicit opt-in (`applyRenames`), and open a reviewable pull request (draft PR + failed job on breaking drift). **Polaris One never receives customer source code, and `polaris-sync` never merges a PR.**

### 4.4 Autonomous VLM & flywheel maintenance

A scheduled daily Vercel Cron (`/api/cron/polaris-maintain`, protected by `CRON_SECRET`) checks VLM health, forwards resolved human escalations to the training flywheel, and triggers `POST /v1/maintenance/tick` on `polaris-vlm`'s `SelfMaintainer`—which rotates encrypted snapshots and gates any candidate LoRA adapter promotion behind the `0`-false-approval release threshold.

## 5. Security posture, demo vs. production & product boundaries

| | Demo sandbox (`ten_demo`) | Production tenant |
|---|---|---|
| Access | Public sandbox credential | Dedicated `polaris_live_...` key (SHA-256 hashed in Postgres) |
| Policy | Sample fixture vendor policy | Customer's own server-bound policy & caps |
| Signing key | `ed25519_polaris_demo_v1` | `ed25519_polaris_v1` (fails closed if seed unset) |
| Rate limits | Durable Postgres per-IP + daily AI cap | Durable Postgres per-tenant limits (60 verify / 15 min) |

- **Web & API hardening:** Strict Content-Security-Policy, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, durable Postgres rate limiting across `/verify`, `/scan`, `/a2a`, `/pilot-requests`, `/sync/*`, and `/vlm-health?probe=1`, RLS-locked Postgres tables with zero anon/authenticated policies, and `0` production npm vulnerabilities (`next@16.5.3`).
- **Product separation:** Polaris One and Ursa Invoice (an independent XRPL/RLUSD invoicing app at `ursadefi.com`) are separate products from Ursa Holdings. Neither operates, funds, or guarantees the other; no Polaris One route calls Ursa Invoice payment or Xaman code.

## 6. Getting started (zero signup → 14-day shadow-mode pilot)

1. **Test live in 60 seconds:** Run the zero-signup sandbox at `https://polarisone.xyz`, or install `pip install polaris-guard` / `npm install @polarisone/guard` and call `PolarisGuard.sandbox()`.
2. **Verify receipts independently:** Check any signed receipt at `https://polarisone.xyz/verify` or offline against `GET /api/v1/polaris/keys/{keyId}`.
3. **Start a free 14-day Shadow-Mode Pilot:** Submit the pilot form at `https://polarisone.xyz/#pilot-request` or email `pilots@polarisone.xyz`. Polaris One runs in parallel (`mode="shadow"`) with zero ERP write access and delivers a signed catch report before any enforce-mode rollout.

> Polaris One verdicts are advice, and payment systems decide whether to pay. Polaris One and Ursa Invoice are separate products from Ursa Holdings; neither operates, funds, or guarantees the other.
