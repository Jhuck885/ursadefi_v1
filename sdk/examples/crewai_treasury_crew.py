"""CrewAI example: equip a Treasury Reviewer agent with Polaris One transaction verification."""

from polaris_guard import PolarisGuard
from polaris_guard.adapters import as_crewai_tool

guard = PolarisGuard.sandbox("https://polarisone.xyz")

try:
    from crewai import Agent

    polaris_tool = as_crewai_tool(guard)
    reviewer = Agent(
        role="Enterprise Payment Guardrail Officer",
        goal="Verify every outbound ERP, CRM, and AP payout via Polaris One before execution.",
        backstory="Deterministic L1 policy + Gemma 4 VLM verifier emitting Ed25519 audit receipts.",
        tools=[polaris_tool],
    )
    print("CrewAI agent configured:", reviewer.role)
except ImportError:
    print("Install optional dependency `pip install 'polaris-guard[crewai]'` to run with CrewAI.")
