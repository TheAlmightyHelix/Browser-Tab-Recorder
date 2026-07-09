import cors from "cors";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { v4 as uuid } from "uuid";
import { RenderJob, startRender } from "./render";
import { Project } from "../src/types/project";

const root = process.cwd();
const uploadDir = path.join(root, "server", "uploads");
const renderRoot = path.join(root, "server", "renders");
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(renderRoot, { recursive: true });

const upload = multer({ dest: uploadDir });
export const jobs = new Map<string, RenderJob>();
export const app = express();

export const filenameForProject = (project: Project) => {
  const extension = project.exportSettings.format === "webm" ? "webm" : "mp4";
  const baseName = project.name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 120)
    .trim();

  return `${baseName || "Untitled recording"}.${extension}`;
};

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/render", upload.single("media"), (req, res) => {
  if (!req.file) {
    res.status(400).send("Missing media file.");
    return;
  }
  if (!req.body.project) {
    res.status(400).send("Missing project JSON.");
    return;
  }

  let project: Project;
  try {
    project = JSON.parse(req.body.project) as Project;
  } catch {
    res.status(400).send("Project JSON is invalid.");
    return;
  }

  const jobId = uuid();
  const extension = project.exportSettings.format === "webm" ? "webm" : "mp4";
  const renderDir = path.join(renderRoot, jobId);
  fs.mkdirSync(renderDir, { recursive: true });
  const outputPath = path.join(renderDir, `export.${extension}`);
  const downloadName = filenameForProject(project);
  const job: RenderJob = {
    jobId,
    status: "queued",
    progress: 0,
    inputPath: req.file.path,
    outputPath,
    downloadName
  };

  jobs.set(jobId, job);
  res.status(202).json({ jobId, status: job.status, progress: job.progress });
  queueMicrotask(() => startRender(job, project, renderDir));
});

app.get("/api/render/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).send("Render job not found.");
    return;
  }
  res.json({
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    error: job.error
  });
});

app.get("/api/render/:jobId/download", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) {
    res.status(404).send("Render job not found.");
    return;
  }
  if (job.status !== "complete") {
    res.status(409).send("Render is not complete.");
    return;
  }
  res.download(job.outputPath, job.downloadName);
});

if (process.env.NODE_ENV !== "test") {
  const port = Number(process.env.PORT ?? 8787);
  const server = app.listen(port, () => {
    console.log(`Render server listening on http://127.0.0.1:${port}`);
  });
  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Render server port ${port} is already in use. Stop the existing process or set PORT to another value.`);
      process.exit(1);
    }
    throw error;
  });
}
