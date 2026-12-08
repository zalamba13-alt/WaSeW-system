'use strict';

/* =====================================================
   WaSeW — Water & Sewer Waste System (front-end prototype)
   Roles: Citizen (report), Worker (fix), Manager (oversee)
   Simulated clock so escalation is observable in demo.
   ===================================================== */

/* ---------- State ---------- */
const state = {
    now: Date.now(),                 // simulated "current" time
    role: 'citizen',                 // citizen | worker | manager
    workerId: 'w1',                  // logged-in worker (demo)
    reports: [],
    workers: [
        { id: 'w1', name: 'John Phiri', role: 'plumber',    lat: -15.3875, lng: 35.3190, available: true,  completed: 0 },
        { id: 'w2', name: 'Grace Banda', role: 'plumber',    lat: -15.4010, lng: 35.3330, available: true,  completed: 0 },
        { id: 'w3', name: 'Lameck Zulu', role: 'constructor', lat: -15.3750, lng: 35.3050, available: true,  completed: 0 },
        { id: 'w4', name: 'Memory Nyirenda', role: 'constructor', lat: -15.3900, lng: 35.3420, available: true, completed: 0 },
    ],
    photoData: null,
};

/* ---------- Helpers ---------- */
const $ = (sel) => document.querySelector(sel);
const uid = () => 'R-' + Math.random().toString(36).slice(2, 7).toUpperCase();
const pad = (n) => String(n).padStart(2, '0');

