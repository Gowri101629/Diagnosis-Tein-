/**
 * DiagnosTwin AI - Complete Hospital Digital Twin Controller
 * Integrates Reference Image 1 (Bed Management), Reference Image 2 (Doctors Management),
 * 14-Step Admission Workflow, Doctor AI Diagnosis Review, What-If Simulation,
 * HAPI FHIR R4, ABDM Sandbox, and RBAC (ADMIN / DOCTOR / NURSE / PATIENT).
 */

let simulationChart = null;
let forecastChart = null;
let allBedsCache = [];
let allDoctorsCache = [];
let workflowState = {
  assessment: null,
  selectedBedId: null,
  recommendedBedId: null,
  selectedDoctorId: null,
  selectedDoctorName: null,
  recommendedDoctorId: null
};

document.addEventListener('DOMContentLoaded', async () => {
  const isAuthed = initAuthGuard();
  initSidebarNavigation();
  initNotificationBell();
  initSimSliders();
  initBedManagement();
  initAdmissionWorkflow();
  initTestSuiteModal();
  initBridgeControls();
  initAppointmentsForm();

  const dateLbl = document.getElementById('todayDateLabel');
  if (dateLbl) {
    dateLbl.textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }

  if (isAuthed) {
    await initHospitalDataAfterAuth();
  }
});

async function initHospitalDataAfterAuth() {
  const shell = document.getElementById('hmsAppShell');
  if (shell) shell.style.display = 'flex';
  await refreshAllHospitalState();
  await loadDepartments();
  await loadFhirDirectory(false);
  await loadAbdmDirectory(false);
  await runSimCalculation();
  await loadForecast();
  await loadScenarioComparison();
  await loadIntegratedBridge();
  startBedsideEmergencyPolling();
}

function startBedsideEmergencyPolling() {
  pollBedsideEmergency();
  setInterval(pollBedsideEmergency, 4000);
}

async function pollBedsideEmergency() {
  try {
    const res = await fetch('/api/iot/bedside-display');
    if (!res.ok) return;
    const data = await res.json();
    const banner = document.getElementById('bedsideEmergencyBanner');
    const txt = document.getElementById('bedsideEmergencyText');
    if (!banner || !txt) return;
    if (data.emergency_active) {
      const em = data.emergency || {};
      txt.textContent = `Bed ${em.bed_id || data.bed_id} (${em.patient_name || data.patient_name}) triggered emergency call at ${em.triggered_at || 'now'} • Vitals: ${data.vitals_line}`;
      banner.style.display = 'flex';
    } else {
      banner.style.display = 'none';
    }
  } catch (_) {}
}

window.clearBedsideEmergency = async function() {
  try {
    await fetch('/api/iot/emergency-call/clear', { method: 'POST' });
    const banner = document.getElementById('bedsideEmergencyBanner');
    if (banner) banner.style.display = 'none';
  } catch (_) {}
};

// ---------------- Sidebar Navigation ----------------
function initSidebarNavigation() {
  document.querySelectorAll('#hmsSidebarNav .hms-nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-view');
      switchHmsView(view);
    });
  });

  const globalSearch = document.getElementById('globalSearchInput');
  if (globalSearch) {
    globalSearch.addEventListener('input', (e) => {
      const term = e.target.value.trim();
      const bedSearch = document.getElementById('bedSearchInput');
      const docSearch = document.getElementById('doctorSearchInput');
      if (bedSearch) bedSearch.value = term;
      if (docSearch) docSearch.value = term;
      loadBedCategoriesView();
      loadDoctors();
    });
  }
}

const ROLE_ALLOWED_VIEWS = {
  ADMIN: ['dashboard', 'doctors', 'patients', 'appointments', 'departments', 'beds', 'reviews', 'reports', 'settings'],
  DOCTOR: ['dashboard', 'reviews'],
  NURSE: ['dashboard', 'patients', 'beds', 'reports'],
  MANAGEMENT: ['doctors', 'departments', 'appointments', 'reports'],
  PATIENT: ['dashboard', 'appointments', 'reports']
};

function getCurrentUserRole() {
  try {
    const u = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
    return (u.role || 'ADMIN').toUpperCase();
  } catch (_) {
    return 'ADMIN';
  }
}

window.switchHmsView = function(viewName) {
  const role = getCurrentUserRole();
  const allowed = ROLE_ALLOWED_VIEWS[role] || ROLE_ALLOWED_VIEWS.ADMIN;
  if (!allowed.includes(viewName)) {
    viewName = allowed[0] || 'dashboard';
  }

  document.querySelectorAll('#hmsSidebarNav .hms-nav-item').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-view') === viewName);
  });
  document.querySelectorAll('.hms-view').forEach(v => v.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  if (viewName === 'beds') loadBedCategoriesView();
  if (viewName === 'doctors') loadDoctors();
  if (viewName === 'patients') loadRecentTwinReadingsLog();
  if (viewName === 'reviews') loadAiReviews();
  if (viewName === 'appointments') loadAppointments();
  if (viewName === 'reports') loadClinicalReports();
};

// ---------------- Authentication & RBAC ----------------
const HOSPITAL_AUTH_KEY = 'diagnostwin_hospital_session_v2';

function initAuthGuard() {
  // Invalidate any legacy pre-lock demo token so existing tabs require fresh ID & password login
  if (sessionStorage.getItem('diagnostwin_auth_token') && !sessionStorage.getItem(HOSPITAL_AUTH_KEY)) {
    sessionStorage.removeItem('diagnostwin_auth_token');
    sessionStorage.removeItem('diagnostwin_user');
  }

  const token = sessionStorage.getItem(HOSPITAL_AUTH_KEY);
  const modal = document.getElementById('loginModal');
  const shell = document.getElementById('hmsAppShell');
  const loginForm = document.getElementById('hospitalLoginForm');
  const logoutBtn = document.getElementById('logoutBtn');

  if (!token) {
    if (shell) shell.style.display = 'none';
    if (modal) modal.classList.add('active');
  } else {
    if (modal) modal.classList.remove('active');
    if (shell) shell.style.display = 'flex';
    applyUserToUi(JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}'));
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = document.getElementById('loginUsername').value.trim();
      const pass = document.getElementById('loginPassword').value.trim();
      const errElem = document.getElementById('loginError');
      try {
        const res = await API.hospitalLogin(user, pass);
        if (res.authenticated) {
          sessionStorage.setItem(HOSPITAL_AUTH_KEY, res.user.session_token);
          sessionStorage.setItem('diagnostwin_user', JSON.stringify(res.user));
          if (modal) modal.classList.remove('active');
          applyUserToUi(res.user);
          if (errElem) errElem.textContent = '';
          await initHospitalDataAfterAuth();
        }
      } catch (err) {
        if (errElem) errElem.textContent = err.message || 'Access Denied. Invalid ID or Password.';
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      sessionStorage.removeItem(HOSPITAL_AUTH_KEY);
      sessionStorage.removeItem('diagnostwin_auth_token');
      sessionStorage.removeItem('diagnostwin_user');
      if (shell) shell.style.display = 'none';
      if (modal) modal.classList.add('active');
    });
  }

  return Boolean(token);
}

window.quickRoleLogin = async function(username, password) {
  if (!sessionStorage.getItem(HOSPITAL_AUTH_KEY)) return;
  try {
    const res = await API.hospitalLogin(username, password);
    if (res.authenticated) {
      sessionStorage.setItem(HOSPITAL_AUTH_KEY, res.user.session_token);
      sessionStorage.setItem('diagnostwin_user', JSON.stringify(res.user));
      document.getElementById('loginModal')?.classList.remove('active');
      applyUserToUi(res.user);
      await loadAuditLogs();
      await loadAiReviews();
    }
  } catch (err) {
    alert(err.message);
  }
};

function applyUserToUi(user) {
  const uname = user.username || 'hospital_admin';
  const role = (user.role || 'ADMIN').toUpperCase();
  document.getElementById('loggedUserName').textContent = uname;
  document.getElementById('loggedUserRole').textContent = role;
  document.getElementById('sidebarAvatar').textContent = role.slice(0, 2);
  const staffLbl = document.getElementById('admStaffNameLabel');
  if (staffLbl) staffLbl.textContent = `${uname} (${role})`;

  const allowed = ROLE_ALLOWED_VIEWS[role] || ROLE_ALLOWED_VIEWS.ADMIN;
  document.querySelectorAll('#hmsSidebarNav .hms-nav-item[data-view]').forEach(btn => {
    const view = btn.getAttribute('data-view');
    btn.style.display = allowed.includes(view) ? '' : 'none';
  });

  // Hide topbar "Generate Report" button if role cannot access reports
  const topbarReportBtn = document.querySelector('.hms-topbar-actions button[onclick*="reports"]');
  if (topbarReportBtn) {
    topbarReportBtn.style.display = allowed.includes('reports') ? '' : 'none';
  }

  // Ensure active view is allowed for this role
  const activeBtn = document.querySelector('#hmsSidebarNav .hms-nav-item.active');
  const activeView = activeBtn ? activeBtn.getAttribute('data-view') : 'dashboard';
  if (!allowed.includes(activeView)) {
    switchHmsView(allowed[0] || 'dashboard');
  }
}

// ---------------- Notifications Bell (Reference Image 2) ----------------
function initNotificationBell() {
  const bell = document.getElementById('notifBellBtn');
  const dd = document.getElementById('notifDropdown');
  if (bell && dd) {
    bell.addEventListener('click', (e) => {
      e.stopPropagation();
      dd.classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
      if (!dd.contains(e.target) && e.target !== bell) dd.classList.remove('open');
    });
  }
}

