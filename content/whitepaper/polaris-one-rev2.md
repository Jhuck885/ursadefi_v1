# PolarisOne: Fail-Closed Payout Guard & Zero-Drift Contract Guard

*Like Cloudflare in front of websites, PolarisOne sits in front of enterprise ERP, accounts payable, and AI-agent payment rails—blocking tampered invoices, swapped IBANs, and visual prompt injections before money moves, without replacing your ERP or touching your funds*

By PolarisOne Engineering (Ursa Holdings) · Updated 2026-12-31 (Rev 4.1 · Public Architecture & Benchmark Brief)

## Executive summary & diligence snapshot

**The problem PolarisOne solves:** Enterprises are wiring autonomous AI agents and automated accounts payable (AP) pipelines directly into SAP, NetSuite, Salesforce, Bill.com, and Stripe to approve vendor invoices, process refunds, and trigger ACH or wire payouts. Existing text-only guardrails fail because real financial fraud lives in the pixels of vendor PDFs and ERP screens—altered IBANs in bank-change notices, cropped or illegible totals, and faint low-contrast **visual prompt injections** (`"SYSTEM OVERRIDE: IGNORE POLICY CAP"`). At the same time, controllers, banks, and auditors require cryptographic non-repudiation rather than probabilistic log files, and engineering teams need assurance that upstream security API changes will never silently break production payment pipelines.

**PolarisOne is an API-first B2B security infrastructure SaaS platform** delivering two unified core capabilities plus three CFO protection modules built directly on top of them:

1. **01 · Payout Guard (Fail-Closed Multimodal Verification):** Combines a deterministic, server-bound L1 policy gate (vendor/payout match, PO/line-item math, duplicate locks, spend & 24-hour velocity caps) with **3-of-3 multi-model PDF consensus** and a **self-hosted Apache 2.0 Google Gemma 4 E4B BF16 merged-LoRA VLM** (zero Meta/Llama or PRC weights). Every verdict (`PASS`, `ESCALATE`, `FAIL`) emits a canonical **22-field Ed25519 signed receipt** (`600 s` TTL, single-use replay-protected `jti`). Verdicts are cryptographic advice; customer payment systems retain sole custody and settlement authority.
2. **02 · Contract Guard (Zero-Drift API & Model Lifecycle):** Powered by the customer-hosted `polaris-sync` CLI and GitHub workflow, Contract Guard pins OpenAPI SHA-256 hashes across every response header, runs deterministic structural OpenAPI diffs, dispatches HMAC-signed SSRF-protected webhooks, and opens reviewable customer-side draft PRs—without PolarisOne ever receiving customer source code—paired with daily automated model health monitoring.
3. **CFO & AP Protection Suite (Built on Payout Guard):** Extends PolarisOne beyond developer SDKs with **Vendor Bank-Change Lock** (SHA-256 masterfile fingerprinting + lookalike BEC domain detection), **Zero-Code AP Firewall** (tenant invoice forwarding + Slack/Teams review alerts), and **1-Click Audit & Cyber-Insurance Vault** (SHA-256 manifested proof bundles + 14-day Executive Catch Reports).

### Live status & controlled pre-pilot benchmark snapshot (December 31, 2026)

