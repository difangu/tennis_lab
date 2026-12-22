# StrokeLab (`tennis_lab`)

Professional tennis coaching and video biomechanics studio for frame-by-frame dot-and-line skeletal motion tracking, manual coaching markers, and quantitative 10-point stroke ratings.

## Features

- **Automatic 33-Point Dot & Line Pose Tracking**: Upload any `.mp4`, `.mov`, or `.webm` tennis clip to track anatomical joints, color-coded kinetic chains (dominant hitting arm, torso core, lower-body drive), velocity-mapped swing trails, extended racket vector, and live joint-angle protractors directly in the browser.
- **Manual Coach Markers & Frame Scrubber**: Step frame-by-frame (`-1f` / `+1f`), slow down to `0.15x`, jump straight to detected stroke phases (*Unit Turn / Load*, *Impact Zone*, *Follow-Through*), drop linked manual tracking dots (*Racket Tip*, *Ball Path*, *Foot Pivot*), draw reference alignment lines with tilt angles, and measure custom 3-point angles.
- **Rating Out of 10 & 6-Pillar Biomechanical Scorecard**: Evaluates **Forehand**, **Backhand**, **Serve**, and **Volley** clips (right- or left-handed) out of `10.0` across 6 stroke-specific kinematic pillars, surfacing mechanical strengths, priority corrections, and prescribed on-court drills.
- **Built-In Reference Clips**: Includes *ATP Modern Topspin Forehand*, *Club Forehand — Arm-Led Flaw*, and *First Serve — Trophy & Pronation* for immediate testing and comparison.
- **Saved Coaching Session Library**: Sign in with Google to save, filter, edit, and delete player coaching reports backed by Firestore with owner-only security rules (`firestore.rules`).

## Local Development

```bash
npm install
npm run build
npm start
```

The server listens on `http://localhost:8080` (or `PORT`). For live frontend hot reload during development, run `npm run dev` alongside `npm start`.

## Project Structure

- `src/engine/poseTracker.ts` — MediaPipe Pose Landmarker wrapper & full-clip frame scanner
- `src/engine/biomechanics.ts` — Joint angle math, stroke-phase detection, and 10-point biomechanical rating engine
- `src/engine/canvasRenderer.ts` — Synchronized dot-and-line skeleton, motion trail, and coach drawing renderer
- `src/engine/demoClips.ts` — Built-in reference tennis stroke trajectories and court visualizer
- `src/components/` — `VideoStage`, `RatingPanel`, and `ReportsDrawer` UI components
- `src/lib/firebase.ts` — Firebase Auth (Google Sign-In) & Firestore persistence layer
- `firestore.rules` & `firebase-blueprint.json` — Owner-scoped Firestore security rules and data schema
- `server.js` — Express server for the built SPA and same-origin MediaPipe WASM/model assets
