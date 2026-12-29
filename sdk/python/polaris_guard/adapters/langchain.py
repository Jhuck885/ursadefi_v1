from __future__ import annotations

import json
from typing import Any, Callable

from ..client import PolarisGuard


def as_langchain_tool(
    guard: PolarisGuard,
    *,
    name: str = "polaris_scan_transaction",
    return_json: bool = True,
) -> Any:
    """Create a LangChain `StructuredTool` backed by Polaris One `/api/v1/polaris/scan`."""
    try:
        from langchain_core.tools import StructuredTool
        from pydantic import BaseModel, Field
    except ImportError as exc:
        raise ImportError(
            "langchain-core and pydantic are required: pip install 'polaris-guard[langchain]'"
        ) from exc

    class PolarisScanArgs(BaseModel):
        domain: str = Field(
            description="One of: erp_sap, crm_salesforce, ap_invoice, payment_rail, browser_agent, custom"
        )
        agent_id: str = Field(description="Identifier of the calling LangChain agent.")
        action_type: str = Field(description="Action to verify, e.g. approve_invoice, send_ach, issue_refund.")
        counterparty: str = Field(description="Counterparty or vendor legal name.")
        destination: str = Field(description="Target bank/IBAN/ACH/wallet destination.")
        amount_minor: int = Field(description="Amount in integer minor units (e.g. cents).")
        currency: str = Field(default="USD", description="Three-letter ISO currency code.")
        claim_summary: str = Field(description="Why the agent believes this action is authorized.")
        scenario_id: str | None = Field(default=None, description="Optional public sandbox scenario ID.")

    def _run(**kwargs: Any) -> Any:
        result = guard.scan_transaction(**kwargs)
        return json.dumps(result) if return_json else result

    return StructuredTool.from_function(
        func=_run,
        name=name,
        description=(
            "Verify an enterprise AI agent transaction (SAP, Salesforce, AP invoice, or payment rail) "
            "against server-bound buyer policy and Gemma 4 VLM before payout execution. "
            "Check allowed_to_execute and receipt.verdict (PASS, FAIL, ESCALATE)."
        ),
        args_schema=PolarisScanArgs,
    )


def guard_langchain_tool(
    tool: Any,
    guard: PolarisGuard,
    build_scan_params: Callable[[dict[str, Any]], dict[str, Any]],
    *,
    wait_for_human: bool = False,
    human_timeout_seconds: float = 300.0,
) -> Any:
    """Wrap an existing LangChain `StructuredTool` so Polaris One enforces PASS before execution."""
    try:
        from langchain_core.tools import StructuredTool
    except ImportError as exc:
        raise ImportError(
            "langchain-core is required: pip install 'polaris-guard[langchain]'"
        ) from exc

    def _guarded_run(**kwargs: Any) -> Any:
        params = build_scan_params(kwargs)
        _, output = guard.guard_action(
            scan_params=params,
            action=lambda _scan: tool.invoke(kwargs),
            wait_for_human=wait_for_human,
            human_timeout_seconds=human_timeout_seconds,
        )
        return output

    return StructuredTool.from_function(
        func=_guarded_run,
        name=tool.name,
        description=f"[Polaris One Guarded] {tool.description}",
        args_schema=getattr(tool, "args_schema", None),
    )
