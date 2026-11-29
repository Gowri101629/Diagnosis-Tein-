/**
 * DiagnosTwin AI - Patient Digital Twin Controller
 */

let vitalsChart = null;
let speechAssistant = null;

document.addEventListener('DOMContentLoaded', async () => {
  initPresets();
  initFormHandler();
  initSpeech();
  await loadPatientData();
  await loadVitalsHistory();
});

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
      }
    } catch (err) {
      console.error('Failed to submit vitals:', err);
      alert('Error updating Digital Twin vitals.');
    }
  });
}

async function loadPatientData() {
  try {
    const data = await API.getPatient('P-101');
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

  // Update Twin Avatar Organ Nodes
  const stress = ai.organ_stress || {};
  updateNodeStress('nodeCardiac', stress.cardiac || 0);
  updateNodeStress('nodePulmo', stress.respiratory || 0);
  updateNodeStress('nodeVascular', stress.vascular || 0);
  updateNodeStress('nodeThermo', stress.thermo || 0);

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

async function loadVitalsHistory() {
  try {
    const list = await API.getVitalsHistory('P-101');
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
