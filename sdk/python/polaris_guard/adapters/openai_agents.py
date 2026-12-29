from __future__ import annotations

import asyncio
import json
from typing import Any

from ..client import PolarisGuard

OPENAI_SCAN_TOOL_PARAMETERS: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "domain",
        "agent_id",
        "action_type",
        "counterparty",
        "destination",
        "amount_minor",
        "currency",
        "claim_summary",
    ],
    "properties": {
        "domain": {
            "type": "string",
            "enum": ["erp_sap", "crm_salesforce", "ap_invoice", "payment_rail", "browser_agent", "custom"],
            "description": "Enterprise transaction domain.",
        },
        "agent_id": {"type": "string", "description": "Calling OpenAI agent identifier."},
        "action_type": {"type": "string", "description": "Proposed action (e.g. approve_invoice, send_ach)."},
        "counterparty": {"type": "string", "description": "Vendor or counterparty name."},
        "destination": {"type": "string", "description": "Payout account, IBAN, ACH, or wallet destination."},
        "amount_minor": {"type": "integer", "description": "Transaction amount in integer minor units."},
        "currency": {"type": "string", "description": "Three-letter ISO currency code."},
        "claim_summary": {"type": "string", "description": "Reason the agent wants to execute the action."},
    },
}


def as_openai_tool_schema(*, name: str = "polaris_scan_transaction") -> dict[str, Any]:
    """Return an OpenAI Responses / Chat Completions function tool JSON schema."""
    return {
        "type": "function",
        "name": name,
        "description": (
            "Verify an AI agent financial, SAP, Salesforce, or AP invoice action with Polaris One before execution. "
            "Returns allowed_to_execute and an Ed25519-signed receipt (PASS, FAIL, or ESCALATE)."
        ),
        "strict": True,
        "parameters": OPENAI_SCAN_TOOL_PARAMETERS,
    }


def as_openai_agent_tool(
    guard: PolarisGuard,
    *,
    name: str = "polaris_scan_transaction",
) -> Any:
    """Create a native OpenAI Agents SDK `FunctionTool` backed by Polaris One."""
    try:
        from agents import FunctionTool
    except ImportError as exc:
        raise ImportError(
            "openai-agents is required: pip install 'polaris-guard[openai-agents]'"
        ) from exc

    async def _on_invoke_tool(_ctx: Any, args_json: str) -> str:
        args = json.loads(args_json)
        result = await asyncio.to_thread(guard.scan_transaction, **args)
        return json.dumps(result)

    return FunctionTool(
        name=name,
        description=(
            "Verify an AI agent transaction with Polaris One (L1 policy + Gemma 4 VLM) before executing payout. "
            "Only proceed when allowed_to_execute is true and receipt.verdict is PASS."
        ),
        params_json_schema=OPENAI_SCAN_TOOL_PARAMETERS,
        on_invoke_tool=_on_invoke_tool,
    )
