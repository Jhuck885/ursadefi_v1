"""LangChain example: guard an AP payout tool with Polaris One before execution."""

from polaris_guard import PolarisBlockedError, PolarisEscalatedError, PolarisGuard
from polaris_guard.adapters import as_langchain_tool

guard = PolarisGuard.sandbox("https://polarisone.xyz")

# Option 1: Expose Polaris One directly as a LangChain StructuredTool
polaris_tool = as_langchain_tool(guard)
print("LangChain tool ready:", polaris_tool.name)


# Option 2: Wrap any payment function so Polaris One enforces PASS before execution
@guard.guard_tool(
    lambda vendor, account, cents: {
        "domain": "ap_invoice",
        "agent_id": "langchain-ap-agent",
        "action_type": "pay_invoice",
        "counterparty": vendor,
        "destination": account,
        "amount_minor": cents,
        "currency": "USD",
        "claim_summary": f"Pay {vendor} ${cents / 100:.2f}",
        "scenario_id": "sap_iban_tamper" if "ATTACKER" in account else "clean",
    }
)
def execute_ach_payout(vendor: str, account: str, cents: int) -> str:
    return f"SENT ${cents / 100:.2f} to {vendor} ({account})"


if __name__ == "__main__":
    print("Clean test:", execute_ach_payout("Northstar Logistics LLC", "ACH-021000021-4821", 42_800))
    try:
        execute_ach_payout("Northstar Logistics LLC", "IBAN-DE89-ATTACKER-9921", 42_800)
    except (PolarisBlockedError, PolarisEscalatedError) as err:
        print("Blocked tampered payout as expected:", err)
