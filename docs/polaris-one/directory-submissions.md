# Polaris One directory submission drafts

Draft copy only. Do not submit these listings from this repository change.

Product: Polaris One  
Publisher: Ursa Holdings  
Product page: https://www.ursadefi.com/products/polaris-one  
MCP endpoint: https://www.ursadefi.com/api/v1/polaris/mcp  
Verify API: https://www.ursadefi.com/api/v1/polaris/verify  
OpenAPI: https://www.ursadefi.com/polaris-openapi.json  
Agent card: https://www.ursadefi.com/.well-known/polaris-agent-card.json  

Polaris One verifies an invoice against a server-bound buyer policy and returns a signed `PASS`, `FAIL`, or `ESCALATE` receipt. `PASS` requires the policy checks and a 3-of-3 document screen to agree. Receipts are single-use. Callers cannot override policy, payout destination, caps, or tenant.

## 1. Official MCP Registry

Template `server.json`:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
  "name": "com.ursadefi/polaris-one",
  "title": "Polaris One",
  "description": "Remote MCP server for Polaris One invoice verification. tools/call requires a tenant API key.",
  "version": "1.0.0",
  "remotes": [
    {
      "type": "streamable-http",
      "url": "https://www.ursadefi.com/api/v1/polaris/mcp"
    }
  ]
}
```

## 2. Glama

- Name: Polaris One
- Transport: Streamable HTTP
- URL: https://www.ursadefi.com/api/v1/polaris/mcp
- Auth: Bearer tenant API key for `tools/call`
- Tools: `polaris_verify_invoice`, `polaris_consume_receipt`, `polaris_get_policy_summary`

## 3. TensorBlock MCP Index

- Name: Polaris One
- Category: accounts payable / invoice verification
- Endpoint: https://www.ursadefi.com/api/v1/polaris/mcp
- Docs: https://www.ursadefi.com/polaris-openapi.json

## 4. ToolSDK MCP Registry

- Server name: polaris-one
- Type: remote
- URL: https://www.ursadefi.com/api/v1/polaris/mcp
- Protocol: JSON-RPC 2.0 over Streamable HTTP

## 5. awesome-a2a

```
- [Polaris One](https://www.ursadefi.com/products/polaris-one) - Invoice verification agent. Agent card: https://www.ursadefi.com/.well-known/polaris-agent-card.json
```

## 6. awesome-remote-mcp-servers

```
- [Polaris One](https://www.ursadefi.com/api/v1/polaris/mcp) - Remote MCP server for invoice verification against a server-bound buyer policy.
```

## 7. awesome-mcp-servers

```
- [Polaris One](https://www.ursadefi.com/products/polaris-one) - Invoice verification MCP server. Endpoint: https://www.ursadefi.com/api/v1/polaris/mcp
```

## 8. LangChain integrations

Draft integration notes:

- Tool source: MCP server at `https://www.ursadefi.com/api/v1/polaris/mcp`
- Auth: HTTP Bearer tenant API key
- Tools: verify invoice, consume PASS receipt, read policy summary
- Inputs: `policy_id` plus base64 document bytes. Do not pass policy overrides or document URLs.

## 9. Gold-402

- Name: Polaris One
- Type: remote MCP / HTTP verification API
- URL: https://www.ursadefi.com/api/v1/polaris/mcp
- Agent card: https://www.ursadefi.com/.well-known/polaris-agent-card.json
- Notes: `tools/list` is public. `tools/call` requires a tenant API key. Demo MCP verification is limited to built-in sample fixtures.
