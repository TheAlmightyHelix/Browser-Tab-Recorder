import { MonitorUp, Pause, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createId } from "../lib/defaultProject";
import { useEditorStore } from "../store/editorStore";
import { IconButton } from "./IconButton";

type RecorderState = "idle" | "countdown" | "recording" | "paused";

const pickRecorderMimeType = () => {
  const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
};

export const RecorderPanel = () => {
  const setRecording = useEditorStore((state) => state.setRecording);
  const hasRecording = useEditorStore((state) =>
    Boolean(state.mediaBlob || state.project.media.blobId || state.project.assets.screenVideo?.blobId)
  );
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [includeMic, setIncludeMic] = useState(true);
  const [includeCamera, setIncludeCamera] = useState(false);
  const [showReplaceConfirm, setShowReplaceConfirm] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const cameraRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenTrackSettingsRef = useRef<MediaTrackSettings | null>(null);
  const cameraTrackSettingsRef = useRef<MediaTrackSettings | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    },
    []
  );

  const beginCapture = async () => {
    setShowReplaceConfirm(false);
    setError(null);
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true
      });
      const tracks = [...displayStream.getTracks()];
      const screenVideoTrack = displayStream.getVideoTracks()[0];
      screenTrackSettingsRef.current = screenVideoTrack?.getSettings() ?? null;

      if (includeMic) {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        tracks.push(...micStream.getAudioTracks());
      }

      if (includeCamera) {
        const cameraStream = await navigator.mediaDevices.getUserMedia({ video: true });
        cameraStreamRef.current = cameraStream;
        cameraTrackSettingsRef.current = cameraStream.getVideoTracks()[0]?.getSettings() ?? null;
      }

      streamRef.current = new MediaStream(tracks);
      setRecorderState("countdown");
      setCountdown(3);
    } catch (captureError) {
      setError(captureError instanceof Error ? captureError.message : "Unable to start capture.");
      setRecorderState("idle");
    }
  };

  const requestCapture = () => {
    if (hasRecording) {
      setError(null);
      setShowReplaceConfirm(true);
      return;
    }
    void beginCapture();
  };

  const startBlobRecorder = (stream: MediaStream) => {
    const chunks: Blob[] = [];
    const mimeType = pickRecorderMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const done = new Promise<Blob>((resolve, reject) => {
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = (event) => reject(new Error(event.error?.message ?? "Recording failed."));
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
        if (blob.size === 0) reject(new Error("The browser did not produce recording data."));
        else resolve(blob);
      };
    });
    recorder.start(500);
    return { recorder, done };
  };

  useEffect(() => {
    if (recorderState !== "countdown") return undefined;
    if (countdown === 0) {
      const stream = streamRef.current;
      if (!stream) return undefined;
      const screenRecording = startBlobRecorder(stream);
      const cameraRecording = cameraStreamRef.current ? startBlobRecorder(cameraStreamRef.current) : null;
      recorderRef.current = screenRecording.recorder;
      cameraRecorderRef.current = cameraRecording?.recorder ?? null;
      startedAtRef.current = performance.now();

      screenRecording.done
        .then(async (blob) => {
          const cameraBlob = cameraRecording ? await cameraRecording.done : null;
          const duration = Math.max(0.1, (performance.now() - startedAtRef.current) / 1000);
          const screenSettings = screenTrackSettingsRef.current;
          const cameraSettings = cameraTrackSettingsRef.current;
          await setRecording(
            blob,
            {
              duration,
              fileName: `${createId("recording")}.webm`,
              mimeType: blob.type,
              width: screenSettings?.width,
              height: screenSettings?.height,
              hasAudio: stream.getAudioTracks().length > 0
            },
            cameraBlob
              ? {
                  blob: cameraBlob,
                  metadata: {
                    duration,
                    fileName: `${createId("camera")}.webm`,
                    mimeType: cameraBlob.type,
                    width: cameraSettings?.width,
                    height: cameraSettings?.height
                  }
                }
              : undefined
          );
        })
        .catch((stopError) => {
          setError(stopError instanceof Error ? stopError.message : "Unable to finalize recording.");
        })
        .finally(() => {
          stream.getTracks().forEach((track) => track.stop());
          cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          cameraStreamRef.current = null;
          recorderRef.current = null;
          cameraRecorderRef.current = null;
          setRecorderState("idle");
        });

      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (recorderRef.current?.state === "recording" || recorderRef.current?.state === "paused") stop();
      });

      setRecorderState("recording");
      return undefined;
    }

    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 850);
    return () => window.clearTimeout(timer);
  }, [countdown, recorderState, setRecording]);

  const stopActiveRecorder = (recorder: MediaRecorder | null) => {
    if (recorder?.state === "recording" || recorder?.state === "paused") {
      if (recorder.state === "recording") recorder.requestData();
      recorder.stop();
    }
  };

  const pause = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.pause();
    if (cameraRecorderRef.current?.state === "recording") cameraRecorderRef.current.pause();
    setRecorderState("paused");
  };

  const resume = () => {
    if (recorderRef.current?.state === "paused") recorderRef.current.resume();
    if (cameraRecorderRef.current?.state === "paused") cameraRecorderRef.current.resume();
    setRecorderState("recording");
  };

  const stop = () => {
    stopActiveRecorder(cameraRecorderRef.current);
    stopActiveRecorder(recorderRef.current);
  };

  return (
    <section className="border-b border-line p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-mist">Recorder</h2>
          <p className="text-xs text-mist/45">Screen, mic, and camera capture</p>
        </div>
        <span className="rounded bg-rail px-2 py-1 text-[11px] text-mist/60">{recorderState}</span>
      </div>

      <div className="mb-4 grid gap-2 text-sm">
        <label className="flex items-center justify-between gap-3 rounded-md border border-line bg-rail px-3 py-2">
          <span className="text-mist/80">Microphone</span>
          <input type="checkbox" checked={includeMic} onChange={(event) => setIncludeMic(event.target.checked)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-md border border-line bg-rail px-3 py-2">
          <span className="text-mist/80">Camera overlay</span>
          <input
            type="checkbox"
            checked={includeCamera}
            onChange={(event) => setIncludeCamera(event.target.checked)}
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        {recorderState === "idle" && (
          <button
            id="recorder-record-button"
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-accent px-3 text-sm font-semibold text-white transition hover:bg-blue-500"
            onClick={requestCapture}
          >
            <MonitorUp size={16} />
            Record
          </button>
        )}
        {recorderState === "countdown" && (
          <div className="grid h-10 flex-1 place-items-center rounded-md bg-rail text-lg font-semibold text-mist">
            {countdown}
          </div>
        )}
        {recorderState === "recording" && (
          <>
            <IconButton label="Pause recording" onClick={pause}>
              <Pause size={16} />
            </IconButton>
            <button
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-red-500 px-3 text-sm font-semibold text-white"
              onClick={stop}
            >
              <Square size={16} />
              Stop
            </button>
          </>
        )}
        {recorderState === "paused" && (
          <>
            <IconButton label="Resume recording" onClick={resume}>
              <Play size={16} />
            </IconButton>
            <button
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-red-500 px-3 text-sm font-semibold text-white"
              onClick={stop}
            >
              <Square size={16} />
              Stop
            </button>
          </>
        )}
      </div>

      {showReplaceConfirm && recorderState === "idle" && (
        <div className="mt-3 rounded-md border border-yellow-300/30 bg-yellow-300/10 p-3 text-xs text-mist/75">
          <p className="font-semibold text-yellow-100">Replace current recording?</p>
          <p className="mt-1 text-mist/60">The new recording will clear existing clips, zooms, and captions.</p>
          <div className="mt-3 flex gap-2">
            <button
              className="h-8 flex-1 rounded-md bg-accent px-3 font-semibold text-white transition hover:bg-blue-500"
              type="button"
              onClick={() => void beginCapture()}
            >
              Replace
            </button>
            <button
              className="h-8 flex-1 rounded-md border border-line bg-rail px-3 font-semibold text-mist transition hover:border-mist/35"
              type="button"
              onClick={() => setShowReplaceConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">{error}</p>}
    </section>
  );
};
