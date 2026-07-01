# Product Recording App

A Screen Studio-inspired web MVP for recording product videos, polishing them with a compact editor, and exporting through a local FFmpeg render server.

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

FFmpeg must be available on your `PATH` for MP4 rendering.

## What v1 Includes

- Screen, microphone, and optional webcam capture with countdown and pause/resume.
- Editor shell with preview, timeline segments, trims, speed controls, zoom keyframes, styling controls, cursor sizing, webcam placement, and manual captions.
- IndexedDB project persistence for metadata and recording blobs.
- Local Express render API:
  - `POST /api/render`
  - `GET /api/render/:jobId`
  - `GET /api/render/:jobId/download`
