/**
 * DiagnosTwin AI - Patient Digital Twin Controller
 */

let vitalsChart = null;
let speechAssistant = null;
let currentPatientId = 'P-101';
let currentPatientRecord = null;
let currentStep = 1;
let readingSourceMode = 'Manual Entry';

document.addEventListener('DOMContentLoaded', async () => {
  initPresets();
  initFormHandler();
  initSpeech();
  init2DAnatomyDiagram();
  await initPatientPaginationWorkflow();
});

const ORGAN_METADATA = {
  brain:      { nodeId: 'nodeNeuro',      name: 'Brain',      emoji: '🧠', side: 'right', cx: 212, cy: 56,  bx: 372, by: 56,  desc: 'Neurological & thermal regulation center' },
  lungs:      { nodeId: 'nodePulmo',      name: 'Lungs',      emoji: '🫁', side: 'left',  cx: 182, cy: 160, bx: 48,  by: 76,  desc: 'Pulmonary gas exchange & SpO2 oxygenation' },
  heart:      { nodeId: 'nodeCardiac',    name: 'Heart',      emoji: '❤️', side: 'right', cx: 218, cy: 168, bx: 372, by: 140, desc: 'Cardiac rhythm, heart rate & perfusion workload' },
  liver:      { nodeId: 'nodeHepatic',    name: 'Liver',      emoji: '🟤', side: 'left',  cx: 192, cy: 212, bx: 48,  by: 156, desc: 'Hepatic metabolism & systemic clearance' },
  stomach:    { nodeId: 'nodeGastric',    name: 'Stomach',    emoji: '🟠', side: 'right', cx: 228, cy: 224, bx: 372, by: 220, desc: 'Gastric digestion & GI comfort' },
  kidneys:    { nodeId: 'nodeRenal',      name: 'Kidney',     emoji: '🫘', side: 'left',  cx: 184, cy: 242, bx: 48,  by: 232, desc: 'Renal filtration, fluid & electrolyte balance' },
  pancreas:   { nodeId: 'nodePancreas',   name: 'Pancreas',   emoji: '🟡', side: 'left',  cx: 218, cy: 245, bx: 48,  by: 296, desc: 'Endocrine glucose & enzyme regulation' },
  intestines: { nodeId: 'nodeIntestinal', name: 'Intestines', emoji: '🌀', side: 'left',  cx: 210, cy: 286, bx: 48,  by: 354, desc: 'Nutrient & water absorption GI tract' },
  pelvic:     { nodeId: 'nodeVascular',   name: 'Pelvic / Vascular', emoji: '🩸', side: 'right', cx: 210, cy: 334, bx: 372, by: 314, desc: 'Pelvic & systemic vascular hemodynamics' }
};

let activeOrganKey = null;

function init2DAnatomyDiagram() {
  document.querySelectorAll('#anatomy2dSvg .svg-organ-hotspot').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = el.getAttribute('data-organ');
      if (activeOrganKey === key) {
        hideOrganCallout();
      } else {
        showOrganCallout(key);
      }
    });
  });

  document.getElementById('anatomyBgReset')?.addEventListener('click', hideOrganCallout);
}

function hideOrganCallout() {
  activeOrganKey = null;
  const layer = document.getElementById('organCalloutLayer');
  const box = document.getElementById('selectedOrganInfoBox');
  if (layer) layer.style.display = 'none';
  if (box) box.style.display = 'none';
}