function fmtClock(ts) {
    const d = new Date(ts);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDate(ts) {
    const d = new Date(ts);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function timeLeft(deadline) {
    const diff = deadline - state.now;
    const mins = Math.max(0, Math.round(diff / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---------- Severity ranking ---------- */
function computeSeverity(report) {
    let score = 0;
    // Base by type: sewer bursts are more critical
    score += report.type === 'sewer' ? 60 : 35;
    // Photo evidence
    if (report.photo) score += 15;
    // Urgency keywords in description
    const text = (report.description || '').toLowerCase();
    if (/\bflood|burst|overflow|raw|danger|smell|urgent\b/.test(text)) score += 20;
    if (/\bminor|small|drip|trickle\b/.test(text)) score -= 15;
    return Math.max(5, Math.min(100, score));
}
function rankFromSeverity(sev) {
    if (sev >= 80) return 1;   // Critical
    if (sev >= 60) return 2;   // High
    if (sev >= 40) return 3;   // Medium
    if (sev >= 20) return 4;   // Low
    return 5;                  // Minor
}
function rankLabel(rank) {
    const map = { 1: 'Critical', 2: 'High', 3: 'Medium', 4: 'Low', 5: 'Minor' };
    return map[rank];
}
function deadlineForRank(rank) {
    // More severe => shorter response deadline (minutes)
    const mins = { 1: 120, 2: 180, 3: 300, 4: 420, 5: 600 };
    return state.now + mins[rank] * 60000;
}

/* ---------- Assignment: nearest available worker ---------- */
function haversine(aLat, aLng, bLat, bLng) {
    const R = 6371, dLat = (bLat - aLat) * Math.PI / 180, dLng = (bLng - aLng) * Math.PI / 180;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
}
function assignWorker(report) {
    const needRole = report.type === 'sewer' ? 'constructor' : 'plumber';
    const pool = state.workers.filter(w => w.role === needRole && w.available);
    const sorted = pool.slice().sort((a, b) =>
        haversine(report.lat, report.lng, a.lat, a.lng) - haversine(report.lat, report.lng, b.lat, b.lng));
    if (!sorted.length) return null;
    const w = sorted[0];
    w.available = false;
    return w.id;
}

/* ---------- Escalation ---------- */
function runEscalation() {
    let escalated = 0;
    state.reports.forEach(r => {
        if (!r.assignedTo) return;
        if (r.status === 'done' || r.status === 'escalated') return;
        if (state.now > r.deadline) {
            r.status = 'escalated';
            r.escalatedAt = state.now;
            escalated++;
        }
    });
    if (escalated) toast(`⚠️ ${escalated} job(s) escalated to manager`);
}

/* ---------- Create report (Citizen) ---------- */
function createReport(data) {
    const severity = computeSeverity(data);
    const rank = rankFromSeverity(severity);
    const report = {
        id: uid(),
        citizen: data.name || 'Anonymous citizen',
        type: data.type,
        address: data.address || 'Unknown location',
        lat: data.lat, lng: data.lng,
        description: data.description || '',
        photo: data.photo || null,
        createdAt: state.now,
        severity, rank,
        assignedTo: null,
        deadline: null,
        status: 'pending',      // pending | assigned | in_progress | done | escalated
        escalatedAt: null,
        completedAt: null,
        notes: '',
    };
    // Assign nearest worker immediately
    const w = assignWorker(report);
    if (w) {
        report.assignedTo = w;
        report.deadline = deadlineForRank(rank);
        report.status = 'assigned';
        report.notes = `Assigned to ${workerName(w)} — deadline ${fmtClock(report.deadline)}`;
    } else {
        report.notes = 'No worker available yet — queued for assignment';
    }
    state.reports.unshift(report);
    return report;
}

/* ---------- Data access ---------- */
const workerName = (id) => (state.workers.find(w => w.id === id) || {}).name || '—';

/* =====================================================
   RENDERING
   ===================================================== */
const app = $('#app');

function render() {
    runEscalation();
    const views = { citizen: renderCitizen, worker: renderWorker, manager: renderManager };
    views[state.role]();
    updateClock();
}

function updateClock() {
    $('#clock').textContent = fmtClock(state.now);
}

/* ---------- Shared bits ---------- */
function severityBadge(sev) {
    const cls = sev >= 60 ? 'high' : sev >= 35 ? 'medium' : 'low';
    const txt = sev >= 60 ? 'High' : sev >= 35 ? 'Medium' : 'Low';
    return `<span class="badge severity-${cls}">${txt} · ${sev}</span>`;
}
function statusBadge(status) {
    const map = {
        pending: 'Pending',
        assigned: 'Assigned',
        in_progress: 'In progress',
        done: 'Done',
        escalated: 'Escalated',
    };
    return `<span class="badge status-${status}">${map[status]}</span>`;
}
function rankBar(rank) {
    let html = '<div class="rank-bar">';
    for (let i = 1; i <= 5; i++) html += `<span class="${i <= rank ? 'filled' : ''}"></span>`;
    return html + '</div>';
}
function reportPhoto(r) {
    return r.photo ? `<img class="report-photo" src="${r.photo}" alt="leak photo">` : '';
}
function deadlineBlock(r) {
    if (!r.deadline) return '';
    const overdue = state.now > r.deadline && r.status !== 'done';
    return `
        <div class="deadline ${overdue ? 'overdue' : ''}">
            <span>⏰ Deadline: ${fmtClock(r.deadline)}</span>
            <span class="countdown">${overdue ? 'OVERDUE' : timeLeft(r.deadline) + ' left'}</span>
        </div>`;
}
function reportCard(r) {
    const worker = r.assignedTo ? `<span class="badge role-${state.workers.find(w=>w.id===r.assignedTo)?.role || ''}">${workerName(r.assignedTo)}</span>` : '';
    return `
        <div class="card">
            <div class="report-head">
                <div>
                    <div class="report-id">${r.id} · ${fmtDate(r.createdAt)}</div>
                    <h3>${r.type === 'sewer' ? '🚽 Sewer' : '💧 Water'} leak — ${r.address}</h3>
                </div>
                ${statusBadge(r.status)}
            </div>
            <div class="report-meta">
                <span>👤 <b>${r.citizen}</b></span>
                <span>📍 <b>${r.lat.toFixed(3)}, ${r.lng.toFixed(3)}</b></span>
                <span>${severityBadge(r.severity)}</span>
                <span>Rank ${r.rank} (${rankLabel(r.rank)})</span>
                ${worker ? `<span>🛠️ ${worker}</span>` : ''}
            </div>
            ${rankBar(r.rank)}
            ${r.description ? `<p class="sub" style="margin-top:8px">${r.description}</p>` : ''}
            ${reportPhoto(r)}
            ${deadlineBlock(r)}
            ${r.escalatedAt ? `<div class="deadline overdue" style="margin-top:8px">🚨 Escalated to manager at ${fmtClock(r.escalatedAt)}</div>` : ''}
        </div>`;
}

/* ---------- Citizen view ---------- */
function renderCitizen() {
    const recent = state.reports.slice(0, 6);
    app.innerHTML = `
        <div class="card">
            <h3>Report a leak</h3>
            <p class="sub">Take a photo and tell us where. We rank severity and assign the nearest worker.</p>
            <div style="height:12px"></div>
            <div class="form-group">
                <label>Your name</label>
                <input class="input" id="fName" placeholder="e.g. Thoko Mwale">
            </div>
            <div class="form-group">
                <label>Leak type</label>
                <select class="input" id="fType">
                    <option value="water">💧 Water leak</option>
                    <option value="sewer">🚽 Sewer waste</option>
                </select>
            </div>
            <div class="form-group">
                <label>Address / landmark</label>
                <input class="input" id="fAddress" placeholder="e.g. Area 9, near the market">
            </div>
            <div class="form-group">
                <label>Location</label>
                <div class="loc-row">
                    <input class="input" id="fLoc" placeholder="Auto (GPS) or type coords" readonly>
                    <button class="btn ghost small" id="btnLoc">📍 GPS</button>
                </div>
            </div>
            <div class="form-group">
                <label>Photo (optional)</label>
                <div class="photo-upload" id="photoZone">📷 Tap to attach a photo</div>
                <input type="file" id="fPhoto" accept="image/*" style="display:none">
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea class="input" id="fDesc" placeholder="e.g. Pipe burst, water flooding the road…"></textarea>
            </div>
            <button class="btn" id="btnSubmit">Submit report</button>
        </div>
        <div class="section-title">Recent reports <span class="count">${state.reports.length}</span></div>
        ${state.reports.length ? state.reports.map(reportCard).join('') : `<div class="empty"><div class="icon">📭</div>No reports yet — submit the first one above.</div>`}
    `;

    $('#btnLoc').onclick = getLocation;
    $('#photoZone').onclick = () => $('#fPhoto').click();
    $('#fPhoto').onchange = (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
            state.photoData = reader.result;
            $('#photoZone').innerHTML = `<img src="${reader.result}" alt="preview">`;
        };
        reader.readAsDataURL(f);
    };
    $('#btnSubmit').onclick = submitReport;
}

let lastLoc = { lat: -15.3875, lng: 35.3190 }; // default: Lilongwe center

function getLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                lastLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                $('#fLoc').value = `${lastLoc.lat.toFixed(4)}, ${lastLoc.lng.toFixed(4)}`;
                toast('📍 Location captured');
            },
            () => { $('#fLoc').value = `${lastLoc.lat.toFixed(4)}, ${lastLoc.lng.toFixed(4)}`; toast('Using default location'); }
        );
    } else {
        $('#fLoc').value = `${lastLoc.lat.toFixed(4)}, ${lastLoc.lng.toFixed(4)}`;
    }
}

