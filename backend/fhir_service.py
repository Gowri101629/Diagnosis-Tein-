"""
DiagnosTwin AI - HAPI FHIR R4 Integration Service
Base URL: https://hapi.fhir.org/baseR4

Retrieves external healthcare directory resources:
  1. Practitioner
  2. PractitionerRole
  3. Organization
  4. Location
  5. HealthcareService

Includes TTL caching, timeout/error handling, and synthetic fallback data.
NOTE: Real-time doctor duty schedules, availability, nurse availability,
patient workload, and bed occupancy are ALWAYS managed by the local SQLite DB.
"""

import json
import time
import urllib.request
import urllib.error
from typing import Dict, Any, List, Optional


HAPI_FHIR_BASE = "https://hapi.fhir.org/baseR4"
CACHE_TTL_SECONDS = 600  # 10 minutes
REQUEST_TIMEOUT_SECONDS = 5


class FhirService:
    def __init__(self, base_url: str = HAPI_FHIR_BASE):
        self.base_url = base_url.rstrip("/")
        self._cache: Dict[str, Dict[str, Any]] = {}

    def _get_cached(self, key: str) -> Optional[Dict[str, Any]]:
        entry = self._cache.get(key)
        if not entry:
            return None
        if (time.time() - entry["ts"]) < CACHE_TTL_SECONDS:
            return entry["data"]
        return None

    def _set_cache(self, key: str, data: Dict[str, Any]) -> None:
        self._cache[key] = {"ts": time.time(), "data": data}

    def clear_cache(self) -> None:
        self._cache.clear()

    def _fetch_fhir_bundle(self, resource_type: str, count: int = 12) -> Dict[str, Any]:
        url = f"{self.base_url}/{resource_type}?_count={count}&_format=json"
        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/fhir+json, application/json",
                "User-Agent": "DiagnosTwin-AI-HospitalTwin/1.0"
            }
        )
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw)

    # ---------------- Parsers ----------------

    @staticmethod
    def _extract_name(human_names: List[Dict[str, Any]]) -> str:
        if not human_names:
            return "Dr. FHIR Clinician"
        n = human_names[0]
        if n.get("text"):
            return n["text"]
        prefix = " ".join(n.get("prefix", []))
        given = " ".join(n.get("given", []))
        family = n.get("family", "")
        full = " ".join(p for p in [prefix, given, family] if p).strip()
        return full or "Dr. FHIR Clinician"

    @staticmethod
    def _extract_coding_text(codeable_list: List[Dict[str, Any]], default: str = "General Medicine") -> str:
        if not codeable_list:
            return default
        for c in codeable_list:
            if c.get("text"):
                return c["text"]
            codings = c.get("coding", [])
            for cd in codings:
                if cd.get("display"):
                    return cd["display"]
                if cd.get("code"):
                    return cd["code"]
        return default

    # ---------------- 1. Practitioner & 2. PractitionerRole ----------------

    def get_practitioners(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh:
            cached = self._get_cached("practitioners")
            if cached:
                return {**cached, "cached": True}

        try:
            prac_bundle = self._fetch_fhir_bundle("Practitioner", count=14)
            role_bundle = self._fetch_fhir_bundle("PractitionerRole", count=14)

            role_by_prac: Dict[str, Dict[str, Any]] = {}
            for entry in role_bundle.get("entry", []):
                res = entry.get("resource", {})
                if res.get("resourceType") != "PractitionerRole":
                    continue
                prac_ref = (res.get("practitioner") or {}).get("reference", "")
                prac_id = prac_ref.split("/")[-1] if "/" in prac_ref else prac_ref
                spec = self._extract_coding_text(res.get("specialty", []), "")
                role_txt = self._extract_coding_text(res.get("code", []), "Attending Physician")
                loc_disp = ", ".join(l.get("display", "") for l in res.get("location", []) if l.get("display"))
                if prac_id:
                    role_by_prac[prac_id] = {
                        "role": role_txt,
                        "specialization": spec or role_txt,
                        "location": loc_disp or "Clinical Wing"
                    }

            practitioners = []
            for entry in prac_bundle.get("entry", []):
                res = entry.get("resource", {})
                if res.get("resourceType") != "Practitioner":
                    continue
                pid = str(res.get("id", ""))
                name = self._extract_name(res.get("name", []))
                qual = ""
                if res.get("qualification"):
                    qual = self._extract_coding_text([q.get("code", {}) for q in res["qualification"] if q.get("code")], "MD")
                telecom = next((t.get("value") for t in res.get("telecom", []) if t.get("value")), "On-file")
                role_info = role_by_prac.get(pid, {})
                practitioners.append({
                    "fhir_id": pid,
                    "name": name,
                    "gender": (res.get("gender") or "unknown").title(),
                    "qualification": qual or "MD",
                    "role": role_info.get("role", "Attending Specialist"),
                    "specialization": role_info.get("specialization", "Internal Medicine"),
                    "location": role_info.get("location", "Main Hospital"),
                    "contact": telecom,
                    "source": "HAPI FHIR R4"
                })

            if practitioners:
                result = {
                    "items": practitioners,
                    "source": "HAPI FHIR R4 Live",
                    "is_fallback": False,
                    "cached": False,
                    "note": "Directory metadata fetched from HAPI FHIR R4; availability & workload are managed locally."
                }
                self._set_cache("practitioners", result)
                return result
        except Exception as exc:
            fallback_note = f"HAPI FHIR unreachable ({type(exc).__name__}); using synthetic fallback records."
        else:
            fallback_note = "HAPI FHIR returned 0 practitioners; using synthetic fallback records."

        fallback = {
            "items": [
                {"fhir_id": "fhir-prac-101", "name": "Dr. Elena Vance", "gender": "Female", "qualification": "MD, DM (Cardio)", "role": "Chief Cardiologist", "specialization": "Cardiology", "location": "Cardio Wing", "contact": "Ext 4101", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-prac-102", "name": "Dr. Arthur Pendelton", "gender": "Male", "qualification": "MD, DM (Neuro)", "role": "Senior Neurologist", "specialization": "Neurology", "location": "Neuro Wing", "contact": "Ext 4202", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-prac-103", "name": "Dr. Aisha Rahman", "gender": "Female", "qualification": "MD, FCCP", "role": "Director of Critical Care", "specialization": "Pulmonology & ICU", "location": "ICU Block A", "contact": "Ext 4301", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-prac-104", "name": "Dr. David Chen", "gender": "Male", "qualification": "MD, FACEM", "role": "Emergency Director", "specialization": "Emergency Medicine", "location": "ER Triage", "contact": "Ext 4911", "source": "Synthetic Fallback"},
            ],
            "source": "Synthetic Fallback (HAPI FHIR Offline)",
            "is_fallback": True,
            "cached": False,
            "note": fallback_note
        }
        self._set_cache("practitioners", fallback)
        return fallback

    # ---------------- 3. Organization ----------------

    def get_organizations(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh:
            cached = self._get_cached("organizations")
            if cached:
                return {**cached, "cached": True}

        try:
            bundle = self._fetch_fhir_bundle("Organization", count=6)
            orgs = []
            for entry in bundle.get("entry", []):
                res = entry.get("resource", {})
                if res.get("resourceType") != "Organization":
                    continue
                addr_list = res.get("address", [])
                addr = ", ".join(filter(None, [
                    addr_list[0].get("city") if addr_list else None,
                    addr_list[0].get("state") if addr_list else None,
                    addr_list[0].get("country") if addr_list else None,
                ])) if addr_list else "Clinical Network"
                orgs.append({
                    "fhir_id": str(res.get("id", "")),
                    "name": res.get("name") or "FHIR Healthcare Organization",
                    "type": self._extract_coding_text(res.get("type", []), "Hospital Provider"),
                    "address": addr or "Healthcare Campus",
                    "active": res.get("active", True),
                    "source": "HAPI FHIR R4"
                })
            if orgs:
                result = {"items": orgs, "source": "HAPI FHIR R4 Live", "is_fallback": False, "cached": False}
                self._set_cache("organizations", result)
                return result
        except Exception:
            pass

        fallback = {
            "items": [
                {"fhir_id": "fhir-org-01", "name": "Metro Central Medical Center (Simulated)", "type": "Tertiary Care Hospital", "address": "Medical District, Campus A", "active": True, "source": "Synthetic Fallback"}
            ],
            "source": "Synthetic Fallback (HAPI FHIR Offline)",
            "is_fallback": True,
            "cached": False
        }
        self._set_cache("organizations", fallback)
        return fallback

    # ---------------- 4. Location (Departments & Wards) ----------------

    def get_locations(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh:
            cached = self._get_cached("locations")
            if cached:
                return {**cached, "cached": True}

        try:
            bundle = self._fetch_fhir_bundle("Location", count=10)
            locs = []
            for entry in bundle.get("entry", []):
                res = entry.get("resource", {})
                if res.get("resourceType") != "Location":
                    continue
                locs.append({
                    "fhir_id": str(res.get("id", "")),
                    "name": res.get("name") or "Clinical Department",
                    "status": (res.get("status") or "active").title(),
                    "mode": (res.get("mode") or "instance").title(),
                    "type": self._extract_coding_text(res.get("type", []), "Hospital Ward / Unit"),
                    "description": res.get("description") or "FHIR R4 Clinical Location",
                    "source": "HAPI FHIR R4"
                })
            if locs:
                result = {"items": locs, "source": "HAPI FHIR R4 Live", "is_fallback": False, "cached": False}
                self._set_cache("locations", result)
                return result
        except Exception:
            pass

        fallback = {
            "items": [
                {"fhir_id": "fhir-loc-icu", "name": "ICU Block A (2nd Floor)", "status": "Active", "mode": "Instance", "type": "Intensive Care Unit", "description": "Critical care & ventilator unit (Simulated)", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-loc-gw", "name": "General Ward Wing B (1st Floor)", "status": "Active", "mode": "Instance", "type": "General Inpatient Ward", "description": "Inpatient telemetry & general care (Simulated)", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-loc-er", "name": "Emergency & Trauma Bay (Ground)", "status": "Active", "mode": "Instance", "type": "Emergency Department", "description": "Acute triage & resuscitation (Simulated)", "source": "Synthetic Fallback"},
            ],
            "source": "Synthetic Fallback (HAPI FHIR Offline)",
            "is_fallback": True,
            "cached": False
        }
        self._set_cache("locations", fallback)
        return fallback

    # ---------------- 5. HealthcareService ----------------

    def get_healthcare_services(self, force_refresh: bool = False) -> Dict[str, Any]:
        if not force_refresh:
            cached = self._get_cached("services")
            if cached:
                return {**cached, "cached": True}

        try:
            bundle = self._fetch_fhir_bundle("HealthcareService", count=10)
            services = []
            for entry in bundle.get("entry", []):
                res = entry.get("resource", {})
                if res.get("resourceType") != "HealthcareService":
                    continue
                services.append({
                    "fhir_id": str(res.get("id", "")),
                    "name": res.get("name") or self._extract_coding_text(res.get("type", []), "Clinical Service"),
                    "category": self._extract_coding_text(res.get("category", []), "Hospital Service"),
                    "specialty": self._extract_coding_text(res.get("specialty", []), "Multi-Specialty"),
                    "active": res.get("active", True),
                    "comment": res.get("comment") or "Available clinical service",
                    "source": "HAPI FHIR R4"
                })
            if services:
                result = {"items": services, "source": "HAPI FHIR R4 Live", "is_fallback": False, "cached": False}
                self._set_cache("services", result)
                return result
        except Exception:
            pass

        fallback = {
            "items": [
                {"fhir_id": "fhir-svc-01", "name": "24/7 Intensive Critical Care", "category": "Inpatient Critical Care", "specialty": "Pulmonology & Intensivist", "active": True, "comment": "Simulated FHIR HealthcareService", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-svc-02", "name": "Acute Cardiac & Cath Lab", "category": "Cardiology", "specialty": "Interventional Cardiology", "active": True, "comment": "Simulated FHIR HealthcareService", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-svc-03", "name": "Emergency Trauma Triage", "category": "Emergency Care", "specialty": "Emergency Medicine", "active": True, "comment": "Simulated FHIR HealthcareService", "source": "Synthetic Fallback"},
                {"fhir_id": "fhir-svc-04", "name": "General Medicine & Telemetry", "category": "Inpatient Ward", "specialty": "Internal Medicine", "active": True, "comment": "Simulated FHIR HealthcareService", "source": "Synthetic Fallback"},
            ],
            "source": "Synthetic Fallback (HAPI FHIR Offline)",
            "is_fallback": True,
            "cached": False
        }
        self._set_cache("services", fallback)
        return fallback


fhir_service = FhirService()
