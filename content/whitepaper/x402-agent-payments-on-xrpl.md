![UrsaDeFi logo: white bear constellation mark with the UrsaDeFi wordmark on black](assets/ursadefi-logo-lockup.png)

# x402 Agent Payments on XRPL and the Future UrsaDeFi Service

*How the x402 payment standard works, why the XRP Ledger suits it, and what UrsaDeFi plans to build on it*

By VERT (@UrsaDeFi)

![Abstract cover art: a constellation of teal and amber nodes over faint ledger rows on a near-black ground](assets/wp2_cover_art.png)

> **Glossary**

| Term | Meaning in this paper |
|---|---|
| Agentic payment | A payment that an AI agent or other software starts and completes inside its own workflow, without a person approving each step. |
| x402 | An open payment standard, maintained in the x402 Foundation's repository, that puts the HTTP 402 status code to work for requesting and carrying payment [2][5]. |
| HTTP 402 | The "Payment Required" status code. The HTTP standard reserves it "for future use" [1]. |
| Resource server | The server that sells access to something (an API call, a file, an invoice payment) and answers with 402 [2]. |
| Client | The app or agent that asks for the resource and signs the payment [2]. |
| Facilitator | A service that verifies a signed payment (`/verify`) and settles it on the network (`/settle`) [2]. The x402 docs call it "optional but recommended" [17]. |
| Self-verification | The resource server runs the verify and settle steps itself instead of calling a facilitator. The x402 docs call this "self-facilitate" and allow it [17][18]. |
| PAYMENT-REQUIRED, PAYMENT-SIGNATURE, PAYMENT-RESPONSE | The three x402 v2 HTTP headers: the payment terms, the signed payment and the settlement result [3][4]. |
| Scheme "exact" | The x402 scheme for one fixed amount. On XRPL the payer signs a standard Payment transaction [4]. |
| xrpl:0 / xrpl:1 | x402 network identifiers for XRPL mainnet and testnet [4]. |
| XRPL / XRP | The XRP Ledger, the public ledger UrsaDeFi settles on, and its native asset. |
| RLUSD | Ripple USD, a U.S. dollar stablecoin on XRPL; UrsaDeFi's default settlement asset [14]. |
| Destination tag | A 32-bit number on an XRPL payment that tells the receiver who or what the payment is for [10][11]. UrsaDeFi gives each invoice its own [14]. |
| InvoiceID | A 256-bit field on an XRPL Payment that identifies the reason for the payment [11]. x402 on XRPL sets it to the SHA-256 hash of the invoice id [4]. |
| Validated ledger | An XRPL ledger version the network has agreed on. A transaction's result is final once it is in one [12]. |
| Pay link | The private link a creator sends a client to pay an invoice [14]. |
| Creator | The UrsaDeFi user who sends the invoice and receives the client's payment. |
| X1 / X2 | Planned phases: X1, agents pay existing invoices via x402; X2, agents create invoices with an owner-scoped API key (planned). |
| Xaman | The self-custody XRPL wallet app UrsaDeFi users sign in and pay with [14]. |
| AP2 | Agent Payments Protocol, an open protocol for agent-led payments that Google announced [8]. |

**Thesis:** x402 gives software agents a standard way to pay for a web resource inside an ordinary HTTP request. The XRP Ledger suits it because each payment can carry its own invoice keys and is final once validated. UrsaDeFi plans to let agents pay its invoices this way, then create them, but none of it is live, and the plan runs in gated phases with no dates.

## Executive summary