function submitReport() {
    const name = $('#fName').value.trim();
    const type = $('#fType').value;
    const address = $('#fAddress').value.trim();
    const desc = $('#fDesc').value.trim();
    if (!address) { toast('Please enter an address/landmark'); return; }
    const report = createReport({ name, type, address, description: desc, photo: state.photoData, ...lastLoc });
    state.photoData = null;
    toast(`✅ ${report.id} submitted — rank ${report.rank} (${rankLabel(report.rank)})`);
    render();
}

/* ---------- Worker view ---------- */
function renderWorker() {
    const mine = state.reports.filter(r => r.assignedTo === state.workerId);
    const queued = state.reports.filter(r => !r.assignedTo && r.status === 'pending');
    const myWorker = state.workers.find(w => w.id === state.workerId);

    app.innerHTML = `
        <div class="card">
            <div class="worker-chip"><span class="dot ${myWorker.available ? 'available' : 'busy'}"></span> ${myWorker.name} · ${myWorker.role}</div>
            <div style="height:6px"></div>
            <p class="sub">Jobs assigned to you appear here. Start within the deadline or the job escalates to a manager.</p>
        </div>
        <div class="section-title">My jobs <span class="count">${mine.length}</span></div>
        ${mine.length ? mine.map(workerJobCard).join('') : `<div class="empty"><div class="icon">🧰</div>No jobs assigned to you right now.</div>`}
        <div class="section-title">Queued (no worker free) <span class="count">${queued.length}</span></div>
        ${queued.length ? queued.map(reportCard).join('') : `<p class="sub" style="margin:0 2px 12px">None queued.</p>`}
    `;
}

