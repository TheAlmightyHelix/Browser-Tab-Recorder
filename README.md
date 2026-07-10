# Browser Tab Recorder

A local web app for recording browser tabs or screens, editing product-demo clips, and exporting polished MP4/WebM videos through a local FFmpeg render server.

The app is inspired by the core Screen Studio workflow, but it is a browser-based implementation. It records with browser capture APIs, stores projects locally in IndexedDB, and renders exports on the local Node server.

## Features

- Screen/window/tab capture with countdown, pause, resume, and stop.
- Optional microphone capture when the browser exposes an audio track.
- Optional camera capture as a separate real video asset with preview and export overlay.
- Timeline editing for video clips, zoom ranges, captions, split/delete, speed changes, and drag-to-move/resize interactions.
- Dense editor layout with preview, inspector, persistent render status, autosave, undo, and redo.
- Manual captions burned into Render V2 exports.
- Style controls for aspect ratio, background, padding, radius, shadow, and camera overlay.
- Server-side deterministic Render V2 compositor:
  - FFmpeg probes/normalizes source video and encodes final output.
  - Sharp composites exact output frames for screen layer, zooms, frame styling, captions, and camera overlay.
  - Legacy FFmpeg filtergraph renderer remains available with `RENDER_VERSION=v1-ffmpeg`.

## Requirements

- Node.js 20 or newer.
- npm.
- FFmpeg and ffprobe available on `PATH`.

On macOS with Homebrew:

```bash
brew install ffmpeg
```

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

The dev command starts:

- Vite client on port `5173`.
- Express render server on port `8787`.

## Validate

```bash
npm run typecheck
npm test
npm run build
```

The render integration tests start a local HTTP server and require FFmpeg. In restricted sandboxes, those tests may need permission to bind a loopback port.

## Render API

- `POST /api/render`
  - multipart fields:
    - `media`: screen recording file
    - `cameraVideo`: optional camera recording file
    - `project`: serialized project JSON
- `GET /api/render/:jobId`
- `POST /api/render/:jobId/cancel`
- `GET /api/render/:jobId/download`

## Project Storage

Projects and blobs are stored in browser IndexedDB. There is no cloud persistence or account system.

## Current Limitations

- System audio availability depends on the browser and capture source.
- Microphone/system audio are still muxed through browser capture rather than exported as fully separate audio assets.
- Camera export works when a real camera asset was recorded; no placeholder webcam overlay is rendered.
- Cursor rendering is not implemented, so cursor styling controls are intentionally hidden.
- This is a local app, not a hosted collaboration or sharing product.