function showOrganCallout(key) {
  const info = ORGAN_METADATA[key];
  if (!info) return;
  activeOrganKey = key;

  const node = document.getElementById(info.nodeId);
  let statusTxt = 'Normal';
  let statusColor = '#10B981';
  let badgeClass = 'risk-normal';
  if (node?.classList.contains('stress-high')) {
    statusTxt = 'High Stress / Alert';
    statusColor = '#EF4444';
    badgeClass = 'risk-critical';
  } else if (node?.classList.contains('stress-moderate')) {
    statusTxt = 'Moderate Stress';
    statusColor = '#F59E0B';
    badgeClass = 'risk-moderate';
  }

  const layer = document.getElementById('organCalloutLayer');
  const line = document.getElementById('calloutLine');
  const dot = document.getElementById('calloutDot');
  const circle = document.getElementById('calloutBadgeCircle');
  const emoji = document.getElementById('calloutBadgeEmoji');
  const labelBg = document.getElementById('calloutLabelBg');
  const title = document.getElementById('calloutTitleText');
  const st = document.getElementById('calloutStatusText');

  if (layer && line && dot && circle && emoji && labelBg && title && st) {
    const lineEndX = info.side === 'left' ? info.bx + 32 : info.bx - 32;
    line.setAttribute('x1', info.cx);
    line.setAttribute('y1', info.cy);
    line.setAttribute('x2', lineEndX);
    line.setAttribute('y2', info.by);
    dot.setAttribute('cx', info.cx);
    dot.setAttribute('cy', info.cy);

    circle.setAttribute('cx', info.bx);
    circle.setAttribute('cy', info.by);
    circle.setAttribute('stroke', badgeClass === 'risk-critical' ? '#EF4444' : (badgeClass === 'risk-moderate' ? '#F59E0B' : '#89AEE0'));

    emoji.setAttribute('x', info.bx);
    emoji.setAttribute('y', info.by + 8);
    emoji.textContent = info.emoji;

    const lblX = info.side === 'left' ? info.bx + 38 : info.bx - 108;
    labelBg.setAttribute('x', lblX);
    labelBg.setAttribute('y', info.by - 15);
    labelBg.setAttribute('width', '70');

    title.setAttribute('x', lblX + 35);
    title.setAttribute('y', info.by - 2);
    title.textContent = info.name;

    st.setAttribute('x', lblX + 35);
    st.setAttribute('y', info.by + 9);
    st.setAttribute('fill', statusColor);
    st.textContent = statusTxt;

    layer.style.display = 'block';
  }

  const box = document.getElementById('selectedOrganInfoBox');
  if (box) {
    box.style.display = 'block';
    document.getElementById('selOrganName').textContent = `${info.emoji} ${info.name}`;
    const badge = document.getElementById('selOrganBadge');
    badge.textContent = statusTxt;
    badge.className = `risk-badge ${badgeClass}`;
    document.getElementById('selOrganDesc').textContent = info.desc;
  }
}

