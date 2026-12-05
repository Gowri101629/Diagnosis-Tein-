import os
import shutil
import sqlite3
import json
from datetime import datetime
from typing import List, Dict, Any, Optional

_BUNDLED_DB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "diagnostwin.db")
if os.environ.get("VERCEL"):
    DB_FILE = "/tmp/diagnostwin.db"
    if not os.path.exists(DB_FILE) and os.path.exists(_BUNDLED_DB_FILE):
        try:
            shutil.copy2(_BUNDLED_DB_FILE, DB_FILE)
        except OSError:
            pass
else:
    DB_FILE = _BUNDLED_DB_FILE

# Optional PostgreSQL connection string if provided in environment
PG_URL = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")

class Database:
    def __init__(self):
        self.db_type = "sqlite"
        self._init_db()

    def _get_connection(self):
        conn = sqlite3.connect(DB_FILE, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        """Initializes database tables for Patients, Vitals, Doctors, Beds, and Hospital Logs."""
        conn = self._get_connection()
        cursor = conn.cursor()

        # Patients table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS patients (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                age INTEGER,
                gender TEXT,
                blood_group TEXT DEFAULT 'O+',
                medical_history TEXT,
                dob TEXT,
                phone TEXT,
                email TEXT,
                address TEXT,
                emergency_contact TEXT,
                existing_conditions TEXT,
                allergies TEXT,
                baseline_hr REAL DEFAULT 72.0,
                baseline_spo2 REAL DEFAULT 98.0,
                baseline_temp REAL DEFAULT 36.8,
                baseline_bp_sys REAL DEFAULT 120.0,
                baseline_bp_dia REAL DEFAULT 80.0,
                baseline_weight REAL DEFAULT 70.0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Migrate existing patients table if columns are missing
        for col_def in [
            "dob TEXT", "phone TEXT", "email TEXT", "address TEXT",
            "emergency_contact TEXT", "existing_conditions TEXT", "allergies TEXT"
        ]:
            try:
                cursor.execute(f"ALTER TABLE patients ADD COLUMN {col_def}")
            except sqlite3.OperationalError:
                pass

        # Vitals History table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS vitals_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id TEXT,
                heart_rate REAL,
                spo2 REAL,
                temperature REAL,
                bp_systolic REAL,
                bp_diastolic REAL,
                weight REAL,
                symptoms TEXT,
                activity TEXT,
                risk_level TEXT,
                risk_score REAL,
                anomaly_flags TEXT,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(patient_id) REFERENCES patients(id)
            )
        """)

        # Doctors table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS doctors (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                department TEXT NOT NULL,
                designation TEXT,
                specialization TEXT,
                qualification TEXT,
                experience_years INTEGER,
                status TEXT DEFAULT 'On Duty', -- 'On Duty', 'In Surgery', 'On Call', 'Off Duty'
                shift TEXT DEFAULT 'Day Shift',
                room_number TEXT,
                contact_ext TEXT,
                avatar_color TEXT,
                current_patients INTEGER DEFAULT 2
            )
        """)

        # Ensure current_patients column exists on existing DBs
        try:
            cursor.execute("ALTER TABLE doctors ADD COLUMN current_patients INTEGER DEFAULT 2")
        except sqlite3.OperationalError:
            pass

        # Interactive Beds table (ICU & General Ward)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS beds (
                id TEXT PRIMARY KEY,
                ward_type TEXT NOT NULL, -- 'ICU' or 'General Ward'
                floor_location TEXT,
                status TEXT DEFAULT 'Available', -- 'Available', 'Occupied', 'Reserved', 'Maintenance'
                patient_name TEXT,
                patient_age INTEGER,
                patient_gender TEXT,
                patient_condition TEXT,
                severity_level TEXT,
                assigned_doctor_id TEXT,
                assigned_doctor_name TEXT,
                assigned_nurse TEXT,
                admitted_at TEXT,
                est_discharge TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Nurses table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS nurses (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                ward TEXT NOT NULL,
                shift TEXT DEFAULT 'Day Shift',
                status TEXT DEFAULT 'Available'
            )
        """)

        # Patient Admissions & Transfer History table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS admissions_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_name TEXT NOT NULL,
                age INTEGER,
                gender TEXT,
                symptoms TEXT,
                heart_rate REAL,
                spo2 REAL,
                bp_systolic REAL,
                bp_diastolic REAL,
                temperature REAL,
                condition TEXT,
                severity_level TEXT,
                recommended_ward TEXT,
                bed_id TEXT,
                doctor_id TEXT,
                doctor_name TEXT,
                nurse_name TEXT,
                status TEXT DEFAULT 'Admitted', -- 'Admitted', 'Transferred', 'Discharged'
                notes TEXT,
                admitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                discharged_at TIMESTAMP
            )
        """)

        # Bed Categories table (ICU, General Ward, Private, AC Ward, etc.)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bed_categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                daily_rate REAL DEFAULT 0,
                acuity_level TEXT DEFAULT 'Standard',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Departments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS departments (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                head_doctor TEXT,
                wing TEXT,
                status TEXT DEFAULT 'Operational',
                active_cases INTEGER DEFAULT 0
            )
        """)

        # AI Assessments table (separate from doctor's final clinical review)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS ai_assessments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id TEXT,
                patient_name TEXT NOT NULL,
                age INTEGER,
                gender TEXT,
                medical_history TEXT,
                heart_rate REAL,
                spo2 REAL,
                bp_systolic REAL,
                bp_diastolic REAL,
                temperature REAL,
                symptoms TEXT,
                preliminary_diagnosis TEXT,
                abnormal_parameters TEXT,
                severity_level TEXT,
                emergency_priority TEXT,
                recommended_specialization TEXT,
                recommended_department TEXT,
                recommended_care_pathway TEXT,
                recommended_bed_id TEXT,
                recommended_bed_category TEXT,
                recommended_doctor_id TEXT,
                recommended_doctor_name TEXT,
                status TEXT DEFAULT 'Pending Review',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Doctor Reviews table (Doctor has complete authority over final diagnosis)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS doctor_reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                assessment_id INTEGER NOT NULL,
                patient_name TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                decision TEXT NOT NULL, -- 'Approved', 'Modified', 'Rejected'
                final_diagnosis TEXT,
                doctor_observations TEXT,
                recommended_tests TEXT,
                treatment_plan TEXT,
                medication_prescriptions TEXT,
                follow_up_instructions TEXT,
                reviewed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(assessment_id) REFERENCES ai_assessments(id)
            )
        """)

        # Bed Assignments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS bed_assignments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bed_id TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                ward_type TEXT NOT NULL,
                assigned_by TEXT,
                ai_recommended INTEGER DEFAULT 1,
                status TEXT DEFAULT 'Active',
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                released_at TIMESTAMP
            )
        """)

        # Doctor Assignments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS doctor_assignments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                bed_id TEXT,
                assigned_by TEXT,
                status TEXT DEFAULT 'Active',
                assigned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Discharges table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS discharges (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bed_id TEXT NOT NULL,
                patient_name TEXT NOT NULL,
                ward_type TEXT,
                doctor_name TEXT,
                notes TEXT,
                discharged_by TEXT,
                discharged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Treatment Plans table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS treatment_plans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                assessment_id INTEGER,
                patient_name TEXT NOT NULL,
                doctor_id TEXT,
                doctor_name TEXT,
                diagnosis TEXT,
                plan_details TEXT,
                medications TEXT,
                follow_up TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Notifications table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                type TEXT NOT NULL, -- 'registration', 'assignment', 'emergency', 'review', 'discharge', 'availability'
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                target_role TEXT DEFAULT 'ALL',
                is_read INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Appointments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS appointments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_name TEXT NOT NULL,
                doctor_id TEXT NOT NULL,
                doctor_name TEXT NOT NULL,
                department TEXT,
                scheduled_time TEXT NOT NULL,
                reason TEXT,
                status TEXT DEFAULT 'Scheduled',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Hospital Resource Capacity table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS hospital_resources (
                id TEXT PRIMARY KEY,
                category TEXT NOT NULL, -- 'ICU', 'General Ward', 'Special Suite', 'Emergency'
                total_beds INTEGER NOT NULL,
                occupied_beds INTEGER NOT NULL,
                ventilators_total INTEGER DEFAULT 0,
                ventilators_available INTEGER DEFAULT 0,
                nurses_on_duty INTEGER DEFAULT 0,
                doctors_on_duty INTEGER DEFAULT 0,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Hospital Events & Triage Queue table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS triage_queue (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_name TEXT NOT NULL,
                age INTEGER,
                primary_symptom TEXT,
                triage_category TEXT, -- 'Critical (Red)', 'Urgent (Yellow)', 'Standard (Green)'
                assigned_ward TEXT,
                assigned_bed TEXT,
                status TEXT DEFAULT 'Waiting',
                admitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Chatbot conversation log
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS chat_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                patient_id TEXT,
                sender TEXT,
                message TEXT,
                extracted_data TEXT,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        conn.commit()
        conn.close()

    def execute_query(self, query: str, params: tuple = ()) -> List[Dict[str, Any]]:
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(query, params)
        rows = cursor.fetchall()
        result = [dict(row) for row in rows]
        conn.close()
        return result

    def execute_non_query(self, query: str, params: tuple = ()):
        conn = self._get_connection()
        cursor = conn.cursor()
        cursor.execute(query, params)
        conn.commit()
        last_id = cursor.lastrowid
        conn.close()
        return last_id

db = Database()
