/**
 * DiagnosTwin AI - API Client
 */
const API = {
  async getSystemStatus() {
    const res = await fetch('/api/system/status');
    return await res.json();
  },

  async listPatients() {
    const res = await fetch('/api/patients');
    return await res.json();
  },

  async getNextPatientId() {
    const res = await fetch('/api/patients/next-id');
    return await res.json();
  },

  async registerPatient(payload) {
    const res = await fetch('/api/patients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to save patient');
    return data;
  },

  async getPatient(id = 'P-101') {
    const res = await fetch(`/api/patient/${id}`);
    return await res.json();
  },

  async getVitalsHistory(id = 'P-101') {
    const res = await fetch(`/api/vitals/history/${id}`);
    return await res.json();
  },

  async submitVitals(vitalsData) {
    const res = await fetch('/api/vitals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(vitalsData)
    });
    return await res.json();
  },

  async sendChatMessage(patientId, message) {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_id: patientId, message })
    });
    return await res.json();
  },

  async synthesizeSpeech(text) {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!res.ok) {
      throw new Error('TTS request failed');
    }
    return await res.blob();
  },

  async hospitalLogin(username, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Authentication failed');
    }
    return await res.json();
  },

  async getHospitalOverview() {
    const res = await fetch('/api/hospital/overview');
    return await res.json();
  },

  async getDoctors(dept = 'All', status = 'All') {
    let url = `/api/hospital/doctors?`;
    if (dept && dept !== 'All') url += `department=${encodeURIComponent(dept)}&`;
    if (status && status !== 'All') url += `status=${encodeURIComponent(status)}&`;
    const res = await fetch(url);
    return await res.json();
  },

  async getDepartments() {
    const res = await fetch('/api/hospital/departments');
    return await res.json();
  },

  async runSimulation(scenario) {
    const res = await fetch('/api/hospital/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scenario)
    });
    return await res.json();
  },

  async getForecast() {
    const res = await fetch('/api/hospital/forecast');
    return await res.json();
  },

  async compareScenarios(scenario) {
    const res = await fetch('/api/hospital/compare-scenarios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scenario)
    });
    return await res.json();
  },

  async integratePatient(patientId = 'P-101') {
    const res = await fetch(`/api/hospital/integrate-patient?patient_id=${patientId}`, {
      method: 'POST'
    });
    return await res.json();
  },

  async runTestSuite() {
    const res = await fetch('/api/system/test-suite');
    return await res.json();
  },

  async getCalibration() {
    const res = await fetch('/api/system/calibration');
    return await res.json();
  },

  async getAuditLogs() {
    const res = await fetch('/api/system/audit-logs');
    return await res.json();
  },

  async getBeds(wardType = 'All', status = 'All', search = '') {
    const params = new URLSearchParams({ ward_type: wardType, status, search });
    const res = await fetch(`/api/hospital/beds?${params.toString()}`);
    return await res.json();
  },

  async createBed(payload) {
    const res = await fetch('/api/hospital/beds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to create bed');
    return data;
  },

  async updateBedStatus(bedId, status, staffUsername = 'hospital_admin') {
    const res = await fetch(`/api/hospital/beds/${encodeURIComponent(bedId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, staff_username: staffUsername })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to update bed status');
    return data;
  },

  async deleteBed(bedId) {
    const res = await fetch(`/api/hospital/beds/${encodeURIComponent(bedId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to delete bed');
    return data;
  },

  async assessPatient(payload) {
    const res = await fetch('/api/hospital/assess-patient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Assessment failed');
    return data;
  },

  async recommendDoctors(payload) {
    const res = await fetch('/api/hospital/recommend-doctors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  },

  async admitPatient(payload) {
    const res = await fetch('/api/hospital/admit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Admission failed');
    return data;
  },

  async transferBed(bedId, payload) {
    const res = await fetch(`/api/hospital/beds/${encodeURIComponent(bedId)}/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Transfer failed');
    return data;
  },

  async dischargeBed(bedId, payload) {
    const res = await fetch(`/api/hospital/beds/${encodeURIComponent(bedId)}/discharge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Discharge failed');
    return data;
  },

  async getFhirDirectory(refresh = false) {
    const res = await fetch(`/api/hospital/fhir/directory?refresh=${refresh ? 'true' : 'false'}`);
    if (!res.ok) throw new Error('Failed to load HL7 FHIR directory');
    return await res.json();
  },

  async getAbdmDirectory(refresh = false) {
    const res = await fetch(`/api/hospital/abdm/directory?refresh=${refresh ? 'true' : 'false'}`);
    return await res.json();
  },

  async getBedCategories() {
    const res = await fetch('/api/hospital/bed-categories');
    return await res.json();
  },

  async createBedCategory(payload) {
    const res = await fetch('/api/hospital/bed-categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to create category');
    return data;
  },

  async deleteBedCategory(catId) {
    const res = await fetch(`/api/hospital/bed-categories/${encodeURIComponent(catId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to delete category');
    return data;
  },

  async checkBedSuitability(payload) {
    const res = await fetch('/api/hospital/beds/check-suitability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  },

  async getAiAssessments() {
    const res = await fetch('/api/hospital/ai-assessments');
    return await res.json();
  },

  async submitDoctorReview(assessmentId, payload) {
    const res = await fetch(`/api/hospital/ai-assessments/${assessmentId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Failed to save review');
    return data;
  },

  async getClinicalReports() {
    const res = await fetch('/api/hospital/clinical-reports');
    return await res.json();
  },

  async getNotifications() {
    const res = await fetch('/api/hospital/notifications');
    return await res.json();
  },

  async markNotificationsRead() {
    const res = await fetch('/api/hospital/notifications/read-all', { method: 'POST' });
    return await res.json();
  },

  async updateDoctorStatus(doctorId, payload) {
    const res = await fetch(`/api/hospital/doctors/${encodeURIComponent(doctorId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  },

  async getAppointments() {
    const res = await fetch('/api/hospital/appointments');
    return await res.json();
  },

  async createAppointment(payload) {
    const res = await fetch('/api/hospital/appointments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json();
  }
};