async function initPatientPaginationWorkflow() {
  // Parse hash for refresh persistence (#step=2&pid=P-102)
  const hash = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const hashStep = parseInt(params.get('step') || '1');
  const hashPid = params.get('pid');

  await refreshPatientSelector();

  if (hashPid && (hashStep === 2 || hashStep === 3)) {
    currentPatientId = hashPid;
    await loadPatientData(currentPatientId);
    await populatePage1FromPatient(currentPatientId);
    await loadVitalsHistory(currentPatientId);
    goToPatientStep(hashStep);
  } else {
    // Default: Page 1 opens automatically with auto-generated next Patient ID
    try {
      const nextRes = await API.getNextPatientId();
      document.getElementById('regPatientId').value = nextRes.next_id || 'P-102';
    } catch (e) {
      document.getElementById('regPatientId').value = 'P-102';
    }
    goToPatientStep(1);
  }

  // Allow direct click access to any of the 3 pages via the top step pills
  document.querySelectorAll('#patientPaginationBar .pg-step-pill').forEach(pill => {
    pill.addEventListener('click', async () => {
      const targetStep = parseInt(pill.getAttribute('data-pg'));
      if (targetStep === 3) {
        await loadPatientData(currentPatientId);
        await loadVitalsHistory(currentPatientId);
      }
      goToPatientStep(targetStep);
    });
  });

  // Page 1 NEXT handler
  document.getElementById('patientDetailsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('page1ErrorMsg');
    errEl.textContent = '';

    const fullName = document.getElementById('regFullName').value.trim();
    const pid = document.getElementById('regPatientId').value.trim();
    const age = parseInt(document.getElementById('regAge').value);
    const gender = document.getElementById('regGender').value;
    const dob = document.getElementById('regDob').value;
    const phone = document.getElementById('regPhone').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const address = document.getElementById('regAddress').value.trim();
    const emergency = document.getElementById('regEmergencyContact').value.trim();
    const conditions = document.getElementById('regConditions').value.trim();
    const allergies = document.getElementById('regAllergies').value.trim();
    const history = document.getElementById('regHistory').value.trim();

    if (!fullName || isNaN(age) || age < 0 || age > 120 || !gender || !dob || !phone || !email || !address || !emergency) {
      errEl.textContent = 'Please complete all required (*) personal details with valid values before proceeding.';
      return;
    }

    const combinedHistory = [
      conditions ? `Conditions: ${conditions}` : null,
      allergies ? `Allergies: ${allergies}` : null,
      history ? `History: ${history}` : null
    ].filter(Boolean).join(' | ') || 'None reported';

    try {
      const res = await API.registerPatient({
        id: pid,
        name: fullName,
        age,
        gender,
        dob,
        phone,
        email,
        address,
        emergency_contact: emergency,
        existing_conditions: conditions || 'None',
        allergies: allergies || 'None',
        medical_history: combinedHistory
      });
      currentPatientRecord = res.patient;
      currentPatientId = res.patient.id;
      document.getElementById('regPatientId').value = currentPatientId;
      document.getElementById('p2PatientIdBadge').textContent = currentPatientId;
      await refreshPatientSelector(currentPatientId);
      goToPatientStep(2);
    } catch (err) {
      errEl.textContent = err.message || 'Unable to save patient details.';
    }
  });

  // Page 2 BACK & NEXT handlers
  document.getElementById('page2BackBtn')?.addEventListener('click', () => {
    goToPatientStep(1);
  });

  document.getElementById('p2SymptomSelect')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (!val) return;
    const obsBox = document.getElementById('p2Observations');
    if (obsBox) {
      const current = obsBox.value.trim();
      if (!current || current === 'No Symptoms (Routine Monitoring)') {
        obsBox.value = val;
      } else if (!current.toLowerCase().includes(val.toLowerCase())) {
        obsBox.value = `${current}, ${val}`;
      }
    }
    e.target.value = '';
  });

  document.getElementById('p2PopulateSensorBtn')?.addEventListener('click', () => {
    // Simulate live IoT ESP32 sensor reading population
    document.getElementById('p2Hr').value = 82;
    document.getElementById('p2Spo2').value = 97;
    document.getElementById('p2Temp').value = 36.9;
    document.getElementById('p2BpSys').value = 124;
    document.getElementById('p2BpDia').value = 82;
    readingSourceMode = 'Live IoT Sensor (ESP32)';
    const badge = document.getElementById('readingSourceBadge');
    if (badge) badge.textContent = `Entry Mode: ${readingSourceMode}`;
  });

  document.getElementById('healthAssessmentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('page2ErrorMsg');
    errEl.textContent = '';

    const hr = parseFloat(document.getElementById('p2Hr').value);
    const spo2 = parseFloat(document.getElementById('p2Spo2').value);
    const temp = parseFloat(document.getElementById('p2Temp').value);
    const sys = parseFloat(document.getElementById('p2BpSys').value);
    const dia = parseFloat(document.getElementById('p2BpDia').value);
    const wt = parseFloat(document.getElementById('p2Weight').value);
    const obs = document.getElementById('p2Observations').value.trim();
    const act = document.getElementById('p2Activity').value;

    if ([hr, spo2, temp, sys, dia, wt].some(v => isNaN(v)) || !obs || !act) {
      errEl.textContent = 'Please enter valid numeric vital signs, subjective observations, and activity level.';
      return;
    }

    const payload = {
      patient_id: currentPatientId,
      heart_rate: hr,
      spo2: spo2,
      temperature: temp,
      bp_systolic: sys,
      bp_diastolic: dia,
      weight: wt,
      symptoms: obs,
      activity: act
    };

    try {
      const res = await API.submitVitals(payload);
      await loadPatientData(currentPatientId);
      // Populate Page 3 existing form inputs with Page 2 readings
      document.getElementById('heartRate').value = hr;
      document.getElementById('spo2').value = spo2;
      document.getElementById('temperature').value = temp;
      document.getElementById('bpSystolic').value = sys;
      document.getElementById('bpDiastolic').value = dia;
      document.getElementById('weight').value = wt;
      document.getElementById('symptoms').value = obs;
      if (res.success && res.ai_evaluation) {
        updateTwinDisplay(res.ai_evaluation, payload);
      }
      await loadVitalsHistory(currentPatientId);
      const srcTag = document.getElementById('p3SourceTag');
      if (srcTag) srcTag.textContent = `Reading Source: ${readingSourceMode}`;
      goToPatientStep(3);
    } catch (err) {
      errEl.textContent = err.message || 'Failed to save health assessment.';
    }
  });

  // Page 3 BACK TO HEALTH ASSESSMENT
  document.getElementById('page3BackBtn')?.addEventListener('click', () => {
    goToPatientStep(2);
  });

  // Allow switching between registered patients in Page 3 selector
  document.getElementById('patientIdSelect')?.addEventListener('change', async (e) => {
    currentPatientId = e.target.value;
    await loadPatientData(currentPatientId);
    await loadVitalsHistory(currentPatientId);
    if (currentStep === 3) {
      window.location.hash = `step=3&pid=${encodeURIComponent(currentPatientId)}`;
    }
  });
}

window.openPatientStep = async function(targetStep) {
  if (targetStep === 3) {
    await loadPatientData(currentPatientId);
    await loadVitalsHistory(currentPatientId);
  }
  goToPatientStep(targetStep);
};

window.goToPatientStep = goToPatientStep;