function workerJobCard(r) {
    const overdue = state.now > r.deadline && r.status !== 'done';
    const canStart = r.status === 'assigned';
    const canDone = r.status === 'in_progress' || r.status === 'assigned';
    return `
        <div class="card">
            <div class="report-head">
                <div>
                    <div class="report-id">${r.id} · ${fmtDate(r.createdAt)}</div>
                    <h3>${r.type === 'sewer' ? '🚽 Sewer' : '💧 Water'} leak — ${r.address}</h3>
                </div>
                ${statusBadge(r.status)}
            </div>
            <div class="report-meta">
                <span>${severityBadge(r.severity)}</span>
                <span>Rank ${r.rank} (${rankLabel(r.rank)})</span>
                <span>👤 ${r.citizen}</span>
            </div>
            ${deadlineBlock(r)}
            ${r.notes ? `<p class="sub" style="margin-top:8px">${r.notes}</p>` : ''}
            <div class="action-row">
                ${canStart ? `<button class="btn ghost small" data-action="start" data-id="${r.id}">▶ Start job</button>` : ''}
                ${canDone ? `<button class="btn small" data-action="done" data-id="${r.id}">✔ Mark complete</button>` : ''}
            </div>
        </div>`;
}

/* ---------- Manager view ---------- */
function renderManager() {
    const all = state.reports;
    const open = all.filter(r => r.status !== 'done');
    const escalated = all.filter(r => r.status === 'escalated');
    const done = all.filter(r => r.status === 'done');
    const high = all.filter(r => r.rank <= 2);
    const avgSev = all.length ? Math.round(all.reduce((s, r) => s + r.severity, 0) / all.length) : 0;

    app.innerHTML = `
        <div class="stat-grid">
            <div class="stat"><div class="num">${all.length}</div><div class="label">Total reports</div></div>
            <div class="stat high"><div class="num">${escalated.length}</div><div class="label">Escalated</div></div>
            <div class="stat"><div class="num">${open.length}</div><div class="label">Open jobs</div></div>
            <div class="stat done"><div class="num">${done.length}</div><div class="label">Completed</div></div>
        </div>

        <div class="card">
            <h3>📊 Overview</h3>
            <div class="report-meta">
                <span>Average severity: <b>${avgSev}/100</b></span>
                <span>Critical/High: <b>${high.length}</b></span>
            </div>
        </div>

        <div class="section-title">🚨 Escalations <span class="count">${escalated.length}</span></div>
        ${escalated.length ? escalated.map(reportCard).join('') : `<p class="sub" style="margin:0 2px 12px">No escalations — all workers are on time.</p>`}

        <div class="section-title">⚠️ Open reports <span class="count">${open.length}</span></div>
        ${open.length ? open.map(reportCard).join('') : `<div class="empty"><div class="icon">✅</div>No open reports.</div>`}

        <div class="section-title">Workforce</div>
        <div class="worker-list">
            ${state.workers.map(w => `
                <div class="worker-item">
                    <div class="avatar">${w.name[0]}</div>
                    <div class="info">
                        <div class="name">${w.name}</div>
                        <div class="detail">${w.role} · ${w.completed} completed</div>
                    </div>
                    <span class="badge role-${w.role}">${w.role}</span>
                    <span class="worker-chip"><span class="dot ${w.available ? 'available' : 'busy'}"></span> ${w.available ? 'Free' : 'Busy'}</span>
                </div>`).join('')}
        </div>
    `;
}

