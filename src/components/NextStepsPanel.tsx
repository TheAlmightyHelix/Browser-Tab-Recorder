import { Captions, Download, HelpCircle, MonitorUp, MousePointer2, Play, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useEditorStore } from "../store/editorStore";

interface GuideItem {
  id: string;
  title: string;
  detail: string;
  targetId: string;
  icon: typeof Play;
}

const guideTarget = (targetId: string) => {
  window.setTimeout(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    if (target instanceof HTMLElement) {
      const hadTabIndex = target.hasAttribute("tabindex");
      if (!hadTabIndex) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
      target.classList.add("guide-highlight");
      window.setTimeout(() => {
        target.classList.remove("guide-highlight");
        if (!hadTabIndex) target.removeAttribute("tabindex");
      }, 1600);
    }
  }, 80);
};

const GuideRow = ({ item, onGuide }: { item: GuideItem; onGuide: (targetId: string) => void }) => {
  const Icon = item.icon;
  return (
    <button
      className="flex items-start gap-3 rounded-md border border-line bg-rail p-3 text-left text-sm text-mist transition hover:border-mist/35 hover:bg-line"
      type="button"
      onClick={() => onGuide(item.targetId)}
    >
      <Icon size={16} className="mt-0.5 shrink-0 text-mint" />
      <span className="min-w-0">
        <span className="block font-medium">{item.title}</span>
        <span className="mt-1 block text-xs text-mist/50">{item.detail}</span>
      </span>
    </button>
  );
};

export const NextStepsPanel = () => {
  const { mediaUrl } = useEditorStore();
  const hasRecording = Boolean(mediaUrl);
  const [open, setOpen] = useState(false);
  const [dialogPosition, setDialogPosition] = useState({ left: 16, top: 16 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const guideItems: GuideItem[] = hasRecording
    ? [
        {
          id: "review",
          title: "Review playback",
          detail: "Highlights the play control in the timeline.",
          targetId: "timeline-play-toggle",
          icon: Play
        },
        {
          id: "zoom",
          title: "Add a zoom",
          detail: "Highlights the timeline zoom control. Use it at the current playhead.",
          targetId: "timeline-add-zoom",
          icon: MousePointer2
        },
        {
          id: "caption",
          title: "Add a caption",
          detail: "Highlights the timeline caption control. Captions start at the playhead.",
          targetId: "timeline-add-caption",
          icon: Captions
        },
        {
          id: "export",
          title: "Render export",
          detail: "Highlights the export settings area in the inspector.",
          targetId: "export-panel",
          icon: Download
        },
        {
          id: "replace",
          title: "Replace recording",
          detail: "Highlights Record. Starting a new capture will ask before replacing this one.",
          targetId: "recorder-record-button",
          icon: RefreshCw
        }
      ]
    : [
        {
          id: "record",
          title: "Start a recording",
          detail: "Highlights the Record button in the recorder panel.",
          targetId: "recorder-record-button",
          icon: MonitorUp
        }
      ];

  useEffect(() => {
    if (!open) return undefined;
    closeButtonRef.current?.focus();
    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setDialogPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 344)),
        top: Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 376))
      });
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (dialogRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  const guide = (targetId: string) => {
    setOpen(false);
    guideTarget(targetId);
  };

  return (
    <section className="border-t border-line p-3">
      <button
        ref={buttonRef}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-rail px-3 text-sm font-medium text-mist transition hover:border-mist/35 hover:bg-line"
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <HelpCircle size={16} className="shrink-0 text-accent" />
        Help
      </button>

      {open && (
        <div
          ref={dialogRef}
          className="fixed z-50 w-80 rounded-md border border-line bg-panel shadow-frame"
          style={{ left: `${dialogPosition.left}px`, top: `${dialogPosition.top}px` }}
          role="dialog"
          aria-labelledby="help-dialog-title"
        >
          <div className="flex items-center justify-between gap-4 border-b border-line px-3 py-2">
            <div>
              <h2 id="help-dialog-title" className="text-sm font-semibold text-mist">
                Help
              </h2>
            </div>
            <button
              ref={closeButtonRef}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line bg-rail text-mist transition hover:border-mist/35"
              type="button"
              aria-label="Close help"
              onClick={() => setOpen(false)}
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid gap-2 p-3">
            {guideItems.map((item) => (
              <GuideRow key={item.id} item={item} onGuide={guide} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
