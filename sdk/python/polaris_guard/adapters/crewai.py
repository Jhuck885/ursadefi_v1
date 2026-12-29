from __future__ import annotations

import json
from typing import Any

from ..client import PolarisGuard


def as_crewai_tool(
    guard: PolarisGuard,
    *,
    name: str = "polaris_scan_transaction",
) -> Any:
    """Create a CrewAI `BaseTool` instance backed by Polaris One `/api/v1/polaris/scan`."""
    try:
        from crewai.tools import BaseTool
        from pydantic import BaseModel, Field
    except ImportError as exc:
        raise ImportError(
            "crewai and pydantic are required: pip install 'polaris-guard[crewai]'"
        ) from exc

    class PolarisCrewScanInput(BaseModel):
        domain: str = Field(
            description="One of: erp_sap, crm_salesforce, ap_invoice, payment_rail, browser_agent, custom"
        )
        agent_id: str = Field(description="Calling CrewAI agent identifier.")
        action_type: str = Field(description="Action to verify, e.g. approve_invoice, send_ach, issue_refund.")
        counterparty: str = Field(description="Vendor or recipient name.")
        destination: str = Field(description="Target bank, IBAN, ACH, or wallet destination.")
        amount_minor: int = Field(description="Amount in integer minor units (cents).")
        currency: str = Field(default="USD", description="Three-letter ISO currency code.")
        claim_summary: str = Field(description="Summary of the claim being verified.")
        scenario_id: str | None = Field(default=None, description="Optional public sandbox scenario ID.")

    class PolarisScanTransactionTool(BaseTool):
        name: str = name
        description: str = (
            "Verify a CrewAI agent transaction against Polaris One server-bound policy and Gemma 4 VLM "
            "before executing payout. Returns JSON containing allowed_to_execute and a signed Ed25519 receipt."
        )
        args_schema: type[BaseModel] = PolarisCrewScanInput

        def _run(self, **kwargs: Any) -> str:
            result = guard.scan_transaction(**kwargs)
            return json.dumps(result)

    return PolarisScanTransactionTool()
