import json
from datetime import datetime, timedelta
from database import db

def seed_database():
    """Seeds initial realistic data if tables are empty."""
    # Fast-exit when the database is already fully seeded
    doctors = db.execute_query("SELECT COUNT(*) as count FROM doctors")
    if doctors and doctors[0]["count"] >= 80:
        beds = db.execute_query("SELECT COUNT(*) as count FROM beds")
        if beds and beds[0]["count"] > 0:
            return
    if doctors and doctors[0]["count"] > 0:
        seed_additional_doctors()
        seed_beds_and_nurses()
        seed_extended_hospital_tables()
        return # already seeded

    print("Seeding DiagnosTwin AI initial database records...")

    # 1. Seed Hospital Resources
    resources = [
        ("res-icu", "ICU", 24, 18, 12, 6, 20, 6),
        ("res-gen", "General Ward", 120, 86, 4, 2, 34, 14),
        ("res-suite", "Special Suite", 20, 11, 2, 2, 8, 4),
        ("res-er", "Emergency", 35, 22, 8, 5, 18, 8),
    ]
    for r in resources:
        db.execute_non_query("""
            INSERT OR REPLACE INTO hospital_resources 
            (id, category, total_beds, occupied_beds, ventilators_total, ventilators_available, nurses_on_duty, doctors_on_duty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, r)

    # 2. Seed Doctors across all departments
    doctor_records = [
        # Cardiology
        ("doc-1", "Dr. Elena Vance", "Cardiology", "Chief Cardiologist & HOD", "Interventional Cardiology & Arrhythmia", "MD, DM (Cardio), FACC", 18, "On Duty", "Morning Shift (08:00 - 16:00)", "Cardio Wing - Rm 302", "Ext 4101", "#6B4A2E"),
        ("doc-2", "Dr. Marcus Thorne", "Cardiology", "Consultant Cardiologist", "Cardiac Electrophysiology & Heart Failure", "MD, DM", 12, "In Surgery", "Morning Shift (07:30 - 15:30)", "OT-4 / Cath Lab", "Ext 4102", "#3A2418"),
        
        # Neurology
        ("doc-3", "Dr. Chloe Bennett", "Neurology", "Lead Neurosurgeon", "Cerebrovascular & Skull Base Surgery", "MS, MCh (Neurosurgery)", 15, "In Surgery", "Emergency Shift", "Neuro OT-2", "Ext 4201", "#4A4A46"),
        ("doc-4", "Dr. Arthur Pendelton", "Neurology", "Senior Neurologist", "Stroke Triage & Epilepsy Management", "MD, DM (Neurology)", 20, "On Duty", "General Day Shift", "Neuro Clinic - Rm 205", "Ext 4202", "#6B4A2E"),
        
        # Pulmonology & Critical Care
        ("doc-5", "Dr. Aisha Rahman", "Pulmonology", "Director of Critical Care & ICU", "Acute Respiratory Distress (ARDS) & Interventional Pulmonology", "MD, FCCP (USA)", 16, "On Duty", "ICU Main Shift", "ICU Central Bay", "Ext 4301", "#A88462"),
        ("doc-6", "Dr. Julian Ross", "Pulmonology", "Critical Care Specialist", "Ventilator Weaning & Sepsis Protocol", "MD, EDIC", 9, "On Call", "Night Readiness", "Step-down Wing Rm 104", "Ext 4302", "#3A2418"),
        
        # Emergency Medicine & Trauma
        ("doc-7", "Dr. David Chen", "Emergency Medicine", "Emergency Department Director", "Trauma Resuscitation & Emergency Critical Care", "MD, FACEM", 14, "On Duty", "Shift Lead (10:00 - 18:00)", "ER Triage Desk 1", "Ext 4911", "#D9534F"),
        ("doc-8", "Dr. Samantha Lee", "Emergency Medicine", "Attending Trauma Physician", "Acute Cardiac Life Support & Disaster Medicine", "MBBS, MD (EM)", 8, "On Duty", "Rapid Response", "Trauma Bay A", "Ext 4912", "#6B4A2E"),
        
        # Orthopedics
        ("doc-9", "Dr. Sarah Jenkins", "Orthopedics", "Senior Orthopedic Surgeon", "Joint Reconstruction & Arthroscopy", "MS (Ortho), FRCS", 17, "On Duty", "Morning Consultation", "Ortho Clinic - Rm 112", "Ext 4401", "#A88462"),
        ("doc-10", "Dr. Victor Alvarez", "Orthopedics", "Spine & Trauma Specialist", "Complex Spinal Deformity & Fracture Repair", "MS (Ortho)", 11, "Off Duty", "Next Shift at 18:00", "Ortho Wing Rm 114", "Ext 4402", "#4A4A46"),
        
        # General Medicine & Internal Medicine
        ("doc-11", "Dr. Robert Miller", "General Medicine", "Head of Internal Medicine", "Multimorbid Chronic Disease & Diagnostics", "MD, FACP", 22, "On Duty", "Day Shift", "OPD Suite 10", "Ext 4501", "#3A2418"),
        ("doc-12", "Dr. Kavita Patel", "General Medicine", "Hospitalist Physician", "Infectious Diseases & Metabolic Health", "MD (Internal Med)", 10, "On Duty", "Inpatient Ward Rounds", "General Ward Wing B", "Ext 4502", "#6B4A2E"),
        
        # Nephrology
        ("doc-13", "Dr. Tariq Al-Mansoor", "Nephrology", "Consultant Nephrologist", "Hemodialysis, Renal Transplantation & AKI", "MD, DM (Nephro)", 13, "On Call", "Dialysis Unit Shift", "Dialysis Center Rm 201", "Ext 4601", "#A88462"),
        
        # Pediatrics
        ("doc-14", "Dr. Maya Lin", "Pediatrics", "Pediatric Specialist", "Neonatal Intensive Care & Pediatric Pulmonology", "MD (Pediatrics)", 11, "On Duty", "Pediatric Wing", "Children's Ward Rm 101", "Ext 4701", "#6B4A2E"),
    ]

    for d in doctor_records:
        db.execute_non_query("""
            INSERT OR REPLACE INTO doctors 
            (id, name, department, designation, specialization, qualification, experience_years, status, shift, room_number, contact_ext, avatar_color)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, d)

    # 3. Seed Sample Patient Profile
    sample_patient = (
        "P-101", "Jonathan Reynolds", 54, "Male", "A+", 
        "Mild Hypertension (managed), No known drug allergies, Prior appendectomy (2018)",
        72.0, 98.0, 36.8, 120.0, 80.0, 78.5
    )
    db.execute_non_query("""
        INSERT OR REPLACE INTO patients 
        (id, name, age, gender, blood_group, medical_history, baseline_hr, baseline_spo2, baseline_temp, baseline_bp_sys, baseline_bp_dia, baseline_weight)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, sample_patient)

    # 4. Seed Time-Series Historical Vitals for Patient
    base_time = datetime.now() - timedelta(hours=10)
    history_samples = [
        (71, 98, 36.7, 121, 79, 78.4, "Normal check-in", "Resting", "Normal", 12.0, "[]"),
        (74, 98, 36.8, 122, 80, 78.5, "Mild exertion walking stairs", "Active", "Normal", 16.0, "[]"),
        (78, 97, 36.9, 125, 82, 78.5, "Routine afternoon measurement", "Sitting", "Normal", 18.0, "[]"),
        (85, 96, 37.1, 130, 84, 78.6, "Feeling slightly fatigued", "Resting", "Moderate", 32.0, "[\"Mild HR elevation\"]"),
        (92, 95, 37.3, 134, 86, 78.6, "Mild dry cough, warm forehead", "Resting", "Moderate", 44.0, "[\"HR drift +27%\", \"SpO2 drop -3%\"]"),
        (104, 93, 37.9, 142, 90, 78.7, "Moderate shortness of breath on exertion, persistent cough", "Resting", "Elevated", 68.0, "[\"Tachycardia (HR > 100)\", \"Borderline Hypoxia (SpO2 93%)\", \"Febrile (37.9°C)\"]"),
    ]

    for idx, sample in enumerate(history_samples):
        stamp = (base_time + timedelta(hours=idx*1.8)).strftime("%Y-%m-%d %H:%M:%S")
        db.execute_non_query("""
            INSERT INTO vitals_log 
            (patient_id, heart_rate, spo2, temperature, bp_systolic, bp_diastolic, weight, symptoms, activity, risk_level, risk_score, anomaly_flags, timestamp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, ("P-101", sample[0], sample[1], sample[2], sample[3], sample[4], sample[5], sample[6], sample[7], sample[8], sample[9], sample[10], stamp))

    # 5. Seed Triage Queue
    triage_cases = [
        ("Jonathan Reynolds", 54, "Tachycardia & SpO2 93% with cough", "Urgent (Yellow)", "Step-Down Ward", "Bed 304", "Under Observation"),
        ("Martha Gallagher", 68, "Acute chest pressure radiating to left arm", "Critical (Red)", "ICU Cardiac Unit", "ICU Bed 07", "Admitted"),
        ("Ethan Vance", 29, "Fracture of distal radius with swelling", "Standard (Green)", "General Ward", "Bed 112", "Scheduled Treatment"),
        ("Clara Higgins", 72, "Severe hypoxemia (SpO2 86%), COPD exacerbation", "Critical (Red)", "ICU Respiratory Bay", "ICU Bed 03", "On BiPAP"),
    ]
    for case in triage_cases:
        db.execute_non_query("""
            INSERT INTO triage_queue 
            (patient_name, age, primary_symptom, triage_category, assigned_ward, assigned_bed, status)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, case)

    seed_additional_doctors()
    seed_beds_and_nurses()
    print("DiagnosTwin AI seed data initialized successfully.")


def seed_additional_doctors():
    """Ensures every clinical department has at least 10 doctors (80 total across 8 departments)."""
    dept_specs = {
        "Cardiology": ("Consultant Cardiologist", "Interventional & Clinical Cardiology", "MD, DM (Cardiology)", "Cardio Wing", 4100),
        "Neurology": ("Consultant Neurologist", "Clinical Neurology & Neurocritical Care", "MD, DM (Neurology)", "Neuro Wing", 4200),
        "Pulmonology": ("Pulmonologist & Intensivist", "Respiratory Medicine & Critical Care", "MD, FCCP (Pulm)", "ICU / Pulmo Wing", 4300),
        "Emergency Medicine": ("Emergency Medicine Specialist", "Acute Trauma & Resuscitation", "MD, FACEM", "ER Trauma Bay", 4900),
        "Orthopedics": ("Orthopedic Specialist", "Trauma, Spine & Joint Care", "MS (Ortho)", "Ortho Wing", 4400),
        "General Medicine": ("General Physician", "Internal Medicine & Acute Care", "MD (Internal Med)", "Inpatient Block", 4500),
        "Nephrology": ("Consultant Nephrologist", "Renal Care & Hemodialysis", "MD, DM (Nephro)", "Dialysis Annex", 4600),
        "Pediatrics": ("Pediatrician", "Pediatric & Neonatal Care", "MD (Pediatrics)", "Pediatric Wing", 4700),
    }

    first_names = [
        "Aarav", "Priya", "Rohan", "Sneha", "Vikram", "Neha", "Karthik", "Ananya", "Siddharth",
        "Meera", "Arjun", "Divya", "Rahul", "Pooja", "Nikhil", "Kavya", "Aditya", "Shruti",
        "Manish", "Ritu", "Sandeep", "Nandini", "Varun", "Ishita", "Pranav", "Tanvi",
        "Gaurav", "Aditi", "Harsh", "Swati", "Deepak", "Kiran", "Vivek", "Aarti",
        "Sanjay", "Pallavi", "Abhishek", "Nisha", "Rajeev", "Bhavna", "Tarun", "Simran",
        "Mohit", "Preeti", "Alok", "Sonal", "Yash", "Komal", "Ashish", "Rekha",
        "Kunal", "Madhuri", "Pankaj", "Geeta", "Rishabh", "Aparna", "Sumit", "Lata",
        "Tushar", "Vandana", "Chetan", "Seema", "Mayank", "Rashmi", "Nitin", "Shalini"
    ]
    last_names = [
        "Sharma", "Verma", "Mehta", "Nair", "Kapoor", "Iyer", "Reddy", "Joshi", "Malhotra",
        "Kulkarni", "Desai", "Bhat", "Menon", "Rao", "Gupta", "Agarwal", "Chatterjee", "Sen",
        "Patel", "Sinha", "Mishra", "Tiwari", "Banerjee", "Mukherjee", "Das", "Bose",
        "Saxena", "Tripathi", "Jain", "Bansal", "Chopra", "Khanna", "Gill", "Sandhu"
    ]

    statuses = ["On Duty", "On Duty", "On Duty", "On Duty", "On Duty", "On Duty", "On Call", "On Call", "In Surgery", "Off Duty"]
    shifts = [
        "Morning Shift (08:00 - 16:00)",
        "Day Shift (09:00 - 17:00)",
        "Afternoon Shift (14:00 - 22:00)",
        "Night Shift (22:00 - 06:00)"
    ]

    idx_counter = 0
    for dept, (desig, spec, qual, wing, ext_base) in dept_specs.items():
        existing = db.execute_query("SELECT COUNT(*) as c FROM doctors WHERE department = ?", (dept,))[0]["c"]
        needed = max(0, 10 - existing)
        for i in range(needed):
            idx_counter += 1
            fn = first_names[(idx_counter * 3 + i) % len(first_names)]
            ln = last_names[(idx_counter * 5 + i) % len(last_names)]
            doc_id = f"doc-{dept[:3].lower()}-{existing + i + 1}"
            doc_name = f"Dr. {fn} {ln}"
            st = statuses[(existing + i) % len(statuses)]
            sh = shifts[(existing + i) % len(shifts)]
            exp = 6 + ((idx_counter + i) % 16)
            rm = f"{wing} - Rm {100 + existing + i + 1}"
            ext = f"Ext {ext_base + existing + i + 1}"
            workload = (idx_counter + i) % 4
            db.execute_non_query("""
                INSERT OR IGNORE INTO doctors
                (id, name, department, designation, specialization, qualification, experience_years, status, shift, room_number, contact_ext, avatar_color, current_patients)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '#2563EB', ?)
            """, (doc_id, doc_name, dept, desig, spec, qual, exp, st, sh, rm, ext, workload))


def seed_beds_and_nurses():
    """Seeds interactive ICU & General Ward beds, nurses, and admission history if empty."""
    existing_nurses = db.execute_query("SELECT COUNT(*) as c FROM nurses")
    if not existing_nurses or existing_nurses[0]["c"] == 0:
        nurse_records = [
            ("N-01", "Nurse Priya Nair", "ICU", "Day Shift (07:00 - 19:00)", "Available"),
            ("N-02", "Nurse Hannah Brooks", "ICU", "Day Shift (07:00 - 19:00)", "Available"),
            ("N-03", "Nurse Carlos Mendez", "ICU", "Day Shift (07:00 - 19:00)", "Assigned"),
            ("N-04", "Nurse Grace Kim", "ICU", "Night Shift (19:00 - 07:00)", "Available"),
            ("N-05", "Nurse Liam O'Connor", "General Ward", "Day Shift (07:00 - 19:00)", "Available"),
            ("N-06", "Nurse Ananya Sharma", "General Ward", "Day Shift (07:00 - 19:00)", "Available"),
            ("N-07", "Nurse Sophia Martinez", "General Ward", "Day Shift (07:00 - 19:00)", "Assigned"),
            ("N-08", "Nurse Noah Williams", "General Ward", "Night Shift (19:00 - 07:00)", "Available"),
            ("N-09", "Nurse Meera Krishnan", "ICU", "Day Shift (07:00 - 19:00)", "Available"),
            ("N-10", "Nurse Lucas Taylor", "General Ward", "Day Shift (07:00 - 19:00)", "Available"),
        ]
        for n in nurse_records:
            db.execute_non_query(
                "INSERT OR REPLACE INTO nurses (id, name, ward, shift, status) VALUES (?, ?, ?, ?, ?)",
                n
            )

    existing_beds = db.execute_query("SELECT COUNT(*) as c FROM beds")
    if existing_beds and existing_beds[0]["c"] > 0:
        return

    today = datetime.now().strftime("%Y-%m-%d")
    est_icu = (datetime.now() + timedelta(days=4)).strftime("%Y-%m-%d")
    est_gw = (datetime.now() + timedelta(days=3)).strftime("%Y-%m-%d")

    icu_samples = [
        ("ICU-01", "Occupied", "Martha Gallagher", 68, "Female", "Acute Coronary Syndrome", "Critical", "doc-1", "Dr. Elena Vance", "Nurse Priya Nair"),
        ("ICU-02", "Occupied", "Clara Higgins", 72, "Female", "Severe Hypoxemia / COPD", "Critical", "doc-5", "Dr. Aisha Rahman", "Nurse Hannah Brooks"),
        ("ICU-03", "Available", None, None, None, None, None, None, None, None),
        ("ICU-04", "Reserved", "Incoming Trauma Transfer", 45, "Male", "Pre-op ICU Hold", "Critical", "doc-7", "Dr. David Chen", "Nurse Carlos Mendez"),
        ("ICU-05", "Available", None, None, None, None, None, None, None, None),
        ("ICU-06", "Occupied", "Robert K. Vance", 61, "Male", "Post-Op Cardiac Monitoring", "Critical", "doc-1", "Dr. Elena Vance", "Nurse Meera Krishnan"),
        ("ICU-07", "Occupied", "Suresh Menon", 59, "Male", "Septic Shock Protocol", "Critical", "doc-5", "Dr. Aisha Rahman", "Nurse Priya Nair"),
        ("ICU-08", "Maintenance", None, None, None, "Ventilator Calibration", None, None, None, None),
        ("ICU-09", "Available", None, None, None, None, None, None, None, None),
        ("ICU-10", "Occupied", "Evelyn Harper", 76, "Female", "Ischemic Stroke Monitoring", "Critical", "doc-4", "Dr. Arthur Pendelton", "Nurse Hannah Brooks"),
        ("ICU-11", "Occupied", "Daniel Foster", 52, "Male", "Acute Respiratory Distress", "Critical", "doc-6", "Dr. Julian Ross", "Nurse Carlos Mendez"),
        ("ICU-12", "Available", None, None, None, None, None, None, None, None),
        ("ICU-13", "Occupied", "Nadia Al-Fayed", 64, "Female", "Hypertensive Crisis", "Critical", "doc-1", "Dr. Elena Vance", "Nurse Grace Kim"),
        ("ICU-14", "Reserved", "Surgical Step-Up Hold", 58, "Male", "Post-Neurosurgery Hold", "Critical", "doc-4", "Dr. Arthur Pendelton", "Nurse Meera Krishnan"),
        ("ICU-15", "Occupied", "George Holloway", 70, "Male", "Decompensated Heart Failure", "Critical", "doc-1", "Dr. Elena Vance", "Nurse Priya Nair"),
        ("ICU-16", "Available", None, None, None, None, None, None, None, None),
    ]

    for b in icu_samples:
        bed_id, status, pname, age, gender, cond, sev, did, dname, nname = b
        db.execute_non_query("""
            INSERT INTO beds (id, ward_type, floor_location, status, patient_name, patient_age, patient_gender, patient_condition, severity_level, assigned_doctor_id, assigned_doctor_name, assigned_nurse, admitted_at, est_discharge)
            VALUES (?, 'ICU', 'ICU Block A • 2nd Floor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (bed_id, status, pname, age, gender, cond, sev, did, dname, nname, today if status == 'Occupied' else None, est_icu if status == 'Occupied' else None))

    gw_samples = [
        ("GW-01", "Available", None, None, None, None, None, None, None, None),
        ("GW-02", "Occupied", "Jonathan Reynolds", 54, "Male", "Tachycardia & Mild Cough", "Moderate", "doc-11", "Dr. Robert Miller", "Nurse Liam O'Connor"),
        ("GW-03", "Occupied", "Ethan Vance", 29, "Male", "Distal Radius Fracture", "Moderate", "doc-9", "Dr. Sarah Jenkins", "Nurse Ananya Sharma"),
        ("GW-04", "Available", None, None, None, None, None, None, None, None),
        ("GW-05", "Reserved", "Scheduled Ortho Admission", 41, "Female", "Pre-Op Knee Arthroscopy", "Stable", "doc-9", "Dr. Sarah Jenkins", "Nurse Sophia Martinez"),
        ("GW-06", "Occupied", "Lakshmi Devi", 62, "Female", "Community-Acquired Pneumonia", "Moderate", "doc-12", "Dr. Kavita Patel", "Nurse Liam O'Connor"),
        ("GW-07", "Occupied", "Samuel Brooks", 47, "Male", "Uncontrolled Diabetes / Fever", "Moderate", "doc-12", "Dr. Kavita Patel", "Nurse Ananya Sharma"),
        ("GW-08", "Available", None, None, None, None, None, None, None, None),
        ("GW-09", "Maintenance", None, None, None, "Sanitization & Bed Reset", None, None, None, None),
        ("GW-10", "Occupied", "Priya Deshmukh", 35, "Female", "Viral Pyrexia & Dehydration", "Stable", "doc-11", "Dr. Robert Miller", "Nurse Noah Williams"),
        ("GW-11", "Available", None, None, None, None, None, None, None, None),
        ("GW-12", "Occupied", "Arthur Pendelton Jr.", 50, "Male", "Post-Syncope Observation", "Moderate", "doc-4", "Dr. Arthur Pendelton", "Nurse Sophia Martinez"),
        ("GW-13", "Available", None, None, None, None, None, None, None, None),
        ("GW-14", "Occupied", "Mei-Ling Zhou", 39, "Female", "Asthma Exacerbation (Mild)", "Moderate", "doc-5", "Dr. Aisha Rahman", "Nurse Lucas Taylor"),
        ("GW-15", "Available", None, None, None, None, None, None, None, None),
        ("GW-16", "Occupied", "Omar Farooq", 57, "Male", "Renal Colic & Observation", "Moderate", "doc-13", "Dr. Tariq Al-Mansoor", "Nurse Liam O'Connor"),
        ("GW-17", "Available", None, None, None, None, None, None, None, None),
        ("GW-18", "Occupied", "Rebecca Sterling", 44, "Female", "Migraine & Vertigo Workup", "Stable", "doc-4", "Dr. Arthur Pendelton", "Nurse Ananya Sharma"),
        ("GW-19", "Available", None, None, None, None, None, None, None, None),
        ("GW-20", "Occupied", "Trevor Phillips", 63, "Male", "Cellulitis & IV Antibiotics", "Moderate", "doc-12", "Dr. Kavita Patel", "Nurse Lucas Taylor"),
    ]

    for b in gw_samples:
        bed_id, status, pname, age, gender, cond, sev, did, dname, nname = b
        db.execute_non_query("""
            INSERT INTO beds (id, ward_type, floor_location, status, patient_name, patient_age, patient_gender, patient_condition, severity_level, assigned_doctor_id, assigned_doctor_name, assigned_nurse, admitted_at, est_discharge)
            VALUES (?, 'General Ward', 'General Ward Wing B • 1st Floor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (bed_id, status, pname, age, gender, cond, sev, did, dname, nname, today if status == 'Occupied' else None, est_gw if status == 'Occupied' else None))

    # Sync doctor current_patients from occupied beds
    db.execute_non_query("UPDATE doctors SET current_patients = 1")
    occ_counts = db.execute_query("SELECT assigned_doctor_id, COUNT(*) as c FROM beds WHERE status = 'Occupied' AND assigned_doctor_id IS NOT NULL GROUP BY assigned_doctor_id")
    for row in occ_counts:
        db.execute_non_query("UPDATE doctors SET current_patients = ? WHERE id = ?", (row["c"], row["assigned_doctor_id"]))

    # Seed initial admissions_history from occupied beds
    occ_beds = db.execute_query("SELECT * FROM beds WHERE status = 'Occupied'")
    for ob in occ_beds:
        db.execute_non_query("""
            INSERT INTO admissions_history (patient_name, age, gender, symptoms, heart_rate, spo2, bp_systolic, bp_diastolic, temperature, condition, severity_level, recommended_ward, bed_id, doctor_id, doctor_name, nurse_name, status, notes)
            VALUES (?, ?, ?, ?, 86, 95, 132, 84, 37.2, ?, ?, ?, ?, ?, ?, ?, 'Admitted', 'Initial hospital digital twin record')
        """, (ob["patient_name"], ob["patient_age"], ob["patient_gender"], ob["patient_condition"], ob["patient_condition"], ob["severity_level"], ob["ward_type"], ob["id"], ob["assigned_doctor_id"], ob["assigned_doctor_name"], ob["assigned_nurse"]))

    # Sync hospital_resources with actual bed counts
    for wtype in ["ICU", "General Ward"]:
        tot = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = ?", (wtype,))[0]["c"]
        occ = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = ? AND status = 'Occupied'", (wtype,))[0]["c"]
        db.execute_non_query("UPDATE hospital_resources SET total_beds = ?, occupied_beds = ? WHERE category = ?", (tot, occ, wtype))

    seed_extended_hospital_tables()


def seed_extended_hospital_tables():
    """Seeds Bed Categories (ICU, General Ward, Private, AC Ward), Private/AC beds, Departments, Notifications, and sample AI Assessments."""
    # 1. Bed Categories
    cats = [
        ("cat-icu", "ICU", "Intensive Care Unit with 24/7 telemetry & ventilator support", 450.0, "Critical"),
        ("cat-gw", "General Ward", "Standard inpatient care with oxygen & nursing rounds", 120.0, "Moderate"),
        ("cat-priv", "Private", "Private single-occupancy suite with dedicated telemetry", 280.0, "Moderate"),
        ("cat-ac", "AC Ward", "Climate-controlled semi-private inpatient ward", 190.0, "Standard"),
    ]
    for c in cats:
        db.execute_non_query(
            "INSERT OR IGNORE INTO bed_categories (id, name, description, daily_rate, acuity_level) VALUES (?, ?, ?, ?, ?)",
            c
        )

    # 2. Seed Private & AC Ward beds if missing
    priv_cnt = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = 'Private'")[0]["c"]
    today = datetime.now().strftime("%Y-%m-%d")
    if priv_cnt == 0:
        priv_beds = [
            ("PB-01", "Available", None, None, None, None, None, None, None, None),
            ("PB-02", "Occupied", "Meera Nair", 48, "Female", "Post-Op Recovery", "Stable", "doc-11", "Dr. Robert Miller", "Nurse Sophia Martinez"),
            ("PB-03", "Available", None, None, None, None, None, None, None, None),
            ("PB-04", "Reserved", "VIP Telemetry Hold", 55, "Male", "Scheduled Admission", "Moderate", "doc-1", "Dr. Elena Vance", "Nurse Noah Williams"),
        ]
        for b in priv_beds:
            bed_id, status, pname, age, gender, cond, sev, did, dname, nname = b
            db.execute_non_query("""
                INSERT OR IGNORE INTO beds (id, ward_type, floor_location, status, patient_name, patient_age, patient_gender, patient_condition, severity_level, assigned_doctor_id, assigned_doctor_name, assigned_nurse, admitted_at)
                VALUES (?, 'Private', 'Private Wing • 3rd Floor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (bed_id, status, pname, age, gender, cond, sev, did, dname, nname, today if status == 'Occupied' else None))

    ac_cnt = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = 'AC Ward'")[0]["c"]
    if ac_cnt == 0:
        ac_beds = [
            ("AC-01", "Occupied", "Vikram Malhotra", 42, "Male", "Dengue Fever Monitoring", "Moderate", "doc-12", "Dr. Kavita Patel", "Nurse Lucas Taylor"),
            ("AC-02", "Available", None, None, None, None, None, None, None, None),
            ("AC-03", "Available", None, None, None, None, None, None, None, None),
            ("AC-04", "Maintenance", None, None, None, "HVAC Filter Check", None, None, None, None),
        ]
        for b in ac_beds:
            bed_id, status, pname, age, gender, cond, sev, did, dname, nname = b
            db.execute_non_query("""
                INSERT OR IGNORE INTO beds (id, ward_type, floor_location, status, patient_name, patient_age, patient_gender, patient_condition, severity_level, assigned_doctor_id, assigned_doctor_name, assigned_nurse, admitted_at)
                VALUES (?, 'AC Ward', 'AC Inpatient Wing • 2nd Floor', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (bed_id, status, pname, age, gender, cond, sev, did, dname, nname, today if status == 'Occupied' else None))

    # 3. Departments table
    dept_cnt = db.execute_query("SELECT COUNT(*) as c FROM departments")[0]["c"]
    if dept_cnt == 0:
        depts = [
            ("dept-1", "Cardiology", "Dr. Elena Vance", "Wing C - 3rd Floor", "Operational", 18),
            ("dept-2", "Neurology", "Dr. Arthur Pendelton", "Wing B - 2nd Floor", "Operational", 14),
            ("dept-3", "Pulmonology", "Dr. Aisha Rahman", "ICU Block A", "High Occupancy", 24),
            ("dept-4", "Emergency Medicine", "Dr. David Chen", "Ground Floor Trauma Bay", "Surge Ready", 22),
            ("dept-5", "Orthopedics", "Dr. Sarah Jenkins", "Wing D - 1st Floor", "Operational", 16),
            ("dept-6", "General Medicine", "Dr. Robert Miller", "Inpatient Block", "Operational", 45),
            ("dept-7", "Nephrology", "Dr. Tariq Al-Mansoor", "Dialysis Annex", "Operational", 12),
            ("dept-8", "Pediatrics", "Dr. Maya Lin", "Children's Pavilion", "Operational", 15),
        ]
        for d in depts:
            db.execute_non_query(
                "INSERT OR IGNORE INTO departments (id, name, head_doctor, wing, status, active_cases) VALUES (?, ?, ?, ?, ?, ?)",
                d
            )

    # 4. Notifications
    notif_cnt = db.execute_query("SELECT COUNT(*) as c FROM notifications")[0]["c"]
    if notif_cnt == 0:
        notifs = [
            ("registration", "New Patient Registered", "Jonathan Reynolds (P-101) registered via IoT Digital Twin.", "ALL"),
            ("emergency", "Emergency Patient Admitted", "Martha Gallagher admitted to ICU-01 (Acute Coronary Syndrome).", "DOCTOR"),
            ("review", "AI Diagnosis Awaiting Review", "Preliminary AI assessment for Jonathan Reynolds is awaiting physician review.", "DOCTOR"),
            ("availability", "Doctor Availability Updated", "Dr. Elena Vance is currently On Duty in Cardiology Wing.", "ADMIN"),
        ]
        for n in notifs:
            db.execute_non_query(
                "INSERT INTO notifications (type, title, message, target_role) VALUES (?, ?, ?, ?)",
                n
            )

    # 5. Seed initial AI Assessment awaiting Doctor Review
    assess_cnt = db.execute_query("SELECT COUNT(*) as c FROM ai_assessments")[0]["c"]
    if assess_cnt == 0:
        db.execute_non_query("""
            INSERT INTO ai_assessments
            (patient_id, patient_name, age, gender, medical_history, heart_rate, spo2, bp_systolic, bp_diastolic, temperature, symptoms, preliminary_diagnosis, abnormal_parameters, severity_level, emergency_priority, recommended_specialization, recommended_department, recommended_care_pathway, recommended_bed_id, recommended_bed_category, recommended_doctor_id, recommended_doctor_name, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            "P-101", "Jonathan Reynolds", 54, "Male", "Mild Hypertension (managed)",
            104, 93, 142, 90, 37.9,
            "Moderate shortness of breath on exertion, persistent cough",
            "Suspected Acute Respiratory Infection / Mild Hypoxemia (Preliminary AI Screening)",
            "HR 104 bpm (Elevated), SpO2 93% (Borderline Low), Temp 37.9°C (Febrile)",
            "Moderate", "Urgent Level 2", "Pulmonology", "Pulmonology",
            "Inpatient telemetry monitoring, supplemental O2 if SpO2 < 92%, chest imaging & CBC.",
            "GW-01", "General Ward", "doc-5", "Dr. Aisha Rahman", "Pending Review"
        ))

    # 6. Seed Appointments
    appt_cnt = db.execute_query("SELECT COUNT(*) as c FROM appointments")[0]["c"]
    if appt_cnt == 0:
        appts = [
            ("Jonathan Reynolds", "doc-5", "Dr. Aisha Rahman", "Pulmonology", f"{today} 14:30", "Post-telemetry respiratory consult", "Scheduled"),
            ("Meera Nair", "doc-11", "Dr. Robert Miller", "General Medicine", f"{today} 16:00", "Post-op inpatient rounds", "Scheduled"),
        ]
        for a in appts:
            db.execute_non_query(
                "INSERT INTO appointments (patient_name, doctor_id, doctor_name, department, scheduled_time, reason, status) VALUES (?, ?, ?, ?, ?, ?, ?)",
                a
            )

if __name__ == "__main__":
    seed_database()