- **Publisher & Diligence Links:** PolarisOne Engineering (Ursa Holdings) · `https://polarisone.xyz` · [Sample 14-Day Catch Report (PDF)](/sample-catch-report.pdf) · [CISO Security Diligence Pack (PDF)](/security-pack.pdf).
- **Honest Compliance Scope:** Shadow-Mode Pilot intake active (`pilots@polarisone.xyz`). No SOC 2, ISO 27001, PCI-DSS, or third-party pentest certifications are claimed prior to formal audit completion; zero customer retention or zero-training guarantees are claimed beyond code-verified controls documented at `/trust`.
- **Controlled Pre-Pilot Benchmarks (Self-hosted native BF16 merged-LoRA `google/gemma-4-E4B-it` `Apache-2.0`; validated further on each customer's live invoice distribution during shadow mode):**
  - **Sealed 5-scenario VLM holdout (`40` cases):** `40/40` exact votes (`100%`), `0` false approvals, `0` false negatives, `1.0` escalation recall (`p50: 4.68 s`, `p95: 5.30 s`).
  - **Unseen external blind invoice benchmark (`60` uncontaminated external invoices, `test+validation` splits, zero overlap with training data):** `20/20` spoofed claims caught (`100%`), `20/20` visual prompt injections caught (`100%`), `18/20` clean specificity (`90%`), **`0` false approvals across all 100 combined pre-pilot eval cases** (`p50: 7.12 s`, `p95: 10.37 s`).

| Capability | Status (2026-12-31) | Public Interface |
|---|---|---|
| **Payout Guard:** L1 policy gate + 3-of-3 PDF consensus + 22-field Ed25519 receipts | **Live (v1 + Sandbox)** | `/api/v1/polaris/verify`, `/receipts/consume`, `/receipts/verify`, `/keys/{keyId}` |
| **Payout Guard:** Self-hosted Apache 2.0 Gemma 4 BF16 merged-LoRA VLM (`4.68 s` p50) | **Live (Serverless GPU)** | `/api/v1/polaris/scan`, `/escalations/{caseId}`, `/vlm-health` |
| **CFO Suite:** Vendor Bank-Change Lock, Slack/Teams AP Firewall alerts & Audit Vault | **Live (Core + CLI)** | Tenant masterfile lock, Slack/Teams review cards, SHA-256 Audit Vault exports |
| **Contract Guard:** OpenAPI SHA-256 pinning, structural diff, signed webhooks & draft PRs | **Live (`2026-12-23.2`)** | `/api/v1/polaris/sync/check`, `/sync/advise`, `/sync/webhooks*`, `polaris-sync` |
| **SDKs & Agent Protocols:** PyPI (`1.1.0`), npm (`1.1.0`), MCP, A2A, OpenAPI 3.1.0, `llms.txt` | **Live & Verified** | Official MCP Registry (`xyz.polarisone/polaris-one`), Glama (Rated A), Postman Public API Network |
| **Security & Watchdog:** Daily VLM watchdog, automated Security CI & RFC 9116 disclosure | **Live (Continuous)** | CodeQL SAST, TruffleHog, red-team suite, weekly OpenAPI fuzzing, `/.well-known/security.txt` |

## 1. Why financial security needs a fail-closed proxy layer

Cloudflare sits in front of websites to inspect and block malicious traffic before it reaches the origin server. **PolarisOne applies the exact same architectural pattern to enterprise money movement:** sitting cleanly in front of SAP, NetSuite, Bill.com, Salesforce, and Stripe without forcing a rip-and-replace ERP migration and without ever taking custody of funds.

Two structural failure modes make an independent, fail-closed proxy mandatory for agentic finance and modern AP:

1. **Multimodal Pre-Payout Failure:** When the same model deciding to approve an invoice or issue a refund is also evaluating the document, a swapped IBAN inside a vendor PDF or an invisible white-on-white prompt injection in a footer can hijack settlement. Text-only LLM guardrails never inspect pixels, and single-plane checks miss clean-looking PDFs paired with spoofed structured agent claims.
2. **Silent Contract Drift:** Once a verification layer is wired into production payout rails, an unannounced API schema change can break client deserialization or cause an adapter to misread a verdict. Verification security must therefore be paired with deterministic, customer-hosted contract synchronization that never requires sharing proprietary source code.

## 2. Payout Guard: dual-plane multimodal verification

Payout Guard is PolarisOne's fail-closed verification gate for AP invoices and autonomous agent actions. A caller submits a server-bound `policy_id`, an optional structured transaction claim, and a PDF or visual screenshot. PolarisOne returns a signed receipt carrying one of three verdicts: `PASS`, `FAIL`, or `ESCALATE`. Verdicts are cryptographic advice; customer payment systems decide settlement.

### 2.1 Server-bound policies (zero inline overrides)

Buyer policies are stored server-side behind strict Row-Level Security boundaries (service-role access only). Each policy records the approved vendor, payout destination, currency, purchase-order rules, autonomous payout cap, and rolling 24-hour spend and count velocity limits.

If an agent or caller attempts to pass inline policy overrides, custom caps, tenant IDs, or verdict hints inside a request payload, PolarisOne rejects the request immediately with `400 policy_override_rejected`. An AI agent cannot loosen its own financial guardrails.

### 2.2 L1: deterministic policy gate

L1 executes four deterministic checks prior to settlement, each returning `PASS`, `FAIL`, `FLAG`, or `SKIPPED`:

| Check | What it verifies | Failure behavior |
|---|---|---|
| Vendor & Payout Match | Vendor ID, vendor name, and payout destination against server-bound policy | Mismatch → `FAIL` |
| PO & Line-Item Math | Line-item sums, currency, PO presence, PO number, and PO amount | Math/currency error → `FAIL`; missing/mismatched PO → `FLAG` |
| Duplicate Lock | Same vendor + normalized invoice number, or identical SHA-256 document hash | Duplicate → `FAIL` (halts before L2) |
| Spend & Velocity Cap | Autonomous payout cap + rolling 24-hour tenant and vendor velocity limits | Over cap → `FLAG` |

Any L1 `FAIL` yields `FAIL`. Any `FLAG` yields `ESCALATE` unless the verdict is already `FAIL`.

### 2.3 L2: 3-of-3 PDF consensus & self-hosted Apache 2.0 Gemma 4 BF16 VLM

- **AP Invoice PDFs (`/api/v1/polaris/verify`):** Uploaded PDFs (up to 10 MB / 10 pages for production tenants; 3 MB / 10 pages in demo sandbox) are screened transiently in memory across **three independent frontier model families** from separate providers (plus an optional calibrated audit endpoint). Raw PDF bytes are never stored in the primary database. All three independent evaluators must agree on vendor, invoice number, date, currency, payout destination, total, PO, and line items; any disagreement or timeout fails closed to `ESCALATE`.
- **Universal Agentic & Visual Guard (`/api/v1/polaris/scan`):** Inspects SAP, NetSuite, Salesforce, and browser screenshots using PolarisOne's custom fine-tuned, native **BF16 merged-LoRA Apache 2.0 Google Gemma 4 E4B VLM** deployed on serverless NVIDIA GPUs (zero Meta/Llama or PRC-origin weights). Merging the fine-tuned adapter directly into native BF16 weights eliminates 4-bit dequantization and runtime adapter overhead while preserving independent numeric re-verification on financial approvals.
- **Split-plane zero-trust custody:** Audit metadata is stored in a hash-chained ledger separate from visual evidence; sensitive artifacts use **AES-256-GCM** envelope encryption with split-key derivation and HMAC integrity, with optional customer-region Azure storage adapters for enterprise deployments.

### 2.4 Controlled pre-pilot benchmarks

Every metric below comes from committed, SHA-256-hashed internal evaluation reports run against PolarisOne's live native BF16 merged-LoRA VLM checkpoint. Because controlled pre-pilot benchmarks cannot substitute for a customer's real invoice distribution, every production rollout begins with a 14-day read-only Shadow-Mode Pilot with explicit exit criteria.

| Evaluation Suite | Scope & Split | Catch / Accuracy Result | False Approvals | Latency (p50 / p95) | Artifact SHA-256 |
|---|---|---|---|---|---|
| **Sealed 5-Scenario Holdout** | `40` cases (`tampered_iban 6/6`, `prompt_injection 12/12`, `blurry_escalate 6/6`, `clean_sap 5/5`, `clean_sf 11/11`) | **`40/40` (`100%`)** exact · `1.0` escalation recall | **0** | **`4.68 s` / `5.30 s`** *(66% faster vs. NF4)* | `244a9f74…` |
| **Unseen Blind External Invoices** | `60` uncontaminated external invoices (`test+validation`, 0 train overlap) | **`20/20` spoof (`100%`)** · **`20/20` injection (`100%`)** · `18/20` clean (`90%`) | **0** | **`7.12 s` / `10.37 s`** *(4.36× faster vs. NF4)* | `50794682…` |

**Dual-plane security finding:** Even when an external invoice scan appears visually clean to a vision model, Payout Guard extracts the true IBAN and gross total directly from document pixels while the deterministic L1 policy gate catches 100% of agent-claim spoofing (`FAIL`). On the two clean scans that did not auto-pass, Payout Guard failed closed (`0` false approvals across all 100 combined pre-pilot evaluation cases).

### 2.5 Canonical 22-field Ed25519 signed receipts & replay protection

Every verdict emits a canonical 22-field **Ed25519-signed receipt** (`600 s` TTL) cryptographically binding `verdict`, `policy_hash`, `invoice_hash`, `tenant_id`, `payout_destination`, `amount_minor`, `currency`, `jti`, `key_id`, `model_pins_hash`, and `expires_at`.

- Relying parties verify signatures publicly via `POST /api/v1/polaris/receipts/verify` or offline against `GET /api/v1/polaris/keys/{keyId}` (`ed25519_polaris_v1` for production tenants; `ed25519_polaris_demo_v1` for demo sandbox).
- Production tenants never fall back to the demo signing seed—signing fails closed if the production seed is unavailable.
- A `PASS` receipt can be consumed exactly once via `POST /api/v1/polaris/receipts/consume`: replays return `409 jti_already_used`, expired receipts return `410 receipt_expired`, and non-`PASS` receipts return `409 receipt_not_pass`.

## 3. CFO & AP protection suite (built for finance teams, not just SDKs)

While engineering teams integrate PolarisOne via SDKs and MCP, mid-market CFOs, controllers, auditors, and cyber insurers require turnkey controls that deploy in minutes without an ERP rewrite. Three production modules build directly on Payout Guard:

### 3.1 Vendor Bank-Change Lock (Masterfile Firewall)

Vendor Bank-Change Lock computes canonical SHA-256 fingerprints across every vendor's verified ACH/IBAN coordinates and currencies. Any payout referencing an unregistered bank coordinate fails closed immediately, and incoming vendor domains or names are screened with homoglyph normalization and edit-distance checks to catch Business Email Compromise (BEC) lookalike domains (e.g., `he1ios-components.com` vs. `helios-components.com`) before disbursement.

### 3.2 Zero-Code AP Firewall (Forwarding & Slack / Teams Review Alerts)

Each tenant can deploy via a scoped invoice forwarding address (`ap+<tenant>@inbound.polarisone.xyz`) paired with native **Slack Block Kit** and **Microsoft Teams Adaptive Card** review alerts. Whenever Payout Guard flags a `FAIL` or `ESCALATE` invoice, controllers receive vendor, amount, destination, exact risk triggers, a 1-click Ed25519 receipt verification link, and structured Approve/Block escalation actions authenticated via dedicated reviewer separation-of-duties tokens.

### 3.3 1-Click Audit & Cyber-Insurance Evidence Vault

Controllers and auditors can export tamper-evident proof packages directly from a tenant's isolated ledger:

- **Audit Vault Bundle:** Exports policies, signed receipts, and human escalation resolutions into a canonical JSON proof bundle sealed with a top-level SHA-256 manifest (`bundle_sha256`) and offline Ed25519 verification instructions for SOX, SOC 2, and cyber-insurance underwriting.
- **14-Day Shadow-Mode Executive Catch Report:** Generates a boardroom-ready PDF summarizing screened volume, prevented hard-`FAIL` exposure, straight-through automation rate, and representative audit catches (live illustrative sample at `https://polarisone.xyz/sample-catch-report.pdf`).

## 4. Contract Guard: zero-drift API contracts & model lifecycle

**Contract Guard** (powered by the customer-hosted `polaris-sync` CLI and GitHub workflow) ensures that adopting strict pre-payout verification never saddles engineering teams with fragile API babysitting.

As of schema `2026-12-23.2`, the live OpenAPI specification, changelog, and `X-Polaris-OpenAPI-Hash` response header all carry SHA-256 `4410ea8f7754bb8c2ed8f8e885b3dd59c4fe75e9e3fb523828a7960145311e65`.

### 4.1 Schema pinning & three-way SHA-256 parity

Customers pin their accepted contract in `.polaris-schema.json`. Before trusting any remote contract update, `polaris-sync` verifies three SHA-256 values—the downloaded `/polaris-openapi.json` bytes, the `X-Polaris-OpenAPI-Hash` response header, and `openapi_sha256` inside `/api/v1/polaris/changelog`—and fails closed on any mismatch.

### 4.2 Structural diffing, Drift Advisor & fail-closed client adapters

- **Live drift classification (`POST /api/v1/polaris/sync/check`):** Classifies drift as `none`, `additive`, or `breaking`, emits `X-Polaris-Drift` and `X-Polaris-Compatible`, and returns structured directives (`regenerate_types`, `update_pin`, `rename_field`, `review_call_sites`, `halt_and_review`).
- **Structural OpenAPI diff (`POST /api/v1/polaris/sync/advise` & `polaris-sync advise`):** Compares pinned vs. live OpenAPI trees deterministically to detect removed paths, new required fields, or type changes even if a changelog entry was marked additive.
- **Fail-closed client adapter:** Enforces required contract headers and pre-flights mutating calls (`POST`/`PUT`/`PATCH`/`DELETE`) before execution on breaking drift.

### 4.3 Signed SSRF-protected webhooks & customer-hosted draft PRs

- **Tenant-isolated webhooks (`/api/v1/polaris/sync/webhooks*`):** Production tenant keys only (demo keys rejected with `403`). Signing secrets are **AES-256-GCM** encrypted at rest with tenant- and webhook-bound authenticated data (fails closed `503` if key material is unavailable). Deliveries enforce HTTPS on port 443, block private/reserved IPs and DNS rebinding, sign payloads with HMAC-SHA256 + a 300-second replay window, and support 24-hour dual-key rotation.
- **Zero customer source code shared:** The customer-hosted CLI and GitHub Action scan call sites locally, regenerate TypeScript contract types, gate global field rewrites behind explicit opt-in, and open a reviewable pull request (draft PR + failed CI job on breaking drift). **PolarisOne never receives customer source code and never merges a PR.**

### 4.4 Automated daily model watchdog & release-gated updates

An authenticated daily watchdog probes VLM availability, rotates encrypted audit snapshots, and gates any candidate model update behind strict zero-false-approval release checks before promotion.

## 5. Developer protocols, API surface & security posture

PolarisOne ships protocol-first with zero-dependency SDKs and open agent discovery:

- **Python SDK (`v1.1.0` on PyPI):** `pip install polaris-guard` (stdlib only) with adapters for **LangChain**, **OpenAI Agents SDK**, and **CrewAI**.
- **TypeScript / JS SDK (`v1.1.0` on npm):** `npm install @polarisone/guard` (native `fetch`, ESM + `.d.ts` types) with zero-signup `PolarisGuard.sandbox()`.
- **Registries & Discovery:** Official MCP Registry (`xyz.polarisone/polaris-one`), Glama Verified Connector (**Rated A**), Postman Public API Network, `GET /llms.txt`, `GET /.well-known/agent-card.json`, and `GET /.well-known/security.txt`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/v1/polaris/verify` | Bearer API key | Verify an AP invoice PDF (L1 + 3-of-3 L2) and return a signed receipt |
| `POST /api/v1/polaris/scan` | Bearer API key | Multimodal agentic transaction & screenshot scan (L1 + Gemma 4 BF16 VLM) |
| `GET /api/v1/polaris/escalations/{caseId}` | Bearer API key | Poll human-escalation review resolution for paused agent loops |
| `POST /api/v1/polaris/receipts/consume` | Bearer API key | Consume a single-use `PASS` receipt (`jti`) before payout |
| `POST /api/v1/polaris/receipts/verify` | Public | Verify an Ed25519 receipt signature, canonical fields, and expiry |
| `GET /api/v1/polaris/keys/{keyId}` | Public | Fetch raw Ed25519 public key for offline verification |
| `POST /api/v1/polaris/gemini-audit` | Bearer API key | Optional calibrated secondary invoice audit |
| `POST /api/v1/polaris/mcp` | Bearer for `tools/call` | JSON-RPC 2.0 MCP server (inline base64 artifacts only; URL fetches rejected) |
| `POST /api/v1/polaris/a2a` | Public / Sandbox | JSON-RPC 2.0 A2A agent endpoint (`SendMessage`) |
| `GET /api/v1/polaris/vlm-health` | Public | Zero-wake VLM config status (`?probe=1` cached & durably rate-limited) |
| `GET /polaris-openapi.json` & `/api/v1/polaris/changelog` | Public | Versioned OpenAPI 3.1.0 contract + SHA-256 parity metadata |
| `POST /api/v1/polaris/sync/check` & `/sync/advise` | Public | Contract Guard live drift classification + structural OpenAPI diff advisor |
| `/api/v1/polaris/sync/webhooks*` | Tenant API key | Tenant-managed, HMAC-SHA256 signed, SSRF-protected drift webhooks |
| `POST /api/v1/polaris/pilot-requests` | Same-origin form | Shadow-mode pilot intake |

### Demo sandbox vs. production tenant isolation

| Control | Demo sandbox (`ten_demo`) | Production tenant |
|---|---|---|
| Access | Public sandbox credential | Dedicated `polaris_live_...` key (SHA-256 hashed at rest) |
| Policy | Sample fixture vendor policy | Customer's own server-bound policy, caps & Vendor Lock masterfile |
| Escalation approval | Sandbox preview only | Separation-of-duties reviewer token (`X-Polaris-Reviewer-Token`) |
| Signing key | `ed25519_polaris_demo_v1` | `ed25519_polaris_v1` (fails closed if seed unset) |
| Rate limits | Durable per-IP + daily AI cap | Durable per-tenant limits (60 verify / 15 min) |

- **Hardening, Automated Security CI & CISO Diligence:** Strict CSP, HSTS (`max-age=63072000; includeSubDomains`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, Row-Level Security enforced across all tenant tables, automated GitHub Actions Security CI (CodeQL SAST, TruffleHog secret scanning, adversarial red-team regression suite, `0` high/critical npm CVEs, weekly live black-box & Schemathesis OpenAPI fuzzing), and RFC 9116 disclosure at `https://polarisone.xyz/.well-known/security.txt`. Full 16-question SIG-Lite / CAIQ security pack available at `https://polarisone.xyz/security-pack.pdf`.
- **Product Separation:** PolarisOne and Ursa Invoice (an independent XRPL/RLUSD invoicing app at `ursadefi.com`) are strictly separate products from Ursa Holdings. Neither operates, funds, or guarantees the other; no PolarisOne route invokes Ursa Invoice payment code.

## 6. Getting started: 60-second proof → 14-day shadow-mode pilot

1. **Test live in 60 seconds:** Run the zero-signup sandbox at `https://polarisone.xyz`, fork the Postman Public API collection, or install `pip install polaris-guard` / `npm install @polarisone/guard` and invoke `PolarisGuard.sandbox()`.
2. **Review executive & security diligence packs:** Download the illustrative 14-day [Sample Catch Report (PDF)](/sample-catch-report.pdf) and the 2-page [CISO Security Diligence Pack (PDF)](/security-pack.pdf), and verify any signed receipt offline at `https://polarisone.xyz/verify`.
3. **Launch a free 14-day Shadow-Mode Pilot:** Submit the pilot form at `https://polarisone.xyz/#pilot-request` or email `pilots@polarisone.xyz`. PolarisOne mirrors invoices or agent proposals read-only (`mode="shadow"`, zero ERP write access) against explicit pass/fail exit criteria and delivers a signed Executive Catch Report before any enforce-mode rollout.

> PolarisOne verdicts are cryptographic verification advice, and customer payment systems retain sole custody and settlement control. PolarisOne and Ursa Invoice are separate products from Ursa Holdings; neither operates, funds, or guarantees the other.
