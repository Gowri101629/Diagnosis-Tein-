import os
import re
import json
import urllib.request
import urllib.error
from datetime import datetime
from fastapi import FastAPI, HTTPException, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, FileResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from database import db
from models import (
    PatientCreate, VitalsInput, ChatMessageInput, SimulationScenario, LoginRequest,
    PatientAssessmentInput, DoctorRecommendInput, BedCreateInput, BedStatusUpdate,
    AdmitPatientInput, TransferBedInput, DischargeBedInput,
    BedCategoryCreate, DoctorReviewInput, DoctorStatusUpdate, AppointmentCreate, BedSuitabilityInput
)
from ml_engine import ai_engine
from simulation_engine import simulation_engine
from forecasting_engine import forecasting_engine
from test_suite import test_suite
from calibration import sensor_calibration
from security import security_module
from seed_data import seed_database
from fhir_service import fhir_service
from abdm_service import abdm_service

app = FastAPI(
    title="DiagnosTwin AI Backend",
    description="Integrated Patient & Hospital Digital Twin API",
    version="1.0.0"
)

# Enable CORS for development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_static_cache_headers(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers.setdefault("Cache-Control", "public, max-age=86400")
    elif request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC_DIR = os.path.join(BASE_DIR, "frontend", "static")
TEMPLATES_DIR = os.path.join(BASE_DIR, "frontend", "templates")

# Mount static assets
if os.path.exists(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Auto-seed database on startup
@app.on_event("startup")
def startup_event():
    seed_database()

# ----------------- Navigation Routes -----------------

@app.get("/", response_class=FileResponse)
def serve_home():
    return FileResponse(os.path.join(TEMPLATES_DIR, "index.html"), headers={"Cache-Control": "no-store"})

@app.get("/patient", response_class=FileResponse)
def serve_patient_twin():
    return FileResponse(os.path.join(TEMPLATES_DIR, "patient.html"), headers={"Cache-Control": "no-store"})

@app.get("/hospital", response_class=FileResponse)
def serve_hospital_twin():
    return FileResponse(os.path.join(TEMPLATES_DIR, "hospital.html"), headers={"Cache-Control": "no-store"})

@app.get("/hospital/beds", response_class=FileResponse)
def serve_hospital_beds():
    return FileResponse(os.path.join(TEMPLATES_DIR, "hospital_beds.html"), headers={"Cache-Control": "no-store"})

# ----------------- System & Health Endpoints -----------------

@app.get("/api/system/status")
def get_system_status():
    patient_count = db.execute_query("SELECT COUNT(*) as c FROM patients")[0]["c"]
    doctors_count = db.execute_query("SELECT COUNT(*) as c FROM doctors")[0]["c"]
    return {
        "status": "online",
        "database": db.db_type.upper(),
        "database_file": "diagnostwin.db",
        "registered_patients": patient_count,
        "active_doctors": doctors_count,
        "ai_engine": "DiagnosticAIEngine Active (v1.0)",
        "simulation_engine": "HospitalSimulationEngine Active",
        "timestamp": datetime.now().isoformat()
    }

# ----------------- Patient Digital Twin Endpoints -----------------

@app.get("/api/patients")
def list_patients():
    return db.execute_query("SELECT * FROM patients ORDER BY created_at DESC, id ASC")


@app.get("/api/patients/next-id")
def get_next_patient_id():
    rows = db.execute_query("SELECT id FROM patients")
    max_num = 101
    for r in rows:
        m = re.match(r'^P-(\d+)$', str(r["id"]))
        if m:
            max_num = max(max_num, int(m.group(1)))
    return {"next_id": f"P-{max_num + 1}"}


@app.post("/api/patients")
def register_or_update_patient(payload: PatientCreate):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Patient Full Name is required.")

    pid = (payload.id or "").strip()
    if not pid:
        pid = get_next_patient_id()["next_id"]

    # Check if this ID already exists (update if editing same ID, else check duplicate name+phone)
    existing_by_id = db.execute_query("SELECT * FROM patients WHERE id = ?", (pid,))
    if not existing_by_id and payload.phone:
        dup = db.execute_query(
            "SELECT id FROM patients WHERE LOWER(name) = LOWER(?) AND phone = ?",
            (name, payload.phone.strip())
        )
        if dup:
            pid = dup[0]["id"]
            existing_by_id = db.execute_query("SELECT * FROM patients WHERE id = ?", (pid,))

    if existing_by_id:
        db.execute_non_query("""
            UPDATE patients SET
                name = ?, age = ?, gender = ?, blood_group = ?, medical_history = ?,
                dob = ?, phone = ?, email = ?, address = ?, emergency_contact = ?,
                existing_conditions = ?, allergies = ?
            WHERE id = ?
        """, (
            name, payload.age, payload.gender, payload.blood_group or "O+",
            payload.medical_history or "None reported", payload.dob or "",
            payload.phone or "", payload.email or "", payload.address or "",
            payload.emergency_contact or "", payload.existing_conditions or "None",
            payload.allergies or "None", pid
        ))
    else:
        db.execute_non_query("""
            INSERT INTO patients
            (id, name, age, gender, blood_group, medical_history, dob, phone, email, address, emergency_contact, existing_conditions, allergies)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            pid, name, payload.age, payload.gender, payload.blood_group or "O+",
            payload.medical_history or "None reported", payload.dob or "",
            payload.phone or "", payload.email or "", payload.address or "",
            payload.emergency_contact or "", payload.existing_conditions or "None",
            payload.allergies or "None"
        ))
        db.execute_non_query(
            "INSERT INTO notifications (type, title, message, target_role) VALUES ('registration', 'New Patient Registered', ?, 'ALL')",
            (f"{name} ({pid}) registered via Patient Twin Portal.",)
        )

    patient = db.execute_query("SELECT * FROM patients WHERE id = ?", (pid,))[0]
    return {"success": True, "patient": patient}


@app.get("/api/patient/{patient_id}")
def get_patient(patient_id: str):
    patients = db.execute_query("SELECT * FROM patients WHERE id = ?", (patient_id,))
    if not patients:
        # Default fallback sample
        patients = db.execute_query("SELECT * FROM patients LIMIT 1")
    if not patients:
        raise HTTPException(status_code=404, detail="Patient profile not found")

    patient = patients[0]
    # Fetch recent vitals
    vitals = db.execute_query(
        "SELECT * FROM vitals_log WHERE patient_id = ? ORDER BY timestamp DESC LIMIT 20",
        (patient["id"],)
    )
    for v in vitals:
        if isinstance(v.get("anomaly_flags"), str):
            try:
                v["anomaly_flags"] = json.loads(v["anomaly_flags"])
            except:
                v["anomaly_flags"] = [v["anomaly_flags"]]

    return {
        "patient": patient,
        "latest_vitals": vitals[0] if vitals else None,
        "history_count": len(vitals)
    }

@app.get("/api/vitals/history/{patient_id}")
def get_vitals_history(patient_id: str):
    vitals = db.execute_query(
        "SELECT * FROM vitals_log WHERE patient_id = ? ORDER BY timestamp ASC LIMIT 30",
        (patient_id,)
    )
    for v in vitals:
        if isinstance(v.get("anomaly_flags"), str):
            try:
                v["anomaly_flags"] = json.loads(v["anomaly_flags"])
            except:
                v["anomaly_flags"] = [v["anomaly_flags"]]
    return vitals

@app.post("/api/vitals")
def submit_vitals(data: VitalsInput):
    # Fetch patient baseline
    patient_res = db.execute_query("SELECT * FROM patients WHERE id = ?", (data.patient_id,))
    if not patient_res:
        baseline = {
            "baseline_hr": 72.0,
            "baseline_spo2": 98.0,
            "baseline_temp": 36.8,
            "baseline_bp_sys": 120.0,
            "baseline_bp_dia": 80.0,
            "baseline_weight": 70.0
        }
    else:
        baseline = patient_res[0]

    # Run AI physiological evaluation
    analysis = ai_engine.evaluate_vitals(data.model_dump(), baseline)

    flags_json = json.dumps(analysis["anomaly_flags"])
    
    # Insert vitals record
    db.execute_non_query("""
        INSERT INTO vitals_log 
        (patient_id, heart_rate, spo2, temperature, bp_systolic, bp_diastolic, weight, symptoms, activity, risk_level, risk_score, anomaly_flags)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        data.patient_id,
        data.heart_rate,
        data.spo2,
        data.temperature,
        data.bp_systolic,
        data.bp_diastolic,
        data.weight,
        data.symptoms,
        data.activity,
        analysis["risk_level"],
        analysis["risk_score"],
        flags_json
    ))

    # Also transmit to Hospital Twin AI Diagnosis Review queue
    hospital_assessment_id = None
    try:
        pat_row = patient_res[0] if patient_res else {}
        pat_name = pat_row.get("name") or f"Patient {data.patient_id}"
        pat_age = int(pat_row.get("age") or 35)
        pat_gender = pat_row.get("gender") or "Male"
        pat_cond = pat_row.get("existing_conditions") or ""
        assess_res = assess_patient_for_bed(PatientAssessmentInput(
            patient_name=pat_name,
            age=max(0, min(120, pat_age)),
            gender=pat_gender,
            symptoms=data.symptoms or "Routine vital monitoring",
            heart_rate=data.heart_rate,
            spo2=data.spo2,
            bp_systolic=data.bp_systolic,
            bp_diastolic=data.bp_diastolic,
            temperature=data.temperature,
            condition=pat_cond,
            emergency_severity="Auto",
        ))
        hospital_assessment_id = assess_res.get("assessment_id")
    except Exception as exc:
        print(f"Warning: could not forward vitals to ai_assessments: {exc}")

    return {
        "success": True,
        "input_vitals": data.model_dump(),
        "ai_evaluation": analysis,
        "assessment_id": hospital_assessment_id,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }

# ----------------- Interactive Voice & Chatbot -----------------

@app.post("/api/chat")
def handle_chat(chat_in: ChatMessageInput):
    user_msg = chat_in.message.strip()
    p_id = chat_in.patient_id
    lower = user_msg.lower()

    # Rule-based natural language parser for spoken vitals
    extracted_vitals = {}
    
    # Heart rate regex
    hr_match = re.search(r'(?:heart rate|pulse|bpm|hr)\s*(?:is|at|of|:|=)?\s*(\d{2,3})', lower)
    if hr_match:
        extracted_vitals["heart_rate"] = float(hr_match.group(1))

    # SpO2 regex
    spo2_match = re.search(r'(?:spo2|oxygen|o2|saturation)\s*(?:is|at|of|:|=)?\s*(\d{2,3})', lower)
    if spo2_match:
        extracted_vitals["spo2"] = float(spo2_match.group(1))

    # Temp regex
    temp_match = re.search(r'(?:temp|temperature|fever)\s*(?:is|at|of|:|=)?\s*(\d{2,3}(?:\.\d+)?)', lower)
    if temp_match:
        val = float(temp_match.group(1))
        # Convert Fahrenheit to Celsius if > 80
        if val > 80:
            val = round((val - 32) * 5 / 9, 1)
        extracted_vitals["temperature"] = val

    # BP regex (e.g. 130 over 85 or 130/85, with or without 'bp' prefix)
    bp_match = re.search(r'(?:(?:bp|blood pressure)\s*(?:is|at|of|:|=)?\s*)?(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})', lower)
    if bp_match:
        sys_v, dia_v = float(bp_match.group(1)), float(bp_match.group(2))
        if 60 <= sys_v <= 260 and 30 <= dia_v <= 160:
            extracted_vitals["bp_systolic"] = sys_v
            extracted_vitals["bp_diastolic"] = dia_v

    # Weight regex
    wt_match = re.search(r'(?:weight|weigh|kg|kilos)\s*(?:is|at|of|:|=)?\s*(\d{2,3}(?:\.\d+)?)', lower)
    if wt_match:
        extracted_vitals["weight"] = float(wt_match.group(1))

    # Extract symptom description if any health keywords or vitals were shared
    symptom_keywords = [
        "chest pain", "chest tightness", "pressure in chest", "left arm pain", "palpitation", "palpitations",
        "rapid heartbeat", "slow heartbeat", "short of breath", "shortness of breath", "hard to breathe",
        "breathless", "wheezing", "cough", "chest congestion", "sore throat",
        "high fever", "fever", "chills", "night sweats", "dizzy", "dizziness", "lightheaded", "fainting",
        "migraine", "headache", "confusion", "blurred vision", "numbness", "tingling", "tremors",
        "fatigue", "tired", "weakness", "body aches", "nausea", "vomiting", "diarrhea",
        "abdominal pain", "stomach pain", "back pain", "joint pain", "swelling", "pain"
    ]
    found_symptoms = [kw for kw in symptom_keywords if kw in lower]
    if found_symptoms:
        # Avoid redundant 'pain' if a more specific pain phrase was already matched
        if "pain" in found_symptoms and len(found_symptoms) > 1:
            found_symptoms = [s for s in found_symptoms if s != "pain"]
        extracted_vitals["symptoms"] = ", ".join(dict.fromkeys(found_symptoms))
    elif extracted_vitals or any(w in lower for w in ["feel ", "feeling ", "have ", "having ", "suffering", "hurt", "ache", "sick", "symptom"]):
        extracted_vitals["symptoms"] = user_msg

    # Formulate intelligent chatbot response
    observations = []
    if extracted_vitals:
        v_parts = [f"{k.replace('_', ' ').title()}: {v}" for k, v in extracted_vitals.items()]
        observations.append(f"I noted these vitals from your speech: {', '.join(v_parts)}. I have updated them in your digital twin inputs.")

    # Clinical sentiment & guidance
    if any(w in lower for w in ["chest pain", "pressure in chest", "left arm pain"]):
        bot_reply = "⚠️ URGENT CLINICAL ALERT: Chest discomfort can indicate acute cardiovascular distress. Please rest immediately and alert hospital emergency services or your attending physician right away. DiagnosTwin AI has flagged this in your triage monitor."
    elif any(w in lower for w in ["short of breath", "hard to breathe", "breathless", "suffocating"]):
        bot_reply = "⚠️ RESPIRATORY ALERT: Difficulty breathing detected. Sit in an upright position, relax your shoulders, and check your oxygen saturation (SpO2) reading. If your SpO2 is below 92%, notify medical staff immediately."
    elif any(w in lower for w in ["fever", "chills", "hot", "sweating"]):
        bot_reply = "🌡️ THERMAL ELEVATION: You reported feeling feverish. Ensure adequate hydration and monitor body temperature regularly. Your digital twin will calculate whether your heart rate is compensating for the temperature rise."
    elif any(w in lower for w in ["dizzy", "lightheaded", "faint"]):
        bot_reply = "💫 DIZZINESS ALERT: Please sit down safely or recline with legs elevated to avoid falling. Dizziness may indicate blood pressure changes or mild dehydration."
    elif extracted_vitals:
        bot_reply = f"Thank you for reporting your readings. {' '.join(observations)} Your digital twin is calculating your composite risk score and checking for abnormal baseline drift."
    else:
        bot_reply = "Hello! I am your DiagnosTwin AI Health Companion. You can speak your symptoms or vital readings (for example: 'My pulse is 88 and SpO2 is 97% but I have a slight headache'), and I will convert your voice to text, update your digital twin model, and assist with real-time risk tracking."

    # Save to chat history
    db.execute_non_query("""
        INSERT INTO chat_history (patient_id, sender, message, extracted_data)
        VALUES (?, 'user', ?, ?)
    """, (p_id, user_msg, json.dumps(extracted_vitals)))
    
    db.execute_non_query("""
        INSERT INTO chat_history (patient_id, sender, message, extracted_data)
        VALUES (?, 'bot', ?, NULL)
    """, (p_id, bot_reply))

    return {
        "reply": bot_reply,
        "extracted_vitals": extracted_vitals,
        "timestamp": datetime.now().strftime("%H:%M:%S")
    }


def _get_env_var(key: str, default: str = "") -> str:
    """Reads an environment variable, falling back to the project root .env file."""
    val = os.environ.get(key)
    if val:
        return val.strip()
    env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    if k.strip() == key:
                        return v.strip().strip('"').strip("'")
        except OSError:
            pass
    return default


class TTSRequest(BaseModel):
    text: str