function goToPatientStep(step) {
  currentStep = step;
  const p1 = document.getElementById('patientPage1');
  const p2 = document.getElementById('patientPage2');
  const p3 = document.getElementById('patientPage3');
  if (p1) p1.style.display = step === 1 ? 'block' : 'none';
  if (p2) p2.style.display = step === 2 ? 'block' : 'none';
  if (p3) p3.style.display = step === 3 ? 'block' : 'none';

  const labels = {
    1: 'Step 1 of 3 – Patient Details',
    2: 'Step 2 of 3 – Health Assessment',
    3: 'Step 3 of 3 – Patient Digital Twin'
  };
  const lbl = document.getElementById('paginationProgressLabel');
  if (lbl) lbl.textContent = labels[step];

  document.querySelectorAll('#patientPaginationBar .pg-step-pill').forEach(pill => {
    const pg = parseInt(pill.getAttribute('data-pg'));
    if (pg < step) {
      // Completed: Green
      pill.style.background = '#DCFCE7';
      pill.style.color = '#166534';
      pill.style.borderColor = '#86EFAC';
    } else if (pg === step) {
      // Current: Blue
      pill.style.background = '#DBEAFE';
      pill.style.color = '#1D4ED8';
      pill.style.borderColor = '#93C5FD';
    } else {
      // Upcoming: Grey
      pill.style.background = '#F1F5F9';
      pill.style.color = '#64748B';
      pill.style.borderColor = '#E2E8F0';
    }
  });

  if (step > 1 && currentPatientId) {
    window.location.hash = `step=${step}&pid=${encodeURIComponent(currentPatientId)}`;
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function refreshPatientSelector(selectedId = null) {
  try {
    const list = await API.listPatients();
    const sel = document.getElementById('patientIdSelect');
    if (!sel || !Array.isArray(list) || list.length === 0) return;
    sel.innerHTML = list.map(p => `<option value="${p.id}">${p.id} (${p.name})</option>`).join('');
    if (selectedId) sel.value = selectedId;
  } catch (e) {
    console.warn('Patient selector load:', e);
  }
}

async function populatePage1FromPatient(pid) {
  try {
    const data = await API.getPatient(pid);
    const p = data.patient;
    if (!p) return;
    document.getElementById('regFullName').value = p.name || '';
    document.getElementById('regPatientId').value = p.id || pid;
    document.getElementById('regAge').value = p.age || '';
    document.getElementById('regGender').value = p.gender || '';
    document.getElementById('regDob').value = p.dob || '';
    document.getElementById('regPhone').value = p.phone || '';
    document.getElementById('regEmail').value = p.email || '';
    document.getElementById('regAddress').value = p.address || '';
    document.getElementById('regEmergencyContact').value = p.emergency_contact || '';
    document.getElementById('regConditions').value = p.existing_conditions || '';
    document.getElementById('regAllergies').value = p.allergies || '';
    document.getElementById('regHistory').value = p.medical_history || '';
    document.getElementById('p2PatientIdBadge').textContent = p.id;
  } catch (e) {
    console.warn('Populate Page 1:', e);
  }
}

function initSpeech() {
  speechAssistant = new SpeechAssistant({
    micBtn: document.getElementById('micBtn'),
    chatInput: document.getElementById('chatInput'),
    chatMessages: document.getElementById('chatMessages'),
    statusElem: document.getElementById('speechStatus'),
    onVitalsExtracted: (vitals) => {
      // Auto populate Manual IoT Health Data Input form
      if (vitals.heart_rate) document.getElementById('heartRate').value = vitals.heart_rate;
      if (vitals.spo2) document.getElementById('spo2').value = vitals.spo2;
      if (vitals.temperature) document.getElementById('temperature').value = vitals.temperature;
      if (vitals.bp_systolic) document.getElementById('bpSystolic').value = vitals.bp_systolic;
      if (vitals.bp_diastolic) document.getElementById('bpDiastolic').value = vitals.bp_diastolic;
      if (vitals.weight) document.getElementById('weight').value = vitals.weight;
      if (vitals.symptoms) document.getElementById('symptoms').value = vitals.symptoms;

      // Visual flash indicator on form
      const card = document.getElementById('vitalsInputCard');
      if (card) {
        card.style.borderColor = '#10B981';
        card.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.18)';
        setTimeout(() => {
          card.style.borderColor = '';
          card.style.boxShadow = '';
        }, 1500);
      }

      // Automatically transmit to Patient Digital Twin so Avatar, Anomalies & Two-Stage AI update immediately
      const form = document.getElementById('vitalsForm');
      if (form) {
        form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    }
  });

  const micBtn = document.getElementById('micBtn');
  if (micBtn) {
    micBtn.addEventListener('click', () => speechAssistant.toggleRecording());
  }

  const sendBtn = document.getElementById('sendChatBtn');
  if (sendBtn) {
    sendBtn.addEventListener('click', () => speechAssistant.handleSendMessage());
  }

  const chatInput = document.getElementById('chatInput');
  if (chatInput) {
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') speechAssistant.handleSendMessage();
    });
  }
}

