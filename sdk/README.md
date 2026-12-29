# Polaris One SDKs & Framework Adapters

Drop-in TypeScript and Python SDKs for **Polaris One** (`https://polarisone.xyz/`) — multimodal transaction verification, fail-closed human escalation resume, and cryptographic Ed25519 receipt verification across **SAP**, **Salesforce**, **AP invoices**, **payment rails**, and **browser agents**.

- **Zero-signup sandbox:** `PolarisGuard.sandbox()` calls `POST https://polarisone.xyz/api/v1/polaris/sandbox` automatically.
- **No external runtime dependencies:** Core TypeScript (`@polarisone/guard`) and Python (`polaris-guard`) clients use native `fetch` / stdlib `urllib`.
- **Fail-closed & SSRF-safe:** Visual documents/screenshots must be supplied as inline base64 bytes (never remote URLs or Google Workspace API scraping).

---

## Python (`polaris-guard`)

Install directly from GitHub:

```bash
pip install "git+https://github.com/Jhuck885/ursadefi_v1.git#subdirectory=sdk/python"
```

With optional framework adapters (`langchain`, `openai-agents`, `crewai`, or `all`):

```bash
pip install "polaris-guard[langchain] @ git+https://github.com/Jhuck885/ursadefi_v1.git#subdirectory=sdk/python"
pip install "polaris-guard[openai-agents] @ git+https://github.com/Jhuck885/ursadefi_v1.git#subdirectory=sdk/python"
pip install "polaris-guard[crewai] @ git+https://github.com/Jhuck885/ursadefi_v1.git#subdirectory=sdk/python"
```

### Quickstart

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

### Framework Adapters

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

lc_tool = as_langchain_tool(guard)       # langchain_core.tools.StructuredTool
oai_tool = as_openai_agent_tool(guard)   # agents.FunctionTool (openai-agents)
crew_tool = as_crewai_tool(guard)        # crewai.tools.BaseTool
```

---

## TypeScript / JavaScript (`@polarisone/guard`)

Copy [`sdk/typescript/src/`](./typescript/src) or install from the `sdk/typescript` workspace:

```ts
import { PolarisGuard, createPolarisScanToolDefinition, wrapToolWithPolarisGuard } from '@polarisone/guard';

const guard = await PolarisGuard.sandbox('https://polarisone.xyz');

const scan = await guard.scanTransaction({
  domain: 'erp_sap',
  agent_id: 'sap-joule-01',
  action_type: 'approve_invoice',
  counterparty: 'Northstar Logistics LLC',
  destination: 'ACH-021000021-4821',
  amount_minor: 42800,
  currency: 'USD',
  claim_summary: 'Approve SAP vendor invoice within policy cap',
  scenario_id: 'clean',
});

const verified = await guard.verifyReceipt(scan.receipt);
console.log(scan.receipt.verdict, verified.valid_signature);
```

See [`sdk/examples/`](./examples) for complete LangChain, OpenAI Agents SDK, CrewAI, and Node/TypeScript examples.
