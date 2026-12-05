# DiagnosTwin AI — Intelligent Healthcare Digital Twin

**DiagnosTwin AI** is a full-stack healthcare Digital Twin platform built with **Python FastAPI**, **SQLite**, **Scikit-Learn**, and **Chart.js**. It connects an **IoT Patient Digital Twin** (biometric telemetry, Speech-to-Text AI companion, and two-stage anomaly detection) with a **Hospital Operations Digital Twin** (interactive bed management, AI doctor recommendation, 14-step admission workflow, physician AI diagnosis review, What-If simulations, and HL7 HAPI FHIR R4 / ABDM Sandbox interoperability).

> **Disclaimer:** DiagnosTwin AI is an educational and clinical decision-support simulation prototype using synthetic hospital records. Preliminary AI assessments do not replace licensed physician diagnosis.

---

## ✨ Key Features

### 1. Home Portal (`/`)
- Unified launchpad with left-sidebar navigation connecting the **Patient Digital Twin** and **Hospital Digital Twin**.
- Clean white-and-light-grey clinical dashboard theme (`#F4F6F9` canvas, `#FFFFFF` cards, emerald `#10B981` & medical blue `#2563EB` accents).

### 2. Patient Digital Twin (`/patient`)
- **Manual & ESP32/IoT Vitals Input**: Heart Rate, SpO2, Body Temperature, Systolic/Diastolic BP, Weight, Symptoms, and Activity Level, with 5 one-click clinical presets.
- **Speech-to-Text AI Health Companion**: Browser Web Speech API (`🎙️`) and text chat (`/api/chat`) that extracts spoken/typed vitals and symptoms, auto-populates the IoT input form, and automatically triggers live AI evaluation.
- **Anatomical Physiological Avatar**: Full-body SVG silhouette with 9 internal organs (**Brain**, **Lungs**, **Heart**, **Liver**, **Stomach**, **Kidneys**, **Vascular**, **Intestines**, **Urinary Bladder**) and live organ-stress indicators.
- **Two-Stage AI Anomaly Detection**:
  - **Stage 1**: Z-score baseline drift monitoring across HR, SpO2, Temp, and BP.
  - **Stage 2**: Scikit-Learn **Isolation Forest** multivariate anomaly scoring + Signal Quality Index (SQI) false-alarm filter.
- **Longitudinal Trend Analytics**: Interactive Chart.js multi-vital graph and historical vitals log.

### 3. Hospital Digital Twin (`/hospital`)
- **Left Sidebar Navigation**: `Dashboard`, `Doctors`, `Patients`, `Appointments`, `Departments`, `Bed Management`, `AI Diagnosis Reviews`, `Reports`, and `Settings`.
- **Bed Management**:
  - 4 dynamic KPI cards: **Total Beds**, **Total Occupied**, **Allotted Today**, and **Discharged Today**.
  - Separate category sections for **ICU**, **General Ward**, **Private**, and **AC Ward** (plus custom category CRUD).
  - Color-coded bed cards (**Green** = Available, **Red** = Occupied, **Yellow** = Reserved, **Blue** = Under Maintenance) with **AI RECOMMENDED** highlights, double-booking prevention, clinical suitability warnings, bed transfers, and discharges.
- **Doctors Management**:
  - Live stats (**Total Doctors**, **Available Now**, **Currently Busy / In Surgery**, **On Leave**).
  - Search by name/specialization and filter by availability, department, experience, and shift timing.
  - Doctor profile cards with caseloads, duty schedules, FHIR references, and a live **Notifications Bell**.
- **14-Step Admission & Doctor AI Diagnosis Review**:
  1. Patient & IoT data entry → 2. AI preliminary diagnosis, severity & care pathway → 3. AI Bed & Doctor recommendation with patient choice (`Accept` or `Change`) → 4. Authorized staff confirmation → 5. **AI Diagnosis Reviews** dashboard where Doctors **Approve**, **Modify**, or **Reject** AI assessments and finalize clinical diagnoses, tests, and treatment plans.
- **What-If Simulation & Forecasting**: Non-destructive sandbox for emergency surges, ICU shortages, doctor unavailability, and 6h–24h demand forecasting.
- **External Healthcare APIs**:
  - **HAPI FHIR R4** (`https://hapi.fhir.org/baseR4`): `Practitioner`, `PractitionerRole`, `Organization`, `Location`, `HealthcareService` with TTL caching and synthetic fallback.
  - **ABDM Sandbox** (`https://sandbox.abdm.gov.in/`): Healthcare Professionals Registry (HPR) and Health Facility Registry (HFR) interoperability structure.
- **Role-Based Access Control (RBAC)**: Supports `ADMIN`, `DOCTOR`, `NURSE`, and `PATIENT` roles with immutable audit logging.

---

## 🚀 Quick Start (Local)

### 1. Install Dependencies
```bash
pip install -r requirements.txt
```

### 2. Run the Application
```bash
python3 run.py
```

### 3. Open in Browser
- **Home Portal**: http://localhost:8000/
- **Patient Digital Twin**: http://localhost:8000/patient
- **Hospital Digital Twin**: http://localhost:8000/hospital

### 4. Demo Login Credentials
| Role | Username | Password |
| :--- | :--- | :--- |
| **ADMIN** | `hospital_admin` | `twin@hospital2026` |
| **DOCTOR** | `doctor` | `doctor123` |
| **NURSE** | `nurse` | `nurse123` |
| **PATIENT** | `patient` | `patient123` |

*(Quick demo role buttons are also available on the login modal and in **Settings**.)*

---

## ☁️ Deployment
Because DiagnosTwin AI runs a **Python FastAPI** backend with **SQLite**, deploy it on a Python-capable host such as **Render** or **Railway** (not a static-only host):
- **Build Command**: `pip install -r requirements.txt`
- **Start Command**: `uvicorn main:app --app-dir backend --host 0.0.0.0 --port $PORT`
- Pre-configured with `render.yaml`, `Procfile`, and `requirements.txt`.

---

## 📁 Project Structure
```text
DiagnosisTwin/
├── run.py                          # Application launcher & DB seeder
├── requirements.txt                # Python dependencies
├── render.yaml / Procfile          # Cloud deployment configs
├── backend/
│   ├── main.py                     # FastAPI routes & API endpoints
│   ├── database.py                 # SQLite schema & connection manager
│   ├── models.py                   # Pydantic request/response schemas
│   ├── seed_data.py                # Synthetic hospital & patient seed data
│   ├── ml_engine.py                # Z-score + Isolation Forest AI engine
│   ├── simulation_engine.py        # Non-destructive What-If simulator
│   ├── forecasting_engine.py       # 6h–24h hospital demand forecaster
│   ├── fhir_service.py             # HAPI FHIR R4 client + cache/fallback
│   ├── abdm_service.py             # ABDM Sandbox HPR/HFR integration
│   ├── calibration.py              # Sensor calibration offsets
│   ├── security.py                 # RBAC & security audit logging
│   └── test_suite.py               # 8-point validation test suite
└── frontend/
    ├── templates/
    │   ├── index.html              # Home Portal
    │   ├── patient.html            # Patient Digital Twin
    │   └── hospital.html           # Hospital Digital Twin
    └── static/
        ├── css/
        │   ├── style.css           # Core styles
        │   └── hospital_hms.css    # Unified HMS dashboard styles
        ├── js/
        │   ├── api.js              # Frontend API client
        │   ├── patient.js          # Patient Twin controller
        │   ├── speech.js           # Web Speech STT companion
        │   └── hospital.js         # Hospital Twin controller
        └── images/                 # Portal imagery
```
