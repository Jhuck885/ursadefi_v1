# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| `main` branch | Yes |
| Tagged releases | Best effort until 1.0 |

## Reporting a vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Report privately to the repository owner (GitHub security advisory on this repo, or the contact listed on the owner’s GitHub profile).

Include:

- Description of the issue
- Steps to reproduce
- Impact (e.g. auth bypass, key leakage, fee diversion)
- Your contact for follow-up

We will acknowledge reports as soon as practical and work on a fix before any public disclosure.

## Scope notes

Client payments go wallet to wallet on the XRP Ledger. Users sign in Xaman; Ursa Invoice doesn't receive their keys. Issues involving:

- Exposure of XUMM API secrets in client bundles
- Ability for the app to sign without user approval
- Diversion of platform fees to an attacker-controlled address via config injection

are high priority.

Issues that require the user to deliberately paste a seed into the browser are generally out of scope (user error), but we still welcome UX hardening suggestions.

## Configuration

Operators must set `PLATFORM_FEE_RECEIVER` themselves. A public receive address is not a spending key, but misconfiguration can send fees to the wrong account.

---

## PolarisOne (`polarisone.xyz`) Scope

For **PolarisOne** (Payout Guard, Contract Guard, MCP endpoint, and VLM verification APIs):

- **Canonical disclosure policy:** `https://polarisone.xyz/.well-known/security.txt` and `https://polarisone.xyz/trust`
- **Private reporting:** Open a [GitHub Security Advisory](https://github.com/Jhuck885/ursadefi_v1/security/advisories/new) or email `pilots@polarisone.xyz` with `[SECURITY]` in the subject.
- **High-priority classes:**
  - Policy enforcement bypasses, inline rule overrides, or `scenario_id` spoofing on production tenants
  - Ed25519 receipt forgery, canonicalization mismatches, or cross-tenant data leakage
  - Reviewer separation-of-duties bypasses on `/api/v1/polaris/escalations/[caseId]/resolve`
  - SSRF in webhook delivery or document/artifact ingestion
  - Visual prompt injections or PDF parser discrepancies that force a `PASS` on a tampered payout

