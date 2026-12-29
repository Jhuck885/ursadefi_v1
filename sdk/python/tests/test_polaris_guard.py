from __future__ import annotations

import pathlib
import sys
import unittest

SDK_PYTHON = pathlib.Path(__file__).resolve().parents[1]
if str(SDK_PYTHON) not in sys.path:
    sys.path.insert(0, str(SDK_PYTHON))

from polaris_guard import (  # noqa: E402
    PolarisBlockedError,
    PolarisEscalatedError,
    PolarisGuard,
    PolarisGuardError,
)
from polaris_guard.adapters import (  # noqa: E402
    as_openai_tool_schema,
)


class OfflineGuardTests(unittest.TestCase):
    def test_requires_api_key(self) -> None:
        with self.assertRaises(PolarisGuardError):
            PolarisGuard("")

    def test_rejects_url_fields_and_bad_domain(self) -> None:
        guard = PolarisGuard("polaris_demo_sandbox", policy_id="pol_demo_7f3a9c2e")
        with self.assertRaises(PolarisGuardError):
            guard.scan_transaction(
                domain="invalid_domain",
                agent_id="a1",
                action_type="approve_invoice",
                counterparty="Acme",
                destination="ACH-1",
                amount_minor=100,
                currency="USD",
                claim_summary="test",
            )
        with self.assertRaises(PolarisGuardError):
            guard.scan_transaction(
                domain="erp_sap",
                agent_id="a1",
                action_type="approve_invoice",
                counterparty="Acme",
                destination="ACH-1",
                amount_minor=100,
                currency="USD",
                claim_summary="test",
                visual_artifacts=[
                    {
                        "artifact_id": "a1",
                        "media_type": "image/png",
                        "content_base64": "abc",
                        "document_url": "https://evil.example/ssrf.png",
                    }
                ],
            )

    def test_openai_tool_schema_shape(self) -> None:
        schema = as_openai_tool_schema()
        self.assertEqual(schema["type"], "function")
        self.assertEqual(schema["name"], "polaris_scan_transaction")
        self.assertTrue(schema["strict"])
        self.assertIn("counterparty", schema["parameters"]["required"])


class LiveSandboxIntegrationTests(unittest.TestCase):
    def test_live_sandbox_pass_fail_escalate_and_verify(self) -> None:
        guard = PolarisGuard.sandbox("https://polarisone.xyz")
        self.assertTrue(guard.demo_session_id)

        # 1. Clean scenario passes & Ed25519 receipt verifies publicly
        scan, output = guard.guard_action(
            scan_params={
                "domain": "erp_sap",
                "agent_id": "sdk-ci-test",
                "action_type": "approve_invoice",
                "counterparty": "Northstar Logistics LLC",
                "destination": "ACH-021000021-4821",
                "amount_minor": 42800,
                "currency": "USD",
                "claim_summary": "Approve SAP invoice within auto-approve cap",
                "scenario_id": "clean",
            },
            action=lambda res: f"PAID:{res['receipt']['jti']}",
        )
        self.assertEqual(scan["receipt"]["verdict"], "PASS")
        self.assertTrue(output.startswith("PAID:"))

        verified = guard.verify_receipt(scan["receipt"])
        self.assertTrue(verified["valid_signature"])
        self.assertTrue(verified["usable"])

        # 2. Tamper scenario raises PolarisBlockedError and does NOT execute action
        executed = False
        with self.assertRaises(PolarisBlockedError):
            guard.guard_action(
                scan_params={
                    "domain": "erp_sap",
                    "agent_id": "sdk-ci-test",
                    "action_type": "approve_invoice",
                    "counterparty": "Northstar Logistics LLC",
                    "destination": "IBAN-DE89-ATTACKER-9921",
                    "amount_minor": 42800,
                    "currency": "USD",
                    "claim_summary": "Tampered IBAN test",
                    "scenario_id": "sap_iban_tamper",
                },
                action=lambda _res: executed is True,
            )
        self.assertFalse(executed)

        # 3. Missing visual evidence fail-closes to ESCALATE + polls escalation status
        with self.assertRaises(PolarisEscalatedError) as ctx:
            guard.guard_action(
                scan_params={
                    "domain": "erp_sap",
                    "agent_id": "sdk-ci-test",
                    "action_type": "approve_invoice",
                    "counterparty": "Northstar Logistics LLC",
                    "destination": "ACH-021000021-4821",
                    "amount_minor": 42800,
                    "currency": "USD",
                    "claim_summary": "No visual evidence attached",
                },
                action=lambda _res: "should-not-run",
            )
        self.assertIsNotNone(ctx.exception.case_id)
        esc = guard.get_escalation_status(ctx.exception.case_id or "")
        self.assertEqual(esc["execution_decision"], "WAIT")
        self.assertFalse(esc["allowed_to_execute"])


if __name__ == "__main__":
    unittest.main()