function initPresets() {
  const presets = {
    normal: {
      hr: 72, spo2: 98, temp: 36.8, sys: 120, dia: 80, wt: 78.5,
      symptoms: 'Feeling healthy, normal energy level', activity: 'Resting'
    },
    tachycardia: {
      hr: 116, spo2: 96, temp: 37.1, sys: 138, dia: 88, wt: 78.5,
      symptoms: 'Palpitations, mild flutter sensation in chest', activity: 'Sitting'
    },
    respiratory: {
      hr: 110, spo2: 91, temp: 37.5, sys: 134, dia: 84, wt: 78.6,
      symptoms: 'Shortness of breath on mild exertion, dry cough', activity: 'Resting'
    },
    hypertensive: {
      hr: 94, spo2: 97, temp: 36.9, sys: 178, dia: 114, wt: 79.0,
      symptoms: 'Pounding headache, neck tension, visual blurriness', activity: 'Resting'
    },
    febrile: {
      hr: 124, spo2: 92, temp: 39.1, sys: 102, dia: 64, wt: 78.2,
      symptoms: 'High fever, rigors, body aches and severe fatigue', activity: 'In Bed'
    }
  };

  document.querySelectorAll('.preset-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const type = pill.getAttribute('data-preset');
      const p = presets[type];
      if (!p) return;

      document.getElementById('heartRate').value = p.hr;
      document.getElementById('spo2').value = p.spo2;
      document.getElementById('temperature').value = p.temp;
      document.getElementById('bpSystolic').value = p.sys;
      document.getElementById('bpDiastolic').value = p.dia;
      document.getElementById('weight').value = p.wt;
      document.getElementById('symptoms').value = p.symptoms;
      document.getElementById('activity').value = p.activity;

      // Submit immediately for snappy demonstration
      document.getElementById('vitalsForm').dispatchEvent(new Event('submit'));
    });
  });
}

function initFormHandler() {
  const form = document.getElementById('vitalsForm');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      patient_id: document.getElementById('patientIdSelect')?.value || 'P-101',
      heart_rate: parseFloat(document.getElementById('heartRate').value),
      spo2: parseFloat(document.getElementById('spo2').value),
      temperature: parseFloat(document.getElementById('temperature').value),
      bp_systolic: parseFloat(document.getElementById('bpSystolic').value),
      bp_diastolic: parseFloat(document.getElementById('bpDiastolic').value),
      weight: parseFloat(document.getElementById('weight').value),
      symptoms: document.getElementById('symptoms').value,
      activity: document.getElementById('activity').value
    };

    try {
      const res = await API.submitVitals(payload);
      if (res.success) {
        updateTwinDisplay(res.ai_evaluation, payload);
        await loadVitalsHistory();
        form.reset();
        const symInput = document.getElementById('symptoms');
        if (symInput) symInput.value = '';
      }
    } catch (err) {
      console.error('Failed to submit vitals:', err);
      alert('Error updating Digital Twin vitals.');
    }
  });
}

async function loadPatientData(pid = null) {
  try {
    const targetId = pid || currentPatientId || 'P-101';
    const data = await API.getPatient(targetId);
    const p = data.patient;
    
    // Fill baseline labels
    document.getElementById('patName').textContent = p.name;
    document.getElementById('patMeta').textContent = `${p.age} yrs • ${p.gender} • Blood Group: ${p.blood_group} • ID: ${p.id}`;
    document.getElementById('patHistory').textContent = p.medical_history;
    document.getElementById('baseHr').textContent = `${p.baseline_hr} bpm`;
    document.getElementById('baseSpo2').textContent = `${p.baseline_spo2}%`;
    document.getElementById('baseTemp').textContent = `${p.baseline_temp}°C`;
    document.getElementById('baseBp').textContent = `${p.baseline_bp_sys}/${p.baseline_bp_dia} mmHg`;

    if (data.latest_vitals) {
      const lv = data.latest_vitals;
      document.getElementById('heartRate').value = lv.heart_rate;
      document.getElementById('spo2').value = lv.spo2;
      document.getElementById('temperature').value = lv.temperature;
      document.getElementById('bpSystolic').value = lv.bp_systolic;
      document.getElementById('bpDiastolic').value = lv.bp_diastolic;
      document.getElementById('weight').value = lv.weight;
      document.getElementById('symptoms').value = lv.symptoms || '';
      document.getElementById('activity').value = lv.activity || 'Resting';

      // Re-trigger evaluation update
      const evaluation = {
        risk_score: lv.risk_score,
        risk_level: lv.risk_level,
        anomaly_flags: lv.anomaly_flags || [],
        organ_stress: {
          cardiac: lv.risk_score > 60 ? 70 : 20,
          respiratory: lv.spo2 < 94 ? 65 : 15,
          vascular: lv.bp_systolic > 140 ? 60 : 15,
          thermo: lv.temperature > 37.8 ? 65 : 15
        }
      };
      updateTwinDisplay(evaluation, lv);
    }
  } catch (err) {
    console.error('Error loading patient baseline:', err);
  }
}

