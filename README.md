
# VolleyBoard Live+ (Fixed) — Setup & Deployment Guide

This repository is a Progressive Web App (PWA) volleyball scoreboard with offline support and optional Firebase-based **Live Spectator Mode**.  This fixed version restores full match logic (indoor/beach modes, sets, breaks, timeouts restrictions), adds Firestore live sync, and includes a detailed setup guide for GitHub Pages.

## What I added/fixed
- Full **Match Management**: indoor & beach modes, best-of logic, final set to 15, automatic set handling with 2-point rule.
- **Between-sets 2-minute break** (fullscreen countdown).
- **Timeout rules**: 2 per team per set, automatically disabled in last 5 minutes of timed matches.
- **Automatic end-of-match summary** with per-set scores.
- **Reset** button for restarting match.
- **Live Spectator Mode** using Firebase Firestore (v8 SDK). Host can create a room and viewers join via `?match=ROOMCODE`. Viewer UI is read-only.
- Repaired and cleaned `app.js` — original corrupted file backed up as `app.js.bak`.

## Quick local test (no Firebase)
1. Open `index.html` in a modern browser (Chrome/Edge/Firefox). For full PWA behavior, host via HTTP (see GitHub Pages below).
2. Edit Team names, choose Mode (Indoor or Beach), choose Timed or Untimed, set match duration if Timed.
3. Click **Start Match**. Tap the left/right halves to award points to Team A/B.
4. Use the Timeout buttons to trigger fullscreen timeouts (30s). Timeouts will be disabled automatically in the last 5 minutes of a timed match.
5. When a set finishes, a 2-minute break countdown shows. After breaks, next set starts automatically. Match ends when a team reaches the majority of sets (best-of logic). A match summary modal appears with per-set scores.

## Enable Live Spectator Mode (Firestore) — Recommended for GitHub Pages
1. Create a Firebase project at https://console.firebase.google.com/ and **enable Firestore (in test mode for quick setup)**.
2. In your project settings, copy the Firebase config object and paste it into `firebase-config.js` as shown:
```js
window.FB_CFG = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "...",
  measurementId: "..." // optional
};
```
3. Deploy to GitHub Pages (see below). Open your site and click **Go Live** — the app will create a room code and display a shareable URL like `https://your-username.github.io/your-repo/?match=XXXXXX`.
4. Any viewer opening that URL will join automatically in **viewer-only** mode (controls hidden) and receive live updates via Firestore.

## GitHub Pages deployment
1. Create a new GitHub repo (or use your existing one) and push the project files to the `main` branch.
2. In the repository Settings → Pages, choose the `main` branch and `/ (root)` as the folder, then Save. GitHub will serve `index.html` at `https://<username>.github.io/<repo>/` within a minute or two.
3. Make sure `firebase-config.js` contains your Firebase config (if you want Live mode). For local testing without Firebase, the app will still work without errors.
4. PWA: The manifest and `service-worker.js` are included; GitHub Pages will serve them correctly and allow installation on supported devices.

## Security & production notes
- For production use, secure your Firestore rules to prevent abuse. The quick setup uses public writes for convenience — switch to authenticated or rule-gated access when ready.
- Test on desktop and mobile; some features (file upload previews) require a secure context for full capabilities when hosted over HTTPS (GitHub Pages is HTTPS by default).

## Troubleshooting
- If Live mode reports "Firestore not configured", ensure `firebase-config.js` is present and contains `window.FB_CFG` and that Firebase SDK scripts are available in `index.html` (this repo injects v8 SDK).
- Console errors: open DevTools → Console to see any runtime errors. Report them and I will debug further.

---
This fixed package was prepared automatically. If you want, I can:
- Harden Firestore rules and implement authentication (optional).
- Add richer animations between sets and a nicer match summary screen.
- Export match history to CSV/JSON and implement bracket saving/exporting.



### 👀 Viewer Mode

To share the scoreboard live with spectators:

1. On the operator device, click **Go Live**.  
2. The app generates a room code and a link like:  

   ```
   https://<your-username>.github.io/<repo>/?room=ABC123
   ```

3. Share this link with spectators.  
4. When opened, the site loads in **Viewer Mode**:
   - ❌ No controls or setup options are shown.  
   - ✅ Only the live scoreboard is visible (team names, colors, scores, sets, timers).  
   - ✅ Updates in realtime via Firestore.  

Spectators cannot change scores or settings — they only see the clean scoreboard synced live.


### 🎉 Confetti for Viewers
When a team wins, spectators in Viewer Mode see the same confetti celebration as the Operator screen — synced live from Firestore.


### 📺 Basic Viewer Mode
Spectators join with a match code and see a **fullscreen scoreboard**:
- Team names & scores only  
- Clean split screen, centered vertically & horizontally  
- Live updates from Firestore (operator is the single source of truth)  