@app.post("/api/tts")
def synthesize_speech(payload: TTSRequest):
    """Proxies text-to-speech synthesis through ElevenLabs without exposing the API key."""
    api_key = _get_env_var("ELEVENLABS_API_KEY")
    voice_id = _get_env_var("ELEVENLABS_VOICE_ID")
    if not api_key or not voice_id:
        raise HTTPException(status_code=503, detail="ElevenLabs TTS is not configured.")

    clean_text = re.sub(r"[\U00010000-\U0010ffff\u2600-\u27bf]", "", payload.text or "")
    clean_text = re.sub(r"\*+", "", clean_text).strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text is required for speech synthesis.")

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
    req_body = json.dumps({
        "text": clean_text[:1500],
        "model_id": "eleven_multilingual_v2",
        "voice_settings": {
            "stability": 0.5,
            "similarity_boost": 0.75
        }
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=req_body,
        method="POST",
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            audio_bytes = resp.read()
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise HTTPException(status_code=exc.code, detail=f"ElevenLabs error: {detail[:200]}")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ElevenLabs connection error: {str(exc)}")

# ----------------- Hospital Operations Endpoints -----------------

@app.post("/api/auth/login")
def hospital_login(creds: LoginRequest):
    u = creds.username.lower().strip()
    p = creds.password.strip()
    role_map = {
        "admin": ("ADMIN", "Chief Operations Director"),
        "hospital_admin": ("ADMIN", "Chief Operations Director"),
        "twin_admin": ("ADMIN", "Hospital System Administrator"),
        "doctor": ("DOCTOR", "Attending Physician"),
        "nurse": ("NURSE", "Registered Charge Nurse"),
        "patient": ("PATIENT", "Patient Portal User"),
        "hospital_mgmt": ("MANAGEMENT", "Hospital Management Officer"),
        "management": ("MANAGEMENT", "Hospital Management Officer"),
    }
    if u in role_map and p in ["hospital123", "twin@hospital2026", "admin123", "diagnostwin", "doctor123", "nurse123", "patient123", "mgmt123"]:
        role, title = role_map[u]
        security_module.log_audit_event(role, creds.username, "USER_LOGIN", "Hospital Digital Twin Portal")
        return {
            "authenticated": True,
            "user": {
                "username": creds.username,
                "role": role,
                "title": title,
                "hospital": "Metro Central Medical Center",
                "session_token": f"twin-session-{role.lower()}-998"
            }
        }
    raise HTTPException(status_code=401, detail="Invalid Login ID or Password. Try 'hospital_admin' and 'twin@hospital2026'")

def sync_hospital_resources():
    """Keeps hospital_resources synchronized with the live beds table."""
    for wtype in ["ICU", "General Ward"]:
        tot = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = ?", (wtype,))[0]["c"]
        occ = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = ? AND status = 'Occupied'", (wtype,))[0]["c"]
        db.execute_non_query(
            "UPDATE hospital_resources SET total_beds = ?, occupied_beds = ?, updated_at = CURRENT_TIMESTAMP WHERE category = ?",
            (tot, occ, wtype)
        )


def _bed_summary_for_ward(beds_list):
    return {
        "total": len(beds_list),
        "available": len([b for b in beds_list if b["status"] == "Available"]),
        "occupied": len([b for b in beds_list if b["status"] == "Occupied"]),
        "reserved": len([b for b in beds_list if b["status"] == "Reserved"]),
        "maintenance": len([b for b in beds_list if b["status"] == "Maintenance"]),
    }


@app.get("/api/hospital/overview")
def get_hospital_overview():
    sync_hospital_resources()
    resources = db.execute_query("SELECT * FROM hospital_resources")
    doctors = db.execute_query("SELECT * FROM doctors")
    nurses = db.execute_query("SELECT * FROM nurses")
    all_beds = db.execute_query("SELECT * FROM beds ORDER BY id ASC")
    admissions = db.execute_query("SELECT * FROM admissions_history ORDER BY id DESC LIMIT 30")
    patients = db.execute_query("""
        SELECT p.id, p.name, p.age, p.gender, v.heart_rate, v.spo2, v.bp_systolic, v.bp_diastolic, v.risk_level, v.risk_score, v.timestamp
        FROM patients p
        LEFT JOIN vitals_log v ON p.id = v.patient_id
        GROUP BY p.id
        ORDER BY v.timestamp DESC
    """)
    triage = db.execute_query("SELECT * FROM triage_queue ORDER BY id DESC")

    # Aggregate bed counts
    totals = {"total_beds": 0, "occupied_beds": 0, "available_beds": 0, "ventilators_available": 0}
    for r in resources:
        totals["total_beds"] += r["total_beds"]
        totals["occupied_beds"] += r["occupied_beds"]
        totals["available_beds"] += (r["total_beds"] - r["occupied_beds"])
        totals["ventilators_available"] += r.get("ventilators_available", 0)

    icu_beds = [b for b in all_beds if b["ward_type"] == "ICU"]
    gw_beds = [b for b in all_beds if b["ward_type"] == "General Ward"]
    er_res = next((r for r in resources if r["category"] == "Emergency"), {"occupied_beds": 22})

    today_str = datetime.now().strftime("%Y-%m-%d")
    allotted_today = db.execute_query(
        "SELECT COUNT(*) as c FROM admissions_history WHERE DATE(admitted_at) = ? AND status = 'Admitted'",
        (today_str,)
    )[0]["c"]
    discharged_today = db.execute_query(
        "SELECT COUNT(*) as c FROM discharges WHERE DATE(discharged_at) = ?",
        (today_str,)
    )[0]["c"]

    categories = db.execute_query("SELECT * FROM bed_categories ORDER BY rowid ASC")
    category_stats = []
    for cat in categories:
        cb = [b for b in all_beds if b["ward_type"].lower() == cat["name"].lower()]
        category_stats.append({
            **cat,
            **_bed_summary_for_ward(cb)
        })

    notifications = db.execute_query("SELECT * FROM notifications ORDER BY id DESC LIMIT 20")
    pending_reviews = db.execute_query("SELECT COUNT(*) as c FROM ai_assessments WHERE status = 'Pending Review'")[0]["c"]

    return {
        "resources": resources,
        "summary": {
            **_bed_summary_for_ward(all_beds),
            "total_beds": len(all_beds),
            "occupied_beds": len([b for b in all_beds if b["status"] == "Occupied"]),
            "available_beds": len([b for b in all_beds if b["status"] == "Available"]),
            "allotted_today": allotted_today,
            "discharged_today": discharged_today,
            "ventilators_available": totals["ventilators_available"]
        },
        "category_stats": category_stats,
        "icu_stats": _bed_summary_for_ward(icu_beds),
        "general_stats": _bed_summary_for_ward(gw_beds),
        "active_doctors_count": len([d for d in doctors if d["status"] in ("On Duty", "On Call")]),
        "in_surgery_doctors_count": len([d for d in doctors if d["status"] == "In Surgery"]),
        "off_duty_doctors_count": len([d for d in doctors if d["status"] == "Off Duty"]),
        "total_doctors_count": len(doctors),
        "available_nurses_count": len([n for n in nurses if n["status"] == "Available"]),
        "total_nurses_count": len(nurses),
        "current_emergency_patients": er_res["occupied_beds"],
        "total_admitted_patients": len([b for b in all_beds if b["status"] == "Occupied"]),
        "pending_ai_reviews": pending_reviews,
        "notifications": notifications,
        "recent_monitored_patients": patients,
        "triage_queue": triage,
        "admissions_history": admissions
    }

@app.get("/api/hospital/doctors")
def get_doctors(department: str = None, status: str = None):
    query = "SELECT * FROM doctors WHERE 1=1"
    params = []
    if department and department != "All":
        query += " AND department = ?"
        params.append(department)
    if status and status != "All":
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY department ASC, status ASC"
    doctors = db.execute_query(query, tuple(params))

    # Enrich local doctors with FHIR Practitioner/PractitionerRole directory metadata (cached)
    fhir_prac = fhir_service.get_practitioners()
    fhir_items = fhir_prac.get("items", [])
    for idx, doc in enumerate(doctors):
        ref = fhir_items[idx % len(fhir_items)] if fhir_items else None
        doc["fhir_id"] = ref["fhir_id"] if ref else f"local-{doc['id']}"
        doc["fhir_role"] = ref.get("role", doc.get("designation")) if ref else doc.get("designation")
        doc["fhir_source"] = fhir_prac.get("source", "Local DB")
        doc["availability_source"] = "Local Hospital DB (Simulated)"
    return doctors

@app.get("/api/hospital/departments")
def get_departments():
    depts = [
        {"name": "Cardiology", "head": "Dr. Elena Vance", "wing": "Wing C - 3rd Floor", "status": "Operational", "active_cases": 18},
        {"name": "Neurology", "head": "Dr. Arthur Pendelton", "wing": "Wing B - 2nd Floor", "status": "Operational", "active_cases": 14},
        {"name": "Pulmonology & Critical Care", "head": "Dr. Aisha Rahman", "wing": "ICU Block A", "status": "High Occupancy", "active_cases": 24},
        {"name": "Emergency Medicine", "head": "Dr. David Chen", "wing": "Ground Floor Trauma Bay", "status": "Surge Ready", "active_cases": 22},
        {"name": "Orthopedics", "head": "Dr. Sarah Jenkins", "wing": "Wing D - 1st Floor", "status": "Operational", "active_cases": 16},
        {"name": "General Medicine", "head": "Dr. Robert Miller", "wing": "Inpatient Block", "status": "Operational", "active_cases": 45},
        {"name": "Nephrology", "head": "Dr. Tariq Al-Mansoor", "wing": "Dialysis Annex", "status": "Operational", "active_cases": 12},
        {"name": "Pediatrics", "head": "Dr. Maya Lin", "wing": "Children's Pavilion", "status": "Operational", "active_cases": 15},
    ]
    return depts

@app.post("/api/hospital/simulate")
def run_hospital_simulation(scenario: SimulationScenario):
    resources = db.execute_query("SELECT * FROM hospital_resources")
    results = simulation_engine.run_simulation(resources, scenario.model_dump())
    return results

@app.get("/api/hospital/forecast")
def get_resource_forecast():
    resources = db.execute_query("SELECT * FROM hospital_resources")
    # Count how many patients currently have elevated/critical alerts
    risk_query = db.execute_query("SELECT COUNT(*) as c FROM vitals_log WHERE risk_level IN ('Elevated', 'Critical')")
    active_risk = risk_query[0]["c"] if risk_query else 1
    return forecasting_engine.generate_forecast(resources, active_risk_patients=min(8, active_risk))

@app.post("/api/hospital/compare-scenarios")
def compare_hospital_scenarios(scenario: SimulationScenario):
    resources = db.execute_query("SELECT * FROM hospital_resources")
    return simulation_engine.compare_scenarios(resources, scenario.model_dump())

@app.post("/api/hospital/integrate-patient")
def integrate_patient_decision_support(patient_id: str = "P-101"):
    """
    Loophole 6: Integrated Risk-to-Resource Bridge.
    Connects Patient Twin alert directly with current Hospital Twin capacity
    to generate clinical decision-support recommendations without autonomous assignment.
    """
    patient_res = db.execute_query("SELECT * FROM patients WHERE id = ?", (patient_id,))
    vitals_res = db.execute_query("SELECT * FROM vitals_log WHERE patient_id = ? ORDER BY timestamp DESC LIMIT 1", (patient_id,))
    resources = db.execute_query("SELECT * FROM hospital_resources")
    
    if not patient_res or not vitals_res:
        raise HTTPException(status_code=404, detail="Patient record not found")

    p = patient_res[0]
    v = vitals_res[0]
    res_map = {r["category"]: dict(r) for r in resources}
    icu = res_map.get("ICU", {"total_beds": 24, "occupied_beds": 18})
    gen = res_map.get("General Ward", {"total_beds": 120, "occupied_beds": 86})

    icu_free = max(0, icu["total_beds"] - icu["occupied_beds"])
    gen_free = max(0, gen["total_beds"] - gen["occupied_beds"])

    risk_level = v.get("risk_level", "Normal")
    recommendation = {}

    if risk_level == "Critical":
        recommendation = {
            "triage_priority": "Immediate Level 1 Triage",
            "recommended_unit": "Intensive Care Unit (ICU)",
            "available_beds_in_unit": icu_free,
            "oxygen_requirement": "High-Flow O2 / Ventilator Standby",
            "assigned_lead_physician": "Dr. Aisha Rahman (Critical Care Lead)",
            "action_plan": f"Patient exhibiting critical deterioration ({v.get('heart_rate')} bpm, SpO2 {v.get('spo2')}%). ICU has {icu_free} free beds. Alert nursing station for priority transfer."
        }
    elif risk_level == "Elevated":
        recommendation = {
            "triage_priority": "Urgent Level 2 Triage",
            "recommended_unit": "High Dependency Unit (HDU) / Step-Down Ward",
            "available_beds_in_unit": gen_free,
            "oxygen_requirement": "Nasal Cannula 2-4 L/min",
            "assigned_lead_physician": "Dr. Elena Vance (Cardiology Specialist)",
            "action_plan": f"Patient shows baseline drift and tachycardia. General ward has {gen_free} free beds. Recommend telemetry-equipped bed 204."
        }
    else:
        recommendation = {
            "triage_priority": "Standard Monitoring",
            "recommended_unit": "Ambulatory Outpatient / General Telemetry",
            "available_beds_in_unit": gen_free,
            "oxygen_requirement": "Ambient Room Air",
            "assigned_lead_physician": "Dr. Robert Miller (Internal Medicine)",
            "action_plan": "Vitals stable within baseline physiological envelope. Continue routine digital twin monitoring."
        }

    # Log security audit trail
    security_module.log_audit_event("Doctor", "twin_system_bridge", "INTEGRATE_PATIENT_RISK_TO_RESOURCE", f"Patient {patient_id} evaluated against hospital resources")

    return {
        "patient": {"id": p["id"], "name": p["name"], "risk_level": risk_level, "risk_score": v.get("risk_score")},
        "latest_vitals": {"hr": v.get("heart_rate"), "spo2": v.get("spo2"), "temp": v.get("temperature"), "bp": f"{v.get('bp_systolic')}/{v.get('bp_diastolic')}"},
        "decision_support_routing": recommendation,
        "disclaimer": "Decision support for authorized medical staff. Does not autonomously route or admit patients."
    }

@app.get("/api/system/test-suite")
def run_system_validation_suite():
    return test_suite.run_all_tests()

@app.get("/api/system/calibration")
def get_sensor_calibration():
    return sensor_calibration.get_calibration_status()

@app.get("/api/system/audit-logs")
def get_security_audit_logs():
    return security_module.get_audit_logs(limit=25)


# ----------------- Interactive Bed Management & Admission Workflow -----------------

@app.get("/api/hospital/beds")
def get_hospital_beds(ward_type: str = "All", status: str = "All", search: str = ""):
    all_beds = db.execute_query("SELECT * FROM beds ORDER BY id ASC")
    filtered = all_beds
    if ward_type and ward_type != "All":
        filtered = [b for b in filtered if b["ward_type"].lower() == ward_type.lower()]
    if status and status != "All":
        filtered = [b for b in filtered if b["status"].lower() == status.lower()]
    if search and search.strip():
        q = search.strip().lower()
        filtered = [
            b for b in filtered
            if q in (b["id"] or "").lower()
            or q in (b["ward_type"] or "").lower()
            or q in (b["patient_name"] or "").lower()
            or q in (b["patient_condition"] or "").lower()
            or q in (b["assigned_doctor_name"] or "").lower()
        ]
    return {
        "beds": filtered,
        "summary": _bed_summary_for_ward(filtered),
        "all_summary": _bed_summary_for_ward(all_beds),
        "icu_summary": _bed_summary_for_ward([b for b in all_beds if b["ward_type"] == "ICU"]),
        "general_summary": _bed_summary_for_ward([b for b in all_beds if b["ward_type"] == "General Ward"]),
    }


@app.post("/api/hospital/beds")
def create_hospital_bed(payload: BedCreateInput):
    bed_id = payload.bed_id.strip().upper()
    if not bed_id:
        raise HTTPException(status_code=400, detail="Bed ID is required.")
    valid_cats = [c["name"] for c in db.execute_query("SELECT name FROM bed_categories")]
    if not valid_cats:
        valid_cats = ["ICU", "General Ward", "Private", "AC Ward"]
    if payload.ward_type not in valid_cats:
        raise HTTPException(status_code=400, detail=f"Ward type must be one of: {', '.join(valid_cats)}.")
    if payload.status not in ("Available", "Reserved", "Maintenance"):
        raise HTTPException(status_code=400, detail="Initial status must be Available, Reserved, or Maintenance.")
    existing = db.execute_query("SELECT id FROM beds WHERE id = ?", (bed_id,))
    if existing:
        raise HTTPException(status_code=409, detail=f"Bed {bed_id} already exists.")
    floor = payload.floor_location or f"{payload.ward_type} Wing"
    db.execute_non_query(
        "INSERT INTO beds (id, ward_type, floor_location, status) VALUES (?, ?, ?, ?)",
        (bed_id, payload.ward_type, floor, payload.status)
    )
    sync_hospital_resources()
    security_module.log_audit_event("ADMIN", "hospital_admin", "CREATE_BED", f"Added bed {bed_id} ({payload.ward_type})")
    return {"success": True, "bed_id": bed_id}


@app.get("/api/hospital/bed-categories")
def get_bed_categories():
    cats = db.execute_query("SELECT * FROM bed_categories ORDER BY rowid ASC")
    all_beds = db.execute_query("SELECT * FROM beds")
    return [
        {**c, **_bed_summary_for_ward([b for b in all_beds if b["ward_type"].lower() == c["name"].lower()])}
        for c in cats
    ]


@app.post("/api/hospital/bed-categories")
def create_bed_category(payload: BedCategoryCreate):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Category name is required.")
    existing = db.execute_query("SELECT id FROM bed_categories WHERE LOWER(name) = LOWER(?)", (name,))
    if existing:
        raise HTTPException(status_code=409, detail=f"Bed category '{name}' already exists.")
    cat_id = f"cat-{name.lower().replace(' ', '-')}"
    db.execute_non_query(
        "INSERT INTO bed_categories (id, name, description, daily_rate, acuity_level) VALUES (?, ?, ?, ?, ?)",
        (cat_id, name, payload.description or f"{name} inpatient beds", payload.daily_rate, payload.acuity_level)
    )
    security_module.log_audit_event("ADMIN", "hospital_admin", "CREATE_BED_CATEGORY", f"Created category {name}")
    return {"success": True, "id": cat_id, "name": name}


@app.delete("/api/hospital/bed-categories/{cat_id}")
def delete_bed_category(cat_id: str):
    rows = db.execute_query("SELECT * FROM bed_categories WHERE id = ?", (cat_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Bed category not found.")
    name = rows[0]["name"]
    occ = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = ? AND status = 'Occupied'", (name,))[0]["c"]
    if occ > 0:
        raise HTTPException(status_code=400, detail=f"Cannot remove category '{name}' while {occ} bed(s) are occupied.")
    db.execute_non_query("DELETE FROM beds WHERE ward_type = ?", (name,))
    db.execute_non_query("DELETE FROM bed_categories WHERE id = ?", (cat_id,))
    sync_hospital_resources()
    return {"success": True, "deleted": name}


@app.post("/api/hospital/beds/check-suitability")
def check_bed_suitability(payload: BedSuitabilityInput):
    rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (payload.bed_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Bed not found.")
    bed = rows[0]
    if bed["status"] != "Available":
        return {"suitable": False, "requires_approval": True, "warning": f"Bed {bed['id']} is currently {bed['status']} and unavailable for allocation."}

    if payload.severity_level == "Critical" and bed["ward_type"] != "ICU":
        return {
            "suitable": False,
            "requires_approval": True,
            "warning": f"CLINICAL SUITABILITY WARNING: Patient is assessed as Critical, but {bed['id']} is a {bed['ward_type']} bed without ICU life-support/1:1 monitoring. Authorized medical staff approval is required."
        }
    return {"suitable": True, "requires_approval": False, "warning": None}


@app.patch("/api/hospital/beds/{bed_id}/status")
def update_bed_status(bed_id: str, payload: BedStatusUpdate):
    rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (bed_id,))
    if not rows:
        raise HTTPException(status_code=404, detail=f"Bed {bed_id} not found.")
    bed = rows[0]
    if bed["status"] == "Occupied":
        raise HTTPException(status_code=400, detail=f"Bed {bed_id} is currently Occupied. Discharge or transfer the patient first.")
    if payload.status not in ("Available", "Reserved", "Maintenance"):
        raise HTTPException(status_code=400, detail="Status must be Available, Reserved, or Maintenance.")
    db.execute_non_query(
        "UPDATE beds SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (payload.status, bed_id)
    )
    sync_hospital_resources()
    security_module.log_audit_event("Hospital Admin", payload.staff_username or "hospital_admin", "UPDATE_BED_STATUS", f"{bed_id} -> {payload.status}")
    return {"success": True, "bed_id": bed_id, "status": payload.status}


@app.delete("/api/hospital/beds/{bed_id}")
def delete_hospital_bed(bed_id: str):
    rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (bed_id,))
    if not rows:
        raise HTTPException(status_code=404, detail=f"Bed {bed_id} not found.")
    if rows[0]["status"] == "Occupied":
        raise HTTPException(status_code=400, detail=f"Cannot delete occupied bed {bed_id}. Discharge the patient first.")
    db.execute_non_query("DELETE FROM beds WHERE id = ?", (bed_id,))
    sync_hospital_resources()
    security_module.log_audit_event("Hospital Admin", "hospital_admin", "DELETE_BED", f"Removed bed {bed_id}")
    return {"success": True, "bed_id": bed_id}


@app.get("/api/hospital/nurses")
def get_nurses(ward: str = "All"):
    if ward and ward != "All":
        return db.execute_query("SELECT * FROM nurses WHERE ward = ? ORDER BY id ASC", (ward,))
    return db.execute_query("SELECT * FROM nurses ORDER BY ward ASC, id ASC")


@app.get("/api/hospital/admissions")
def get_admissions_history():
    return db.execute_query("SELECT * FROM admissions_history ORDER BY id DESC LIMIT 50")


@app.post("/api/hospital/assess-patient")
def assess_patient_for_bed(data: PatientAssessmentInput):
    """
    Smart Bed Recommendation & AI Severity Assessment (Decision-Support Simulation).
    Classifies patient into Critical (ICU), Moderate (General Ward), or Stable (Regular Monitoring).
    """
    score = 0
    reasons = []

    # Physiological scoring
    if data.spo2 < 90:
        score += 45
        reasons.append(f"Severe hypoxemia (SpO2 {data.spo2}% < 90%)")
    elif data.spo2 < 94:
        score += 22
        reasons.append(f"Borderline low oxygen saturation (SpO2 {data.spo2}%)")

    if data.heart_rate > 125 or data.heart_rate < 45:
        score += 35
        reasons.append(f"Severe heart rate abnormality ({data.heart_rate} bpm)")
    elif data.heart_rate > 105 or data.heart_rate < 55:
        score += 18
        reasons.append(f"Elevated/abnormal heart rate ({data.heart_rate} bpm)")

    if data.bp_systolic >= 180 or data.bp_systolic < 85 or data.bp_diastolic >= 115:
        score += 35
        reasons.append(f"Critical blood pressure ({data.bp_systolic}/{data.bp_diastolic} mmHg)")
    elif data.bp_systolic >= 145 or data.bp_systolic < 95:
        score += 15
        reasons.append(f"Elevated/borderline blood pressure ({data.bp_systolic}/{data.bp_diastolic} mmHg)")

    if data.temperature >= 39.2 or data.temperature < 35.0:
        score += 22
        reasons.append(f"High fever / hypothermia ({data.temperature}°C)")
    elif data.temperature >= 37.8:
        score += 10
        reasons.append(f"Mild fever ({data.temperature}°C)")

    text = f"{data.symptoms} {data.condition}".lower()
    critical_kw = ["chest pain", "stroke", "unconscious", "sepsis", "severe", "respiratory distress", "cardiac arrest", "trauma", "hemorrhage", "shortness of breath"]
    moderate_kw = ["fever", "fracture", "pneumonia", "infection", "asthma", "dizziness", "dehydration", "cough", "pain"]
    if any(k in text for k in critical_kw):
        score += 25
        reasons.append("High-acuity symptom / condition keyword detected")
    elif any(k in text for k in moderate_kw):
        score += 12
        reasons.append("Moderate acute symptom requiring inpatient monitoring")

    if data.emergency_severity == "High":
        score += 25
        reasons.append("High emergency triage priority selected")
    elif data.emergency_severity == "Medium":
        score += 12

    score = min(100, score)

    if score >= 45 or data.emergency_severity == "High":
        severity_level = "Critical"
        recommended_ward = "ICU"
        bed_tier_order = ["ICU", "Private", "AC Ward", "General Ward"]
        emergency_priority = "Immediate Level 1 (Emergency)"
        classification_label = "Critical – ICU life-support & 1:1 telemetry required"
        summary_reason = "Patient parameters indicate potentially critical abnormalities requiring immediate clinical assessment and continuous ICU monitoring: " + ("; ".join(reasons) if reasons else "High acuity clinical profile.")
    elif score >= 30:
        severity_level = "Elevated"
        recommended_ward = "Private"
        bed_tier_order = ["Private", "AC Ward", "ICU", "General Ward"]
        emergency_priority = "High-Moderate Level 2A (Dedicated Telemetry)"
        classification_label = "Elevated – Private telemetry suite / step-down care"
        summary_reason = "Significant physiological stress indicators warrant dedicated single-occupancy telemetry monitoring: " + ("; ".join(reasons) if reasons else "Elevated acuity clinical profile.")
    elif score >= 18 or data.emergency_severity == "Medium":
        severity_level = "Moderate"
        recommended_ward = "AC Ward"
        bed_tier_order = ["AC Ward", "General Ward", "Private", "ICU"]
        emergency_priority = "Urgent Level 2B"
        classification_label = "Moderate – AC / General ward observation"
        summary_reason = "Moderate inpatient care indicators: " + ("; ".join(reasons) if reasons else "Requires structured inpatient observation.")
    else:
        severity_level = "Stable"
        recommended_ward = "General Ward"
        bed_tier_order = ["General Ward", "AC Ward", "Private"]
        emergency_priority = "Standard Level 3"
        classification_label = "Stable – Standard General Ward monitoring"
        summary_reason = "Vitals are within stable tolerances. General Ward regular monitoring bed recommended if admission is elected."

    # Determine preliminary AI diagnosis, specialization, department & care pathway
    if any(k in text for k in ["chest", "cardiac", "heart", "arrhythmia", "hypertension", "palpitation", "angina"]) or data.bp_systolic >= 170:
        prelim_dx = "Suspected Acute Cardiovascular / Coronary Distress (Preliminary AI Screening)"
        rec_spec = "Cardiologist"
        rec_dept = "Cardiology"
        care_pathway = "Immediate 12-lead ECG, troponin panel, continuous cardiac telemetry, Cardiology consult."
    elif any(k in text for k in ["breath", "spo2", "lung", "respiratory", "asthma", "copd", "pneumonia", "hypox", "cough", "wheez"]) or data.spo2 < 92:
        prelim_dx = "Suspected Acute Respiratory Compromise / Hypoxemia (Preliminary AI Screening)"
        rec_spec = "Pulmonologist"
        rec_dept = "Pulmonology"
        care_pathway = "Continuous pulse oximetry, ABG analysis, chest radiograph, supplemental oxygen / BiPAP readiness."
    elif any(k in text for k in ["stroke", "neuro", "seizure", "migraine", "dizzy", "unconscious", "confusion", "numbness", "tremor"]):
        prelim_dx = "Suspected Acute Neurological Event (Preliminary AI Screening)"
        rec_spec = "Neurologist"
        rec_dept = "Neurology"
        care_pathway = "Immediate neurological exam, CT/MRI brain imaging, neuro-observation protocol."
    elif any(k in text for k in ["kidney", "renal", "urine", "flank", "dialysis"]):
        prelim_dx = "Suspected Acute Renal / Urinary Dysfunction (Preliminary AI Screening)"
        rec_spec = "Nephrologist"
        rec_dept = "Nephrology"
        care_pathway = "Renal function panel (BUN/Creatinine), urinalysis, electrolyte monitoring, Nephrology consult."
    elif any(k in text for k in ["fracture", "bone", "spine", "ortho", "joint"]):
        prelim_dx = "Suspected Musculoskeletal / Orthopedic Trauma (Preliminary AI Screening)"
        rec_spec = "Orthopedic Specialist"
        rec_dept = "Orthopedics"
        care_pathway = "Targeted X-ray imaging, limb immobilization, analgesia, Orthopedic evaluation."
    elif data.heart_rate >= 125 and severity_level == "Critical":
        prelim_dx = "Suspected Acute Tachyarrhythmia / Hemodynamic Instability (Preliminary AI Screening)"
        rec_spec = "Cardiologist"
        rec_dept = "Cardiology"
        care_pathway = "Immediate ECG, cardiac enzyme panel, continuous telemetry monitoring."
    else:
        prelim_dx = "Acute Systemic / Febrile Observation Needed (Preliminary AI Screening)"
        rec_spec = "General Physician"
        rec_dept = "General Medicine"
        care_pathway = "CBC, metabolic panel, vital sign trending, supportive hydration & physician evaluation."

    # Recommend a hospital bed ONLY in serious conditions (Critical or Elevated) based on vitals, symptoms, and AI review
    is_serious = severity_level in ("Critical", "Elevated")
    rec_bed_id = None
    if is_serious:
        for tier_ward in bed_tier_order:
            rec_bed_rows = db.execute_query(
                "SELECT id, ward_type FROM beds WHERE ward_type = ? AND status = 'Available' ORDER BY id ASC LIMIT 1",
                (tier_ward,)
            )
            if rec_bed_rows:
                rec_bed_id = rec_bed_rows[0]["id"]
                recommended_ward = rec_bed_rows[0]["ward_type"]
                break
    else:
        recommended_ward = "No Bed Required (Outpatient / Monitoring)"
        summary_reason = (
            f"Vitals, symptoms, and AI review classify this case as {severity_level} (not a serious inpatient emergency). "
            "No hospital bed is recommended; outpatient consultation or routine monitoring is advised."
        )

    doc_rec_res = recommend_doctors(DoctorRecommendInput(
        ward_type=recommended_ward,
        condition=data.condition or "",
        symptoms=data.symptoms,
        severity_level=severity_level,
        recommended_department=rec_dept,
        preliminary_diagnosis=prelim_dx
    ))
    top_doc = doc_rec_res.get("top_pick")

    abnormal_str = "; ".join(reasons) if reasons else "No critical vital abnormalities detected"

    # Persist AI Assessment in database (separate from Doctor's final diagnosis)
    assessment_id = db.execute_non_query("""
        INSERT INTO ai_assessments
        (patient_name, age, gender, heart_rate, spo2, bp_systolic, bp_diastolic, temperature, symptoms,
         preliminary_diagnosis, abnormal_parameters, severity_level, emergency_priority,
         recommended_specialization, recommended_department, recommended_care_pathway,
         recommended_bed_id, recommended_bed_category, recommended_doctor_id, recommended_doctor_name, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Review')
    """, (
        data.patient_name, data.age, data.gender, data.heart_rate, data.spo2,
        data.bp_systolic, data.bp_diastolic, data.temperature, data.symptoms,
        prelim_dx, abnormal_str, severity_level, emergency_priority,
        rec_spec, rec_dept, care_pathway,
        rec_bed_id, recommended_ward, top_doc["id"] if top_doc else None, top_doc["name"] if top_doc else None
    ))

    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES ('review', ?, ?, 'DOCTOR')",
        ("AI Diagnosis Awaiting Review", f"Preliminary AI assessment for {data.patient_name} ({severity_level}) is awaiting physician review.")
    )

    avail_icu = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = 'ICU' AND status = 'Available'")[0]["c"]
    avail_gw = db.execute_query("SELECT COUNT(*) as c FROM beds WHERE ward_type = 'General Ward' AND status = 'Available'")[0]["c"]

    return {
        "assessment_id": assessment_id,
        "severity_level": severity_level,
        "severity_score": score,
        "emergency_priority": emergency_priority,
        "classification_label": classification_label,
        "preliminary_diagnosis": prelim_dx,
        "abnormal_parameters": abnormal_str,
        "recommended_specialization": rec_spec,
        "recommended_department": rec_dept,
        "recommended_care_pathway": care_pathway,
        "recommended_ward": recommended_ward,
        "recommended_bed_id": rec_bed_id,
        "bed_recommended": is_serious,
        "recommended_doctor": top_doc,
        "reason": summary_reason,
        "reasons_list": reasons,
        "available_beds": {"ICU": avail_icu, "General Ward": avail_gw},
        "disclaimer": "Preliminary AI assessment (decision-support simulation only) — NOT a confirmed medical diagnosis. Final diagnosis and bed allocation require authorized medical staff approval."
    }


@app.post("/api/hospital/recommend-doctors")
def recommend_doctors(req: DoctorRecommendInput):
    """
    AI Doctor Recommendation Engine:
    Ranks ONLY available ('On Duty' or 'On Call') doctors from the AI-chosen department
    based on patient vitals, symptoms, preliminary AI diagnosis, workload, and shift.
    """
    doctors = db.execute_query("SELECT * FROM doctors")
    text = f"{req.condition} {req.symptoms} {req.preliminary_diagnosis or ''}".lower()

    # Determine target department from explicit AI department or symptom/diagnosis keywords
    preferred_depts = []
    if req.recommended_department:
        preferred_depts.append(req.recommended_department)
    if any(k in text for k in ["chest", "cardiac", "heart", "arrhythmia", "hypertension", "bp", "palpitation", "coronary"]):
        if "Cardiology" not in preferred_depts: preferred_depts.append("Cardiology")
    if any(k in text for k in ["stroke", "neuro", "seizure", "headache", "migraine", "dizzy", "unconscious", "brain"]):
        if "Neurology" not in preferred_depts: preferred_depts.append("Neurology")
    if any(k in text for k in ["breath", "spo2", "lung", "respiratory", "asthma", "copd", "pneumonia", "hypox", "sepsis", "icu"]):
        if "Pulmonology" not in preferred_depts: preferred_depts.append("Pulmonology")
    if any(k in text for k in ["trauma", "accident", "bleed", "emergency", "shock", "acute"]):
        if "Emergency Medicine" not in preferred_depts: preferred_depts.append("Emergency Medicine")
    if any(k in text for k in ["fracture", "bone", "spine", "joint", "ortho"]):
        if "Orthopedics" not in preferred_depts: preferred_depts.append("Orthopedics")
    if any(k in text for k in ["kidney", "renal", "dialysis", "urine"]):
        if "Nephrology" not in preferred_depts: preferred_depts.append("Nephrology")
    if any(k in text for k in ["fever", "infection", "diabetes", "cough", "dehydration", "general"]):
        if "General Medicine" not in preferred_depts: preferred_depts.append("General Medicine")

    if not preferred_depts:
        preferred_depts = ["General Medicine"] if req.ward_type == "General Ward" else ["Pulmonology", "Cardiology"]

    primary_dept = preferred_depts[0]
    recommended = []
    unavailable = []

    # Strictly filter to available doctors in the AI-chosen primary department first
    dept_available = [d for d in doctors if d["department"] == primary_dept and d["status"] in ("On Duty", "On Call")]
    candidate_pool = dept_available if dept_available else [d for d in doctors if d["status"] in ("On Duty", "On Call")]

    for d in doctors:
        if d["status"] not in ("On Duty", "On Call"):
            unavailable.append(d)

    for d in candidate_pool:
        score = 0
        reasons = []
        dept = d["department"]
        workload = d.get("current_patients") or 0

        if dept == primary_dept:
            score += 60
            reasons.append(f"{dept} specialist matched to AI assessment")
        elif dept in preferred_depts:
            score += 40
            reasons.append(f"{dept} specialist")

        if d["status"] == "On Duty":
            score += 20
            reasons.append("Currently On Duty")
        else:
            score += 8
            reasons.append("Available On Call")

        workload_bonus = max(0, 20 - (workload * 4))
        score += workload_bonus
        reasons.append(f"{workload} active patients")

        exp = d.get("experience_years") or 5
        score += min(15, exp // 2)

        recommended.append({
            **d,
            "fhir_source": "HAPI FHIR + Local Schedule",
            "match_score": score,
            "recommendation_reason": " • ".join(reasons[:3])
        })

    recommended.sort(key=lambda x: (-x["match_score"], x.get("current_patients", 0)))
    fhir_prac_meta = fhir_service.get_practitioners()
    return {
        "recommended_department": primary_dept,
        "recommended_doctors": recommended,
        "top_pick": recommended[0] if recommended else None,
        "unavailable_count": len(unavailable),
        "fhir_directory_source": fhir_prac_meta.get("source"),
        "availability_source": "Local SQLite DB (Real-time schedule & workload)"
    }


@app.post("/api/hospital/admit")
def admit_patient(payload: AdmitPatientInput):
    if not payload.auth_confirmed:
        raise HTTPException(status_code=403, detail="Authorized medical staff confirmation is required.")

    # 1. Verify bed exists and is Available (prevent double allocation)
    bed_rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (payload.bed_id,))
    if not bed_rows:
        raise HTTPException(status_code=404, detail=f"Bed {payload.bed_id} not found.")
    bed = bed_rows[0]
    if bed["status"] != "Available":
        raise HTTPException(status_code=409, detail=f"Bed {payload.bed_id} is {bed['status']} and cannot be double-allocated.")

    # 2. Verify doctor exists and is available
    doc_rows = db.execute_query("SELECT * FROM doctors WHERE id = ?", (payload.doctor_id,))
    if not doc_rows:
        raise HTTPException(status_code=404, detail="Selected doctor not found.")
    doc = doc_rows[0]
    if doc["status"] not in ("On Duty", "On Call"):
        raise HTTPException(status_code=400, detail=f"{doc['name']} is currently {doc['status']} and cannot be assigned.")

    # 3. Assign nurse
    nurse_name = payload.nurse_name
    if not nurse_name:
        nurses = db.execute_query("SELECT name FROM nurses WHERE ward = ? AND status = 'Available' LIMIT 1", (bed["ward_type"],))
        if not nurses:
            nurses = db.execute_query("SELECT name FROM nurses LIMIT 1")
        nurse_name = nurses[0]["name"] if nurses else "Nurse On Duty"

    today = datetime.now().strftime("%Y-%m-%d")
    est_days = 4 if bed["ward_type"] == "ICU" else 3
    est_discharge = (datetime.now() + __import__("datetime").timedelta(days=est_days)).strftime("%Y-%m-%d")

    # 4. Update bed to Occupied
    db.execute_non_query("""
        UPDATE beds SET
            status = 'Occupied',
            patient_name = ?,
            patient_age = ?,
            patient_gender = ?,
            patient_condition = ?,
            severity_level = ?,
            assigned_doctor_id = ?,
            assigned_doctor_name = ?,
            assigned_nurse = ?,
            admitted_at = ?,
            est_discharge = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (
        payload.patient_name, payload.age, payload.gender, payload.condition or payload.symptoms,
        payload.severity_level, doc["id"], doc["name"], nurse_name, today, est_discharge, payload.bed_id
    ))

    # 5. Increment doctor patient count
    db.execute_non_query("UPDATE doctors SET current_patients = COALESCE(current_patients, 0) + 1 WHERE id = ?", (doc["id"],))

    # 6. Insert admission history & triage queue
    db.execute_non_query("""
        INSERT INTO admissions_history
        (patient_name, age, gender, symptoms, heart_rate, spo2, bp_systolic, bp_diastolic, temperature, condition, severity_level, recommended_ward, bed_id, doctor_id, doctor_name, nurse_name, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Admitted', ?)
    """, (
        payload.patient_name, payload.age, payload.gender, payload.symptoms,
        payload.heart_rate, payload.spo2, payload.bp_systolic, payload.bp_diastolic, payload.temperature,
        payload.condition or payload.symptoms, payload.severity_level, bed["ward_type"],
        payload.bed_id, doc["id"], doc["name"], nurse_name, f"Authorized by {payload.staff_username}"
    ))

    triage_cat = "Critical (Red)" if payload.severity_level == "Critical" else ("Urgent (Yellow)" if payload.severity_level == "Moderate" else "Standard (Green)")
    db.execute_non_query("""
        INSERT INTO triage_queue (patient_name, age, primary_symptom, triage_category, assigned_ward, assigned_bed, status)
        VALUES (?, ?, ?, ?, ?, ?, 'Admitted')
    """, (payload.patient_name, payload.age, payload.symptoms, triage_cat, bed["ward_type"], payload.bed_id))

    db.execute_non_query(
        "INSERT INTO bed_assignments (bed_id, patient_name, ward_type, assigned_by, status) VALUES (?, ?, ?, ?, 'Active')",
        (payload.bed_id, payload.patient_name, bed["ward_type"], payload.staff_username)
    )
    db.execute_non_query(
        "INSERT INTO doctor_assignments (doctor_id, doctor_name, patient_name, bed_id, assigned_by, status) VALUES (?, ?, ?, ?, ?, 'Active')",
        (doc["id"], doc["name"], payload.patient_name, payload.bed_id, payload.staff_username)
    )
    notif_type = "emergency" if payload.severity_level == "Critical" else "assignment"
    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES (?, ?, ?, 'ALL')",
        (notif_type, f"{'Emergency ' if payload.severity_level == 'Critical' else ''}Patient Assigned", f"{payload.patient_name} admitted to {payload.bed_id} ({bed['ward_type']}) under {doc['name']}.")
    )

    sync_hospital_resources()
    security_module.log_audit_event("Hospital Admin", payload.staff_username, "ADMIT_PATIENT", f"Admitted {payload.patient_name} to {payload.bed_id} under {doc['name']}")

    return {
        "success": True,
        "bed_id": payload.bed_id,
        "ward_type": bed["ward_type"],
        "doctor_name": doc["name"],
        "nurse_name": nurse_name
    }


@app.post("/api/hospital/beds/{bed_id}/transfer")
def transfer_patient_bed(bed_id: str, payload: TransferBedInput):
    if not payload.auth_confirmed:
        raise HTTPException(status_code=403, detail="Authorized staff approval is required for bed transfer.")

    src_rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (bed_id,))
    tgt_rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (payload.target_bed_id,))
    if not src_rows or not tgt_rows:
        raise HTTPException(status_code=404, detail="Source or target bed not found.")
    src = src_rows[0]
    tgt = tgt_rows[0]

    if src["status"] != "Occupied":
        raise HTTPException(status_code=400, detail=f"Source bed {bed_id} is not occupied.")
    if tgt["status"] != "Available":
        raise HTTPException(status_code=409, detail=f"Target bed {payload.target_bed_id} is {tgt['status']} and unavailable.")

    doc_id = src["assigned_doctor_id"]
    doc_name = src["assigned_doctor_name"]
    if payload.new_doctor_id and payload.new_doctor_id != doc_id:
        new_doc_rows = db.execute_query("SELECT * FROM doctors WHERE id = ?", (payload.new_doctor_id,))
        if not new_doc_rows or new_doc_rows[0]["status"] not in ("On Duty", "On Call"):
            raise HTTPException(status_code=400, detail="Selected replacement doctor is unavailable.")
        if doc_id:
            db.execute_non_query("UPDATE doctors SET current_patients = MAX(0, COALESCE(current_patients, 1) - 1) WHERE id = ?", (doc_id,))
        doc_id = new_doc_rows[0]["id"]
        doc_name = new_doc_rows[0]["name"]
        db.execute_non_query("UPDATE doctors SET current_patients = COALESCE(current_patients, 0) + 1 WHERE id = ?", (doc_id,))

    new_sev = "Critical" if tgt["ward_type"] == "ICU" else "Moderate"
    db.execute_non_query("""
        UPDATE beds SET
            status = 'Occupied',
            patient_name = ?, patient_age = ?, patient_gender = ?,
            patient_condition = ?, severity_level = ?,
            assigned_doctor_id = ?, assigned_doctor_name = ?, assigned_nurse = ?,
            admitted_at = ?, est_discharge = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (
        src["patient_name"], src["patient_age"], src["patient_gender"],
        src["patient_condition"], new_sev,
        doc_id, doc_name, src["assigned_nurse"],
        src["admitted_at"], src["est_discharge"], tgt["id"]
    ))

    # Release source bed
    db.execute_non_query("""
        UPDATE beds SET
            status = 'Available',
            patient_name = NULL, patient_age = NULL, patient_gender = NULL,
            patient_condition = NULL, severity_level = NULL,
            assigned_doctor_id = NULL, assigned_doctor_name = NULL, assigned_nurse = NULL,
            admitted_at = NULL, est_discharge = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (src["id"],))

    # Log transfer in admissions_history
    db.execute_non_query("""
        INSERT INTO admissions_history (patient_name, age, gender, condition, severity_level, recommended_ward, bed_id, doctor_id, doctor_name, nurse_name, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Transferred', ?)
    """, (
        src["patient_name"], src["patient_age"], src["patient_gender"],
        src["patient_condition"], new_sev, tgt["ward_type"], tgt["id"],
        doc_id, doc_name, src["assigned_nurse"], f"Transferred from {src['id']} to {tgt['id']}: {payload.reason}"
    ))

    sync_hospital_resources()
    security_module.log_audit_event("Hospital Admin", payload.staff_username, "TRANSFER_BED", f"{src['patient_name']}: {src['id']} -> {tgt['id']}")
    return {"success": True, "from_bed": src["id"], "to_bed": tgt["id"]}


@app.post("/api/hospital/beds/{bed_id}/discharge")
def discharge_patient_bed(bed_id: str, payload: DischargeBedInput):
    if not payload.auth_confirmed:
        raise HTTPException(status_code=403, detail="Authorized staff approval is required for discharge.")

    rows = db.execute_query("SELECT * FROM beds WHERE id = ?", (bed_id,))
    if not rows:
        raise HTTPException(status_code=404, detail=f"Bed {bed_id} not found.")
    bed = rows[0]
    if bed["status"] != "Occupied":
        raise HTTPException(status_code=400, detail=f"Bed {bed_id} is not currently occupied.")

    if bed["assigned_doctor_id"]:
        db.execute_non_query(
            "UPDATE doctors SET current_patients = MAX(0, COALESCE(current_patients, 1) - 1) WHERE id = ?",
            (bed["assigned_doctor_id"],)
        )

    db.execute_non_query("""
        UPDATE admissions_history
        SET status = 'Discharged', discharged_at = CURRENT_TIMESTAMP, notes = ?
        WHERE bed_id = ? AND patient_name = ? AND status = 'Admitted'
    """, (payload.notes, bed_id, bed["patient_name"]))

    db.execute_non_query("""
        UPDATE beds SET
            status = 'Available',
            patient_name = NULL, patient_age = NULL, patient_gender = NULL,
            patient_condition = NULL, severity_level = NULL,
            assigned_doctor_id = NULL, assigned_doctor_name = NULL, assigned_nurse = NULL,
            admitted_at = NULL, est_discharge = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    """, (bed_id,))

    db.execute_non_query(
        "INSERT INTO discharges (bed_id, patient_name, ward_type, doctor_name, notes, discharged_by) VALUES (?, ?, ?, ?, ?, ?)",
        (bed_id, bed["patient_name"], bed["ward_type"], bed["assigned_doctor_name"], payload.notes, payload.staff_username)
    )
    db.execute_non_query(
        "UPDATE bed_assignments SET status = 'Released', released_at = CURRENT_TIMESTAMP WHERE bed_id = ? AND status = 'Active'",
        (bed_id,)
    )
    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES ('discharge', 'Patient Discharged', ?, 'ALL')",
        (f"{bed['patient_name']} discharged from {bed_id}; bed is now Available.",)
    )

    sync_hospital_resources()
    security_module.log_audit_event("Hospital Admin", payload.staff_username, "DISCHARGE_PATIENT", f"Discharged {bed['patient_name']} from {bed_id}")
    return {"success": True, "bed_id": bed_id}


# ----------------- Doctor AI Diagnosis Review, Notifications, Appointments & ABDM -----------------

@app.get("/api/hospital/ai-assessments")
def get_ai_assessments():
    assessments = db.execute_query("SELECT * FROM ai_assessments ORDER BY id DESC LIMIT 40")
    for a in assessments:
        reviews = db.execute_query("SELECT * FROM doctor_reviews WHERE assessment_id = ? ORDER BY id DESC", (a["id"],))
        a["reviews"] = reviews
        a["latest_review"] = reviews[0] if reviews else None
    return assessments


@app.post("/api/hospital/ai-assessments/{assessment_id}/review")
def submit_doctor_review(assessment_id: int, payload: DoctorReviewInput):
    if payload.user_role.upper() not in ("DOCTOR", "ADMIN"):
        raise HTTPException(status_code=403, detail="Only authorized Doctors or Admins can finalize clinical reviews.")
    rows = db.execute_query("SELECT * FROM ai_assessments WHERE id = ?", (assessment_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="AI assessment not found.")
    if payload.decision not in ("Approved", "Modified", "Rejected"):
        raise HTTPException(status_code=400, detail="Decision must be Approved, Modified, or Rejected.")

    a = rows[0]
    db.execute_non_query("""
        INSERT INTO doctor_reviews
        (assessment_id, patient_name, doctor_id, doctor_name, decision, final_diagnosis, doctor_observations, recommended_tests, treatment_plan, medication_prescriptions, follow_up_instructions)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        assessment_id, a["patient_name"], payload.doctor_id, payload.doctor_name,
        payload.decision, payload.final_diagnosis, payload.doctor_observations,
        payload.recommended_tests, payload.treatment_plan, payload.medication_prescriptions,
        payload.follow_up_instructions
    ))

    db.execute_non_query(
        "UPDATE ai_assessments SET status = ? WHERE id = ?",
        (f"Doctor {payload.decision}", assessment_id)
    )

    db.execute_non_query("""
        INSERT INTO treatment_plans (assessment_id, patient_name, doctor_id, doctor_name, diagnosis, plan_details, medications, follow_up)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        assessment_id, a["patient_name"], payload.doctor_id, payload.doctor_name,
        payload.final_diagnosis, payload.treatment_plan, payload.medication_prescriptions, payload.follow_up_instructions
    ))

    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES ('review', ?, ?, 'ALL')",
        (f"AI Assessment {payload.decision}", f"{payload.doctor_name} {payload.decision.lower()} AI assessment for {a['patient_name']}. Final Dx: {payload.final_diagnosis}")
    )
    security_module.log_audit_event("DOCTOR", payload.doctor_name, f"AI_REVIEW_{payload.decision.upper()}", f"Assessment #{assessment_id} ({a['patient_name']})")
    return {"success": True, "assessment_id": assessment_id, "decision": payload.decision}


@app.get("/api/hospital/clinical-reports")
def get_clinical_reports():
    """Returns full AI Diagnosis Review reports paired with treatment plans and admission/discharge status."""
    reviews = db.execute_query("""
        SELECT
            dr.*,
            aa.patient_id AS assessment_patient_id,
            aa.heart_rate,
            aa.spo2,
            aa.temperature,
            aa.bp_systolic,
            aa.bp_diastolic,
            aa.symptoms,
            aa.preliminary_diagnosis,
            aa.abnormal_parameters,
            aa.severity_level,
            aa.recommended_department,
            aa.recommended_bed_category,
            aa.recommended_care_pathway,
            aa.status AS assessment_status,
            tp.plan_details AS saved_plan_details,
            tp.medications AS saved_medications,
            tp.follow_up AS saved_follow_up,
            tp.created_at AS treatment_created_at
        FROM doctor_reviews dr
        LEFT JOIN ai_assessments aa ON aa.id = dr.assessment_id
        LEFT JOIN treatment_plans tp ON tp.assessment_id = dr.assessment_id
        ORDER BY dr.id DESC
        LIMIT 50
    """)
    for r in reviews:
        p_name = r.get("patient_name")
        adm = db.execute_query(
            "SELECT bed_id, recommended_ward AS ward_type, doctor_name AS assigned_doctor_name, status, admitted_at FROM admissions_history WHERE patient_name = ? ORDER BY id DESC LIMIT 1",
            (p_name,)
        )
        dis = db.execute_query(
            "SELECT bed_id, notes AS discharge_summary, discharged_at FROM discharges WHERE patient_name = ? ORDER BY id DESC LIMIT 1",
            (p_name,)
        )
        r["admission"] = adm[0] if adm else None
        r["discharge"] = dis[0] if dis else None
    return reviews


@app.get("/api/hospital/notifications")
def get_notifications():
    return db.execute_query("SELECT * FROM notifications ORDER BY id DESC LIMIT 25")


@app.post("/api/hospital/notifications/read-all")
def mark_notifications_read():
    db.execute_non_query("UPDATE notifications SET is_read = 1")
    return {"success": True}


@app.patch("/api/hospital/doctors/{doctor_id}/status")
def update_doctor_status(doctor_id: str, payload: DoctorStatusUpdate):
    rows = db.execute_query("SELECT * FROM doctors WHERE id = ?", (doctor_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    if payload.status not in ("On Duty", "In Surgery", "On Call", "Off Duty"):
        raise HTTPException(status_code=400, detail="Invalid doctor status.")
    if payload.shift:
        db.execute_non_query("UPDATE doctors SET status = ?, shift = ? WHERE id = ?", (payload.status, payload.shift, doctor_id))
    else:
        db.execute_non_query("UPDATE doctors SET status = ? WHERE id = ?", (payload.status, doctor_id))
    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES ('availability', 'Doctor Availability Updated', ?, 'ALL')",
        (f"{rows[0]['name']} status updated to {payload.status}.",)
    )
    security_module.log_audit_event("ADMIN", "hospital_admin", "UPDATE_DOCTOR_STATUS", f"{rows[0]['name']} -> {payload.status}")
    return {"success": True, "doctor_id": doctor_id, "status": payload.status}


@app.get("/api/hospital/appointments")
def get_appointments():
    return db.execute_query("SELECT * FROM appointments ORDER BY id DESC LIMIT 30")


@app.post("/api/hospital/appointments")
def create_appointment(payload: AppointmentCreate):
    doc_rows = db.execute_query("SELECT * FROM doctors WHERE id = ?", (payload.doctor_id,))
    if not doc_rows:
        raise HTTPException(status_code=404, detail="Doctor not found.")
    doc = doc_rows[0]
    db.execute_non_query(
        "INSERT INTO appointments (patient_name, doctor_id, doctor_name, department, scheduled_time, reason, status) VALUES (?, ?, ?, ?, ?, ?, 'Scheduled')",
        (payload.patient_name, doc["id"], doc["name"], doc["department"], payload.scheduled_time, payload.reason)
    )
    db.execute_non_query(
        "INSERT INTO notifications (type, title, message, target_role) VALUES ('assignment', 'Appointment Scheduled', ?, 'ALL')",
        (f"{payload.patient_name} scheduled with {doc['name']} at {payload.scheduled_time}.",)
    )
    return {"success": True}


@app.get("/api/hospital/abdm/directory")
def get_abdm_directory(refresh: bool = False):
    return abdm_service.get_directory(force_refresh=refresh)


# ----------------- HAPI FHIR R4 External Healthcare Directory Endpoints -----------------

@app.get("/api/hospital/fhir/directory")
def get_fhir_hospital_directory(refresh: bool = False):
    """
    Retrieves external FHIR R4 resources (Practitioner, PractitionerRole,
    Organization, Location, HealthcareService) from HAPI FHIR with caching & fallback.
    """
    if refresh:
        fhir_service.clear_cache()

    practitioners = fhir_service.get_practitioners(force_refresh=refresh)
    organizations = fhir_service.get_organizations(force_refresh=refresh)
    locations = fhir_service.get_locations(force_refresh=refresh)
    services = fhir_service.get_healthcare_services(force_refresh=refresh)

    return {
        "fhir_base_url": fhir_service.base_url,
        "practitioners": practitioners,
        "organizations": organizations,
        "locations": locations,
        "healthcare_services": services,
        "local_authority_note": "Duty schedules, doctor/nurse availability, patient workload, and bed occupancy are managed exclusively by the local SQLite database (simulated hospital records)."
    }

