from __future__ import annotations

import base64
import functools
import json
import mimetypes
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Callable, TypeVar

DEFAULT_BASE_URL = "https://polarisone.xyz"
VALID_DOMAINS = frozenset(
    {"erp_sap", "crm_salesforce", "ap_invoice", "payment_rail", "browser_agent", "custom"}
)
_FORBIDDEN_URL_FIELD_RE = re.compile(r"(^|_)(url|uri|href|link)$", re.IGNORECASE)

T = TypeVar("T")


class PolarisGuardError(Exception):
    """Base error raised by the Polaris One Python SDK."""


class PolarisApiError(PolarisGuardError):
    """Raised when Polaris One returns a non-2xx HTTP error."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


class PolarisBlockedError(PolarisGuardError):
    """Raised when Polaris One returns FAIL (or human escalation REJECTED)."""

    def __init__(self, result: dict[str, Any]) -> None:
        receipt = result.get("receipt") or {}
        reasons = receipt.get("reasons") or []
        reason = reasons[0] if reasons else "Transaction blocked by Polaris One policy or VLM check."
        super().__init__(f"Polaris One FAIL ({receipt.get('jti', 'unknown')}): {reason}")
        self.result = result


class PolarisEscalatedError(PolarisGuardError):
    """Raised when Polaris One returns ESCALATE and wait_for_human is disabled."""

    def __init__(self, result: dict[str, Any]) -> None:
        receipt = result.get("receipt") or {}
        esc = result.get("escalation_case") or {}
        self.case_id: str | None = esc.get("case_id")
        reasons = receipt.get("reasons") or []
        reason = reasons[0] if reasons else "Human approval required before execution."
        tag = f" [{self.case_id}]" if self.case_id else ""
        super().__init__(f"Polaris One ESCALATE{tag}: {reason}")
        self.result = result


def _assert_no_url_fields(payload: Any) -> None:
    if not isinstance(payload, dict):
        return
    for key in payload:
        if _FORBIDDEN_URL_FIELD_RE.search(key) or key in {"document_url", "pdf_url"}:
            raise PolarisGuardError(
                f"Field '{key}' is not accepted by Polaris One. Supply base64 document/screenshot bytes instead."
            )
    artifacts = payload.get("visual_artifacts")
    if isinstance(artifacts, list):
        for item in artifacts:
            _assert_no_url_fields(item)


def encode_file_base64(path: str | pathlib.Path, *, media_type: str | None = None) -> dict[str, str]:
    """Read a local PNG/JPEG/WEBP/PDF file into an inline base64 artifact dict."""
    file_path = pathlib.Path(path)
    raw = file_path.read_bytes()
    guessed = media_type or mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
    return {
        "filename": file_path.name,
        "media_type": guessed,
        "content_base64": base64.b64encode(raw).decode("ascii"),
    }


class PolarisGuard:
    """Zero-dependency Python client for Polaris One verification, receipts, and escalations."""

    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        policy_id: str | None = None,
        demo_session_id: str | None = None,
        timeout_seconds: float = 60.0,
    ) -> None:
        if not api_key or not api_key.strip():
            raise PolarisGuardError(
                "api_key is required (use PolarisGuard.sandbox() for zero-signup testing)."
            )
        self.api_key = api_key.strip()
        self.base_url = base_url.rstrip("/")
        self.policy_id = policy_id
        self.demo_session_id = demo_session_id
        self.timeout_seconds = timeout_seconds

    @classmethod
    def sandbox(cls, base_url: str = DEFAULT_BASE_URL, *, timeout_seconds: float = 30.0) -> "PolarisGuard":
        """Provision an isolated public sandbox session on polarisone.xyz without signup."""
        origin = base_url.rstrip("/")
        req = urllib.request.Request(
            f"{origin}/api/v1/polaris/sandbox",
            data=b"{}",
            headers={"Content-Type": "application/json", "User-Agent": "polaris-guard-python/1.1.0"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="ignore")
            raise PolarisApiError(exc.code, "sandbox_error", f"Failed to start sandbox ({exc.code}): {body}") from exc
        return cls(
            api_key=data["bearer_token"],
            base_url=origin,
            policy_id=data.get("policy_id"),
            demo_session_id=data.get("session_id"),
            timeout_seconds=timeout_seconds,
        )

    def _headers(self, *, auth: bool = True) -> dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "polaris-guard-python/1.1.0",
        }
        if auth:
            headers["Authorization"] = f"Bearer {self.api_key}"
            if self.demo_session_id:
                headers["X-Polaris-Demo-Session"] = self.demo_session_id
        return headers

    def _request(
        self,
        path: str,
        *,
        method: str = "GET",
        body: dict[str, Any] | None = None,
        auth: bool = True,
    ) -> dict[str, Any]:
        raw = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=raw,
            headers=self._headers(auth=auth),
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                text = resp.read().decode("utf-8")
                return json.loads(text) if text else {}
        except urllib.error.HTTPError as exc:
            err_text = exc.read().decode("utf-8", errors="ignore")
            try:
                err_json = json.loads(err_text) if err_text else {}
            except ValueError:
                err_json = {}
            raise PolarisApiError(
                exc.code,
                str(err_json.get("error") or f"http_{exc.code}"),
                str(err_json.get("message") or err_text or f"Polaris One request failed ({exc.code})."),
            ) from exc

    def scan_transaction(
        self,
        *,
        domain: str,
        agent_id: str,
        action_type: str,
        counterparty: str,
        destination: str,
        amount_minor: int,
        currency: str,
        claim_summary: str,
        policy_id: str | None = None,
        idempotency_key: str | None = None,
        source_system: str | None = None,
        mode: str = "enforce",
        tool_payload: dict[str, Any] | None = None,
        visual_artifacts: list[dict[str, Any]] | None = None,
        scenario_id: str | None = None,
    ) -> dict[str, Any]:
        """Verify an AI agent transaction before payout or ERP mutation."""
        if domain not in VALID_DOMAINS:
            raise PolarisGuardError(f"Unsupported domain '{domain}'. Expected one of {sorted(VALID_DOMAINS)}.")
        resolved_policy = policy_id or self.policy_id
        if not resolved_policy:
            raise PolarisGuardError("policy_id is required on scan_transaction() or PolarisGuard().")

        payload: dict[str, Any] = {
            "policy_id": resolved_policy,
            "idempotency_key": idempotency_key or f"pol_{uuid.uuid4()}",
            "domain": domain,
            "agent_id": agent_id,
            "action_type": action_type,
            "counterparty": counterparty,
            "destination": destination,
            "amount_minor": int(amount_minor),
            "currency": currency,
            "claim_summary": claim_summary,
            "mode": mode,
        }
        if source_system is not None:
            payload["source_system"] = source_system
        if tool_payload is not None:
            payload["tool_payload"] = tool_payload
        if visual_artifacts is not None:
            payload["visual_artifacts"] = visual_artifacts
        if scenario_id is not None:
            payload["scenario_id"] = scenario_id

        _assert_no_url_fields(payload)
        return self._request("/api/v1/polaris/scan", method="POST", body=payload)

    def verify_invoice(
        self,
        *,
        document: dict[str, Any],
        policy_id: str | None = None,
        claim: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Run Polaris One's 3-of-3 document consensus verification on an invoice."""
        resolved_policy = policy_id or self.policy_id
        if not resolved_policy:
            raise PolarisGuardError("policy_id is required on verify_invoice() or PolarisGuard().")
        _assert_no_url_fields(document)
        body: dict[str, Any] = {"policy_id": resolved_policy, "document": document}
        if claim is not None:
            body["claim"] = claim
        return self._request("/api/v1/polaris/verify", method="POST", body=body)

    def verify_receipt(self, receipt: dict[str, Any]) -> dict[str, Any]:
        """Public, zero-auth cryptographic verification of an Ed25519 receipt."""
        return self._request("/api/v1/polaris/receipts/verify", method="POST", body={"receipt": receipt}, auth=False)

    def consume_receipt(self, jti: str) -> dict[str, Any]:
        """Consume a single-use PASS receipt jti immediately before executing settlement."""
        return self._request("/api/v1/polaris/receipts/consume", method="POST", body={"jti": jti})

    def get_escalation_status(self, case_id: str) -> dict[str, Any]:
        """Fetch current status of a human escalation case."""
        quoted = urllib.parse.quote(case_id, safe="")
        return self._request(f"/api/v1/polaris/escalations/{quoted}", method="GET")

    def wait_for_escalation(
        self,
        case_id: str,
        *,
        poll_interval_seconds: float = 2.0,
        timeout_seconds: float = 300.0,
    ) -> dict[str, Any]:
        """Poll a human escalation case until APPROVED or REJECTED."""
        deadline = time.monotonic() + timeout_seconds
        while True:
            status = self.get_escalation_status(case_id)
            if status.get("execution_decision") != "WAIT":
                return status
            if time.monotonic() >= deadline:
                raise PolarisGuardError(f"Timed out waiting for human decision on escalation case {case_id}.")
            time.sleep(poll_interval_seconds)

    def guard_action(
        self,
        *,
        scan_params: dict[str, Any],
        action: Callable[[dict[str, Any]], T],
        wait_for_human: bool = False,
        human_timeout_seconds: float = 300.0,
    ) -> tuple[dict[str, Any], T]:
        """Fail-closed execution gate around any side-effecting function."""
        scan = self.scan_transaction(**scan_params)
        if scan.get("allowed_to_execute"):
            return scan, action(scan)

        verdict = (scan.get("receipt") or {}).get("verdict")
        case_id = (scan.get("escalation_case") or {}).get("case_id")
        if verdict == "ESCALATE" and wait_for_human and case_id:
            resolved = self.wait_for_escalation(case_id, timeout_seconds=human_timeout_seconds)
            if resolved.get("allowed_to_execute"):
                return scan, action(scan)
            raise PolarisBlockedError(scan)

        if verdict == "ESCALATE":
            raise PolarisEscalatedError(scan)
        raise PolarisBlockedError(scan)

    def guard_tool(
        self,
        build_scan_params: Callable[..., dict[str, Any]],
        *,
        wait_for_human: bool = False,
        human_timeout_seconds: float = 300.0,
    ) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        """Decorator that verifies every invocation with Polaris One before calling the wrapped function."""

        def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
            @functools.wraps(fn)
            def wrapper(*args: Any, **kwargs: Any) -> Any:
                params = build_scan_params(*args, **kwargs)
                _, output = self.guard_action(
                    scan_params=params,
                    action=lambda _scan: fn(*args, **kwargs),
                    wait_for_human=wait_for_human,
                    human_timeout_seconds=human_timeout_seconds,
                )
                return output

            return wrapper

        return decorator