async function loadNotifications() {
  try {
    const notifs = await API.getNotifications();
    const unread = notifs.filter(n => !n.is_read).length;
    document.getElementById('notifUnreadCount').textContent = unread;
    const list = document.getElementById('notifList');
    if (!list) return;
    if (notifs.length === 0) {
      list.innerHTML = '<div class="notif-item" style="color:#64748B;">No notifications yet.</div>';
      return;
    }
    list.innerHTML = notifs.map(n => `
      <div class="notif-item" style="${n.is_read ? 'opacity:0.7;' : 'background:#F0FDF4;'}">
        <div style="font-weight:700; color:#0F172A;">${n.title}</div>
        <div style="color:#475569; margin-top:0.15rem;">${n.message}</div>
        <div style="font-size:0.68rem; color:#94A3B8; margin-top:0.2rem;">${n.created_at || ''}</div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Notifications error:', err);
  }
}

window.markAllNotifsRead = async function() {
  await API.markNotificationsRead();
  await loadNotifications();
};

// ---------------- Hospital Overview & KPIs ----------------
async function loadHospitalOverview() {
  try {
    const data = await API.getHospitalOverview();
    const icuStats = data.icu_stats || { total: 0, available: 0, occupied: 0 };
    const gwStats = data.general_stats || { total: 0, available: 0, occupied: 0 };
    const sum = data.summary || {};

    document.getElementById('icuTotal').textContent = icuStats.total;
    document.getElementById('icuOccupied').textContent = icuStats.occupied;
    document.getElementById('icuAvail').textContent = icuStats.available;
    document.getElementById('icuVent').textContent = sum.ventilators_available || 6;

    document.getElementById('kpiGenTotal').textContent = gwStats.total;
    document.getElementById('kpiGenOccupied').textContent = gwStats.occupied;
    document.getElementById('kpiGenAvail').textContent = gwStats.available;

    document.getElementById('statActiveDoctors').textContent = data.active_doctors_count || 0;
    document.getElementById('statAvailNurses').textContent = data.available_nurses_count || 0;
    document.getElementById('statEmergencyPatients').textContent = data.current_emergency_patients || 0;
    document.getElementById('statTotalAdmitted').textContent = data.total_admitted_patients || 0;

    // Reference Image 1 Top 4 KPIs
    document.getElementById('ref1TotalBeds').textContent = sum.total_beds || 0;
    document.getElementById('ref1TotalOcc').textContent = sum.occupied_beds || 0;
    document.getElementById('ref1AllottedToday').textContent = sum.allotted_today || 0;
    document.getElementById('ref1DischargedToday').textContent = sum.discharged_today || 0;

    const pendingRev = data.pending_ai_reviews || 0;
    const badgeEl = document.getElementById('pendingReviewBadge');
    const dashRevEl = document.getElementById('dashPendingReviews');
    if (badgeEl) {
      badgeEl.textContent = pendingRev;
      badgeEl.style.display = pendingRev > 0 ? '' : 'none';
    }
    if (dashRevEl) dashRevEl.textContent = pendingRev;

    renderTriageQueue(data.triage_queue || []);
    renderMonitoredPatients(data.recent_monitored_patients || []);
    renderAdmissionsHistory(data.admissions_history || []);
  } catch (err) {
    console.error('Overview error:', err);
  }
}

// ---------------- Reference Image 1: Bed Management (Categories + Cards) ----------------
function initBedManagement() {
  document.getElementById('bedSearchInput')?.addEventListener('input', loadBedCategoriesView);
  document.getElementById('bedStatusFilter')?.addEventListener('change', loadBedCategoriesView);
  document.getElementById('closeBedModalBtn')?.addEventListener('click', () => document.getElementById('bedDetailModal').classList.remove('active'));

  const addBedModal = document.getElementById('addBedModal');
  document.getElementById('openAddBedModalBtn')?.addEventListener('click', () => addBedModal.classList.add('active'));
  document.getElementById('closeAddBedModalBtn')?.addEventListener('click', () => addBedModal.classList.remove('active'));

  document.getElementById('addBedForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('addBedError');
    errEl.textContent = '';
    try {
      await API.createBed({
        bed_id: document.getElementById('newBedId').value.trim(),
        ward_type: document.getElementById('newBedWard').value,
        status: document.getElementById('newBedStatus').value
      });
      addBedModal.classList.remove('active');
      e.target.reset();
      await refreshAllHospitalState();
    } catch (err) {
      errEl.textContent = err.message;
    }
  });

  const addCatModal = document.getElementById('addCategoryModal');
  document.getElementById('openAddCatModalBtn')?.addEventListener('click', () => addCatModal.classList.add('active'));
  document.getElementById('closeAddCatModalBtn')?.addEventListener('click', () => addCatModal.classList.remove('active'));

  document.getElementById('addCategoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('addCatError');
    errEl.textContent = '';
    try {
      await API.createBedCategory({
        name: document.getElementById('newCatName').value.trim(),
        description: document.getElementById('newCatDesc').value.trim(),
        acuity_level: document.getElementById('newCatAcuity').value
      });
      addCatModal.classList.remove('active');
      e.target.reset();
      await refreshAllHospitalState();
    } catch (err) {
      errEl.textContent = err.message;
    }
  });
}

window.loadBedCategoriesView = async function() {
  try {
    const statusFilter = document.getElementById('bedStatusFilter')?.value || 'All';
    const search = document.getElementById('bedSearchInput')?.value || '';
    const [cats, bedsRes] = await Promise.all([
      API.getBedCategories(),
      API.getBeds('All', statusFilter, search)
    ]);
    allBedsCache = bedsRes.beds || [];

    // Sync ward dropdown in Add Bed Modal
    const wardSel = document.getElementById('newBedWard');
    if (wardSel) {
      wardSel.innerHTML = cats.map(c => `<option value="${c.name}">${c.name}</option>`).join('');
    }

    const container = document.getElementById('bedCategoriesContainer');
    if (!container) return;
    container.innerHTML = '';

    cats.forEach(cat => {
      const catBeds = allBedsCache.filter(b => b.ward_type.toLowerCase() === cat.name.toLowerCase());
      const section = document.createElement('div');
      section.className = 'bed-category-section';

      const cardsHtml = catBeds.length === 0
        ? '<div style="grid-column:1/-1; color:#64748B; font-size:0.84rem; padding:0.5rem;">No beds match filters in this category.</div>'
        : catBeds.map(bed => {
            const st = bed.status.toLowerCase();
            const isAiRec = workflowState.recommendedBedId === bed.id;
            const statusLabel = bed.status === 'Maintenance' ? 'Under Maintenance' : bed.status;
            return `
              <div class="ref1-bed-card ref1-bed-${st} ${isAiRec ? 'ai-recommended-bed' : ''}" onclick="openBedDetailModal('${bed.id}')">
                ${isAiRec ? '<div class="ai-rec-ribbon">AI RECOMMENDED</div>' : ''}
                <div class="ref1-bed-icon">🛏️</div>
                <div class="ref1-bed-id">${bed.id}</div>
                <span class="ref1-bed-badge badge-${st}">${statusLabel}</span>
                <div class="ref1-bed-sub">
                  ${bed.status === 'Occupied'
                    ? `<strong>${bed.patient_name || 'Patient'}</strong><br>${bed.assigned_doctor_name || ''}`
                    : (bed.status === 'Reserved' ? 'Reserved Hold' : (bed.status === 'Maintenance' ? 'Maintenance' : cat.name))}
                </div>
              </div>
            `;
          }).join('');

      section.innerHTML = `
        <div class="bed-category-header">
          <div>
            <span class="bed-category-title">${cat.name} Beds (${cat.total || 0})</span>
            <span style="font-size:0.76rem; color:#64748B; margin-left:0.5rem;">${cat.description || ''}</span>
          </div>
          <div class="bed-category-pills">
            <span class="count-pill-green">● Available: ${cat.available || 0}</span>
            <span class="count-pill-red">● Occupied: ${cat.occupied || 0}</span>
            ${!['ICU', 'General Ward', 'Private', 'AC Ward'].includes(cat.name)
              ? `<button type="button" class="hms-btn hms-btn-outline hms-btn-sm" onclick="removeCategory('${cat.id}')">Remove</button>` : ''}
          </div>
        </div>
        <div class="ref1-bed-grid">${cardsHtml}</div>
      `;
      container.appendChild(section);
    });
  } catch (err) {
    console.error('Error loading bed categories:', err);
  }
};

window.removeCategory = async function(catId) {
  if (!confirm('Remove this bed category?')) return;
  try {
    await API.deleteBedCategory(catId);
    await refreshAllHospitalState();
  } catch (err) {
    alert(err.message);
  }
};

window.openBedDetailModal = async function(bedId) {
  const res = await API.getBeds('All', 'All', '');
  const bed = (res.beds || []).find(b => b.id === bedId);
  if (!bed) return;
  const modal = document.getElementById('bedDetailModal');
  document.getElementById('bedModalTitle').textContent = `Bed ${bed.id} • ${bed.ward_type}`;
  document.getElementById('bedModalSubtitle').textContent = `${bed.floor_location || bed.ward_type} • Status: ${bed.status}`;
  const body = document.getElementById('bedModalBody');

  if (bed.status === 'Occupied') {
    const availTargets = (res.beds || []).filter(b => b.status === 'Available' && b.id !== bed.id);
    body.innerHTML = `
      <div style="background:#F8FAFC; padding:0.9rem; border-radius:10px; border:1px solid #E2E8F0; margin-bottom:1rem; font-size:0.85rem; line-height:1.6;">
        <div><strong>Patient:</strong> ${bed.patient_name} (${bed.patient_age || '--'}y, ${bed.patient_gender || '--'})</div>
        <div><strong>Condition:</strong> ${bed.patient_condition || '--'} (${bed.severity_level || 'Moderate'})</div>
        <div><strong>Assigned Doctor:</strong> ${bed.assigned_doctor_name || '--'}</div>
        <div><strong>Assigned Nurse:</strong> ${bed.assigned_nurse || '--'}</div>
        <div><strong>Admitted:</strong> ${bed.admitted_at || '--'}</div>
      </div>
      <div style="margin-bottom:1rem;">
        <strong style="font-size:0.84rem;">Transfer Patient to Another Available Bed</strong>
        <div style="display:grid; gap:0.55rem; margin-top:0.5rem;">
          <select id="transferTargetBed" class="form-control">
            ${availTargets.length ? availTargets.map(tb => `<option value="${tb.id}">${tb.id} (${tb.ward_type})</option>`).join('') : '<option value="">No available beds</option>'}
          </select>
          <label style="font-size:0.8rem; display:flex; align-items:center; gap:0.4rem;">
            <input type="checkbox" id="transferAuthCheck" checked> Authorized staff approval confirmed
          </label>
          <button type="button" class="hms-btn hms-btn-blue" onclick="confirmTransfer('${bed.id}')" ${availTargets.length ? '' : 'disabled'}>Confirm Bed Transfer</button>
        </div>
      </div>
      <button type="button" class="hms-btn hms-btn-primary" style="width:100%;" onclick="quickDischargeBed('${bed.id}')">Discharge Patient & Release Bed</button>
    `;
  } else {
    const equip = bed.ward_type === 'ICU' ? 'Ventilator, Multi-Parameter Telemetry, Infusion Pumps' : (bed.ward_type === 'Private' ? 'Dedicated Telemetry, Nurse Call, Private Oxygen' : 'Oxygen Port, Vital Monitor');
    body.innerHTML = `
      <div style="background:#F8FAFC; padding:0.9rem; border-radius:10px; border:1px solid #E2E8F0; margin-bottom:1rem; font-size:0.85rem; line-height:1.6;">
        <div><strong>Bed ID:</strong> ${bed.id}</div>
        <div><strong>Bed Type / Category:</strong> ${bed.ward_type}</div>
        <div><strong>Department / Floor:</strong> ${bed.floor_location || bed.ward_type}</div>
        <div><strong>Equipment:</strong> ${equip}</div>
        <div><strong>Availability:</strong> ${bed.status}</div>
      </div>
      ${bed.status === 'Available' ? `
        <button type="button" class="hms-btn hms-btn-primary" style="width:100%; margin-bottom:0.8rem;" onclick="selectBedFromModal('${bed.id}', '${bed.ward_type}')">
          SELECT BED (${bed.id}) FOR ADMISSION &rarr;
        </button>
      ` : ''}
      <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-bottom:0.7rem;">
        <button type="button" class="hms-btn hms-btn-outline hms-btn-sm" onclick="changeUnoccupiedStatus('${bed.id}', 'Available')">Green: Available</button>
        <button type="button" class="hms-btn hms-btn-outline hms-btn-sm" onclick="changeUnoccupiedStatus('${bed.id}', 'Reserved')">Yellow: Reserved</button>
        <button type="button" class="hms-btn hms-btn-outline hms-btn-sm" onclick="changeUnoccupiedStatus('${bed.id}', 'Maintenance')">Blue: Maintenance</button>
        <button type="button" class="hms-btn hms-btn-danger hms-btn-sm" onclick="removeBed('${bed.id}')">Delete Bed</button>
      </div>
    `;
  }
  modal.classList.add('active');
};

window.selectBedFromModal = async function(bedId, wardType) {
  document.getElementById('bedDetailModal').classList.remove('active');
  workflowState.selectedBedId = bedId;
  const lbl = document.getElementById('selectedBedLabel');
  if (lbl) lbl.textContent = `${bedId} (${wardType})`;
  switchHmsView('dashboard');
  document.getElementById('admissionWorkflowSection')?.scrollIntoView({ behavior: 'smooth' });
  if (workflowState.assessment) {
    await verifyAndSelectBed(bedId);
  }
};

window.changeUnoccupiedStatus = async function(bedId, newStatus) {
  try {
    const user = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
    await API.updateBedStatus(bedId, newStatus, user.username || 'hospital_admin');
    document.getElementById('bedDetailModal').classList.remove('active');
    await refreshAllHospitalState();
  } catch (err) { alert(err.message); }
};

window.removeBed = async function(bedId) {
  if (!confirm(`Delete bed ${bedId}?`)) return;
  try {
    await API.deleteBed(bedId);
    document.getElementById('bedDetailModal').classList.remove('active');
    await refreshAllHospitalState();
  } catch (err) { alert(err.message); }
};

window.confirmTransfer = async function(bedId) {
  const targetId = document.getElementById('transferTargetBed')?.value;
  if (!targetId) return;
  if (!document.getElementById('transferAuthCheck')?.checked) { alert('Staff approval required.'); return; }
  try {
    const user = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
    await API.transferBed(bedId, { target_bed_id: targetId, staff_username: user.username || 'hospital_admin', auth_confirmed: true });
    document.getElementById('bedDetailModal').classList.remove('active');
    await refreshAllHospitalState();
  } catch (err) { alert(err.message); }
};

window.quickDischargeBed = async function(bedId) {
  if (!confirm(`Confirm discharge for bed ${bedId}?`)) return;
  try {
    const user = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
    await API.dischargeBed(bedId, { notes: 'Discharged by authorized staff', staff_username: user.username || 'hospital_admin', auth_confirmed: true });
    document.getElementById('bedDetailModal').classList.remove('active');
    await refreshAllHospitalState();
  } catch (err) { alert(err.message); }
};

// ---------------- Reference Image 2: Doctors Management ----------------
window.loadDoctors = async function() {
  try {
    const list = await API.getDoctors('All', 'All');
    allDoctorsCache = list;

    // 4 Dynamic Doctor KPIs
    document.getElementById('docKpiTotal').textContent = list.length;
    document.getElementById('docKpiAvail').textContent = list.filter(d => d.status === 'On Duty').length;
    document.getElementById('docKpiBusy').textContent = list.filter(d => d.status === 'In Surgery' || d.status === 'On Call').length;
    document.getElementById('docKpiLeave').textContent = list.filter(d => d.status === 'Off Duty').length;

    const search = (document.getElementById('doctorSearchInput')?.value || '').toLowerCase();
    const avail = document.getElementById('docFilterAvail')?.value || 'All';
    const dept = document.getElementById('docFilterDept')?.value || 'All';
    const minExp = parseInt(document.getElementById('docFilterExp')?.value || '0');
    const shiftF = document.getElementById('docFilterShift')?.value || 'All';

    const filtered = list.filter(d => {
      if (avail !== 'All' && d.status !== avail) return false;
      if (dept !== 'All' && d.department !== dept) return false;
      if ((d.experience_years || 0) < minExp) return false;
      if (shiftF !== 'All' && !(d.shift || '').toLowerCase().includes(shiftF.toLowerCase())) return false;
      if (search && !`${d.name} ${d.specialization} ${d.department} ${d.id}`.toLowerCase().includes(search)) return false;
      return true;
    });

    document.getElementById('doctorResultsCount').textContent = `${filtered.length} doctors shown (${list.length} total)`;
    const grid = document.getElementById('doctorsGrid');
    if (!grid) return;
    grid.innerHTML = '';

    const colors = ['#2563EB', '#10B981', '#0D9488', '#6366F1', '#D97706', '#0284C7'];
    filtered.forEach((doc, idx) => {
      const initials = doc.name.replace('Dr. ', '').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
      const badgeCls = doc.status === 'On Duty' ? 'doc-avail-green' :
                       doc.status === 'In Surgery' ? 'doc-avail-blue' :
                       doc.status === 'On Call' ? 'doc-avail-yellow' : 'doc-avail-grey';
      const statusText = doc.status === 'On Duty' ? '● Available' : (doc.status === 'Off Duty' ? '● On Leave' : (doc.status === 'On Call' ? '● Busy / On Call' : '● In Surgery'));
      const canTakeAppt = doc.status === 'On Duty';
      const apptBadgeHtml = canTakeAppt
        ? `<span style="display:inline-block; margin-top:0.25rem; margin-left:0.35rem; font-size:0.72rem; font-weight:700; padding:0.15rem 0.5rem; border-radius:999px; background:#ECFDF5; color:#047857; border:1px solid #A7F3D0;">✓ Can Take Appointment</span>`
        : `<span style="display:inline-block; margin-top:0.25rem; margin-left:0.35rem; font-size:0.72rem; font-weight:700; padding:0.15rem 0.5rem; border-radius:999px; background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA;">✕ Cannot Take Appointment</span>`;
      const card = document.createElement('div');
      card.className = 'ref2-doc-card';
      card.innerHTML = `
        <div class="ref2-doc-top">
          <div class="ref2-doc-avatar" style="background:${colors[idx % colors.length]};">${initials}</div>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:700; font-size:0.98rem; color:#0F172A;">${doc.name} <span style="font-size:0.72rem; color:#64748B; font-weight:500;">(${doc.id})</span></div>
            <div style="font-size:0.8rem; color:#475569;">${doc.department} • ${doc.specialization}</div>
            <span class="ref1-bed-badge ${badgeCls}" style="margin-top:0.25rem;">${statusText}</span>${apptBadgeHtml}
          </div>
        </div>
        <div class="ref2-doc-metrics">
          <div class="ref2-metric-box"><div class="ref2-metric-val">${doc.current_patients || 0}</div><div class="ref2-metric-lbl">Patients</div></div>
          <div class="ref2-metric-box"><div class="ref2-metric-val">${(doc.current_patients || 0) >= 4 ? 'High' : 'Balanced'}</div><div class="ref2-metric-lbl">Workload</div></div>
          <div class="ref2-metric-box"><div class="ref2-metric-val">${doc.experience_years || 10}</div><div class="ref2-metric-lbl">Exp. Years</div></div>
        </div>
        <div style="font-size:0.76rem; color:#64748B; display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.4rem;">
          <span>🕒 ${doc.shift}</span>
          <span>FHIR: <code>${doc.fhir_id || 'local'}</code></span>
        </div>
        <div style="display:flex; gap:0.5rem;">
          <button type="button" class="hms-btn hms-btn-outline hms-btn-sm" style="flex:1;" onclick="openDoctorProfile('${doc.id}')">📅 Schedule / Profile</button>
          ${(doc.status === 'On Duty' || doc.status === 'On Call')
            ? `<button type="button" class="hms-btn hms-btn-primary hms-btn-sm" onclick="selectDoctorFromDirectory('${doc.id}', '${doc.name.replace(/'/g, "\\'")}')">Select</button>` : ''}
        </div>
      `;
      grid.appendChild(card);
    });
  } catch (err) {
    console.error('Load doctors error:', err);
  }
};

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('doctorSearchInput')?.addEventListener('input', loadDoctors);
  document.getElementById('closeDocModalBtn')?.addEventListener('click', () => document.getElementById('doctorProfileModal').classList.remove('active'));
});

window.openDoctorProfile = function(docId) {
  const doc = allDoctorsCache.find(d => d.id === docId);
  if (!doc) return;
  document.getElementById('docModalTitle').textContent = `${doc.name} (${doc.id})`;
  document.getElementById('docModalBody').innerHTML = `
    <div style="background:#F8FAFC; padding:1rem; border-radius:10px; border:1px solid #E2E8F0; font-size:0.85rem; line-height:1.6; margin-bottom:1rem;">
      <div><strong>Department:</strong> ${doc.department}</div>
      <div><strong>Designation:</strong> ${doc.designation}</div>
      <div><strong>Specialization:</strong> ${doc.specialization}</div>
      <div><strong>Qualification:</strong> ${doc.qualification}</div>
      <div><strong>Experience:</strong> ${doc.experience_years} years</div>
      <div><strong>Active Patients:</strong> ${doc.current_patients || 0}</div>
      <div><strong>FHIR Reference:</strong> <code>${doc.fhir_id || 'local'}</code> (${doc.fhir_source || 'Local DB'})</div>
    </div>
    <div class="form-group">
      <label class="form-label" style="color:#334155;">Update Availability Status</label>
      <select id="editDocStatusSel" class="form-control">
        <option ${doc.status === 'On Duty' ? 'selected' : ''}>On Duty</option>
        <option ${doc.status === 'In Surgery' ? 'selected' : ''}>In Surgery</option>
        <option ${doc.status === 'On Call' ? 'selected' : ''}>On Call</option>
        <option ${doc.status === 'Off Duty' ? 'selected' : ''}>Off Duty</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label" style="color:#334155;">Duty Schedule / Shift</label>
      <input type="text" id="editDocShiftIn" class="form-control" value="${doc.shift || ''}">
    </div>
    <button type="button" class="hms-btn hms-btn-primary" style="width:100%;" onclick="saveDoctorSchedule('${doc.id}')">Save Schedule & Availability</button>
  `;
  document.getElementById('doctorProfileModal').classList.add('active');
};

window.saveDoctorSchedule = async function(docId) {
  await API.updateDoctorStatus(docId, {
    status: document.getElementById('editDocStatusSel').value,
    shift: document.getElementById('editDocShiftIn').value
  });
  document.getElementById('doctorProfileModal').classList.remove('active');
  await refreshAllHospitalState();
};

window.selectDoctorFromDirectory = function(docId, docName) {
  workflowState.selectedDoctorId = docId;
  workflowState.selectedDoctorName = docName;
  const lbl = document.getElementById('selectedDoctorSummary');
  if (lbl) lbl.textContent = docName;
  switchHmsView('dashboard');
  document.getElementById('admissionWorkflowSection')?.scrollIntoView({ behavior: 'smooth' });
};

// ---------------- 14-Step Patient Assessment & Admission Workflow ----------------
function initAdmissionWorkflow() {
  document.getElementById('admissionAssessmentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await runAdmissionAssessment();
  });

  document.getElementById('fillCriticalPresetBtn')?.addEventListener('click', () => {
    document.getElementById('admPatientName').value = 'Rajesh Kumar';
    document.getElementById('admPatientAge').value = '62';
    document.getElementById('admCondition').value = 'Acute Chest Pain & Hypoxia';
    document.getElementById('admHr').value = '128';
    document.getElementById('admSpo2').value = '87';
    document.getElementById('admBpSys').value = '178';
    document.getElementById('admBpDia').value = '106';
    document.getElementById('admTemp').value = '38.4';
    document.getElementById('admSymptoms').value = 'Severe chest pain radiating to left arm, shortness of breath';
  });

  document.getElementById('fillModeratePresetBtn')?.addEventListener('click', () => {
    document.getElementById('admPatientName').value = 'Ananya Verma';
    document.getElementById('admPatientAge').value = '38';
    document.getElementById('admCondition').value = 'Pneumonia & Fever';
    document.getElementById('admHr').value = '98';
    document.getElementById('admSpo2').value = '94';
    document.getElementById('admBpSys').value = '132';
    document.getElementById('admBpDia').value = '84';
    document.getElementById('admTemp').value = '38.5';
    document.getElementById('admSymptoms').value = 'Persistent cough, moderate fever, mild fatigue';
  });

  document.getElementById('resetAdmissionBtn')?.addEventListener('click', () => {
    document.getElementById('admissionAssessmentForm')?.reset();
    workflowState = { assessment: null, selectedBedId: null, recommendedBedId: null, selectedDoctorId: null, selectedDoctorName: null, recommendedDoctorId: null };
    document.getElementById('assessmentResultPanel').style.display = 'none';
    document.getElementById('admissionStatusMsg').textContent = '';
    updateStepper(1);
    loadBedCategoriesView();
  });

  document.getElementById('acceptAiBedBtn')?.addEventListener('click', () => {
    if (workflowState.recommendedBedId) {
      workflowState.selectedBedId = workflowState.recommendedBedId;
      document.getElementById('selectedBedLabel').textContent = `${workflowState.recommendedBedId} (AI Recommended)`;
      document.getElementById('changeBedPicker').style.display = 'none';
      updateStepper(6);
    }
  });

  document.getElementById('changeBedBtn')?.addEventListener('click', async () => {
    const picker = document.getElementById('changeBedPicker');
    picker.style.display = picker.style.display === 'none' ? 'block' : 'none';
    await loadWorkflowBeds(workflowState.assessment?.recommended_ward || 'ICU');
  });

  document.getElementById('acceptAiDocBtn')?.addEventListener('click', () => {
    if (workflowState.recommendedDoctorId) {
      workflowState.selectedDoctorId = workflowState.recommendedDoctorId;
      document.getElementById('changeDocPicker').style.display = 'none';
      updateStepper(8);
    }
  });

  document.getElementById('changeDocBtn')?.addEventListener('click', () => {
    const picker = document.getElementById('changeDocPicker');
    picker.style.display = picker.style.display === 'none' ? 'block' : 'none';
  });

  document.getElementById('confirmAdmissionBtn')?.addEventListener('click', confirmFinalAdmission);

  // Sync Patient Portal data into Admission Workflow
  document.getElementById('syncPatientPortalBtn')?.addEventListener('click', async () => {
    const pid = document.getElementById('admSyncPatientSelect')?.value;
    if (pid) await populateAdmissionFromPatientPortal(pid);
  });
  document.getElementById('admSyncPatientSelect')?.addEventListener('change', async (e) => {
    if (e.target.value) await populateAdmissionFromPatientPortal(e.target.value);
  });
  loadPatientPortalListForAdmission();
}

async function loadPatientPortalListForAdmission() {
  try {
    const patients = await API.listPatients();
    const sel = document.getElementById('admSyncPatientSelect');
    if (!sel || !Array.isArray(patients) || patients.length === 0) return;
    sel.innerHTML = patients.map(p => `<option value="${p.id}">${p.id} — ${p.name}</option>`).join('');
    // Auto-populate from the most recently created/selected Patient Portal record
    await populateAdmissionFromPatientPortal(patients[0].id);
  } catch (err) {
    console.warn('Could not load patient portal list:', err);
  }
}

async function populateAdmissionFromPatientPortal(pid) {
  try {
    const data = await API.getPatient(pid);
    const p = data.patient;
    const lv = data.latest_vitals;
    if (!p) return;
    document.getElementById('admPatientName').value = p.name || '';
    document.getElementById('admPatientAge').value = p.age ?? 45;
    document.getElementById('admPatientGender').value = p.gender || 'Male';
    document.getElementById('admCondition').value = p.existing_conditions && p.existing_conditions !== 'None'
      ? p.existing_conditions
      : (p.medical_history || 'Patient Portal Assessment');

    if (lv) {
      document.getElementById('admHr').value = lv.heart_rate ?? 76;
      document.getElementById('admSpo2').value = lv.spo2 ?? 98;
      document.getElementById('admBpSys').value = lv.bp_systolic ?? 120;
      document.getElementById('admBpDia').value = lv.bp_diastolic ?? 80;
      document.getElementById('admTemp').value = lv.temperature ?? 36.8;
      document.getElementById('admSymptoms').value = lv.symptoms || p.medical_history || 'Routine monitoring';
    } else {
      document.getElementById('admHr').value = p.baseline_hr ?? 72;
      document.getElementById('admSpo2').value = p.baseline_spo2 ?? 98;
      document.getElementById('admBpSys').value = p.baseline_bp_sys ?? 120;
      document.getElementById('admBpDia').value = p.baseline_bp_dia ?? 80;
      document.getElementById('admTemp').value = p.baseline_temp ?? 36.8;
      document.getElementById('admSymptoms').value = p.medical_history || 'Patient Portal registration';
    }
  } catch (err) {
    console.warn('Sync patient portal error:', err);
  }
}

function updateStepper(activeStep) {
  document.querySelectorAll('#admissionStepper .step-chip').forEach(chip => {
    const s = parseInt(chip.getAttribute('data-step'));
    chip.classList.remove('active', 'done');
    if (s < activeStep) chip.classList.add('done');
    else if (s === activeStep) chip.classList.add('active');
  });
}

async function runAdmissionAssessment() {
  const payload = {
    patient_name: document.getElementById('admPatientName').value.trim(),
    age: parseInt(document.getElementById('admPatientAge').value),
    gender: document.getElementById('admPatientGender').value,
    condition: document.getElementById('admCondition').value.trim(),
    heart_rate: parseFloat(document.getElementById('admHr').value),
    spo2: parseFloat(document.getElementById('admSpo2').value),
    bp_systolic: parseFloat(document.getElementById('admBpSys').value),
    bp_diastolic: parseFloat(document.getElementById('admBpDia').value),
    temperature: parseFloat(document.getElementById('admTemp').value),
    emergency_severity: document.getElementById('admSeverityOverride').value,
    symptoms: document.getElementById('admSymptoms').value.trim()
  };

  try {
    const assess = await API.assessPatient(payload);
    workflowState.assessment = { ...payload, ...assess };
    workflowState.recommendedBedId = assess.recommended_bed_id;
    workflowState.selectedBedId = assess.recommended_bed_id;

    document.getElementById('assessmentResultPanel').style.display = 'block';
    const badge = document.getElementById('assessSeverityBadge');
    badge.textContent = assess.classification_label;
    badge.className = `risk-badge ${assess.severity_level === 'Critical' ? 'risk-critical' : (assess.severity_level === 'Moderate' ? 'risk-moderate' : 'risk-normal')}`;

    document.getElementById('assessPrelimDx').textContent = assess.preliminary_diagnosis;
    document.getElementById('assessScoreVal').textContent = assess.severity_score;
    document.getElementById('assessPriorityVal').textContent = assess.emergency_priority;
    document.getElementById('assessAbnormalText').textContent = assess.abnormal_parameters;
    document.getElementById('assessDeptSpecText').textContent = `${assess.recommended_department} (${assess.recommended_specialization})`;
    document.getElementById('assessPathwayText').textContent = assess.recommended_care_pathway;

    document.getElementById('aiBedRecSummary').textContent = `Recommended Bed: ${assess.recommended_bed_id || 'Check Available'} • ${assess.recommended_ward} (${assess.severity_level}${assess.severity_score != null ? ' • Acuity ' + assess.severity_score + '/100' : ''})`;
    document.getElementById('assessReasonText').textContent = `Reason: ${assess.reason}`;
    document.getElementById('selectedBedLabel').textContent = assess.recommended_bed_id || '--';

    await loadWorkflowDoctors(
      assess.recommended_ward,
      payload.condition,
      payload.symptoms,
      assess.severity_level,
      assess.recommended_department,
      assess.preliminary_diagnosis
    );
    updateStepper(4);
    await refreshAllHospitalState();
    const assessForm = document.getElementById('patientAssessForm');
    if (assessForm) assessForm.reset();
    ['admPatientName', 'admPatientAge', 'admCondition', 'admSymptoms'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  } catch (err) {
    alert(err.message);
  }
}

window.loadWorkflowBeds = async function(wardType) {
  const res = await API.getBeds(wardType, 'Available', '');
  const beds = res.beds || [];
  const grid = document.getElementById('workflowBedsGrid');
  grid.innerHTML = beds.length === 0 ? `<div style="color:#DC2626; font-size:0.8rem;">No available beds in ${wardType}.</div>` : '';
  beds.forEach(b => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isSel = workflowState.selectedBedId === b.id;
    btn.className = `hms-btn hms-btn-sm ${isSel ? 'hms-btn-blue' : 'hms-btn-outline'}`;
    btn.textContent = `${b.id}`;
    btn.onclick = () => verifyAndSelectBed(b.id);
    grid.appendChild(btn);
  });
};

async function verifyAndSelectBed(bedId) {
  const warnEl = document.getElementById('bedSuitabilityWarning');
  const check = await API.checkBedSuitability({
    bed_id: bedId,
    severity_level: workflowState.assessment?.severity_level || 'Moderate',
    recommended_ward: workflowState.assessment?.recommended_ward || 'General Ward'
  });
  if (check.warning) {
    warnEl.style.display = 'block';
    warnEl.textContent = `⚠️ ${check.warning}`;
  } else {
    warnEl.style.display = 'none';
  }
  workflowState.selectedBedId = bedId;
  document.getElementById('selectedBedLabel').textContent = bedId;
  updateStepper(6);
}

async function loadWorkflowDoctors(wardType, condition, symptoms, severityLevel, recommendedDepartment = null, preliminaryDiagnosis = '') {
  const res = await API.recommendDoctors({
    ward_type: wardType,
    condition,
    symptoms,
    severity_level: severityLevel,
    recommended_department: recommendedDepartment,
    preliminary_diagnosis: preliminaryDiagnosis
  });
  const docs = res.recommended_doctors || [];
  const deptLabel = res.recommended_department || recommendedDepartment || 'Matched Department';
  const list = document.getElementById('workflowDoctorsList');
  list.innerHTML = `<div style="grid-column:1/-1; font-size:0.8rem; font-weight:600; color:#2563EB;">Showing available doctors in AI-selected department: ${deptLabel}</div>`;

  if (docs.length > 0) {
    const top = docs[0];
    workflowState.recommendedDoctorId = top.id;
    if (!workflowState.selectedDoctorId || !docs.some(d => d.id === workflowState.selectedDoctorId)) {
      workflowState.selectedDoctorId = top.id;
      workflowState.selectedDoctorName = top.name;
    }
    document.getElementById('aiDocRecSummary').textContent = `Doctor: ${top.name} • Specialization: ${top.department} (${top.specialization}) • Availability: ${top.status}`;
    document.getElementById('aiDocRecReason').textContent = `Recommendation Reason: ${top.recommendation_reason}`;
    document.getElementById('selectedDoctorSummary').textContent = workflowState.selectedDoctorName;
  }

  docs.forEach((doc, idx) => {
    const card = document.createElement('div');
    const isSel = workflowState.selectedDoctorId === doc.id;
    card.style.cssText = `padding:0.75rem; border-radius:10px; border:1px solid ${isSel ? '#2563EB' : '#E2E8F0'}; background:${isSel ? '#EFF6FF' : '#F8FAFC'}; cursor:pointer; font-size:0.8rem;`;
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between;"><strong>${doc.name}</strong><span>${idx === 0 ? '⭐ AI Pick' : doc.status}</span></div>
      <div style="color:#475569;">${doc.department} • Patients: ${doc.current_patients || 0} • ${doc.shift}</div>
      <div style="color:#059669; font-size:0.74rem; margin-top:0.2rem;">${doc.recommendation_reason}</div>
    `;
    card.onclick = () => {
      workflowState.selectedDoctorId = doc.id;
      workflowState.selectedDoctorName = doc.name;
      document.getElementById('selectedDoctorSummary').textContent = doc.name;
      loadWorkflowDoctors(wardType, condition, symptoms, severityLevel, deptLabel, preliminaryDiagnosis);
      updateStepper(8);
    };
    list.appendChild(card);
  });
}

