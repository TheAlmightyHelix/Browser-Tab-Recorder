import { MonitorUp, Pause, Play, Square, Video, VideoOff } from "lucide-react";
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
  const [recorderState, setRecorderState] = useState<RecorderState>("idle");
  const [includeMic, setIncludeMic] = useState(true);
  const [includeWebcam, setIncludeWebcam] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    []
  );

  const beginCapture = async () => {
    setError(null);
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: true
      });
      const tracks = [...displayStream.getTracks()];

      if (includeMic) {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        tracks.push(...micStream.getAudioTracks());
      }

      if (includeWebcam) {
        const webcamStream = await navigator.mediaDevices.getUserMedia({ video: true });
        tracks.push(...webcamStream.getVideoTracks());
      }

      streamRef.current = new MediaStream(tracks);
      setRecorderState("countdown");
      setCountdown(3);
    } catch (captureError) {
      setError(captureError instanceof Error ? captureError.message : "Unable to start capture.");
      setRecorderState("idle");
    }
  };

  useEffect(() => {
    if (recorderState !== "countdown") return undefined;
    if (countdown === 0) {
      const stream = streamRef.current;
      if (!stream) return undefined;
      const chunks: Blob[] = [];
      const mimeType = pickRecorderMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      startedAtRef.current = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
          if (blob.size === 0) throw new Error("The browser did not produce recording data.");
          const duration = Math.max(0.1, (performance.now() - startedAtRef.current) / 1000);
          await setRecording(blob, {
            duration,
            fileName: `${createId("recording")}.webm`,
            mimeType: blob.type,
            hasAudio: stream.getAudioTracks().length > 0
          });
        } catch (stopError) {
          setError(stopError instanceof Error ? stopError.message : "Unable to finalize recording.");
        } finally {
          stream.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          recorderRef.current = null;
          setRecorderState("idle");
        }
      };
      recorder.onerror = (event) => {
        setError(event.error?.message ?? "Recording failed.");
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecorderState("idle");
      };
      recorder.start(500);
      setRecorderState("recording");
      return undefined;
    }

    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 850);
    return () => window.clearTimeout(timer);
  }, [countdown, recorderState, setRecording]);

  const pause = () => {
    recorderRef.current?.pause();
    setRecorderState("paused");
  };

  const resume = () => {
    recorderRef.current?.resume();
    setRecorderState("recording");
  };

  const stop = () => {
    if (recorderRef.current?.state === "recording" || recorderRef.current?.state === "paused") {
      if (recorderRef.current.state === "recording") recorderRef.current.requestData();
      recorderRef.current.stop();
    }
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
          <span className="text-mist/80">Webcam track</span>
          <input
            type="checkbox"
            checked={includeWebcam}
            onChange={(event) => setIncludeWebcam(event.target.checked)}
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        {recorderState === "idle" && (
          <button
            className="flex h-10 flex-1 items-center justify-center gap-2 rounded-md bg-accent px-3 text-sm font-semibold text-white transition hover:bg-blue-500"
            onClick={beginCapture}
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
        <IconButton label={includeWebcam ? "Webcam enabled" : "Webcam disabled"} active={includeWebcam}>
          {includeWebcam ? <Video size={16} /> : <VideoOff size={16} />}
        </IconButton>
      </div>

      {error && <p className="mt-3 rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-200">{error}</p>}
    </section>
  );
};