- **The standard.** HTTP has reserved status code 402 Payment Required "for future use" [1]. x402 fills that gap: a server answers 402 with machine-readable terms, the client retries with a signed payment, and the payment is verified and settled before the server responds [2][3].
- **The momentum.** Google announced AP2 with more than 60 organizations and an A2A x402 extension (Sept. 16, 2025) [8]. Cloudflare and Coinbase announced the x402 Foundation (Sept. 23, 2025) [9]. Ripple said XRPL is a supported x402 chain, using XRP or RLUSD (June 9, 2026) [16]. The XRPL "exact" scheme was merged into the x402 Foundation's repository on July 3, 2026 [4].
- **The rail.** On XRPL, the payment carries its own matching keys: a destination tag and an InvoiceID bound to the invoice. It counts only once it is in a validated ledger with result tesSUCCESS [4][11][12]. UrsaDeFi already gives each invoice its own destination tag, and its automatic check counts a payment only from a validated XRPL transaction [14].
- **The fee.** The client pays the service amount plus 1%, and the creator forwards the 1% to UrsaDeFi as a separate payment, in RLUSD (the default) or XRP; USDC is not accepted for the fee [14]. x402 would change only how the client pays. Having x402 collect UrsaDeFi's fee is an option only, pending VERT and counsel (UrsaDeFi internal plan).
- **The plan (not live, no dates).** X1: agents pay existing invoices via x402, with UrsaDeFi verifying payments itself on XRPL and T54's facilitator as a fallback. X2: agents create invoices with an owner-scoped API key. X1 follows the site redesign, effort is to be confirmed, and X2 waits for a clean X1 pilot (UrsaDeFi internal plan).

## 1. Why it matters: agents need a way to pay

Most web payments assume a person is present: an account, a card form, an API key that someone rotates. An agent that has to buy data, compute or a service mid-task needs a payment step it can complete by itself. Section 12.1 of the x402 specification lists what the protocol gives agents: automatic payment handling for resource access, resource discovery through facilitators, budget management and spending controls (implementation-specific), and support across HTTP APIs, MCP tools and other protocol layers [2].

- **The status code was waiting.** RFC 9110 (June 2022), the HTTP Semantics standard, says the 402 (Payment Required) status code "is reserved for future use" [1].
- **Big platforms are building agent payment protocols.** Google describes AP2 as an open protocol built with more than 60 organizations, covering cards, stablecoins and real-time bank transfers. It launched an A2A x402 extension with Coinbase, the Ethereum Foundation and MetaMask, which it calls "a production-ready solution for agent-based crypto payments" [8].
- **x402 has a foundation.** Cloudflare announced it is creating the x402 Foundation with Coinbase. Cloudflare states that sites on its network send "over a billion HTTP 402 response codes" every day to bots and crawlers [9]; that figure is Cloudflare's own and has not been checked independently.
- **The standard is open and network-neutral by design.** The x402 README calls it "an open standard for internet native payments" that aims to support all networks; it "will never force reliance on a single party", and a facilitator or resource server must not be able to move funds except as the client intends [5].
- **XRPL is on the list.** The x402 documentation names XRPL among its token-support ecosystems, paid in XRP or any issued currency (for example RLUSD) by a payer-signed Payment [6]. Ripple and XRPL.org both describe XRPL x402 support through an implementation contributed by T54 [7][16].

**Exhibit 1. In four years HTTP 402 went from a reserved code to a specified, multi-vendor payment rail, and XRPL joined it in 2026**

![Timeline of seven dated milestones: June 2022 RFC 9110 reserves HTTP 402 for future use; Sept 16 2025 Google announces AP2 and an A2A x402 extension; Sept 23 2025 Cloudflare and Coinbase announce the x402 Foundation; June 9 2026 Ripple says XRPL is a supported x402 chain using XRP or RLUSD; July 3 2026 the XRPL exact scheme is merged into x402-foundation/x402; July 14 2026 a TypeScript reference for the XRPL scheme is merged; Oct 10 2026 spec v2 read at commit f8f8330 and the x402.org facilitator supports XRPL testnet only.](assets/wp2_timeline.png)