function updateTwinDisplay(ai, vitals) {
  // Update Risk Level Badge
  const badge = document.getElementById('riskBadge');
  badge.textContent = `RISK: ${ai.risk_level.toUpperCase()}`;
  badge.className = `risk-badge risk-${ai.risk_level.toLowerCase()}`;

  // Update Risk Score
  const scoreVal = document.getElementById('riskScoreVal');
  scoreVal.textContent = ai.risk_score;
  scoreVal.style.color = ai.risk_level === 'Critical' ? 'var(--c-critical)' : 
                         ai.risk_level === 'Elevated' ? 'var(--c-elevated)' :
                         ai.risk_level === 'Moderate' ? 'var(--c-moderate)' : 'var(--c-normal)';

  // Update Live Metric Pills
  document.getElementById('liveHrVal').textContent = vitals.heart_rate;
  document.getElementById('liveSpo2Val').textContent = vitals.spo2;
  document.getElementById('liveTempVal').textContent = vitals.temperature;
  document.getElementById('liveBpVal').textContent = `${vitals.bp_systolic}/${vitals.bp_diastolic}`;

  // Update Twin Avatar Organ Nodes (2D SVG Highlighting & Blinking)
  const stress = ai.organ_stress || {};
  const symText = `${vitals.symptoms || ''} ${(ai.anomaly_flags || []).join(' ')}`.toLowerCase();

  let cardiacLvl = stress.cardiac || 0;
  let pulmoLvl = stress.respiratory || 0;
  let vascularLvl = stress.vascular || 0;
  let neuroLvl = stress.thermo || 0;
  let hepaticLvl = (stress.thermo || 0) >= 60 ? 60 : 0;
  let gastricLvl = 0;
  let renalLvl = 0;

  if (/chest|heart|palpitation|tachycardia|cardiac/.test(symText)) cardiacLvl = Math.max(cardiacLvl, 65);
  if (/breath|cough|spo2|hypox|lung|respiratory|asthma/.test(symText)) pulmoLvl = Math.max(pulmoLvl, 65);
  if (/bp|pressure|hypertens|vascular/.test(symText)) vascularLvl = Math.max(vascularLvl, 65);
  if (/headache|dizzy|dizziness|neuro|fever|febrile|confusion/.test(symText)) neuroLvl = Math.max(neuroLvl, 65);
  if (/stomach|abdom|nausea|vomit|gastric/.test(symText)) gastricLvl = 65;
  if (/kidney|renal|urine|bladder/.test(symText)) renalLvl = 65;
  if (/liver|hepatic|jaundice/.test(symText)) hepaticLvl = 65;

  updateNodeStress('nodeCardiac', cardiacLvl);
  updateNodeStress('nodePulmo', pulmoLvl);
  updateNodeStress('nodeVascular', vascularLvl);
  updateNodeStress('nodeNeuro', neuroLvl);
  updateNodeStress('nodeHepatic', hepaticLvl);
  updateNodeStress('nodeGastric', gastricLvl);
  updateNodeStress('nodeRenal', renalLvl);
  if (activeOrganKey) showOrganCallout(activeOrganKey);

  // Update 3-Tier Alert Category Badge
  const alertCat = ai.alert_category || (ai.risk_level === 'Critical' ? 'Critical Review' : (ai.risk_level === 'Normal' ? 'Normal' : 'Warning'));
  const catBadge = document.getElementById('alertCategoryBadge');
  if (catBadge) {
    catBadge.textContent = `ALERT: ${alertCat.toUpperCase()}`;
    catBadge.className = `risk-badge risk-${alertCat === 'Critical Review' ? 'critical' : (alertCat === 'Warning' ? 'moderate' : 'normal')}`;
  }

  // Update Sensor Quality Index (SQI) & False Alarm Filter
  const sqi = ai.sensor_quality || { sqi_score: 95, quality_rating: "Optimal", needs_remeasurement: false, quality_reasons: [] };
  const sqiVal = document.getElementById('sqiScoreVal');
  const sqiRating = document.getElementById('sqiRating');
  const remeasureBanner = document.getElementById('remeasurementAlertBanner');
  
  if (sqiVal) sqiVal.textContent = `${sqi.sqi_score}%`;
  if (sqiRating) {
    sqiRating.textContent = sqi.quality_rating;
    sqiRating.style.color = sqi.sqi_score >= 80 ? 'var(--c-normal)' : (sqi.sqi_score >= 65 ? 'var(--c-moderate)' : 'var(--c-critical)');
  }
  if (remeasureBanner) {
    if (sqi.needs_remeasurement) {
      remeasureBanner.style.display = 'block';
      const reasonText = sqi.quality_reasons.length > 0 ? sqi.quality_reasons[0] : "Abnormal sensor signal detected.";
      document.getElementById('remeasureReasonText').textContent = reasonText;
    } else {
      remeasureBanner.style.display = 'none';
    }
  }

  // Update Stage 1 Statistical Z-Scores
  const st1 = ai.stage_1_statistical || {};
  const z = st1.z_scores || {};
  if (document.getElementById('zHrVal')) document.getElementById('zHrVal').textContent = z.hr_z !== undefined ? `${z.hr_z}σ` : '--';
  if (document.getElementById('zSpo2Val')) document.getElementById('zSpo2Val').textContent = z.spo2_z !== undefined ? `${z.spo2_z}σ` : '--';
  if (document.getElementById('zTempVal')) document.getElementById('zTempVal').textContent = z.temp_z !== undefined ? `${z.temp_z}σ` : '--';
  if (document.getElementById('zSysVal')) document.getElementById('zSysVal').textContent = z.sys_z !== undefined ? `${z.sys_z}σ` : '--';

  // Update Stage 2 Machine Learning (Isolation Forest)
  const st2 = ai.stage_2_machine_learning || {};
  if (document.getElementById('mlAnomalyScore')) {
    document.getElementById('mlAnomalyScore').textContent = st2.anomaly_score !== undefined ? st2.anomaly_score : '0.12';
    document.getElementById('mlAnomalyScore').style.color = st2.is_anomaly ? 'var(--c-critical)' : 'var(--c-normal)';
  }
  if (document.getElementById('mlPatternVerdict')) {
    document.getElementById('mlPatternVerdict').textContent = st2.is_anomaly ? 'Non-Linear Outlier Pattern' : 'Conforms to Normal Manifold';
    document.getElementById('mlPatternVerdict').style.color = st2.is_anomaly ? 'var(--c-critical)' : 'var(--c-normal)';
  }
  if (document.getElementById('mlPersistenceStatus')) {
    document.getElementById('mlPersistenceStatus').textContent = st2.is_persistent ? 'Persistent Trend (Verified)' : 'Transient / Filtered';
  }

  // Update Virtual Patient Twin Avatar Problem Banner
  const problemBanner = document.getElementById('avatarProblemBanner');
  const problemTitle = document.getElementById('avatarProblemTitle');
  const affectedOrgansEl = document.getElementById('avatarAffectedOrgans');
  const problemDesc = document.getElementById('avatarProblemDesc');
  if (problemBanner && problemTitle && problemDesc) {
    const stressed = Object.entries(stress)
      .filter(([, val]) => val >= 30)
      .sort((a, b) => b[1] - a[1])
      .map(([k, val]) => `${k.charAt(0).toUpperCase() + k.slice(1)} (${Math.round(val)}%)`);
    const ds = ai.disease_summary || {};
    const isHigh = ai.risk_level === 'Critical' || ai.risk_level === 'Elevated';
    const isMod = ai.risk_level === 'Moderate';

    if (isHigh) {
      problemBanner.style.background = '#FEF2F2';
      problemBanner.style.borderColor = '#FECACA';
      problemTitle.style.color = '#991B1B';
      problemDesc.style.color = '#7F1D1D';
      if (affectedOrgansEl) affectedOrgansEl.style.color = '#B91C1C';
      problemTitle.textContent = `🚨 Detected Problem: ${ds.suspected_condition || 'Critical Physiological Stress'}`;
    } else if (isMod || stressed.length > 0) {
      problemBanner.style.background = '#FFFBEB';
      problemBanner.style.borderColor = '#FDE68A';
      problemTitle.style.color = '#92400E';
      problemDesc.style.color = '#78350F';
      if (affectedOrgansEl) affectedOrgansEl.style.color = '#B45309';
      problemTitle.textContent = `⚠️ Detected Problem: ${ds.suspected_condition || 'Moderate Baseline Drift'}`;
    } else {
      problemBanner.style.background = '#ECFDF5';
      problemBanner.style.borderColor = '#A7F3D0';
      problemTitle.style.color = '#065F46';
      problemDesc.style.color = '#047857';
      if (affectedOrgansEl) affectedOrgansEl.style.color = '#047857';
      problemTitle.textContent = '✅ Physiological Status: All Organ Systems Stable';
    }
    if (affectedOrgansEl) {
      affectedOrgansEl.textContent = stressed.length > 0 ? `Affected: ${stressed.join(', ')}` : 'No acute organ stress detected';
    }
    problemDesc.textContent = ds.summary_text || 'All vital parameters are within expected baseline thresholds.';
  }

  // Update AI Disease Summary
  if (ai.disease_summary) {
    const condEl = document.getElementById('diseaseSummaryCondition');
    const deptEl = document.getElementById('diseaseSummaryDept');
    const textEl = document.getElementById('diseaseSummaryText');
    const causesEl = document.getElementById('diseaseSummaryCauses');
    const actionsEl = document.getElementById('diseaseSummaryActions');
    if (condEl) condEl.textContent = ai.disease_summary.suspected_condition || 'Clinical Assessment';
    if (deptEl) deptEl.textContent = `Dept: ${ai.disease_summary.recommended_department || 'General Medicine'}`;
    if (textEl) textEl.textContent = ai.disease_summary.summary_text || '';
    if (causesEl && Array.isArray(ai.disease_summary.possible_causes)) {
      causesEl.textContent = ai.disease_summary.possible_causes.join(' • ');
    }
    if (actionsEl && ai.disease_summary.recommended_actions) {
      actionsEl.textContent = ai.disease_summary.recommended_actions;
    }
  }

  // Update Anomaly Flags
  const flagContainer = document.getElementById('anomalyFlagsList');
  flagContainer.innerHTML = '';
  if (ai.anomaly_flags && ai.anomaly_flags.length > 0) {
    ai.anomaly_flags.forEach(flag => {
      const item = document.createElement('li');
      item.textContent = flag;
      item.style.color = flag.includes('Severe') || flag.includes('Critical') ? 'var(--c-critical)' : 'var(--c-text-primary)';
      flagContainer.appendChild(item);
    });
  } else {
    const item = document.createElement('li');
    item.textContent = 'All vital parameters within normal baseline thresholds.';
    item.style.color = 'var(--c-normal)';
    flagContainer.appendChild(item);
  }
}