async function confirmFinalAdmission() {
  const msgEl = document.getElementById('admissionStatusMsg');
  if (!document.getElementById('admStaffAuthCheck')?.checked) {
    msgEl.innerHTML = '<span style="color:#DC2626;">Authorized staff approval is required.</span>';
    return;
  }
  if (!workflowState.assessment || !workflowState.selectedBedId || !workflowState.selectedDoctorId) {
    msgEl.innerHTML = '<span style="color:#DC2626;">Complete AI assessment, bed selection, and doctor selection first.</span>';
    return;
  }
  try {
    const user = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
    const a = workflowState.assessment;
    const res = await API.admitPatient({
      patient_name: a.patient_name, age: a.age, gender: a.gender, symptoms: a.symptoms,
      heart_rate: a.heart_rate, spo2: a.spo2, bp_systolic: a.bp_systolic, bp_diastolic: a.bp_diastolic,
      temperature: a.temperature, condition: a.condition, severity_level: a.severity_level,
      bed_id: workflowState.selectedBedId, doctor_id: workflowState.selectedDoctorId,
      staff_username: user.username || 'hospital_admin', auth_confirmed: true
    });
    updateStepper(13);
    msgEl.innerHTML = `<span style="color:#059669; font-weight:700;">✅ Admission Confirmed! ${a.patient_name} assigned to ${res.bed_id} (${res.ward_type}) under ${res.doctor_name}. Assessment sent to Doctor AI Review Dashboard.</span>`;
    workflowState.recommendedBedId = null;
    await refreshAllHospitalState();
  } catch (err) {
    msgEl.innerHTML = `<span style="color:#DC2626;">❌ ${err.message}</span>`;
  }
}