*Source: [1] RFC 9110; [8] Google Cloud blog, Sept. 16, 2025; [9] Cloudflare blog, Sept. 23, 2025; [16] Ripple, June 9, 2026; [4] x402-foundation/x402 commit history of specs/schemes/exact/scheme_exact_xrpl.md (PR #2547, merged 2026-07-03; PR #2801, merged 2026-07-14); [2][6] read 2026-10-10. Event dates only; no activity figures exist in primary sources.*

**What this paper leaves out.** It reports no counts of x402 transactions or merchants on XRPL and no share-of-ledger figures. Numbers like these circulate on social media and community dashboards, but as of 2026-10-10 no official Ripple or XRPL.org source publishes them, so they are excluded, and the paper carries no market-data chart. Exhibit 1 uses only dated primary-source events.

## 2. How x402 works

x402 defines three roles. The **resource server** sells access, the **client** (an application or agent) pays, and the **facilitator** handles payment verification and on-chain settlement [2]. A facilitator is optional: the resource server may verify locally and settle "by interacting with a blockchain directly" [17].

**Exhibit 2. x402 turns HTTP 402 into a four-part exchange: request, 402 with terms, signed retry, settled response**

![Sequence diagram with four lanes: client, resource server, facilitator, settlement network. 1 client requests the resource. 2 server answers 402 Payment Required with a PAYMENT-REQUIRED header listing scheme, network, amount, asset and payTo. 3 client chooses an option and signs the payment. 4 client retries with a PAYMENT-SIGNATURE header. 5 server calls the facilitator's /verify. 6 server runs the resource. 7 server calls /settle. 8 facilitator submits the payment to the network. 9 server returns 200 with the resource and a PAYMENT-RESPONSE header.](assets/wp2_x402_flow.png)

*Source: [2] x402 Protocol Specification v2, sections 2, 3, 6.1 and 7; [3] x402 HTTP transport v2, Header Summary; [1] RFC 9110, section 15.5.3. x402-foundation/x402 at commit f8f8330, read 2026-10-10. Diagram contains no figures.*

1. **Ask.** The client requests the resource with no payment attached.
2. **402 with terms.** The server replies 402 Payment Required with a `PAYMENT-REQUIRED` header: a base64-encoded object listing acceptable options, each with a scheme, network, amount, asset, `payTo` address and time limit [2][3].
3. **Signed retry.** The client chooses an option, signs a payment and repeats the request with a `PAYMENT-SIGNATURE` header [3].
4. **Verify and settle.** The payment is checked (`/verify`, read-only) and committed on the network (`/settle`) [2].
5. **Deliver.** The server returns the resource with a `PAYMENT-RESPONSE` header carrying the settlement result. A failed payment also comes back as 402 [3].

The order of verify, settle and delivery depends on the payment flow: "authorization" (the default) verifies, runs the resource, then settles; "upfront" settles first; "escrow" settles a deposit before and the final charge after. In every flow at least one check runs before the resource executes [2].

## 3. XRPL settlement: finality, destination tags and invoice matching

**How a payment is made.** In the x402 "exact" scheme for XRPL, the payer signs a standard XRPL Payment and the facilitator (or a self-verifying server) submits it. The payer pays the XRPL transaction fee, so the network fee cannot be sponsored [4]. The scheme marks the legacy `X-PAYMENT` headers deprecated [4], and notes that the submitter "cannot redirect funds because any mutation of the signed transaction invalidates the payer's signature" [4].

**Finality.** A transaction's result is final once it is in a validated ledger; tesSUCCESS in a validated ledger is final [12]. The scheme follows that rule: settlement waits until the transaction is validated and succeeds only on tesSUCCESS [4]. Ripple and XRPL.org put XRPL settlement at 3–5 seconds [7][16].

**Destination tags.** A destination tag is a 32-bit unsigned number that identifies the beneficiary or purpose of a payment to a shared address; hosted accounts such as exchanges typically give one to each customer [10][11]. In x402, `extra.destinationTag` is optional, but if the server sets it the signed transaction must carry the same tag or it is rejected [4].

**Invoice binding.** XRPL Payments have an InvoiceID field, a 256-bit value for a specific reason or identifier [11]. If the server sets `extra.invoiceId`, the transaction must carry `InvoiceID = SHA-256(invoiceId)`. The scheme says "Memos MUST NOT be used for invoice binding" and requires rejecting any transaction that carries Memos [4].

**Other safety rules.** Partial payments, Paths and DeliverMin are rejected, so the amount asked for is the amount delivered [4]; XRPL.org separately advises reading `delivered_amount`, not `Amount` [13]. Each transaction must carry a LastLedgerSequence, which gives it a clean expiry [4].

**Matching today.** Each UrsaDeFi invoice has its own destination tag. UrsaDeFi's automatic check finds payments by that tag on a validated XRPL transaction and does not count less than the amount due [14]. Its current code also matches Xaman payments by an invoice memo and does not yet check InvoiceID (public repository: https://github.com/Jhuck885/ursadefi_v1). Because x402 forbids memos, an x402 path would match on the destination tag plus InvoiceID (section 6).

## 4. Fee model

UrsaDeFi's platform fee is 1% of the service amount, rounded to the cent, with no minimum fee; invoices start at $25 of service amount [14]. The client pays the invoice total, which is the service amount plus the fee. The creator then sends the 1% to UrsaDeFi as a separate XRPL payment, signed in Xaman [14].

**Exhibit 3. x402 would change only step 1: the client (or its agent) pays the creator the service amount plus 1%, and the creator still forwards the 1% to UrsaDeFi**

![Three-step money flow at three invoice sizes, in order. Client pays you $25.25 → you send $0.25 fee to UrsaDeFi → you net $25.00; client pays you $101.00 → you send $1.00 fee to UrsaDeFi → you net $100.00; client pays you $1,262.50 → you send $12.50 fee to UrsaDeFi → you net $1,250.00. The fee is sent in RLUSD by default or in XRP.](assets/wp2_fee_flow.png)

*Source: [14] UrsaDeFi FAQ, 'How much does UrsaDeFi cost?', 'Who pays the 1% fee?', 'Is there a minimum invoice amount?', accessed 2026-10-10. Rule: 1% of the service amount, rounded to the cent, no minimum fee, $25 minimum invoice. The $100 case is the site's own example; the others apply the same rule. XRPL transaction costs not included.*

**Which asset pays the fee.** Clients pay invoices in RLUSD (the default), USDC or XRP from a wallet such as Xaman; payment options can differ for exchange payers [14]. The fee is narrower: **RLUSD (the default) or XRP** at the live price; "USDC is not accepted for the fee" [14].

**Exhibit 4. The fee is paid in RLUSD or XRP only; USDC is refused, and x402 does not change that**

| Fee asset | Rule today | Under the x402 plan |
|---|---|---|
| RLUSD (default) | Paid at 1:1 with the USD fee; counted only once a validated payment for the exact fee is found [14] | Unchanged (planned) |
| XRP | Quoted by UrsaDeFi at a live XRP price and rounded up; counted once a validated payment of at least the quote is found [14] | Unchanged (planned) |
| USDC or anything else | Not accepted for the fee [14] | Unchanged (planned) |

*Source: [14] UrsaDeFi FAQ, 'Who pays the 1% fee?', accessed 2026-10-10; UrsaDeFi internal plan (not public).*

> **x402 does not collect UrsaDeFi's fee.** In the plan, an agent's x402 payment is step 1 of Exhibit 3: it pays the invoice total to the creator's wallet. The creator still forwards the 1% fee, and an agent-paid invoice waits as "paid, fee due" until that happens (UrsaDeFi internal plan). Sending the 1% straight to UrsaDeFi through x402 is an option only, not part of X1 or X2. It would put UrsaDeFi into the client's payment flow and raises custody and money-transmission questions, so VERT and counsel decide.

## 5. What UrsaDeFi plans to offer

> **Planned, not live. No dates.** UrsaDeFi does not offer an x402 endpoint or any agent-payment feature today; its current code has no x402 component. What follows summarizes UrsaDeFi's internal plan. Effort is to be confirmed. X1 follows the site redesign, and each later phase waits for the gate shown. Scope may change.

### 5.1 Two phases

**Exhibit 5. The plan starts with the narrowest useful step: agents pay invoices that already exist, from their own wallets**

| Phase | What an agent can do | How it is authorized | Money flow | Gate |
|---|---|---|---|---|
| X1 (planned) | Read one invoice it holds a pay link for, and pay it via x402 in RLUSD (default) or XRP | The invoice's pay token from the pay link; no account | Agent wallet → creator wallet, invoice total; creator still forwards the 1% fee | After the site redesign; kill switch and pilot allowlist; effort to be confirmed |
| X2 (planned) | Create, and later send, invoices for an owner | Owner-scoped API key, created and revoked only by the owner in Xaman; owner-set caps | Unchanged; the $25 minimum and the unpaid-fee block still apply | A clean X1 pilot, the Growth Plan's agent gate and VERT's approval |

*Source: UrsaDeFi internal plan (not public), read 2026-10-10. Planned, not live; no dates.*

**Recommended verification for X1: UrsaDeFi checks payments itself.** UrsaDeFi's internal plan recommends that UrsaDeFi's server apply the XRPL scheme's verify rules to the agent's signed payment, submit it unchanged, wait for a validated ledger, and re-check the result with its existing ledger verifier before marking the invoice paid. T54's hosted facilitator is a documented fallback, never the only check. The x402 docs allow this: "Anyone can run a facilitator. You can run your own or self-facilitate" [18].

**Terms come only from the stored invoice.** In the plan, the amount, asset, destination, tag and invoice id in the 402 come from UrsaDeFi's stored invoice, never from the agent, and the agent's chosen option is compared against them rather than trusted. USDC is not offered to agents in X1 (UrsaDeFi internal plan).

**Exhibit 6. In the planned X1 flow, every payment term comes from the stored invoice and the invoice changes status only after UrsaDeFi re-checks a validated ledger**

![Planned X1 sequence with three lanes: AI agent with its own XRPL wallet, UrsaDeFi planned x402 endpoint, XRP Ledger. 1 agent requests the invoice's pay endpoint with the invoice ID and pay token. 2 UrsaDeFi loads the stored invoice; an unknown or wrong token returns 404. 3 UrsaDeFi returns 402 with PAYMENT-REQUIRED: exact, xrpl:0, RLUSD by default or XRP, amount equal to the invoice total, payTo the creator's wallet, destination tag and invoice id, all from the stored invoice. 4 agent signs an XRPL Payment with the DestinationTag, InvoiceID equal to the SHA-256 of the invoice id and a LastLedgerSequence, with no Memos and no partial-payment flag. 5 agent retries with PAYMENT-SIGNATURE carrying the signed blob. 6 UrsaDeFi re-derives the terms, applies the scheme's verify rules and takes a one-payment lock. 7 UrsaDeFi submits the payer-signed blob unchanged. 8 the ledger validates it with tesSUCCESS. 9 UrsaDeFi re-checks delivered amount, destination, tag, asset and InvoiceID and marks the invoice paid, fee due. 10 UrsaDeFi returns 200 with PAYMENT-RESPONSE carrying the transaction hash. Fallback: steps 6 to 8 through the T54 facilitator, with UrsaDeFi's own re-check still required.](assets/wp2_x1_sequence.png)

*Source: UrsaDeFi internal plan (not public); [4] x402 exact scheme for XRPL: Protocol Flow, Field Definitions, Verification Rules 4, 7, 8 and 9, Settlement, Security Considerations; [12] XRPL.org Finality of Results; [13] XRPL.org Partial Payments. Read 2026-10-10. Planned design, not live; scope to be confirmed.*

### 5.2 Architecture

**Exhibit 7. In the planned design, UrsaDeFi sits in the data path but never in the money path: the agent pays the creator directly and the creator forwards the fee**

![Architecture diagram of the planned X1 design. Off-ledger: an AI agent with its own XRPL key exchanges HTTP messages with the UrsaDeFi resource server (402 terms, signed retry, 200 with receipt). The resource server reads the stored invoice, verifies the signed payment and re-checks the validated ledger. A T54 facilitator is shown dashed as a fallback for verify and settle. On the XRP Ledger: the agent wallet pays the invoice total (service plus 1%) to the creator wallet; the creator wallet sends the 1% fee in RLUSD or XRP, signed by the creator, to the UrsaDeFi fee address. UrsaDeFi submits the payer-signed blob and reads the validated result. Funds go wallet to wallet; UrsaDeFi never holds them or any keys.](assets/wp2_architecture.png)

*Source: UrsaDeFi internal plan (not public); [14] UrsaDeFi FAQ (wallet to wallet, fee forwarding, fee asset), accessed 2026-10-10; [4] x402 exact scheme for XRPL; [17] x402 docs, Facilitator (self-facilitation allowed). Planned design, not live; scope to be confirmed. Diagram contains no figures.*

The planned design keeps today's non-custodial model: client payments go wallet to wallet and UrsaDeFi never receives users' keys [14]. UrsaDeFi relays the payer-signed transaction but cannot change it [4]. Whether relaying one raises any regulatory question is for counsel.

### 5.3 Roadmap

**Exhibit 8. The plan moves in gated phases, not dates: agents pay invoices first, create them second, and anything touching UrsaDeFi's fee or owner funds waits for counsel**

![Roadmap in four phase columns, no dates. Today (live invoicing): USD invoices with line items; client pays in Xaman in RLUSD by default, USDC or XRP; one destination tag per invoice; paid only on a validated ledger; creator forwards the 1% fee in RLUSD or XRP. X1, planned (agents pay invoices): an agent with the pay link reads and pays one invoice via x402; RLUSD by default or XRP; UrsaDeFi verifies on XRPL itself with the T54 facilitator as fallback; pilot allowlist and kill switch; fee model unchanged; gate: after the site redesign, effort to be confirmed. X2, planned (agents create invoices): owner-scoped API key created and revoked in Xaman; owner-set caps per key; the $25 minimum and unpaid-fee block still apply; fee model unchanged; gate: after a clean X1 pilot, the Growth Plan agent gate and VERT's approval. Later, gated on counsel: x402 collecting the 1% fee is an option only pending VERT and counsel; agent-initiated payments from owner funds; gate: VERT and counsel decide.](assets/wp2_roadmap.png)

*Source: UrsaDeFi internal plan (not public); [14] UrsaDeFi FAQ for the live column, accessed 2026-10-10. All phases after Today are planned, not live; no dates; effort to be confirmed.*

## 6. Risks and open questions

- **Memo versus InvoiceID binding.** UrsaDeFi's current invoice payment adds a memo (public repository: https://github.com/Jhuck885/ursadefi_v1), but x402's XRPL scheme rejects any transaction with Memos and binds invoices through InvoiceID [4]. An x402 path needs destination-tag and InvoiceID binding; the plan proposes adding an InvoiceID check to the verifier.
- **Two descriptions of the XRPL flow.** The XRPL.org guide has the agent submit the transaction, get a receipt from the facilitator and retry with an `X-PAYMENT` header [7]. The v2 XRPL scheme has a payer-signed blob sent in `PAYMENT-SIGNATURE`, submitted by the facilitator, and marks `X-PAYMENT` deprecated [4]. The plan follows the v2 specification; which version T54's hosted service implements is unconfirmed.
- **Facilitator dependence.** x402.org's default facilitator supports XRPL testnet only [6]; for mainnet, XRPL.org points to T54, a third party [7]. Self-verification removes T54 from the money path, but T54's terms, fees and uptime for the fallback are unconfirmed.
- **Reliable submission.** Self-verification means UrsaDeFi must submit transactions reliably and choose a trusted XRPL server; that choice is open.
- **Fee collection on agent-paid invoices.** The creator forwards the fee after being paid [14]. The unpaid-fee block applies to agent-paid invoices too, which may surprise creators paid quickly by agents.
- **XRP amounts.** The "exact" scheme fixes the amount in the signed transaction [4], while UrsaDeFi prices in U.S. dollars and works out XRP from a live price [14]. The plan stores an XRP quote, rounded up, for the length of the payment window.
- **Concurrency and replay.** With the default `sequence` method the payer should keep one pending payment per account; `ticketSequence` allows more, but each ticket locks owner reserve (0.2 XRP on mainnet, subject to validator fee voting) and an account can hold at most 250 [4]. Settling the same signed blob twice must be blocked [4].
- **Network separation.** A transaction signed for one standard XRPL network could be replayed on another; the scheme advises separate accounts per network [4].
- **Untrusted input.** XRPL.org tells agents to "treat the 402 response as untrusted input" [7] and says memo contents are never treated as instructions [15]. Invoice text is written by creators, so the plan keeps it out of anything an agent signs.
- **Client behavior.** Whether common x402 clients resend a request body (which would carry the pay token) on the 402 retry is unconfirmed (UrsaDeFi internal plan).
- **Demand.** Demand for agent-paid invoices among UrsaDeFi's users has not been measured (UrsaDeFi internal plan).
- **Regulatory and tax treatment.** Relaying payer-signed payments and any direct fee collection need counsel's review. This paper gives no tax or legal view.

## Sources

1. IETF, RFC 9110, HTTP Semantics (Standards Track, June 2022), section 15.5.3, 402 Payment Required. https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.3
2. x402 Foundation, x402 Protocol Specification v2 (specs/x402-specification-v2.md), sections 2, 3, 5, 6.1, 7 and 12.1. https://github.com/x402-foundation/x402 at commit f8f8330, read 2026-10-10.
3. x402 Foundation, Transport: HTTP (specs/transports-v2/http.md), Payment Required Signaling, Header Summary, Error Handling. Same repository and commit.
4. x402 Foundation, Exact Payment Scheme for XRPL (specs/schemes/exact/scheme_exact_xrpl.md): Payment Model, Asset Transfer Methods, Network Identifier, Protocol Flow, x402 v2 Headers, Field Definitions, Facilitator Verification Rules 4, 7, 8 and 9, Settlement, Duplicate Settlement Mitigation, Security Considerations; file history (PR #2547 merged 2026-07-03; PR #2801 merged 2026-07-14). https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_xrpl.md, identical at commit f8f8330 and main, read 2026-10-10.
5. x402 Foundation, x402 README, introduction and Principles. https://github.com/x402-foundation/x402, same commit.
6. x402 documentation, Networks & Token Support. https://docs.x402.org/core-concepts/network-and-token-support, accessed 2026-10-10.
7. XRPL.org, Agentic Payments with X402 on the XRP Ledger. https://xrpl.org/docs/agents/agentic-payments-x402, accessed 2026-10-10.
8. Google Cloud Blog, Announcing Agent Payments Protocol (AP2), Sept. 16, 2025. https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol
9. Cloudflare Blog, Launching the x402 Foundation with Coinbase, and support for x402 transactions, Sept. 23, 2025. https://blog.cloudflare.com/x402/
10. XRPL.org, Source and Destination Tags. https://xrpl.org/docs/concepts/transactions/source-and-destination-tags, accessed 2026-10-10.
11. XRPL.org, Payment transaction reference (DestinationTag, InvoiceID). https://xrpl.org/docs/references/protocol/transactions/types/payment, accessed 2026-10-10.
12. XRPL.org, Finality of Results. https://xrpl.org/docs/concepts/transactions/finality-of-results, accessed 2026-10-10.
13. XRPL.org, Partial Payments. https://xrpl.org/docs/concepts/payment-types/partial-payments, accessed 2026-10-10.
14. UrsaDeFi FAQ: How it works; How much does UrsaDeFi cost?; Who pays the 1% fee?; Is there a minimum invoice amount?; Does UrsaDeFi hold my funds?; How does my client pay an invoice?; How does UrsaDeFi know an invoice is paid?; If my client pays in XRP, how much XRP do they send?; Can my client pay from an exchange like Kraken? https://www.ursadefi.com/faq, accessed 2026-10-10.
15. XRPL.org, Track and Measure Agent Behavior. https://xrpl.org/docs/agents/track-agent-behavior, accessed 2026-10-10.
16. Ripple, Building the Future of Agentic Payments: Introducing the XRP Ledger AI Starter Kit, June 9, 2026. https://ripple.com/insights/xrpl-ai-starter-kit/
17. x402 documentation, Facilitator. https://docs.x402.org/core-concepts/facilitator, accessed 2026-10-10.
18. x402 documentation, Facilitators. https://docs.x402.org/dev-tools/facilitators, accessed 2026-10-10.

> **This white paper describes a protocol, public documentation and UrsaDeFi's current product. Anything about a future UrsaDeFi service is planned, not live, has no dates and may change. Nothing here is a price view, a recommendation or an offer. This is not tax, legal or financial advice; consult a qualified professional.**
