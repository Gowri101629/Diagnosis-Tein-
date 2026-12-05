"""
DiagnosTwin AI - ABDM Sandbox Integration Service
Developer Portal: https://sandbox.abdm.gov.in/

Provides structured integration for:
  - Healthcare Professionals Registry (HPR)
  - Health Facility Registry (HFR)
  - Consent & FHIR-based Interoperability Metadata

Uses official ABDM Gateway auth structure when ABDM_CLIENT_ID / ABDM_CLIENT_SECRET
are configured, with TTL caching and clearly labeled synthetic demonstration fallback.
"""

import os
import json
import time
import urllib.request
from typing import Dict, Any, Optional


ABDM_GATEWAY_URL = "https://dev.abdm.gov.in/gateway/v0.5/sessions"
CACHE_TTL_SECONDS = 600


class AbdmService:
    def __init__(self):
        self.portal_url = "https://sandbox.abdm.gov.in/"
        self._cache: Optional[Dict[str, Any]] = None
        self._cache_ts: float = 0.0

    def get_directory(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh and self._cache and (time.time() - self._cache_ts) < CACHE_TTL_SECONDS:
            return {**self._cache, "cached": True}

        client_id = os.environ.get("ABDM_CLIENT_ID")
        client_secret = os.environ.get("ABDM_CLIENT_SECRET")
        auth_mode = "Configured ABDM Sandbox Credentials" if (client_id and client_secret) else "Synthetic Sandbox Demo (No ABDM_CLIENT_ID set)"

        # Attempt live ABDM gateway session check only if credentials exist
        live_session_ok = False
        if client_id and client_secret:
            try:
                body = json.dumps({"clientId": client_id, "clientSecret": client_secret}).encode("utf-8")
                req = urllib.request.Request(
                    ABDM_GATEWAY_URL,
                    data=body,
                    headers={"Content-Type": "application/json", "Accept": "application/json"},
                    method="POST"
                )
                with urllib.request.urlopen(req, timeout=5) as resp:
                    if resp.status == 200:
                        live_session_ok = True
            except Exception:
                live_session_ok = False

        data = {
            "portal_url": self.portal_url,
            "auth_mode": auth_mode,
            "live_gateway_connected": live_session_ok,
            "consent_framework": "ABDM Consent Artefact & HIU/HIP FHIR Bundle Standard",
            "hfr_facilities": [
                {
                    "hfr_id": "IN2910000482",
                    "name": "Metro Central Medical Center (DiagnosTwin Hub)",
                    "type": "Multi-Specialty Tertiary Hospital",
                    "system_of_medicine": "Modern Medicine (Allopathy)",
                    "verified": True,
                    "source": "ABDM HFR (Simulated Demonstration)"
                },
                {
                    "hfr_id": "IN2910000519",
                    "name": "DiagnosTwin Critical Care & Telemetry Annex",
                    "type": "ICU & Emergency Trauma Center",
                    "system_of_medicine": "Critical Care",
                    "verified": True,
                    "source": "ABDM HFR (Simulated Demonstration)"
                }
            ],
            "hpr_professionals": [
                {"hpr_id": "HPR-4410-8821", "name": "Dr. Elena Vance", "specialty": "Cardiology", "registry_status": "Verified (Demo)"},
                {"hpr_id": "HPR-4410-8845", "name": "Dr. Aisha Rahman", "specialty": "Pulmonology & Critical Care", "registry_status": "Verified (Demo)"},
                {"hpr_id": "HPR-4410-8872", "name": "Dr. Arthur Pendelton", "specialty": "Neurology", "registry_status": "Verified (Demo)"},
                {"hpr_id": "HPR-4410-8904", "name": "Dr. Robert Miller", "specialty": "General Medicine", "registry_status": "Verified (Demo)"},
            ],
            "note": "ABDM Sandbox provides HPR/HFR identity & consent interoperability; live bed occupancy and doctor duty rosters are managed locally in SQLite."
        }
        self._cache = data
        self._cache_ts = time.time()
        return {**data, "cached": False}


abdm_service = AbdmService()
