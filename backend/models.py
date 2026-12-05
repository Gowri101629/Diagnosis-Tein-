from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

class PatientCreate(BaseModel):
    id: Optional[str] = None
    name: str
    age: int = Field(ge=0, le=120)
    gender: str
    blood_group: Optional[str] = "O+"
    medical_history: Optional[str] = "None reported"
    dob: Optional[str] = ""
    phone: Optional[str] = ""
    email: Optional[str] = ""
    address: Optional[str] = ""
    emergency_contact: Optional[str] = ""
    existing_conditions: Optional[str] = "None"
    allergies: Optional[str] = "None"
    baseline_hr: Optional[float] = 72.0
    baseline_spo2: Optional[float] = 98.0
    baseline_temp: Optional[float] = 36.8
    baseline_bp_sys: Optional[float] = 120.0
    baseline_bp_dia: Optional[float] = 80.0
    baseline_weight: Optional[float] = 70.0

class VitalsInput(BaseModel):
    patient_id: str = "P-101"
    heart_rate: float
    spo2: float
    temperature: float
    bp_systolic: float
    bp_diastolic: float
    weight: float
    symptoms: Optional[str] = "None"
    activity: Optional[str] = "Resting"

class ChatMessageInput(BaseModel):
    patient_id: str = "P-101"
    message: str

class SimulationScenario(BaseModel):
    new_icu_patients: int = Field(default=4, ge=0, le=50)
    emergency_surge_patients: int = Field(default=20, ge=0, le=200)
    staff_reduction_percent: int = Field(default=0, ge=0, le=80)
    general_to_icu_bed_conversions: int = Field(default=0, ge=0, le=30)
    unavailable_doctors: int = Field(default=0, ge=0, le=14)
    icu_demand_increase_percent: int = Field(default=0, ge=0, le=100)

class LoginRequest(BaseModel):
    username: str
    password: str

class PatientAssessmentInput(BaseModel):
    patient_name: str
    age: int = Field(ge=0, le=120)
    gender: str = "Male"
    symptoms: str
    heart_rate: float = Field(ge=20, le=250)
    spo2: float = Field(ge=50, le=100)
    bp_systolic: float = Field(ge=50, le=260)
    bp_diastolic: float = Field(ge=30, le=180)
    temperature: float = Field(ge=32.0, le=43.0)
    condition: Optional[str] = ""
    emergency_severity: Optional[str] = "Auto"

class DoctorRecommendInput(BaseModel):
    ward_type: str = "ICU"
    condition: Optional[str] = ""
    symptoms: Optional[str] = ""
    severity_level: Optional[str] = "Moderate"
    recommended_department: Optional[str] = None
    preliminary_diagnosis: Optional[str] = ""

class BedCreateInput(BaseModel):
    bed_id: str
    ward_type: str  # 'ICU' or 'General Ward'
    floor_location: Optional[str] = None
    status: str = "Available"

class BedStatusUpdate(BaseModel):
    status: str  # 'Available', 'Reserved', 'Maintenance'
    staff_username: Optional[str] = "hospital_admin"

class AdmitPatientInput(BaseModel):
    patient_name: str
    age: int = Field(ge=0, le=120)
    gender: str = "Male"
    symptoms: str
    heart_rate: float
    spo2: float
    bp_systolic: float
    bp_diastolic: float
    temperature: float
    condition: str
    severity_level: str
    bed_id: str
    doctor_id: str
    nurse_name: Optional[str] = None
    staff_username: str = "hospital_admin"
    auth_confirmed: bool = True

class TransferBedInput(BaseModel):
    target_bed_id: str
    new_doctor_id: Optional[str] = None
    reason: Optional[str] = "Clinical escalation / step-down"
    staff_username: str = "hospital_admin"
    auth_confirmed: bool = True

class DischargeBedInput(BaseModel):
    notes: Optional[str] = "Recovered and cleared for discharge"
    staff_username: str = "hospital_admin"
    auth_confirmed: bool = True

class BedCategoryCreate(BaseModel):
    name: str
    description: Optional[str] = ""
    daily_rate: float = 150.0
    acuity_level: str = "Standard"

class DoctorReviewInput(BaseModel):
    doctor_id: str
    doctor_name: str
    decision: str  # 'Approved', 'Modified', 'Rejected'
    final_diagnosis: str
    doctor_observations: Optional[str] = ""
    recommended_tests: Optional[str] = ""
    treatment_plan: Optional[str] = ""
    medication_prescriptions: Optional[str] = ""
    follow_up_instructions: Optional[str] = ""
    user_role: str = "DOCTOR"

class DoctorStatusUpdate(BaseModel):
    status: str  # 'On Duty', 'In Surgery', 'On Call', 'Off Duty'
    shift: Optional[str] = None

class AppointmentCreate(BaseModel):
    patient_name: str
    doctor_id: str
    scheduled_time: str
    reason: Optional[str] = "Clinical Consultation"

class BedSuitabilityInput(BaseModel):
    bed_id: str
    severity_level: str
    recommended_ward: str
