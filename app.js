/* ══════════════════════════════════════════════
   WaSeW — Application Logic (v2: login + map)
   ══════════════════════════════════════════════ */

const $ = (sel) => document.querySelector(sel);

const state = {
    now: Date.now(),
    user: null,          // { role: 'citizen'|'worker'|'manager', name, workerId? }
    loginRole: 'citizen',// selected role on the login screen
    reports: [],
    workers: [
        { id: 'w1', name: 'John Phiri',  role: 'plumber',    pass: 'john123', lat: -15.3875, lng: 35.3190, available: true,  completed: 0 },
        { id: 'w2', name: 'Maria Banda',  role: 'constructor', pass: 'maria123', lat: -15.4100, lng: 35.3100, available: true,  completed: 0 },
        { id: 'w3', name: 'Chikondi Mwale', role: 'plumber',  pass: 'chiko123', lat: -15.3600, lng: 35.3300, available: true,  completed: 0 },
        { id: 'w4', name: 'Peter Zulu',   role: 'constructor', pass: 'peter123', lat: -15.4000, lng: 35.2900, available: false, completed: 0 },
    ],
    lastLoc: { lat: -15.3875, lng: 35.3190, label: 'City Centre' },
};

const uid = () => 'R-' + Math.random().toString(36).slice(2, 7).toUpperCase();
const pad = (n) => String(n).padStart(2, '0');

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;',
    })[char]);
}

function fmtClock(ts) {
    const d = new Date(ts);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function fmtDate(ts) {
    const d = new Date(ts);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return d.getDate() + ' ' + months[d.getMonth()] + ', ' + fmtClock(ts);
}

function timeLeft(deadline) {
    const diff = deadline - state.now;
    if (diff <= 0) return { text: 'Overdue', overdue: true };
    const mins = Math.ceil(diff / 60000);
    if (mins < 60) return { text: mins + 'm left', overdue: false };
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return { text: h + 'h ' + m + 'm left', overdue: false };
}

function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ═══ Severity & ranking ═══ */
function computeSeverity(report) {
    let s = report.type === 'sewer' ? 55 : 40;
    if (report.photo) s += 15;
    const text = (report.description || '').toLowerCase();
    const kw = ['burst', 'flood', 'overflow', 'raw', 'smell', 'sewage', 'gushing', 'leak', 'urgent'];
    kw.forEach((k) => { if (text.includes(k)) s += 8; });
    return Math.max(0, Math.min(100, s));
}

function rankFromSeverity(sev) {
    if (sev >= 80) return 1;
    if (sev >= 65) return 2;
    if (sev >= 50) return 3;
    if (sev >= 35) return 4;
    return 5;
}

function rankLabel(rank) {
    return ['Critical', 'High', 'Elevated', 'Moderate', 'Minor'][rank - 1];
}

function deadlineForRank(rank) {
    return [90, 150, 240, 360, 480][rank - 1]; // minutes
}

function sevColor(sev) {
    if (sev >= 80) return '#dc2626';
    if (sev >= 65) return '#ea580c';
    if (sev >= 50) return '#d97706';
    if (sev >= 35) return '#2563eb';
    return '#16a34a';
}

/* ═══ Assignment & escalation ═══ */
function haversine(aLat, aLng, bLat, bLng) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

function assignWorker(report) {
    const needed = report.type === 'sewer' ? 'constructor' : 'plumber';
    const pool = state.workers.filter((w) => w.available && w.role === needed);
    const fallback = state.workers.filter((w) => w.available);
    const candidates = pool.length ? pool : fallback;
    if (!candidates.length) return false;

    let best = candidates[0];
    let bestD = Infinity;
    candidates.forEach((w) => {
        const d = haversine(report.lat, report.lng, w.lat, w.lng);
        if (d < bestD) { bestD = d; best = w; }
    });

    report.assignedTo = best.id;
    report.workerRole = best.role;
    best.available = false;
    report.deadline = state.now + deadlineForRank(report.rank) * 60000;
    report.status = 'assigned';
    return true;
}

function runEscalation() {
    state.reports.forEach((r) => {
        if (r.status !== 'done' && r.status !== 'escalated' && r.deadline && state.now > r.deadline) {
            r.status = 'escalated';
            r.escalatedAt = state.now;
            toast('⚠️ ' + r.id + ' escalated to manager (overdue)');
        }
    });
}

function createReport(data) {
    const report = {
        id: uid(),
        type: data.type,
        description: data.description || '',
        address: data.address || '',
        lat: data.lat,
        lng: data.lng,
        photo: data.photo || null,
        timestamp: state.now,
        status: 'pending',
        assignedTo: null,
        deadline: null,
        escalatedAt: null,
    };
    report.severity = computeSeverity(report);
    report.rank = rankFromSeverity(report.severity);
    assignWorker(report);
    state.reports.unshift(report);
    runEscalation();
    render();
    return report;
}

const workerName = (id) => (state.workers.find((w) => w.id === id) || {}).name || '—';

/* ═══ Map helpers (Leaflet) ═══ */
const leafMaps = {};

function destroyMaps() {
    Object.values(leafMaps).forEach((m) => { try { m.remove(); } catch (e) {} });
    for (const k in leafMaps) delete leafMaps[k];
}

function initMap(id, opts) {
    if (!window.L) return null;
    const el = document.getElementById(id);
    if (!el) return null;
    const map = L.map(id, { scrollWheelZoom: false }).setView([opts.lat, opts.lng], opts.zoom || 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
    }).addTo(map);
    leafMaps[id] = map;
    setTimeout(() => map.invalidateSize(), 60);
    return map;
}

