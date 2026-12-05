import hashlib
import json
from datetime import datetime
from typing import Dict, Any, List, Optional
from database import db

# Salt for password hashing
SECRET_SALT = "diagnostwin-med-twin-salt-2026"

class SecurityRBACModule:
    """
    Healthcare Data Security & Role-Based Access Control (RBAC).
    Handles password hashing, role permissions, and immutable security audit logs.
    """
    def __init__(self):
        self._init_security_tables()

    def _init_security_tables(self):
        conn = db._get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                user_role TEXT NOT NULL,
                username TEXT NOT NULL,
                action TEXT NOT NULL,
                resource_accessed TEXT,
                ip_address TEXT DEFAULT '127.0.0.1',
                status TEXT DEFAULT 'SUCCESS'
            )
        """)
        conn.commit()
        conn.close()

    def hash_password(self, password: str) -> str:
        salted = f"{SECRET_SALT}:{password}:{SECRET_SALT}"
        return hashlib.sha256(salted.encode('utf-8')).hexdigest()

    def verify_password(self, password: str, hashed: str) -> bool:
        return self.hash_password(password) == hashed

    def log_audit_event(self, role: str, username: str, action: str, resource: str, status: str = "SUCCESS"):
        db.execute_non_query("""
            INSERT INTO audit_logs (user_role, username, action, resource_accessed, status)
            VALUES (?, ?, ?, ?, ?)
        """, (role, username, action, resource, status))

    def get_audit_logs(self, limit: int = 20) -> List[Dict[str, Any]]:
        return db.execute_query("""
            SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?
        """, (limit,))

    def get_role_permissions(self, role: str) -> Dict[str, Any]:
        permissions = {
            "Administrator": {
                "can_view_all_patients": True,
                "can_edit_hospital_resources": True,
                "can_run_simulations": True,
                "can_view_audit_logs": True,
                "description": "Full administrative control of hospital twin and decision-support engines."
            },
            "Doctor": {
                "can_view_all_patients": True,
                "can_edit_hospital_resources": False,
                "can_run_simulations": True,
                "can_view_audit_logs": False,
                "description": "Clinical access to patient physiological twins, anomaly alerts, and care routing."
            },
            "Nurse": {
                "can_view_all_patients": True,
                "can_edit_hospital_resources": False,
                "can_run_simulations": False,
                "can_view_audit_logs": False,
                "description": "Inpatient bedside monitoring, voice symptom intake, and vitals updates."
            },
            "Researcher": {
                "can_view_all_patients": False,
                "can_edit_hospital_resources": False,
                "can_run_simulations": True,
                "can_view_audit_logs": False,
                "description": "Access restricted strictly to approved anonymized telemetry and ML metrics."
            }
        }
        return permissions.get(role, permissions["Nurse"])

security_module = SecurityRBACModule()
