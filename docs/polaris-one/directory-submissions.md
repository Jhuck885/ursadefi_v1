# Polaris One directory submission drafts

Draft copy ready for Official MCP Registry, Glama, `awesome-a2a`, and enterprise framework listings using `polarisone.xyz`.

- Product: Polaris One  
- Publisher: Polaris One (Ursa Holdings)  
- Product page: https://polarisone.xyz/  
- Compare: https://polarisone.xyz/compare  
- Verify Receipt: https://polarisone.xyz/verify  
- Whitepaper: https://polarisone.xyz/whitepaper  
- MCP endpoint: https://polarisone.xyz/api/v1/polaris/mcp  
- Scan API (Gemma 4 VLM + L1): https://polarisone.xyz/api/v1/polaris/scan  
- Verify API (AP Invoice 3-of-3): https://polarisone.xyz/api/v1/polaris/verify  
- Public Receipt Verify API: https://polarisone.xyz/api/v1/polaris/receipts/verify  
- OpenAPI: https://polarisone.xyz/polaris-openapi.json  
- Agent card: https://polarisone.xyz/.well-known/polaris-agent-card.json  
- LLMs index: https://polarisone.xyz/llms.txt  

Polaris One verifies ERP, CRM, AP invoice, and payment transactions against a server-bound buyer policy before an agent moves money, returning an Ed25519-signed `PASS`, `FAIL`, or `ESCALATE` receipt. Callers cannot override policy, payout destination, caps, or tenant.

## 1. Official MCP Registry

Template `server.json`:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "xyz.polarisone/polaris-one",
  "title": "Polaris One",
  "description": "Multimodal verification & execution guardrail for enterprise AI agents (SAP, Salesforce, AP invoices, and payments) using self-hosted Apache 2.0 Gemma 4 VLM, L1 policy caps, human escalation resume, and Ed25519 receipts.",
  "version": "1.1.0",
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://polarisone.xyz/api/v1/polaris/mcp"
    }
  ]
}
```

## 2. Glama

- Name: Polaris One
- Transport: Streamable HTTP
- URL: `https://polarisone.xyz/api/v1/polaris/mcp`
- Auth: Bearer API key (`polaris_demo_sandbox` works for zero-signup sandbox tests)
- Tools: `polaris_verify_invoice`, `polaris_scan_transaction`, `polaris_get_escalation_status`, `polaris_consume_receipt`, `polaris_get_policy_summary`

## 3. TensorBlock MCP Index

- Name: Polaris One
- Category: enterprise finance / agentic transaction guardrail
- Endpoint: `https://polarisone.xyz/api/v1/polaris/mcp`
- Docs: `https://polarisone.xyz/llms.txt`

## 4. ToolSDK MCP Registry

- Server name: `polaris-one`
- Type: remote
- URL: `https://polarisone.xyz/api/v1/polaris/mcp`
- Protocol: JSON-RPC 2.0 over Streamable HTTP

## 5. awesome-a2a

```markdown
- [Polaris One](https://polarisone.xyz/) - Multimodal verification & payment guardrail for SAP, Salesforce, AP invoices, and payment rails (Gemma 4 VLM + L1 + Ed25519 receipts). Agent card: https://polarisone.xyz/.well-known/polaris-agent-card.json
```

## 6. awesome-remote-mcp-servers & awesome-mcp-servers

```markdown
- [Polaris One](https://polarisone.xyz/) - Remote MCP & VLM execution guardrail for enterprise AI agents (`PASS` / `FAIL` / `ESCALATE` with Ed25519 receipts). Endpoint: https://polarisone.xyz/api/v1/polaris/mcp
```

## 7. LangChain / CrewAI / OpenAI Agents Integration & SDKs

- Official SDKs & Adapters (`polaris-guard` for Python, `@polarisone/guard` for TypeScript): `https://github.com/Jhuck885/ursadefi_v1/tree/main/sdk`
- Install Python SDK: `pip install "git+https://github.com/Jhuck885/ursadefi_v1.git#subdirectory=sdk/python"`
- Get scoped sandbox credentials without signup: `POST https://polarisone.xyz/api/v1/polaris/sandbox` (or `PolarisGuard.sandbox()`).
- Scan ERP/CRM/payment actions via `POST https://polarisone.xyz/api/v1/polaris/scan` (or adapters `as_langchain_tool`, `as_openai_agent_tool`, `as_crewai_tool`) before payout execution.
- Verify any returned Ed25519 receipt without auth: `POST https://polarisone.xyz/api/v1/polaris/receipts/verify`.