function reportPin(r) {
    const emoji = r.type === 'sewer' ? '💩' : '💧';
    return L.divIcon({
        className: 'report-pin',
        html: `<div class="pin" style="background:${sevColor(r.severity)}"><span>${emoji}</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28],
    });
}

function plotReports(map, list) {
    if (!map) return;
    list.forEach((r) => {
        const worker = r.assignedTo ? `<br><span style="color:#64748b">👷 ${escapeHtml(workerName(r.assignedTo))}</span>` : '';
        L.marker([r.lat, r.lng], { icon: reportPin(r) })
            .addTo(map)
            .bindPopup(`<b>${escapeHtml(r.id)}</b><br>${escapeHtml(r.address)}<br><span style="color:${sevColor(r.severity)}">${rankLabel(r.rank)} · ${r.severity}/100</span>${worker}`);
    });
}

/* ═══ Render dispatch ═══ */
const titles = { citizen: 'Citizen Portal', worker: 'Worker Portal', manager: 'Manager Portal' };

function render() {
    destroyMaps();
    const title = $('#pageTitle');
    if (!state.user) {
        if (title) title.textContent = 'WaSeW';
        renderLogin();
        updateUserCard();
        updateClock();
        return;
    }
    if (title) title.textContent = titles[state.user.role] || '';
    const app = $('#app');
    if (state.user.role === 'worker') renderWorker();
    else if (state.user.role === 'manager') renderManager();
    else renderCitizen();
    updateUserCard();
    updateClock();
}

function updateClock() {
    const c = $('#clock');
    if (c) c.textContent = fmtClock(state.now);
}

function updateUserCard() {
    const card = $('#userCard');
    const top = $('#btnLogoutTop');
    if (!card) return;
    if (!state.user) {
        card.className = 'user-card guest';
        card.innerHTML = `<span class="guest-txt">🔒 Not signed in</span>`;
        if (top) top.classList.add('hidden');
        return;
    }
    card.className = 'user-card';
    const u = state.user;
    const initial = (u.name || '?').charAt(0).toUpperCase();
    card.innerHTML = `
        <div class="avatar">${initial}</div>
        <div class="info">
            <div class="name">${escapeHtml(u.name)}</div>
            <div class="detail">${u.role}</div>
        </div>
        <button class="logout-btn" id="btnLogout" title="Log out">⏻</button>`;
    $('#btnLogout').addEventListener('click', logout);
    if (top) top.classList.remove('hidden');
}

/* ═══ Login ═══ */
function renderLogin() {
    const app = $('#app');
    const role = state.loginRole;
    const roleBtn = (r, ico, label) => `
        <button class="role-option ${role === r ? 'active' : ''}" type="button" data-lrole="${r}" aria-pressed="${role === r}">
            <span class="ro-ico">${ico}</span>${label}
        </button>`;

    let form = '';
    if (role === 'citizen') {
        form = `
            <form class="login-form" id="loginForm">
                <div class="form-group">
                    <label>Your name</label>
                    <input class="input" id="lName" placeholder="e.g. Thandiwe Moyo" autocomplete="name" required>
                </div>
                <button class="btn primary" type="submit">Continue as Citizen</button>
                <div class="login-hint"><b>Citizen</b> — report leaks, attach a photo and track your request.</div>
            </form>`;
    } else if (role === 'worker') {
        const options = state.workers
            .map((w) => `<option value="${w.id}">${w.name} (${w.role})</option>`)
            .join('');
        form = `
            <form class="login-form" id="loginForm">
                <div class="form-group">
                    <label>Worker account</label>
                    <select class="input" id="lWorker">${options}</select>
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input class="input" id="lPass" type="password" placeholder="••••" autocomplete="current-password" required>
                </div>
                <button class="btn primary" type="submit">Sign in</button>
                <div class="login-hint" id="workerHint"><b>Demo:</b> password <b>john123</b></div>
            </form>`;
    } else {
        form = `
            <form class="login-form" id="loginForm">
                <div class="form-group">
                    <label>Username</label>
                    <input class="input" id="lUser" placeholder="admin" autocomplete="username" required>
                </div>
                <div class="form-group">
                    <label>Password</label>
                    <input class="input" id="lPass" type="password" placeholder="••••" autocomplete="current-password" required>
                </div>
                <button class="btn primary" type="submit">Sign in</button>
                <div class="login-hint"><b>Demo:</b> admin · password <b>admin123</b></div>
            </form>`;
    }

    app.innerHTML = `
        <div class="login-wrap">
            <section class="login-intro" aria-labelledby="welcomeTitle">
                <div class="intro-copy">
                    <span class="eyebrow"><span class="eyebrow-dot"></span> COMMUNITY RESPONSE NETWORK</span>
                    <h2 id="welcomeTitle">Every leak deserves a <em>fast response.</em></h2>
                    <p>Report water and sewer problems in your community. We connect each report to the right response team and keep progress visible.</p>
                    <div class="intro-points">
                        <div><span class="point-icon">01</span><span><b>Report a problem</b><small>Share the location and what happened.</small></span></div>
                        <div><span class="point-icon">02</span><span><b>Get the right response</b><small>Reports are ranked and routed to a team.</small></span></div>
                        <div><span class="point-icon">03</span><span><b>Follow the progress</b><small>Track work through to completion.</small></span></div>
                    </div>
                </div>
                <div class="water-art" aria-hidden="true">
                    <div class="water-orbit orbit-one"></div>
                    <div class="water-orbit orbit-two"></div>
                    <div class="water-disc">
                        <svg viewBox="0 0 120 150" fill="none">
                            <path d="M60 7C60 7 15 57 15 91a45 45 0 0 0 90 0C105 57 60 7 60 7Z" fill="url(#dropFill)"/>
                            <path d="M40 95c0 12 9 21 21 23" stroke="white" stroke-opacity=".85" stroke-width="6" stroke-linecap="round"/>
                            <defs><linearGradient id="dropFill" x1="25" y1="25" x2="95" y2="125" gradientUnits="userSpaceOnUse"><stop stop-color="#B9F4F2"/><stop offset="1" stop-color="#39BFD0"/></linearGradient></defs>
                        </svg>
                    </div>
                    <div class="art-caption"><span class="art-check">✓</span><span><b>One connected response</b><small>From first report to repair</small></span></div>
                    <span class="art-spark spark-one">✳</span>
                    <span class="art-spark spark-two">✦</span>
                </div>
            </section>
            <div class="login-card">
                <div class="login-brand">
                    <span class="logo">
                        <svg viewBox="0 0 24 24" fill="none">
                            <path d="M12 2C12 2 5 9 5 14a7 7 0 0 0 14 0c0-5-7-12-7-12Z" fill="#fff"/>
                            <path d="M12 17.5a3.5 3.5 0 0 1-3.5-3.5" stroke="#0d5aa7" stroke-width="1.6" stroke-linecap="round"/>
                        </svg>
                    </span>
                    <h1>WaSeW</h1>
                </div>
                <p class="login-kicker">WELCOME TO WASEW</p>
                <h2 class="login-heading">Sign in to get started</h2>
                <p class="login-sub">Choose how you want to use the service.</p>
                <div class="login-roles">
                    ${roleBtn('citizen', '🧑', 'Citizen')}
                    ${roleBtn('worker', '🛠️', 'Worker')}
                    ${roleBtn('manager', '🛡️', 'Manager')}
                </div>
                ${form}
                <p class="login-footnote"><span aria-hidden="true">●</span> A simple demo of a more responsive community.</p>
            </div>
        </div>`;

    document.querySelectorAll('.role-option').forEach((b) => {
        b.addEventListener('click', () => {
            state.loginRole = b.dataset.lrole;
            renderLogin();
        });
    });

    const workerSel = $('#lWorker');
    if (workerSel) {
        const updateHint = () => {
            const w = state.workers.find((x) => x.id === workerSel.value);
            const hint = $('#workerHint');
            if (hint && w) hint.innerHTML = '<b>Demo:</b> password <b>' + w.pass + '</b>';
        };
        workerSel.addEventListener('change', updateHint);
        updateHint();
    }

    $('#loginForm').addEventListener('submit', (e) => {
        e.preventDefault();
        handleLogin(role);
    });
}

function handleLogin(role) {
    if (role === 'citizen') {
        const name = ($('#lName').value || '').trim();
        if (!name) {
            $('#lName').focus();
            toast('Please enter your name');
            return;
        }
        state.user = { role: 'citizen', name };
        toast('✅ Welcome, ' + name);
    } else if (role === 'worker') {
        const pass = $('#lPass').value;
        const wid = $('#lWorker').value;
        const w = state.workers.find((x) => x.id === wid);
        if (!w) { toast('❌ Unknown worker account'); return; }
        if (pass !== w.pass) { toast('❌ Wrong password for ' + w.name); return; }
        state.user = { role: 'worker', name: w.name, workerId: w.id };
        toast('✅ Signed in as ' + w.name);
    } else {
        const u = $('#lUser').value.trim();
        const pass = $('#lPass').value;
        if (u !== 'admin' || pass !== 'admin123') { toast('❌ Invalid credentials (demo: admin / admin123)'); return; }
        state.user = { role: 'manager', name: 'Operations Manager' };
        toast('✅ Signed in as Manager');
    }
    render();
}

function logout() {
    state.user = null;
    state.loginRole = 'citizen';
    toast('👋 Signed out');
    render();
}

/* ═══ Small render helpers ═══ */
function severityBadge(sev) {
    return `
        <div class="severity-label"><span>Severity</span><b>${sev}/100</b></div>
        <div class="severity-meter"><div class="fill" style="width:${sev}%;background:${sevColor(sev)}"></div></div>`;
}

function statusBadge(status) {
    const map = {
        pending: ['Pending', 'st-pending'],
        assigned: ['Assigned', 'st-assigned'],
        in_progress: ['In progress', 'st-progress'],
        done: ['Completed', 'st-done'],
        escalated: ['Escalated', 'st-escalated'],
    };
    const [label, cls] = map[status] || [status, 'st-pending'];
    return `<span class="badge ${cls}"><span class="dot"></span>${label}</span>`;
}

function rankBar(rank) {
    let dots = '';
    for (let i = 1; i <= 5; i++) dots += `<i class="${i <= rank ? 'on' : ''}"></i>`;
    return `<span class="rank-bar">${dots}</span>`;
}

function reportPhoto(r) {
    if (r.photo) return `<div class="report-photo"><img src="${escapeHtml(r.photo)}" alt="Leak or sewer report photo"></div>`;
    return `<div class="report-photo"><span class="ph">📷 No photo attached</span></div>`;
}

function deadlineBlock(r) {
    if (!r.deadline) return '';
    const tl = timeLeft(r.deadline);
    const cls = tl.overdue ? 'overdue' : (r.status === 'done' ? 'ok' : '');
    return `<span class="deadline ${cls}">⏰ ${tl.text}</span>`;
}

function reportCard(r) {
    const worker = r.assignedTo ? `<span class="worker-chip"><span class="avatar">${workerName(r.assignedTo).charAt(0)}</span>${workerName(r.assignedTo)}</span>` : '';
    const typeLabel = r.type === 'sewer' ? '🚽 Sewer' : '🚰 Water';
    return `
        <div class="card report-card">
            <div class="report-head">
                <span class="report-id">${escapeHtml(r.id)}</span>
                <div class="report-meta">
                    <span class="badge st-assigned">${typeLabel}</span>
                    ${statusBadge(r.status)}
                </div>
            </div>
            <div class="report-body">
                <div>
                    <div class="report-desc">
                        <span class="muted">📍</span> ${escapeHtml(r.address || 'No address provided')}
                        <div class="muted" style="margin-top:6px">🕒 Reported ${fmtDate(r.timestamp)}</div>
                    </div>
                    ${r.description ? `<div class="report-desc" style="margin-top:10px">${escapeHtml(r.description)}</div>` : ''}
                    <div style="margin-top:12px">${severityBadge(r.severity)}</div>
                </div>
                ${reportPhoto(r)}
            </div>
            <div class="report-foot">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                    ${worker}
                    ${rankBar(r.rank)}
                </div>
                ${deadlineBlock(r)}
            </div>
        </div>`;
}

/* ═══ Citizen view ═══ */
function renderCitizen() {
    const app = $('#app');
    const list = state.reports.length
        ? state.reports.map(reportCard).join('')
        : `<div class="empty"><div class="e-icon">💧</div><b>No reports yet</b><p>Report a leak below — it will be ranked and assigned automatically.</p></div>`;

    app.innerHTML = `
        <div class="card form-card">
            <div class="section-title">Report a leak</div>
            <div class="form-group">
                <label>Type of leak</label>
                <select class="input" id="fType">
                    <option value="water">Water leak 🚰</option>
                    <option value="sewer">Sewer / waste 💩</option>
                </select>
            </div>
            <div class="form-group">
                <label>Location — tap the map to pin it</label>
                <div class="map-box" id="citizenMap"></div>
                <div class="map-note" id="locNote">📍 ${state.lastLoc.label} · ${state.lastLoc.lat.toFixed(3)}, ${state.lastLoc.lng.toFixed(3)}</div>
            </div>
            <div class="form-group">
                <label>Address / area</label>
                <div class="loc-row">
                    <input class="input" id="fAddr" placeholder="Street / area, e.g. Area 3, Lilongwe">
                    <button class="btn ghost small" id="locBtn" type="button">📍 Locate</button>
                </div>
            </div>
            <div class="form-group">
                <label>Photo (optional)</label>
                <div class="photo-upload" id="photoZone">📷 Tap to attach a photo</div>
                <input type="file" id="fPhoto" accept="image/*" style="display:none">
            </div>
            <div class="form-group">
                <label>Description</label>
                <textarea class="input" id="fDesc" placeholder="Describe the leak, e.g. burst pipe gushing water onto the road…"></textarea>
            </div>
            <button class="btn primary" id="fSubmit" style="width:100%">Submit report</button>
        </div>

        <div class="section-title">My reports <span class="count">${state.reports.length}</span></div>
        ${list}`;

    // Map
    const map = initMap('citizenMap', { lat: state.lastLoc.lat, lng: state.lastLoc.lng, zoom: 14 });
    if (map) {
        const locIcon = L.divIcon({ className: 'loc-pin', html: '📍', iconSize: [26, 26], iconAnchor: [13, 26] });
        const locMarker = L.marker([state.lastLoc.lat, state.lastLoc.lng], { icon: locIcon, draggable: true }).addTo(map);
        map.citizenMarker = locMarker;
        locMarker.on('dragend', (e) => {
            const p = e.target.getLatLng();
            state.lastLoc = { lat: p.lat, lng: p.lng, label: 'Map pin' };
            updateLocNote();
        });
        map.on('click', (e) => {
            state.lastLoc = { lat: e.latlng.lat, lng: e.latlng.lng, label: 'Map pin' };
            locMarker.setLatLng([state.lastLoc.lat, state.lastLoc.lng]);
            updateLocNote();
        });
        plotReports(map, state.reports);
    } else {
        const box = $('#citizenMap');
        if (box) box.innerHTML = '<div class="empty" style="height:100%"><p>Map unavailable offline.</p></div>';
    }

    function updateLocNote() {
        const note = $('#locNote');
        if (note) note.textContent = `📍 ${state.lastLoc.label} · ${state.lastLoc.lat.toFixed(3)}, ${state.lastLoc.lng.toFixed(3)}`;
    }

    const zone = $('#photoZone');
    const fPhoto = $('#fPhoto');
    zone.addEventListener('click', () => fPhoto.click());
    fPhoto.addEventListener('change', () => {
        const file = fPhoto.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            fPhoto.value = '';
            toast('Please choose an image file');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            fPhoto.value = '';
            toast('Photo is too large — choose one under 5 MB');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            state.pendingPhoto = reader.result;
            zone.innerHTML = `<img src="${reader.result}" alt="preview">`;
        };
        reader.readAsDataURL(file);
    });
    $('#locBtn').addEventListener('click', getLocation);
    $('#fSubmit').addEventListener('click', submitReport);
}

function getLocation() {
    if (!navigator.geolocation) {
        toast('Geolocation not available — using default location');
        return;
    }
    toast('Locating…');
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            state.lastLoc = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                label: 'GPS location',
            };
            const note = $('#locNote');
            if (note) note.textContent = `📍 ${state.lastLoc.label} · ${state.lastLoc.lat.toFixed(3)}, ${state.lastLoc.lng.toFixed(3)}`;
            // move map marker if it exists
            if (leafMaps['citizenMap']) {
                leafMaps['citizenMap'].setView([state.lastLoc.lat, state.lastLoc.lng], 14);
                if (leafMaps['citizenMap'].citizenMarker) {
                    leafMaps['citizenMap'].citizenMarker.setLatLng([state.lastLoc.lat, state.lastLoc.lng]);
                }
            }
            toast('✅ Location captured');
        },
        () => toast('Could not get GPS — using default location'),
        { timeout: 6000 }
    );
}

function submitReport() {
    const type = $('#fType').value;
    const address = $('#fAddr').value.trim();
    const description = $('#fDesc').value.trim();
    if (!address && !description) {
        $('#fAddr').focus();
        toast('Please add an address or description');
        return;
    }
    const report = createReport({
        type,
        address: address || state.lastLoc.label,
        description,
        lat: state.lastLoc.lat,
        lng: state.lastLoc.lng,
        photo: state.pendingPhoto || null,
    });
    state.pendingPhoto = null;
    toast('✅ ' + report.id + ' submitted — assigned to ' + workerName(report.assignedTo));
}

/* ═══ Worker view ═══ */
function renderWorker() {
    const app = $('#app');
    const wid = state.user.workerId;
    const me = state.workers.find((w) => w.id === wid);
    const jobs = state.reports.filter((r) => r.assignedTo === wid && r.status !== 'done');

    const list = jobs.length
        ? jobs.map(workerJobCard).join('')
        : `<div class="empty"><div class="e-icon">🧰</div><b>No active jobs</b><p>You have no assigned jobs right now.</p></div>`;

    app.innerHTML = `
        <div class="card form-card" style="padding:18px 20px">
            <div class="section-title" style="margin:0 0 12px">My work area</div>
            <div class="map-box tall" id="workerMap"></div>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <span class="worker-chip"><span class="avatar">${me.name.charAt(0)}</span>${me.name}</span>
                <span class="badge ${me.available ? 'st-pending' : 'st-assigned'}">
                    <span class="dot"></span>${me.available ? 'Available' : 'On a job'}
                </span>
            </div>
        </div>
        <div class="section-title">Assigned jobs <span class="count">${jobs.length}</span></div>
        ${list}`;

    const map = initMap('workerMap', { lat: me.lat, lng: me.lng, zoom: 13 });
    if (map) {
        const meIcon = L.divIcon({ className: 'loc-pin', html: '🧑‍🔧', iconSize: [26, 26], iconAnchor: [13, 26] });
        L.marker([me.lat, me.lng], { icon: meIcon }).addTo(map).bindPopup(`<b>${me.name}</b><br>${me.role}`);
        plotReports(map, jobs);
    } else {
        const box = $('#workerMap');
        if (box) box.innerHTML = '<div class="empty" style="height:100%"><p>Map unavailable offline.</p></div>';
    }
}

function workerJobCard(r) {
    const tl = timeLeft(r.deadline);
    const canStart = r.status === 'assigned';
    const canComplete = r.status === 'assigned' || r.status === 'in_progress';
    return `
        <div class="card report-card">
            <div class="report-head">
                <span class="report-id">${escapeHtml(r.id)}</span>
                ${statusBadge(r.status)}
            </div>
            <div class="report-body">
                <div>
                    <div class="report-desc"><span class="muted">📍</span> ${escapeHtml(r.address)}</div>
                    <div class="report-desc" style="margin-top:8px">${escapeHtml(r.description || 'No description')}</div>
                    <div style="margin-top:12px">${severityBadge(r.severity)}</div>
                </div>
                ${reportPhoto(r)}
            </div>
            <div class="report-foot">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                    <span class="deadline ${tl.overdue ? 'overdue' : ''}">⏰ ${tl.text}</span>
                    ${rankBar(r.rank)}
                </div>
                <div class="action-row">
                    ${canStart ? `<button class="btn ghost small" data-action="start" data-id="${r.id}">▶ Start</button>` : ''}
                    ${canComplete ? `<button class="btn primary small" data-action="complete" data-id="${r.id}">✓ Complete</button>` : ''}
                </div>
            </div>
        </div>`;
}

/* ═══ Manager view ═══ */
function renderManager() {
    const app = $('#app');
    const all = state.reports;
    const escalated = all.filter((r) => r.status === 'escalated');
    const open = all.filter((r) => r.status !== 'done');
    const done = all.filter((r) => r.status === 'done');

    const alertBlock = escalated.length
        ? `<div class="alert"><span class="a-icon">🚨</span><div><b>${escalated.length} overdue job(s) escalated</b><p>These require your immediate attention.</p></div></div>`
        : '';

    const list = all.length
        ? all.map(reportCard).join('')
        : `<div class="empty"><div class="e-icon">📋</div><b>No reports</b><p>Load demo data to see the manager dashboard.</p></div>`;

    const workersHtml = state.workers
        .map((w) => `
            <div class="worker-item">
                <span class="avatar">${w.name.charAt(0)}</span>
                <div class="info">
                    <div class="name">${w.name}</div>
                    <div class="detail">${w.completed} completed</div>
                </div>
                <span class="role-chip">${w.role}</span>
                <span class="avail ${w.available ? 'yes' : 'no'}">${w.available ? 'Available' : 'Busy'}</span>
            </div>`)
        .join('');

    app.innerHTML = `
        <div class="stat-grid">
            <div class="stat total"><div class="stat-icon">📥</div><div class="num">${all.length}</div><div class="label">Total reports</div></div>
            <div class="stat high"><div class="stat-icon">🚨</div><div class="num">${escalated.length}</div><div class="label">Escalated</div></div>
            <div class="stat medium"><div class="stat-icon">🔧</div><div class="num">${open.length}</div><div class="label">Open jobs</div></div>
            <div class="stat done"><div class="stat-icon">✅</div><div class="num">${done.length}</div><div class="label">Completed</div></div>
        </div>

        ${alertBlock}

        <div class="card form-card" style="padding:18px 20px">
            <div class="section-title" style="margin:0 0 12px">Live map — all reports</div>
            <div class="map-box tall" id="managerMap"></div>
            <div class="map-note" style="margin:8px 0 0">Pins are colored by severity: <span style="color:#dc2626">●</span> critical · <span style="color:#ea580c">●</span> high · <span style="color:#d97706">●</span> elevated · <span style="color:#2563eb">●</span> moderate · <span style="color:#16a34a">●</span> minor</div>
        </div>

        <div class="section-title">Workforce <span class="count">${state.workers.length}</span></div>
        <div class="worker-list">${workersHtml}</div>

        <div class="section-title">All reports <span class="count">${all.length}</span></div>
        ${list}`;

    const map = initMap('managerMap', { lat: -15.3875, lng: 35.3190, zoom: 13 });
    if (map) {
        plotReports(map, all);
    } else {
        const box = $('#managerMap');
        if (box) box.innerHTML = '<div class="empty" style="height:100%"><p>Map unavailable offline.</p></div>';
    }
}

/* ═══ Delegated actions ═══ */
function delegateActions() {
    $('#app').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        const r = state.reports.find((x) => x.id === id);
        if (!r) return;

        if (action === 'start') {
            r.status = 'in_progress';
            toast('▶ ' + r.id + ' started');
        } else if (action === 'complete') {
            r.status = 'done';
            const w = state.workers.find((x) => x.id === r.assignedTo);
            if (w) { w.completed++; w.available = true; }
            toast('✅ ' + r.id + ' completed');
        }
        render();
    });
}

/* ═══ Demo controls ═══ */
function seedData() {
    const mk = (o) => {
        const r = createReport({
            type: o.type,
            address: o.address,
            description: o.description,
            lat: o.lat,
            lng: o.lng,
            photo: null,
        });
        if (o.status) r.status = o.status;
        if (o.overdue) r.deadline = state.now - 5 * 60000;
        return r;
    };

    mk({ type: 'sewer', address: 'Area 3, Lilongwe', description: 'Raw sewage overflowing from a manhole, strong smell.', lat: -15.3900, lng: 35.3220, overdue: true });
    mk({ type: 'water', address: 'Chilinde, Lilongwe', description: 'Burst pipe gushing water onto the road.', lat: -15.3750, lng: 35.3150 });
    mk({ type: 'water', address: 'Kawale, Lilongwe', description: 'Small leak near a school gate.', lat: -15.3650, lng: 35.3280 });
    mk({ type: 'sewer', address: 'Area 9, Lilongwe', description: 'Blocked drain causing flooding.', lat: -15.4050, lng: 35.3120 });
    toast('🌱 Demo data loaded — 4 reports seeded');
    render();
}

function advanceTime() {
    state.now += 30 * 60000;
    runEscalation();
    render();
    toast('⏩ Time advanced +30 min');
}

function resetAll() {
    state.reports = [];
    state.now = Date.now();
    state.workers.forEach((w) => {
        w.available = w.id !== 'w4';
        w.completed = 0;
    });
    state.pendingPhoto = null;
    toast('↺ Reset complete');
    render();
}

/* ═══ Init ═══ */
function init() {
    delegateActions();
    $('#btnSeed').addEventListener('click', seedData);
    $('#btnTick').addEventListener('click', advanceTime);
    $('#btnReset').addEventListener('click', resetAll);
    $('#btnLogoutTop').addEventListener('click', logout);
    render();
    setInterval(updateClock, 1000);
    setInterval(runEscalation, 5000);
}

document.addEventListener('DOMContentLoaded', init);
