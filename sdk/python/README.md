# polaris-guard (Python SDK)

Drop-in multimodal transaction verification, fail-closed human escalation resume, and cryptographic Ed25519 receipt verification SDK for **Polaris One** (`https://polarisone.xyz/`).

- **Zero runtime dependencies:** Core client uses Python stdlib (`urllib`) only.
- **Zero-signup sandbox:** `PolarisGuard.sandbox()` fetches a scoped sandbox session automatically.
- **Multimodal & fail-closed:** Screens AP invoices (3-of-3 Claude/GPT/Gemini consensus) and ERP/CRM/payment screenshots (self-hosted Apache 2.0 Gemma 4 VLM — `24/24` on external blind invoices, `0` false approvals).
- **Framework adapters:** Optional drop-in adapters for **LangChain**, **OpenAI Agents SDK**, and **CrewAI**.

## Installation

```bash
pip install polaris-guard
```

With optional framework adapters:

```bash
pip install "polaris-guard[langchain]"
pip install "polaris-guard[openai-agents]"
pip install "polaris-guard[crewai]"
pip install "polaris-guard[all]"
```

## Quickstart

```python
from polaris_guard import PolarisGuard, PolarisBlockedError, PolarisEscalatedError

guard = PolarisGuard.sandbox()

@guard.guard_tool(
    lambda vendor, account, amount_minor: {
        "domain": "erp_sap",
        "agent_id": "sap-ap-bot",
        "action_type": "approve_invoice",
        "counterparty": vendor,
        "destination": account,
        "amount_minor": amount_minor,
        "currency": "USD",
        "claim_summary": f"Approve SAP payment to {vendor}",
    },
    wait_for_human=False,
)
def pay_vendor(vendor: str, account: str, amount_minor: int) -> str:
    return f"Paid {vendor}"
```

## Framework Adapters

```python
from polaris_guard import PolarisGuard
from polaris_guard.adapters import (
    as_langchain_tool,
    guard_langchain_tool,
    as_openai_agent_tool,
    as_openai_tool_schema,
    as_crewai_tool,
)

guard = PolarisGuard.sandbox()
lc_tool = as_langchain_tool(guard)
oai_tool = as_openai_agent_tool(guard)
crew_tool = as_crewai_tool(guard)
```

## Documentation & Trust

- Product & Live Sandbox: `https://polarisone.xyz/`
- Public Receipt Verifier: `https://polarisone.xyz/verify`
- Trust, Security & Data Handling: `https://polarisone.xyz/trust`
- Remote MCP Endpoint: `https://polarisone.xyz/api/v1/polaris/mcp`