function updateNodeStress(nodeId, level) {
  const node = document.getElementById(nodeId);
  if (!node) return;
  node.classList.remove('stress-normal', 'stress-moderate', 'stress-high');
  if (level >= 60) {
    node.classList.add('stress-high');
  } else if (level >= 30) {
    node.classList.add('stress-moderate');
  } else {
    node.classList.add('stress-normal');
  }
}

async function loadVitalsHistory(pid = null) {
  try {
    const targetId = pid || currentPatientId || 'P-101';
    const list = await API.getVitalsHistory(targetId);
    renderHistoryTable(list);
    renderHistoryChart(list);
  } catch (err) {
    console.error('Error fetching history:', err);
  }
}

function renderHistoryTable(list) {
  const tbody = document.getElementById('historyTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const reversed = [...list].reverse().slice(0, 8);
  reversed.forEach(row => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${row.timestamp ? row.timestamp.split(' ')[1] || row.timestamp : '--'}</td>
      <td><strong>${row.heart_rate}</strong> bpm</td>
      <td>${row.spo2}%</td>
      <td>${row.temperature}°C</td>
      <td>${row.bp_systolic}/${row.bp_diastolic}</td>
      <td>${row.weight} kg</td>
      <td><span class="risk-badge risk-${(row.risk_level||'normal').toLowerCase()}">${row.risk_level} (${row.risk_score})</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderHistoryChart(list) {
  const canvas = document.getElementById('patientHistoryChart');
  if (!canvas || typeof Chart === 'undefined') return;

  const labels = list.map(item => item.timestamp ? item.timestamp.split(' ')[1] : '');
  const hrData = list.map(item => item.heart_rate);
  const spo2Data = list.map(item => item.spo2);
  const sysBpData = list.map(item => item.bp_systolic);

  if (vitalsChart) {
    vitalsChart.destroy();
  }

  const ctx = canvas.getContext('2d');
  vitalsChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Heart Rate (bpm)',
          data: hrData,
          borderColor: '#2563EB',
          backgroundColor: 'rgba(37, 99, 235, 0.12)',
          tension: 0.35,
          yAxisID: 'y'
        },
        {
          label: 'SpO2 (%)',
          data: spo2Data,
          borderColor: '#10B981',
          backgroundColor: 'transparent',
          borderDash: [4, 4],
          tension: 0.35,
          yAxisID: 'y1'
        },
        {
          label: 'BP Systolic (mmHg)',
          data: sysBpData,
          borderColor: '#EF4444',
          backgroundColor: 'transparent',
          tension: 0.35,
          yAxisID: 'y'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#475569', font: { family: 'Inter' } }
        }
      },
      scales: {
        x: {
          ticks: { color: '#64748B' },
          grid: { color: '#E2E8F0' }
        },
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          title: { display: true, text: 'HR / BP (mmHg)', color: '#64748B' },
          ticks: { color: '#64748B' },
          grid: { color: '#E2E8F0' }
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          min: 80,
          max: 100,
          title: { display: true, text: 'SpO2 (%)', color: '#10B981' },
          ticks: { color: '#10B981' },
          grid: { drawOnChartArea: false }
        }
      }
    }
  });
}
