"""OpenAI Agents SDK example: attach Polaris One verification to an SAP payment agent."""

import asyncio
from polaris_guard import PolarisGuard
from polaris_guard.adapters import as_openai_agent_tool, as_openai_tool_schema

guard = PolarisGuard.sandbox("https://polarisone.xyz")


def main() -> None:
    print("OpenAI Responses / Chat Completions tool schema:")
    print(as_openai_tool_schema())

    try:
        from agents import Agent, Runner

        polaris_tool = as_openai_agent_tool(guard)
        agent = Agent(
            name="SAP Finance Guard Agent",
            instructions=(
                "Always call polaris_scan_transaction before approving any invoice or transfer. "
                "Stop immediately if verdict is FAIL or ESCALATE."
            ),
            tools=[polaris_tool],
        )
        print("Configured OpenAI Agents SDK agent:", agent.name, "with tool:", polaris_tool.name)
        _ = Runner
    except ImportError:
        print("Install optional dependency `pip install 'polaris-guard[openai-agents]'` to run with OpenAI Agents SDK.")


if __name__ == "__main__":
    asyncio.run(asyncio.to_thread(main))