/* =====================================================
   EVENTS
   ===================================================== */
function delegateActions() {
    app.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        const r = state.reports.find(x => x.id === id);
        if (!r) return;

        if (action === 'start') {
            r.status = 'in_progress';
            r.notes = `Started at ${fmtClock(state.now)} — in progress`;
            toast('▶ Job started');
        } else if (action === 'done') {
            r.status = 'done';
            r.completedAt = state.now;
            const w = state.workers.find(x => x.id === r.assignedTo);
            if (w) { w.available = true; w.completed++; }
            r.notes = `Completed at ${fmtClock(state.now)}`;
            toast('✔ Job completed — worker freed up');
        }
        render();
    });
}

/* ---------- Role tabs ---------- */
function bindTabs() {
    document.querySelectorAll('.role-tab').forEach(tab => {
        tab.onclick = () => {
            state.role = tab.dataset.role;
            document.querySelectorAll('.role-tab').forEach(t => t.classList.toggle('active', t === tab));
            render();
        };
    });
}

/* ---------- Demo controls ---------- */
function seedData() {
    if (state.reports.length) { toast('Demo data already loaded'); return; }
    const now = state.now;
    const mk = (o) => {
        const sev = computeSeverity({ type: o.type, photo: o.photo, description: o.desc });
        const rank = rankFromSeverity(sev);
        const r = {
            id: uid(), citizen: o.citizen, type: o.type,
            address: o.address, lat: o.lat, lng: o.lng,
            description: o.desc, photo: o.photo || null,
            createdAt: now - o.ageMin * 60000,
            severity: sev, rank,
            assignedTo: null, deadline: null, status: 'pending',
            escalatedAt: null, completedAt: null, notes: '',
        };
        const w = assignWorker(r);
        if (w) { r.assignedTo = w; r.deadline = deadlineForRank(rank); r.status = 'assigned'; r.notes = `Assigned to ${workerName(w)} — deadline ${fmtClock(r.deadline)}`; }
        return r;
    };

    const r1 = mk({ citizen: 'Thoko Mwale', type: 'sewer', address: 'Area 9, near market', lat: -15.3875, lng: 35.3190, desc: 'Sewer overflow flooding the road, strong smell, urgent', photo: null, ageMin: 40 });
    const r2 = mk({ citizen: 'James Chirwa', type: 'water', address: 'Bwaila, Post Office', lat: -15.4010, lng: 35.3330, desc: 'Minor pipe drip at the corner', photo: null, ageMin: 90 });
    const r3 = mk({ citizen: 'Esther Phiri', type: 'water', address: 'Kawale, Shoprite', lat: -15.3750, lng: 35.3050, desc: 'Pipe burst, water flooding the road', photo: null, ageMin: 150 });
    // Force one into overdue state to demonstrate escalation
    const r4 = mk({ citizen: 'Mwai Banda', type: 'sewer', address: 'Civic Centre', lat: -15.3900, lng: 35.3420, desc: 'Raw sewage leaking from manhole, dangerous', photo: null, ageMin: 260 });
    r4.deadline = now - 10 * 60000; // already past deadline
    r4.status = 'escalated';
    r4.escalatedAt = now - 5 * 60000;
    r4.notes = 'Escalated to manager — worker delayed';

    state.reports = [r4, r3, r2, r1];
    toast('🌱 Demo data loaded — 1 escalation ready to review');
    render();
}

function advanceTime() {
    state.now += 30 * 60000;
    render();
    toast('⏩ +30 minutes simulated');
}

function resetAll() {
    state.reports = [];
    state.photoData = null;
    state.workers.forEach(w => { w.available = true; w.completed = 0; });
    state.now = Date.now();
    toast('↺ Reset complete');
    render();
}

/* ---------- Init ---------- */
function init() {
    bindTabs();
    delegateActions();
    $('#btnSeed').onclick = seedData;
    $('#btnTick').onclick = advanceTime;
    $('#btnReset').onclick = resetAll;
    render();
}

document.addEventListener('DOMContentLoaded', init);