// ---------------- Part 6: Doctor AI Diagnosis Review Dashboard ----------------
function getSessionReviewsCache() {
  try {
    return JSON.parse(sessionStorage.getItem('diagnostwin_session_reviews') || '{}');
  } catch (_) {
    return {};
  }
}

function saveSessionReviewCache(assessmentId, reviewObj) {
  try {
    const cache = getSessionReviewsCache();
    cache[String(assessmentId)] = reviewObj;
    sessionStorage.setItem('diagnostwin_session_reviews', JSON.stringify(cache));
  } catch (_) {}
}

let selectedReviewDeptFilter = 'All';
let selectedReviewDocFilter = 'All';

function buildReviewCardHtml(a) {
  return `
    <div style="border:1px solid #E2E8F0; border-radius:10px; padding:1rem; background:#FFFFFF;">
      <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.6rem; margin-bottom:0.65rem;">
        <div>
          <strong style="font-size:0.98rem; color:#0F172A;">${a.patient_name}</strong> (${a.age || '--'}y, ${a.gender || '--'})
          <span style="font-size:0.75rem; color:#64748B; margin-left:0.5rem;">Assessment #${a.id}</span>
        </div>
        <span class="risk-badge risk-moderate">Pending Review</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:0.7rem; margin-bottom:0.8rem; font-size:0.82rem;">
        <div style="background:#F8FAFC; padding:0.7rem; border-radius:8px; border:1px solid #E2E8F0;">
          <strong>Patient &amp; IoT Vitals:</strong><br>
          HR: ${a.heart_rate} bpm | SpO2: ${a.spo2}% | BP: ${a.bp_systolic}/${a.bp_diastolic} | Temp: ${a.temperature}°C<br>
          <strong>Symptoms:</strong> ${a.symptoms}
        </div>
        <div style="background:#F8FAFC; padding:0.7rem; border-radius:8px; border:1px solid #E2E8F0;">
          <strong>AI Preliminary Assessment:</strong><br>
          ${a.preliminary_diagnosis}<br>
          <strong>Abnormalities:</strong> ${a.abnormal_parameters}<br>
          <strong>Severity:</strong> ${a.severity_level} (${a.emergency_priority})
        </div>
      </div>
      <details open>
        <summary style="cursor:pointer; font-weight:600; font-size:0.84rem; color:#2563EB; margin-bottom:0.6rem;">👨‍⚕️ Doctor Review &amp; Final Clinical Authority</summary>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:0.65rem;">
          <input type="text" id="revDx-${a.id}" class="form-control" placeholder="Final Clinical Diagnosis" value="${a.preliminary_diagnosis}">
          <input type="text" id="revObs-${a.id}" class="form-control" placeholder="Doctor Observations" value="">
          <input type="text" id="revTests-${a.id}" class="form-control" placeholder="Recommended Investigations / Tests" value="ECG, CBC, Chest X-Ray">
          <input type="text" id="revPlan-${a.id}" class="form-control" placeholder="Treatment Plan" value="${a.recommended_care_pathway}">
          <input type="text" id="revMeds-${a.id}" class="form-control" placeholder="Medication Prescriptions" value="">
          <input type="text" id="revFollow-${a.id}" class="form-control" placeholder="Follow-up Instructions" value="Monitor vitals q4h">
        </div>
        <div style="display:flex; gap:0.5rem; margin-top:0.7rem; flex-wrap:wrap;">
          <button type="button" class="hms-btn hms-btn-primary hms-btn-sm" onclick="submitReviewDecision(${a.id}, 'Approved', '${a.recommended_doctor_id || 'doc-1'}', '${(a.recommended_doctor_name || 'Dr. Elena Vance').replace(/'/g, "\\'")}')">✓ Approve AI Assessment</button>
          <button type="button" class="hms-btn hms-btn-blue hms-btn-sm" onclick="submitReviewDecision(${a.id}, 'Modified', '${a.recommended_doctor_id || 'doc-1'}', '${(a.recommended_doctor_name || 'Dr. Elena Vance').replace(/'/g, "\\'")}')">✎ Modify &amp; Finalize Diagnosis</button>
          <button type="button" class="hms-btn hms-btn-danger hms-btn-sm" onclick="submitReviewDecision(${a.id}, 'Rejected', '${a.recommended_doctor_id || 'doc-1'}', '${(a.recommended_doctor_name || 'Dr. Elena Vance').replace(/'/g, "\\'")}')">✕ Reject AI Assessment</button>
        </div>
      </details>
    </div>
  `;
}

