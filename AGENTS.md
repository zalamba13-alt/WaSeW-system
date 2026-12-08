# WaSeW-system — project notes

## Stack
- Plain static web app: `index.html` + `styles.css` + `app.js`. No framework, no build step.
- Open `index.html` directly in a browser (or serve statically). The old `index__system.html` is a leftover placeholder and is not used.

## How the demo works
- Simulated clock: `state.now` in `app.js`. Use **⏩ Advance time +30min** to make deadlines pass.
- **🌱 Load demo data** seeds 4 reports, one already escalated to show the manager view.
- Severity → rank (1–5) → nearest available worker (sewer→constructor, water→plumber) → deadline (shorter for higher severity) → escalation to manager if overdue.

## Pitfalls
- Photo upload keeps a separate hidden `<input id="fPhoto">`; the preview div must not swallow it.
- All job actions (start/complete) are handled by one delegated listener on `#app` reading `data-action`/`data-id`.
