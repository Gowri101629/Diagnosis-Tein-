# DIAGNOSTWIN AI
### An Integrated Patient & Hospital Digital Twin for IoT Health Monitoring, AI Risk Prediction & What-If Simulation

DiagnosTwin AI is a dual-portal healthcare Digital Twin system that connects a **Patient Digital Twin** (monitoring physiological signals, anomaly patterns, and providing a speech-to-text AI health companion) with a **Hospital Operations Digital Twin** (managing multi-department doctor rosters, bed capacities across ICU, General Wards, Special Suites, and running predictive What-If operational simulations).

---

## 🎨 Theme & Color Palette
The application is styled using the custom warm earth-tone palette:
- **`#1A120E`** — Deep Obsidian Espresso (Main Canvas & Headers)
- **`#3A2418`** — Dark Mocha (Surface Cards & Navigation)
- **`#6B4A2E`** — Warm Amber / Chestnut (Primary Buttons & Accents)
- **`#A88462`** — Golden Camel / Sand (Badge Accents & Chart Highlights)
- **`#D5C4AE`** — Soft Warm Cream (Primary High-Contrast Typography)
- **`#4A4A46`** — Charcoal Slate (Borders & Subtle Muted Elements)

---

## 🚀 Quick Start

### 1. Launch DiagnosTwin AI
From the project directory, run:
```bash
python3 run.py
```

### 2. Access the Web Portals
- **Main Home Portal**: [`http://localhost:8000/`](http://localhost:8000/)
- **Patient Digital Twin Website**: [`http://localhost:8000/patient`](http://localhost:8000/patient)
- **Hospital Operations Digital Twin Website**: [`http://localhost:8000/hospital`](http://localhost:8000/hospital)

### 3. Hospital Staff Credentials
- **Login ID**: `hospital_admin`
- **Password**: `twin@hospital2026`
*(A "Quick Demo Login" button is also provided for instant access during presentations)*

---

## ✨ System Features

### 1. Main Home Portal (`/`)
- Unified landing page showcasing the DiagnosTwin AI architecture.
- Two dedicated entrance portals: **Patient Digital Twin** and **Hospital Digital Twin**.
- Live telemetry badge indicating database engine and connected components.

### 2. Patient Digital Twin (`/patient`)
- **Manual IoT Vitals Input**: Enter Heart Rate (bpm), SpO2 (%), Body Temperature (°C), Systolic & Diastolic BP (mmHg), Weight (kg), Symptoms, and Activity level.
- **Quick-Fill Demo Presets**:
  - *🟢 Normal Baseline*
  - *🟡 Tachycardia & Cardiac Alert*
  - *🟠 Respiratory Distress (Low SpO2)*
  - *🔴 Hypertensive Urgency*
  - *🔥 Febrile Sepsis Signal*
- **Speech-to-Text AI Health Companion**:
  - Browser native voice recognition (Web Speech API) via microphone button (`🎙️`).
  - Converts spoken user input into text in real time.
  - Automatically parses spoken vitals (e.g. *"my pulse is 110 and feeling feverish"*) and populates the digital twin form.
  - AI reasoning engine provides immediate educational risk feedback.
- **Virtual Patient Physiological Avatar**:
  - Interactive organ-stress wireframe highlighting Cardiac, Respiratory, Vascular, and Neurological stress nodes.
  - Dynamic composite multi-system risk score (0.0 to 100.0) with risk tier badges (`Normal`, `Moderate`, `Elevated`, `Critical`).
- **Longitudinal Trend Analytics**:
  - Multi-vital interactive Chart.js line graphs.
  - Historical measurements log table with timestamps.

### 3. Hospital Operations Digital Twin (`/hospital`)
- **Secured Administrative Access**: Password and ID gatekeeper protecting clinical operations.
- **Hospital Capacity & Bed Management**:
  - **Intensive Care Unit (ICU)**: 24 total beds, occupancy rate, and active ventilator tracking.
  - **General Inpatient Ward**: 120 total beds with oxygen port coverage.
  - **Special Suites / Deluxe Rooms**: 20 total private rooms with dedicated telemetry.
  - **Emergency & Trauma Bays**: 35 total acute triage resuscitation bays.
- **Doctors Directory & Clinical Departments**:
  - Complete roster of physicians across all departments:
    - *Cardiology* (Chief Cardiologists, Cath Lab specialists)
    - *Neurology* (Neurosurgeons, Stroke team)
    - *Pulmonology & Critical Care* (ICU Intensivists, Ventilator specialists)
    - *Emergency Medicine & Trauma* (Trauma surgeons, ER team)
    - *Orthopedics* (Spine and joint surgeons)
    - *General Medicine & Internal Medicine* (Hospitalists, infectious disease)
    - *Nephrology* (Dialysis unit specialists)
    - *Pediatrics* (Neonatal and pediatric care)
  - Filterable by department with live doctor search.
  - Department overview with head of department, location wings, and active inpatient loads.
- **Live Connected Patient Telemetry**:
  - Ingestion feed showing patient twin alerts and triage status (`Red`, `Yellow`, `Green`).
- **Predictive "What-If" Operational Simulation**:
  - Test stress scenarios without altering the real-world database:
    - Inflow of new ICU admissions (+1 to +20)
    - Emergency mass casualty surge (+10 to +80)
    - Staff / nurse absenteeism (-10% to -50%)
    - Converting General Ward beds to ICU step-down beds
  - Automatically calculates:
    - Projected ICU occupancy rate (%)
    - Estimated time to ICU bed exhaustion
    - Projected nurse-to-patient stress ratio
    - Specific clinical bottleneck warnings and recommended mitigations
    - Side-by-side comparative baseline vs simulated bar charts.

---

## 🗄️ Database Architecture (PostgreSQL & SQLite Dual Engine)
- Python's standard library includes SQLite natively (`diagnostwin.db`), which initializes and runs immediately with zero setup required.
- If you wish to connect your external PostgreSQL database, set the environment variable:
  ```bash
  export DATABASE_URL="postgresql://user:password@localhost:5432/diagnostwin"
  ```
- DiagnosTwin AI will adaptively connect to PostgreSQL when configured, or default smoothly to the local SQLite database.

---

## ⚖️ Scope and Safety
This project is an educational, research, and decision-support prototype. AI outputs are framed as statistical risk signals and alerts, not as autonomous medical diagnoses. What-If results represent simulated models and keep live clinical data untouched.