window.loadAiReviews = async function() {
  try {
    const items = await API.getAiAssessments();
    const sessionCache = getSessionReviewsCache();
    const container = document.getElementById('aiReviewsList');
    if (!container) return;

    // Only keep pending (unapproved/unreviewed) assessments in the AI Diagnosis Review queue
    const pendingItems = (items || []).filter(a => {
      const cached = sessionCache[String(a.id)];
      const rev = a.latest_review || (cached ? cached.latest_review : null);
      const displayStatus = (a.latest_review || !cached) ? a.status : cached.status;
      return !rev && displayStatus === 'Pending Review';
    });

    const remainingPending = pendingItems.length;
    const badgeEl = document.getElementById('pendingReviewBadge');
    const dashRevEl = document.getElementById('dashPendingReviews');
    if (badgeEl) {
      badgeEl.textContent = remainingPending;
      badgeEl.style.display = remainingPending > 0 ? '' : 'none';
    }
    if (dashRevEl) dashRevEl.textContent = remainingPending;

    container.innerHTML = '';
    if (pendingItems.length === 0) {
      container.innerHTML = '<div style="padding:1.25rem; background:#ECFDF5; border:1px solid #A7F3D0; border-radius:10px; color:#065F46; font-size:0.88rem;">✅ All AI Diagnosis Reviews have been completed! Approved reviews are available in <strong>Reports</strong>.</div>';
      return;
    }

    // Build Department & Doctor filter dropdowns
    const allDepts = Array.from(new Set(pendingItems.map(a => a.recommended_department || 'General Medicine'))).sort();
    if (selectedReviewDeptFilter !== 'All' && !allDepts.includes(selectedReviewDeptFilter)) {
      selectedReviewDeptFilter = 'All';
    }
    const deptFiltered = selectedReviewDeptFilter === 'All'
      ? pendingItems
      : pendingItems.filter(a => (a.recommended_department || 'General Medicine') === selectedReviewDeptFilter);

    const allDocs = Array.from(new Set(deptFiltered.map(a => a.recommended_doctor_name || 'Duty Physician'))).sort();
    if (selectedReviewDocFilter !== 'All' && !allDocs.includes(selectedReviewDocFilter)) {
      selectedReviewDocFilter = 'All';
    }
    const visibleItems = selectedReviewDocFilter === 'All'
      ? deptFiltered
      : deptFiltered.filter(a => (a.recommended_doctor_name || 'Duty Physician') === selectedReviewDocFilter);

    const filterBar = document.createElement('div');
    filterBar.style.cssText = 'display:flex; flex-wrap:wrap; gap:0.75rem; align-items:center; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:0.75rem 0.95rem; margin-bottom:0.5rem;';
    filterBar.innerHTML = `
      <div style="display:flex; align-items:center; gap:0.45rem;">
        <label for="revDeptFilter" style="font-size:0.8rem; font-weight:700; color:#334155;">🏢 Department:</label>
        <select id="revDeptFilter" class="form-control" style="width:auto; padding:0.3rem 0.6rem; font-size:0.82rem;">
          <option value="All">All Departments (${pendingItems.length})</option>
          ${allDepts.map(d => `<option value="${d}" ${selectedReviewDeptFilter === d ? 'selected' : ''}>${d}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex; align-items:center; gap:0.45rem;">
        <label for="revDocFilter" style="font-size:0.8rem; font-weight:700; color:#334155;">👨‍⚕️ Doctor:</label>
        <select id="revDocFilter" class="form-control" style="width:auto; padding:0.3rem 0.6rem; font-size:0.82rem;">
          <option value="All">All Doctors (${deptFiltered.length})</option>
          ${allDocs.map(doc => `<option value="${doc}" ${selectedReviewDocFilter === doc ? 'selected' : ''}>${doc}</option>`).join('')}
        </select>
      </div>
    `;
    container.appendChild(filterBar);

    document.getElementById('revDeptFilter')?.addEventListener('change', (e) => {
      selectedReviewDeptFilter = e.target.value;
      selectedReviewDocFilter = 'All';
      loadAiReviews();
    });
    document.getElementById('revDocFilter')?.addEventListener('change', (e) => {
      selectedReviewDocFilter = e.target.value;
      loadAiReviews();
    });

    // Group visible pending reviews by Department -> Doctor
    const deptMap = {};
    visibleItems.forEach(a => {
      const dept = a.recommended_department || 'General Medicine';
      const doc = a.recommended_doctor_name || 'Duty Physician';
      if (!deptMap[dept]) deptMap[dept] = {};
      if (!deptMap[dept][doc]) deptMap[dept][doc] = [];
      deptMap[dept][doc].push(a);
    });

    Object.keys(deptMap).sort().forEach(deptName => {
      const docsInDept = deptMap[deptName];
      const deptCount = Object.values(docsInDept).reduce((sum, arr) => sum + arr.length, 0);

      const deptSection = document.createElement('div');
      deptSection.style.cssText = 'border:1px solid #CBD5E1; border-radius:12px; padding:1rem; background:#F8FAFC;';

      const deptHeader = document.createElement('div');
      deptHeader.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:0.85rem; padding-bottom:0.55rem; border-bottom:1px solid #E2E8F0;';
      deptHeader.innerHTML = `
        <strong style="font-size:1.02rem; color:#0F172A;">🏢 ${deptName}</strong>
        <span style="font-size:0.75rem; font-weight:700; background:#DBEAFE; color:#1D4ED8; padding:0.2rem 0.6rem; border-radius:999px;">${deptCount} Pending</span>
      `;
      deptSection.appendChild(deptHeader);

      Object.keys(docsInDept).sort().forEach(docName => {
        const docReviews = docsInDept[docName];
        const docGroup = document.createElement('div');
        docGroup.style.cssText = 'margin-bottom:0.9rem;';
        docGroup.innerHTML = `
          <div style="display:flex; align-items:center; gap:0.5rem; margin-bottom:0.55rem;">
            <span style="font-size:0.88rem; font-weight:700; color:#1E40AF;">👨‍⚕️ ${docName}</span>
            <span style="font-size:0.72rem; font-weight:600; background:#E2E8F0; color:#334155; padding:0.15rem 0.5rem; border-radius:999px;">${docReviews.length} ${docReviews.length === 1 ? 'review' : 'reviews'}</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:0.75rem;">
            ${docReviews.map(buildReviewCardHtml).join('')}
          </div>
        `;
        deptSection.appendChild(docGroup);
      });

      container.appendChild(deptSection);
    });
  } catch (err) {
    console.error('Error loading AI reviews:', err);
  }
};

window.submitReviewDecision = async function(assessmentId, decision, docId, docName) {
  const user = JSON.parse(sessionStorage.getItem('diagnostwin_user') || '{}');
  const role = user.role || 'ADMIN';
  if (role !== 'DOCTOR' && role !== 'ADMIN') {
    alert('Only DOCTOR or ADMIN roles can finalize clinical reviews.');
    return;
  }
  try {
    const payload = {
      doctor_id: docId,
      doctor_name: docName,
      decision,
      final_diagnosis: document.getElementById(`revDx-${assessmentId}`).value,
      doctor_observations: document.getElementById(`revObs-${assessmentId}`).value,
      recommended_tests: document.getElementById(`revTests-${assessmentId}`).value,
      treatment_plan: document.getElementById(`revPlan-${assessmentId}`).value,
      medication_prescriptions: document.getElementById(`revMeds-${assessmentId}`).value,
      follow_up_instructions: document.getElementById(`revFollow-${assessmentId}`).value,
      user_role: role
    };
    await API.submitDoctorReview(assessmentId, payload);
    saveSessionReviewCache(assessmentId, {
      status: `Doctor ${decision}`,
      latest_review: {
        ...payload,
        assessment_id: assessmentId,
        reviewed_at: new Date().toLocaleString()
      }
    });
    await refreshAllHospitalState();
  } catch (err) {
    alert(err.message);
  }
};

// ---------------- Appointments ----------------
function initAppointmentsForm() {
  document.getElementById('newAppointmentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await API.createAppointment({
      patient_name: document.getElementById('apptPatient').value.trim(),
      doctor_id: document.getElementById('apptDoctorSelect').value,
      scheduled_time: document.getElementById('apptTime').value.trim(),
      reason: document.getElementById('apptReason').value.trim()
    });
    e.target.reset();
    await loadAppointments();
    await loadNotifications();
  });
}

window.loadAppointments = async function() {
  const [appts, docs] = await Promise.all([API.getAppointments(), API.getDoctors('All', 'All')]);
  const sel = document.getElementById('apptDoctorSelect');
  if (sel) sel.innerHTML = docs.map(d => `<option value="${d.id}">${d.name} (${d.department})</option>`).join('');
  const tbody = document.getElementById('appointmentsTableBody');
  if (!tbody) return;
  tbody.innerHTML = appts.map(a => `
    <tr>
      <td><strong>${a.patient_name}</strong></td>
      <td>${a.doctor_name}</td>
      <td>${a.department}</td>
      <td>${a.scheduled_time}</td>
      <td>${a.reason || '--'}</td>
      <td><span class="risk-badge risk-normal">${a.status}</span></td>
    </tr>
  `).join('');
};

// ---------------- Departments, HAPI FHIR & ABDM Sandbox ----------------
async function loadDepartments() {
  const depts = await API.getDepartments();
  const grid = document.getElementById('departmentsGrid');
  if (!grid) return;
  grid.innerHTML = depts.map(d => {
    const safeName = String(d.name || '').replace(/'/g, "\\'");
    return `
      <div class="dept-card-clickable" data-dept="${d.name}" onclick="showDepartmentDoctors('${safeName}')"
           style="background:#F8FAFC; padding:1rem; border-radius:10px; border:1px solid #E2E8F0; cursor:pointer; transition:all 0.18s ease;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
          <strong>${d.name}</strong>
          <span class="risk-badge risk-normal" style="font-size:0.68rem;">${d.status}</span>
        </div>
        <div style="font-size:0.8rem; color:#475569;">Head: ${d.head}</div>
        <div style="font-size:0.78rem; color:#64748B;">${d.wing} • Active Cases: ${d.active_cases}</div>
        <div style="font-size:0.74rem; color:#2563EB; font-weight:600; margin-top:0.45rem;">View Doctors &rarr;</div>
      </div>
    `;
  }).join('');
}

window.showDepartmentDoctors = async function(deptName) {
  const panel = document.getElementById('departmentDoctorsPanel');
  const titleEl = document.getElementById('departmentDoctorsTitle');
  const grid = document.getElementById('departmentDoctorsGrid');
  if (!panel || !grid) return;

  document.querySelectorAll('#departmentsGrid .dept-card-clickable').forEach(el => {
    const isSel = el.getAttribute('data-dept') === deptName;
    el.style.borderColor = isSel ? '#2563EB' : '#E2E8F0';
    el.style.background = isSel ? '#EFF6FF' : '#F8FAFC';
  });

  panel.style.display = 'block';
  if (titleEl) titleEl.textContent = `👨‍⚕️ Loading doctors in ${deptName}...`;
  grid.innerHTML = '<div style="color:#64748B; font-size:0.85rem;">Fetching doctors...</div>';

  try {
    let docs = [];
    if (Array.isArray(allDoctorsCache) && allDoctorsCache.length > 0) {
      docs = allDoctorsCache.filter(doc => (doc.department || '').toLowerCase() === deptName.toLowerCase());
    }
    if (docs.length === 0) {
      docs = await API.getDoctors(deptName, '');
    }
    if (titleEl) titleEl.textContent = `👨‍⚕️ ${deptName} — Doctors (${docs.length})`;

    if (!docs.length) {
      grid.innerHTML = `<div style="color:#64748B; font-size:0.85rem;">No doctors found in ${deptName}.</div>`;
      return;
    }

    grid.innerHTML = docs.map(doc => {
      const st = doc.status || 'On Duty';
      const badgeCls = st === 'On Duty' ? 'risk-normal' : (st === 'In Surgery' ? 'risk-critical' : 'risk-moderate');
      return `
        <div style="background:#FFFFFF; padding:0.9rem 1rem; border-radius:10px; border:1px solid #E2E8F0;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.35rem;">
            <strong style="color:#0F172A; font-size:0.92rem;">${doc.name}</strong>
            <span class="risk-badge ${badgeCls}" style="font-size:0.68rem;">${st}</span>
          </div>
          <div style="font-size:0.78rem; color:#2563EB; font-weight:600; margin-bottom:0.25rem;">${doc.designation || doc.specialization || deptName}</div>
          <div style="font-size:0.76rem; color:#475569;">${doc.specialization || ''}</div>
          <div style="font-size:0.74rem; color:#64748B; margin-top:0.3rem;">
            ${doc.qualification || 'MD'} • ${doc.experience_years || 5}+ yrs exp
          </div>
          <div style="font-size:0.73rem; color:#64748B; margin-top:0.15rem;">
            ${doc.shift || 'Day Shift'} • ${doc.location || deptName}
          </div>
        </div>
      `;
    }).join('');
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    grid.innerHTML = `<div style="color:#DC2626; font-size:0.85rem;">Error loading doctors: ${err.message}</div>`;
  }
};

window.loadFhirDirectory = async function(refresh = false) {
  const orgEl = document.getElementById('fhirOrgsList');
  if (!orgEl) return;
  const banner = document.getElementById('fhirLoadingBanner');
  const badge = document.getElementById('fhirSourceBadge');
  if (banner) banner.style.display = 'block';
  try {
    const data = await API.getFhirDirectory(refresh);
    const pracs = data.practitioners || {};
    const orgs = data.organizations || {};
    const locs = data.locations || {};
    const svcs = data.healthcare_services || {};
    if (badge) badge.textContent = (pracs.is_fallback || orgs.is_fallback) ? 'Synthetic Fallback (FHIR Offline)' : 'HAPI FHIR R4 Live';

    orgEl.innerHTML = (orgs.items || []).slice(0, 3).map(o => `<div style="font-size:0.78rem; margin-bottom:0.35rem;"><strong>${o.name}</strong> (${o.type})</div>`).join('');
    document.getElementById('fhirLocationsList').innerHTML = (locs.items || []).slice(0, 3).map(l => `<div style="font-size:0.78rem; margin-bottom:0.35rem;"><strong>${l.name}</strong> (${l.status})</div>`).join('');
    document.getElementById('fhirServicesList').innerHTML = (svcs.items || []).slice(0, 3).map(s => `<div style="font-size:0.78rem; margin-bottom:0.35rem;"><strong>${s.name}</strong> (${s.specialty})</div>`).join('');
    document.getElementById('fhirPractitionersList').innerHTML = (pracs.items || []).slice(0, 6).map(p => `
      <div style="background:#F8FAFC; padding:0.6rem; border-radius:8px; border:1px solid #E2E8F0; font-size:0.78rem;">
        <strong>${p.name}</strong><br>${p.specialization}<br><code>${p.fhir_id}</code> • ${p.source}
      </div>
    `).join('');
  } catch (err) {
    if (badge) badge.textContent = 'FHIR Fallback';
  } finally {
    if (banner) banner.style.display = 'none';
  }
};

window.loadAbdmDirectory = async function(refresh = false) {
  const hfrEl = document.getElementById('abdmHfrList');
  if (!hfrEl) return;
  try {
    const data = await API.getAbdmDirectory(refresh);
    const badge = document.getElementById('abdmAuthBadge');
    if (badge) badge.textContent = data.auth_mode || '';
    hfrEl.innerHTML = (data.hfr_facilities || []).map(f => `
      <div style="font-size:0.78rem; margin-bottom:0.4rem;"><strong>${f.name}</strong><br>HFR: <code>${f.hfr_id}</code> • ${f.source}</div>
    `).join('');
    document.getElementById('abdmHprList').innerHTML = (data.hpr_professionals || []).map(p => `
      <div style="font-size:0.78rem; margin-bottom:0.4rem;"><strong>${p.name}</strong> (${p.specialty})<br>HPR: <code>${p.hpr_id}</code> • ${p.registry_status}</div>
    `).join('');
  } catch (err) { console.error('ABDM error:', err); }
};

// ---------------- What-If Simulation, Forecasting & Bridge ----------------
function initSimSliders() {
  ['simIcuPatients', 'simErSurge', 'simStaffCut', 'simBedConvert', 'simDocCut', 'simIcuDemandPct'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      document.getElementById(`${id}Val`).textContent = e.target.value;
      runSimCalculation();
      loadScenarioComparison();
    });
  });
  document.getElementById('resetSimBtn')?.addEventListener('click', () => setSimValues(4, 15, 0, 0, 0, 0));
}

function setSimValues(a, b, c, d, e, f) {
  const map = { simIcuPatients: a, simErSurge: b, simStaffCut: c, simBedConvert: d, simDocCut: e, simIcuDemandPct: f };
  Object.entries(map).forEach(([id, v]) => {
    const el = document.getElementById(id); const lbl = document.getElementById(`${id}Val`);
    if (el) el.value = v; if (lbl) lbl.textContent = v;
  });
  runSimCalculation();
  loadScenarioComparison();
}

window.applySimPreset = function(k) {
  if (k === 'er10') setSimValues(2, 10, 0, 0, 0, 0);
  else if (k === 'icuFull') setSimValues(12, 10, 0, 0, 0, 0);
  else if (k === 'doc2') setSimValues(4, 10, 10, 0, 2, 0);
  else if (k === 'icu30') setSimValues(0, 10, 0, 0, 0, 30);
};

async function runSimCalculation() {
  const scenario = {
    new_icu_patients: parseInt(document.getElementById('simIcuPatients')?.value || 4),
    emergency_surge_patients: parseInt(document.getElementById('simErSurge')?.value || 15),
    staff_reduction_percent: parseInt(document.getElementById('simStaffCut')?.value || 0),
    general_to_icu_bed_conversions: parseInt(document.getElementById('simBedConvert')?.value || 0),
    unavailable_doctors: parseInt(document.getElementById('simDocCut')?.value || 0),
    icu_demand_increase_percent: parseInt(document.getElementById('simIcuDemandPct')?.value || 0)
  };
  const data = await API.runSimulation(scenario);
  const sim = data.simulated; const base = data.baseline;
  document.getElementById('simIcuRate').textContent = `${sim.icu.occ_rate}%`;
  document.getElementById('simIcuAvail').textContent = `${sim.icu.available}`;
  document.getElementById('simTimeToExhaust').textContent = sim.time_to_icu_exhaustion;
  document.getElementById('simNurseRatio').textContent = sim.icu_nurse_ratio;
  document.getElementById('simWarningsList').innerHTML = data.warnings.map(w => `<li style="color:${w.includes('DEFICIT') || w.includes('SHORTFALL') ? '#DC2626' : '#334155'};">${w}</li>`).join('');
  document.getElementById('simRecommendationsList').innerHTML = data.recommendations.map(r => `<li>${r}</li>`).join('');

  const canvas = document.getElementById('simComparisonChart');
  if (canvas && typeof Chart !== 'undefined') {
    if (simulationChart) simulationChart.destroy();
    simulationChart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: ['ICU Occupied', 'General Occupied', 'Emergency In-Use'],
        datasets: [
          { label: 'Current Baseline', data: [base.icu.occupied, base.general.occupied, base.emergency.occupied], backgroundColor: '#2F7CF6' },
          { label: 'Simulated State', data: [sim.icu.occupied, sim.general.occupied, sim.emergency.occupied], backgroundColor: '#E74C3C' }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
}

window.loadForecast = async function() {
  const data = await API.getForecast();
  const s = data.summary;
  document.getElementById('forecastIcuPeak').textContent = `${s.twenty_four_hr_icu_peak} beds`;
  document.getElementById('forecastDischarges').textContent = `${s.total_expected_discharges_24h} pts`;
  document.getElementById('forecastNurseGap').textContent = s.peak_nurse_shortfall > 0 ? `-${s.peak_nurse_shortfall} RNs` : 'Adequate';
  document.getElementById('forecastExhaustTime').textContent = data.estimated_time_to_icu_exhaustion;
  const canvas = document.getElementById('demandForecastChart');
  if (canvas && typeof Chart !== 'undefined') {
    if (forecastChart) forecastChart.destroy();
    forecastChart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels: data.forecast_timeline.map(t => t.label),
        datasets: [
          { label: 'ICU Occupancy (%)', data: data.forecast_timeline.map(t => t.icu.occupancy_rate), borderColor: '#E74C3C', tension: 0.3 },
          { label: 'General Ward (%)', data: data.forecast_timeline.map(t => t.general.occupancy_rate), borderColor: '#2F7CF6', tension: 0.3 }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }
};

window.loadScenarioComparison = async function() {
  const scenario = {
    new_icu_patients: parseInt(document.getElementById('simIcuPatients')?.value || 4),
    emergency_surge_patients: parseInt(document.getElementById('simErSurge')?.value || 15),
    staff_reduction_percent: parseInt(document.getElementById('simStaffCut')?.value || 0),
    general_to_icu_bed_conversions: parseInt(document.getElementById('simBedConvert')?.value || 0)
  };
  const data = await API.compareScenarios(scenario);
  document.getElementById('recommendedStrategyTitle').textContent = `Recommended: ${data.recommended_strategy}`;
  document.getElementById('recommendedStrategyRationale').textContent = data.recommendation_rationale;
  document.getElementById('comparisonMatrixBody').innerHTML = data.strategies.map(s => `
    <tr>
      <td><strong>${s.strategy_name}</strong></td>
      <td><strong>${s.decision_score}/100</strong></td>
      <td>${s.projected_icu_occupancy_pct}%</td>
      <td>${s.staffing_bottleneck_beds}</td>
      <td>${s.nurse_patient_ratio}</td>
      <td>${s.key_clinical_benefit}</td>
      <td>${s.operational_tradeoff}</td>
    </tr>
  `).join('');
};

function initBridgeControls() {
  document.getElementById('refreshBridgeBtn')?.addEventListener('click', loadIntegratedBridge);
}

async function loadIntegratedBridge() {
  const res = await API.integratePatient('P-101');
  const p = res.patient; const v = res.latest_vitals; const rec = res.decision_support_routing;
  document.getElementById('bridgePatientName').textContent = `${p.name} (${p.id})`;
  document.getElementById('bridgePatientRisk').textContent = `${p.risk_level} (${p.risk_score || 0})`;
  document.getElementById('bridgePatientVitals').textContent = `HR: ${v.hr} | SpO2: ${v.spo2}% | Temp: ${v.temp}°C | BP: ${v.bp}`;
  document.getElementById('bridgeTriagePriority').textContent = rec.triage_priority;
  document.getElementById('bridgeRecommendedUnit').textContent = rec.recommended_unit;
  document.getElementById('bridgeOxygen').textContent = rec.oxygen_requirement;
  document.getElementById('bridgePhysician').textContent = rec.assigned_lead_physician;
  document.getElementById('bridgeActionPlan').textContent = rec.action_plan;
}

// ---------------- Tables, Test Suite & Audit Logs ----------------
function renderTriageQueue(queue) {
  const tbody = document.getElementById('triageTableBody');
  if (!tbody) return;
  tbody.innerHTML = queue.map(i => `<tr><td><strong>${i.patient_name}</strong> (${i.age}y)</td><td>${i.primary_symptom}</td><td>${i.triage_category}</td><td>${i.assigned_ward} - ${i.assigned_bed}</td><td>${i.status}</td></tr>`).join('');
}

function renderMonitoredPatients(patients) {
  const tbody = document.getElementById('monitoredPatientsTableBody');
  if (!tbody) return;
  tbody.innerHTML = patients.map(p => `<tr><td><strong>${p.name}</strong> (${p.id})</td><td>${p.age}/${p.gender}</td><td>${p.heart_rate || '--'}</td><td>${p.spo2 || '--'}%</td><td>${p.bp_systolic || '--'}/${p.bp_diastolic || '--'}</td><td>${p.risk_level || 'Normal'}</td><td>${p.timestamp || 'Active'}</td></tr>`).join('');
}

function renderAdmissionsHistory(records) {
  const tbody = document.getElementById('admissionsHistoryBody');
  if (!tbody) return;
  tbody.innerHTML = records.map(r => `<tr><td><strong>${r.patient_name}</strong></td><td>${r.condition || '--'} (${r.severity_level})</td><td>${r.recommended_ward} • ${r.bed_id}</td><td>${r.doctor_name} / ${r.nurse_name || ''}</td><td>${r.status}</td><td style="font-size:0.76rem;">${r.admitted_at || ''}</td></tr>`).join('');
}

window.loadRecentTwinReadingsLog = async function() {
  try {
    const list = await API.getVitalsHistory('P-101');
    const tbody = document.getElementById('hospitalReadingsLogBody');
    if (!tbody) return;
    const reversed = [...list].reverse().slice(0, 12);
    tbody.innerHTML = reversed.map(row => `
      <tr>
        <td>${row.timestamp ? row.timestamp.split(' ')[1] || row.timestamp : '--'}</td>
        <td><strong>${row.heart_rate}</strong> bpm</td>
        <td>${row.spo2}%</td>
        <td>${row.temperature}°C</td>
        <td>${row.bp_systolic}/${row.bp_diastolic}</td>
        <td>${row.weight} kg</td>
        <td><span class="risk-badge risk-${(row.risk_level || 'normal').toLowerCase()}">${row.risk_level} (${row.risk_score})</span></td>
      </tr>
    `).join('');
  } catch (err) {
    console.error('Error loading twin readings log:', err);
  }
};

function initTestSuiteModal() {
  const modal = document.getElementById('testSuiteModal');
  document.getElementById('openTestSuiteBtn')?.addEventListener('click', () => { modal.classList.add('active'); executeValidationTests(); });
  document.getElementById('closeTestSuiteBtn')?.addEventListener('click', () => modal.classList.remove('active'));
  document.getElementById('runTestsAgainBtn')?.addEventListener('click', executeValidationTests);
}

async function executeValidationTests() {
  const data = await API.runTestSuite();
  document.getElementById('testSuiteOverallStatus').textContent = `${data.overall_status} (${data.passed_tests}/${data.total_tests})`;
  document.getElementById('testSuiteResultsBody').innerHTML = data.test_results.map(t => `
    <tr><td>${t.test_id}: ${t.name}</td><td><code>${t.condition}</code></td><td>${t.expected}</td><td>${t.actual}</td><td><span class="risk-badge ${t.passed ? 'risk-normal' : 'risk-critical'}">${t.passed ? 'PASSED' : 'FAILED'}</span></td></tr>
  `).join('');
}

window.loadAuditLogs = async function() {
  const logs = await API.getAuditLogs();
  const tbody = document.getElementById('auditLogsTableBody');
  if (!tbody) return;
  tbody.innerHTML = logs.map(l => `<tr><td>${l.timestamp}</td><td>${l.user_role}</td><td>${l.username}</td><td>${l.action}</td><td><code>${l.resource_accessed || '--'}</code></td><td>${l.status}</td></tr>`).join('');
};

let cachedClinicalReports = [];

function renderClinicalReportDetail(idx) {
  const detailBox = document.getElementById('clinicalReportDetailBox');
  const r = cachedClinicalReports[idx];
  if (!detailBox || !r) return;

  const decColor = r.decision === 'Approved' ? '#047857' : (r.decision === 'Modified' ? '#B45309' : '#B91C1C');
  const decBg = r.decision === 'Approved' ? '#ECFDF5' : (r.decision === 'Modified' ? '#FFFBEB' : '#FEF2F2');
  const plan = r.treatment_plan || r.saved_plan_details || '--';
  const meds = r.medication_prescriptions || r.saved_medications || '--';
  const follow = r.follow_up_instructions || r.saved_follow_up || '--';
  const adm = r.admission;
  const dis = r.discharge;

  detailBox.style.display = 'block';
  detailBox.innerHTML = `
    <div style="border:1.5px solid #93C5FD; border-radius:12px; padding:1.15rem 1.25rem; background:#FFFFFF; margin-top:0.5rem;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.6rem; border-bottom:1px solid #F1F5F9; padding-bottom:0.7rem; margin-bottom:0.85rem;">
        <div>
          <strong style="font-size:1.08rem; color:#0F172A;">${r.patient_name || 'Patient'}</strong>
          <span style="font-size:0.8rem; color:#64748B; margin-left:0.4rem;">(${r.assessment_patient_id || 'N/A'} • Assessment #${r.assessment_id})</span>
          <div style="font-size:0.8rem; color:#475569; margin-top:0.2rem;">
            Reviewed by <strong>${r.doctor_name || 'Attending Physician'}</strong> • ${r.reviewed_at || r.treatment_created_at || ''}
          </div>
        </div>
        <div style="display:flex; gap:0.45rem; align-items:center; flex-wrap:wrap;">
          <span class="sev-badge sev-${(r.severity_level || 'moderate').toLowerCase()}">${r.severity_level || 'Assessed'}${r.recommended_department ? ' • ' + r.recommended_department : ''}</span>
          <span style="font-size:0.75rem; font-weight:700; padding:0.25rem 0.65rem; border-radius:999px; background:${decBg}; color:${decColor}; border:1px solid ${decColor}33;">
            ${r.decision}
          </span>
          <button type="button" class="hms-btn hms-btn-outline hms-btn-sm" onclick="document.getElementById('clinicalReportDetailBox').style.display='none'">✕ Close</button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:0.8rem; margin-bottom:0.85rem;">
        <div style="background:#F8FAFC; padding:0.75rem 0.9rem; border-radius:8px; border:1px solid #E2E8F0;">
          <div style="font-size:0.72rem; font-weight:700; text-transform:uppercase; color:#64748B; margin-bottom:0.25rem;">Vitals &amp; Symptoms</div>
          <div style="font-size:0.82rem; color:#1E293B; line-height:1.45;">
            HR: <strong>${r.heart_rate ?? '--'}</strong> bpm • SpO2: <strong>${r.spo2 ?? '--'}%</strong><br>
            Temp: <strong>${r.temperature ?? '--'}°C</strong> • BP: <strong>${r.bp_systolic ?? '--'}/${r.bp_diastolic ?? '--'}</strong><br>
            Symptoms: <em>${r.symptoms || 'None reported'}</em>
          </div>
        </div>

        <div style="background:#EFF6FF; padding:0.75rem 0.9rem; border-radius:8px; border:1px solid #BFDBFE;">
          <div style="font-size:0.72rem; font-weight:700; text-transform:uppercase; color:#1D4ED8; margin-bottom:0.25rem;">AI &amp; Physician Diagnosis</div>
          <div style="font-size:0.82rem; color:#1E293B; line-height:1.45;">
            <strong>Final Diagnosis:</strong> ${r.final_diagnosis || '--'}<br>
            <strong>AI Assessment:</strong> ${r.preliminary_diagnosis || r.recommended_care_pathway || '--'}<br>
            <strong>Observations:</strong> ${r.doctor_observations || '--'}<br>
            <strong>Tests Ordered:</strong> ${r.recommended_tests || '--'}
          </div>
        </div>

        <div style="background:#ECFDF5; padding:0.75rem 0.9rem; border-radius:8px; border:1px solid #A7F3D0;">
          <div style="font-size:0.72rem; font-weight:700; text-transform:uppercase; color:#047857; margin-bottom:0.25rem;">Treatment Done &amp; Care Plan</div>
          <div style="font-size:0.82rem; color:#065F46; line-height:1.45;">
            <strong>Treatment Administered:</strong> ${plan}<br>
            <strong>Medications (Rx):</strong> ${meds}<br>
            <strong>Follow-Up Plan:</strong> ${follow}
          </div>
        </div>
      </div>

      ${adm || dis ? `
        <div style="font-size:0.78rem; color:#475569; background:#F8FAFC; padding:0.55rem 0.8rem; border-radius:8px; border:1px solid #E2E8F0;">
          ${adm ? `<strong>Hospital Admission:</strong> Bed ${adm.bed_id} (${adm.ward_type}) • Attending: ${adm.assigned_doctor_name || '--'} • Status: ${adm.status}` : ''}
          ${dis ? ` &nbsp;|&nbsp; <strong>Discharged:</strong> ${dis.discharged_at} — ${dis.discharge_summary || ''}` : ''}
        </div>
      ` : ''}
    </div>
  `;
  detailBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

window.renderClinicalReportDetail = renderClinicalReportDetail;

window.loadClinicalReports = async function() {
  const container = document.getElementById('clinicalReportsContainer');
  if (!container) return;
  try {
    const serverReports = await API.getClinicalReports();
    const sessionCache = getSessionReviewsCache();
    const seenIds = new Set((serverReports || []).map(r => String(r.assessment_id)));
    const extraReports = Object.values(sessionCache)
      .filter(c => c && c.latest_review && !seenIds.has(String(c.latest_review.assessment_id)))
      .map(c => c.latest_review);
    cachedClinicalReports = [...extraReports, ...(serverReports || [])];
    if (!cachedClinicalReports.length) {
      container.innerHTML = '<div style="color:#64748B; font-size:0.86rem; padding:0.75rem; background:#F8FAFC; border:1px dashed #CBD5E1; border-radius:8px;">No finalized AI Diagnosis Review &amp; Treatment reports yet. Approve or modify an assessment in <strong>AI Diagnosis Review</strong> to generate a full report here.</div>';
      return;
    }

    container.innerHTML = `
      <div style="overflow-x:auto;">
        <table class="twin-table">
          <thead>
            <tr>
              <th>Patient Name</th>
              <th>Patient ID</th>
            </tr>
          </thead>
          <tbody>
            ${cachedClinicalReports.map((r, idx) => `
              <tr onclick="renderClinicalReportDetail(${idx})" style="cursor:pointer;" title="Click to view full report details">
                <td><strong style="color:#1D4ED8; text-decoration:underline;">${r.patient_name || 'Patient'}</strong></td>
                <td><code style="cursor:pointer; color:#0F172A; font-weight:600;">${r.assessment_patient_id || ('#' + r.assessment_id)}</code></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div id="clinicalReportDetailBox" style="display:none;"></div>
    `;
  } catch (err) {
    container.innerHTML = `<div style="color:#DC2626; font-size:0.85rem;">Error loading clinical reports: ${err.message}</div>`;
  }
};

async function refreshAllHospitalState() {
  await Promise.all([
    loadHospitalOverview(),
    loadBedCategoriesView(),
    loadDoctors(),
    loadRecentTwinReadingsLog(),
    loadAiReviews(),
    loadClinicalReports(),
    loadNotifications(),
    loadAuditLogs()
  ]);
}
