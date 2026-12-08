# WaSeW-system — project notes

## Stack
- Plain static web app: `index.html` + `styles.css` + `app.js`. No framework, no build step.
- Open `index.html` directly in a browser (or serve statically). The old `index__system.html` is a leftover placeholder and is not used.

## Layout / architecture (v2)
- **Login-first**: no nav tabs. `state.user` is null until sign-in; `render()` shows a login screen (`renderLogin`) with role selection (Citizen/Worker/Manager).
  - Citizen: just a name.
  - Worker: pick a worker + that worker's own password (`john123`, `maria123`, `chiko123`, `peter123`).
  - Manager: username `admin` / password `admin123`.
- Logout via `logout()` (sidebar user card button or top-right icon). `updateUserCard()` fills the sidebar card.
- App shell: sidebar (brand, user card, demo panel) + sticky top bar (title, live chip, clock, logout) + main `#app`.

## Map (Leaflet + OpenStreetMap)
- Leaflet loaded from CDN in `index.html` (CSS in head, JS before `app.js`). Requires network for tiles.
- `initMap(id, opts)` creates a map; `destroyMaps()` is called at the top of every `render()` (maps are rebuilt each render).
- `plotReports(map, list)` adds severity-colored pins with popups.
- Citizen view: `#citizenMap` is clickable/draggable to set `state.lastLoc`. Worker: `#workerMap` shows the worker + jobs. Manager: `#managerMap` shows all reports.
- If `window.L` is missing (offline), each map container shows a "Map unavailable offline" fallback — no crash.

## How the demo works
- Simulated clock: `state.now`. Use **⏩ Advance +30 min** to make deadlines pass.
- **🌱 Load demo data** seeds 4 reports, one already escalated to show the manager view.
- Severity → rank (1–5) → nearest available worker (sewer→constructor, water→plumber) → deadline (shorter for higher severity) → escalation to manager if overdue.

## Pitfalls
- Photo upload keeps a separate hidden `<input id="fPhoto">`; the preview div (`#photoZone`) must not swallow it.
- All job actions (start/complete) are handled by one delegated listener on `#app` reading `data-action`/`data-id`.
- Keep class names in `app.js` markup identical to `styles.css` (a mismatch fails silently).
- Maps are rebuilt every render — never cache a map reference across renders; use `leafMaps[id]` only within one render pass.
