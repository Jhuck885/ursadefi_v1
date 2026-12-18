# Polaris One — Project Context & Strategy Brief (Gemini Reference)

**Date:** December 18, 2026  
**Repository:** `Jhuck885/ursadefi_v1`  
**Base Branch:** `cursor/polaris-pilot-gate-fixes-6f76` (PR #82, stacked on PR #81)

---

## What Polaris One Is
Polaris One is a standalone, pre-payment invoice and payout verification API for AI agents and B2B accounts payable teams. Before an agent or workflow executes a payment, Polaris One runs two verification layers on the raw invoice PDF:

1. **Layer 1 — Deterministic policy & 3-way match ($0):** Checks the invoice against server-bound buyer rules (approved vendors, exact payout destination, PO match, integer minor-unit math, duplicate detection, and rolling 24-hour velocity/spend caps).
2. **Layer 2 — Multi-model document fraud screen:** Runs a mismatched-family vision/document model panel on the raw PDF to catch forged or altered totals, currencies, dates, vendor/bill-to tampering, and non-invoice banners (`DRAFT`, `QUOTE`, `PRO FORMA`).

Every verification returns `PASS`, `FAIL`, or `ESCALATE` with an Ed25519-signed, short-TTL (10-minute), single-use (`jti`) audit receipt. Polaris One is network-agnostic (built for x402, AP2, ACP, Mastercard Agent Pay, and traditional B2B AP).

## Product & Repo Boundaries
- **Home:** Hosted inside `ursadefi.com` at `/products/polaris-one` with API endpoints under `/api/v1/polaris/*` (`POST /api/v1/polaris/verify`, `POST /api/v1/polaris/receipts/consume`, `GET/PUT/DELETE /api/v1/polaris/policies/[policyId]`, `POST /api/v1/polaris/pilot-requests`). `polarisone.xyz` is retired.
- **Standalone:** Completely separate from Ursa Invoice—zero UrsaDeFi or Xaman login wall on the public demo, and standalone Polaris One API keys for production callers. Do **not** modify UrsaDeFi's existing `src/app/api/mcp/route.ts`.
- **5 Locked Security Invariants:**
  1. Server-bound policies only (`policy_id` reference; reject inline vendor, payout, or spend-cap overrides).
  2. Affirmative 3-of-3 `PASS` (3 explicit clean/match votes + extraction parity; any dissent, timeout, or mismatch fails closed to `ESCALATE`).
  3. Atomic duplicate prevention + rolling 24h velocity caps + single-use `jti` receipt consumption.
  4. Raw-document source of truth (canonical SHA-256 `invoice_hash`, 10 MB / 10-page PDF limits; no document-verified `PASS` without raw bytes).
  5. Integer minor-unit (cents) math + fail-closed `ESCALATE` on every error + Ed25519-signed audit log.

## Build, Discovery & Go-to-Market Strategy
1. **Build & Review Split:**
   - **Gemini** builds the thin Polaris One remote MCP server (`/api/v1/polaris/mcp`), A2A Agent Card (`/.well-known/polaris-agent-card.json`), OpenAPI 3.1 spec (`/polaris-openapi.json`), `public/llms.txt` update, and draft submission pack on a feature branch off PR #82.
   - **SuperGrok** and **Ship** review security invariants, public claims, tests, typecheck, and build before anything merges or deploys.
2. **Agent & MCP Directory Distribution (9 Target Directories):**
   List Polaris One alongside existing agent-verification tools in the same 9 directories so builders and red-teamers can test the sandbox immediately:
   - Official MCP Registry
   - Glama
   - TensorBlock MCP Index
   - ToolSDK MCP Registry
   - `awesome-a2a` (ai-boost)
   - `awesome-remote-mcp-servers` (punkpeye)
   - `awesome-mcp-servers` (mcpHQ)
   - LangChain integrations directory
   - Gold-402
3. **Two Follow-Through Steps (Turning Traffic into Pilots & VC Buy-In):**
   - **Step 1 — Honest blind benchmark:** Run the sealed blind evaluation (`rev12` Stage 2) so Polaris One has a verified, defensible performance number before making accuracy claims to enterprise buyers or VCs.
   - **Step 2 — Direct pilot outreach:** Put the live keyless demo and pilot-request intake directly in front of 10–15 targeted B2B AP and agent-payment teams (strictly excluding any companies with conflicts of interest with VERT's day job).

## Hard Rules
- Never merge to `main`, never deploy live, and never submit to external directories without VERT's explicit approval.
- Public copy, OpenAPI specs, and directory drafts must be strictly factual to what is built and proven: zero unverified accuracy percentages, zero hype, and zero competitor names.
