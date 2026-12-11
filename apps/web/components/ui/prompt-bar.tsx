"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowUp,
  ChevronDown,
  Code,
  File,
  Image as ImageIcon,
  LayoutGrid,
  LayoutTemplate,
  Lightbulb,
  List,
  Mic,
  Palette,
  Plus,
  Scale,
  Search,
  Slash,
  Square,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";

export type PromptMode = "Fast" | "Balanced" | "Thorough";
export type PromptLayout = "compact" | "wide";
type PanelId = "add" | "tools" | "layout" | "color" | "mode" | null;

export interface PromptBarMenuItem {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  onSelect: () => void;
}

export interface PromptBarProps {
  placeholder?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onStop?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  mode?: PromptMode;
  onModeChange?: (mode: PromptMode) => void;
  layout?: PromptLayout;
  onLayoutChange?: (layout: PromptLayout) => void;
  menuSide?: "top" | "bottom";
  addItems?: PromptBarMenuItem[];
  toolItems?: PromptBarMenuItem[];
  headerSlot?: ReactNode;
  onVoiceError?: (message: string) => void;
  className?: string;
}

const modeIcons: Record<PromptMode, LucideIcon> = {
  Fast: Zap,
  Balanced: Scale,
  Thorough: Lightbulb,
};

const accentColors = [
  { hex: "#0f766e", label: "Teal" },
  { hex: "#3b82f6", label: "Cobalt" },
  { hex: "#e11d48", label: "Crimson" },
  { hex: "#d97706", label: "Amber" },
  { hex: "#7c3aed", label: "Violet" },
];

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function PromptBar({
  placeholder = "Ask anything about your documents…",
  value: controlledValue,
  onValueChange,
  onSubmit,
  onStop,
  streaming = false,
  disabled = false,
  mode: controlledMode,
  onModeChange,
  layout: controlledLayout,
  onLayoutChange,
  menuSide = "top",
  addItems,
  toolItems,
  headerSlot,
  onVoiceError,
  className,
}: PromptBarProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState("");
  const [openPanel, setOpenPanel] = useState<PanelId>(null);
  const [uncontrolledMode, setUncontrolledMode] = useState<PromptMode>("Balanced");
  const [uncontrolledLayout, setUncontrolledLayout] = useState<PromptLayout>("compact");
  const [recording, setRecording] = useState(false);
  const [accent, setAccent] = useState(accentColors[0].hex);
  const [sending, setSending] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : uncontrolledValue;
  const mode = controlledMode ?? uncontrolledMode;
  const layout = controlledLayout ?? uncontrolledLayout;

  const setValue = (next: string) => {
    if (!isControlled) setUncontrolledValue(next);
    onValueChange?.(next);
  };

  const setMode = (next: PromptMode) => {
    if (controlledMode === undefined) setUncontrolledMode(next);
    onModeChange?.(next);
  };

  const setLayout = (next: PromptLayout) => {
    if (controlledLayout === undefined) setUncontrolledLayout(next);
    onLayoutChange?.(next);
  };

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenPanel(null);
      }
    };
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpenPanel(null);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const togglePanel = (id: PanelId) =>
    setOpenPanel((current) => (current === id ? null : id));

  const handleSubmit = () => {
    if (streaming) {
      onStop?.();
      return;
    }
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSubmit?.(trimmed);
    if (!isControlled) setUncontrolledValue("");
    setOpenPanel(null);
    setSending(true);
    setTimeout(() => setSending(false), 300);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleVoiceToggle = () => {
    if (recording) {
      recognitionRef.current?.stop();
      setRecording(false);
      return;
    }
    const SpeechRec =
      typeof window !== "undefined"
        ? ((window as unknown as Record<string, unknown>).SpeechRecognition ??
            (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
        : undefined;
    if (typeof SpeechRec !== "function") {
      onVoiceError?.("Voice dictation is not supported in this browser.");
      return;
    }
    try {
      const recognition = new (SpeechRec as new () => BrowserSpeechRecognition)();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((res) => res[0]?.transcript ?? "")
          .join(" ")
          .trim();
        if (transcript) {
          setValue(value ? `${value.trimEnd()} ${transcript}` : transcript);
        }
      };
      recognition.onerror = () => {
        setRecording(false);
        onVoiceError?.("Could not capture voice input.");
      };
      recognition.onend = () => {
        setRecording(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      setRecording(true);
      recognition.start();
    } catch {
      setRecording(false);
      onVoiceError?.("Could not start voice dictation.");
    }
  };

  const ModeIcon = modeIcons[mode];
  const panelVerticalClass = menuSide === "top" ? "bottom-11" : "top-11";

  const resolvedAddItems: PromptBarMenuItem[] = addItems ?? [
    { id: "file", label: "Upload file", icon: File, onSelect: () => {} },
    { id: "image", label: "Upload image", icon: ImageIcon, onSelect: () => {} },
  ];

  const resolvedToolItems: PromptBarMenuItem[] = toolItems ?? [
    { id: "search", label: "Search sources", icon: Search, onSelect: () => {} },
    { id: "summarize", label: "Summarize document", icon: File, onSelect: () => {} },
    { id: "analyze", label: "Analyze tables & data", icon: Code, onSelect: () => {} },
  ];

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <div
      ref={rootRef}
      style={{ "--pb-accent": accent } as CSSProperties}
      className={cn(
        "prompt-bar-glow relative w-full max-w-[680px] rounded-[24px] bg-border p-[1.5px] shadow-sm transition-shadow focus-within:shadow-md",
        className,
      )}
    >
      <div className="flex flex-col gap-2 rounded-[22.5px] bg-card px-4 pt-3 pb-3">
        {headerSlot ? <div className="flex flex-wrap items-center gap-2">{headerSlot}</div> : null}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          disabled={disabled}
          aria-label={placeholder}
          className="max-h-40 min-h-[28px] w-full resize-none bg-transparent py-1 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            <div className="relative">
              <button
                type="button"
                aria-label="Add files or scope"
                aria-expanded={openPanel === "add"}
                onClick={() => togglePanel("add")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus size={18} />
              </button>
              {openPanel === "add" && (
                <div
                  className={cn(
                    "absolute left-0 z-30 min-w-[200px] rounded-2xl bg-popover p-1.5 shadow-lg ring-1 ring-border",
                    panelVerticalClass,
                  )}
                >
                  {resolvedAddItems.map((item) => (
                    <MenuItem
                      key={item.id}
                      icon={item.icon}
                      label={item.label}
                      onClick={() => {
                        item.onSelect();
                        setOpenPanel(null);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Prompt tools"
                aria-expanded={openPanel === "tools"}
                onClick={() => togglePanel("tools")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Slash size={16} />
              </button>
              {openPanel === "tools" && (
                <div
                  className={cn(
                    "absolute left-0 z-30 min-w-[230px] rounded-2xl bg-popover p-1.5 shadow-lg ring-1 ring-border",
                    panelVerticalClass,
                  )}
                >
                  {resolvedToolItems.map((item) => (
                    <MenuItem
                      key={item.id}
                      icon={item.icon}
                      label={item.label}
                      onClick={() => {
                        item.onSelect();
                        setOpenPanel(null);
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <div className="relative">
              <button
                type="button"
                aria-label="Reading layout"
                aria-expanded={openPanel === "layout"}
                onClick={() => togglePanel("layout")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LayoutGrid size={16} />
              </button>
              {openPanel === "layout" && (
                <div
                  className={cn(
                    "absolute right-0 z-30 min-w-[175px] rounded-2xl bg-popover p-1.5 shadow-lg ring-1 ring-border",
                    panelVerticalClass,
                  )}
                >
                  <MenuItem
                    icon={List}
                    label="Compact view"
                    selected={layout === "compact"}
                    onClick={() => {
                      setLayout("compact");
                      setOpenPanel(null);
                    }}
                  />
                  <MenuItem
                    icon={LayoutTemplate}
                    label="Wide view"
                    selected={layout === "wide"}
                    onClick={() => {
                      setLayout("wide");
                      setOpenPanel(null);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Accent ring color"
                aria-expanded={openPanel === "color"}
                onClick={() => togglePanel("color")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Palette size={16} />
              </button>
              {openPanel === "color" && (
                <div
                  className={cn(
                    "absolute right-0 z-30 flex gap-2 rounded-2xl bg-popover p-2.5 shadow-lg ring-1 ring-border",
                    panelVerticalClass,
                  )}
                >
                  {accentColors.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      aria-label={`Choose ${c.label} accent`}
                      aria-pressed={accent === c.hex}
                      onClick={() => setAccent(c.hex)}
                      style={{ background: c.hex }}
                      className={cn(
                        "size-5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        accent === c.hex ? "ring-2 ring-foreground ring-offset-2 ring-offset-popover" : "",
                      )}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={openPanel === "mode"}
                onClick={() => togglePanel("mode")}
                className="mx-0.5 flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ModeIcon size={13} />
                {mode}
                <ChevronDown size={13} />
              </button>
              {openPanel === "mode" && (
                <div
                  role="listbox"
                  className={cn(
                    "absolute right-0 z-30 min-w-[160px] rounded-2xl bg-popover p-1.5 shadow-lg ring-1 ring-border",
                    panelVerticalClass,
                  )}
                >
                  {(Object.keys(modeIcons) as PromptMode[]).map((m) => {
                    const Icon = modeIcons[m];
                    return (
                      <MenuItem
                        key={m}
                        icon={Icon}
                        label={m}
                        selected={m === mode}
                        onClick={() => {
                          setMode(m);
                          setOpenPanel(null);
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label={recording ? "Stop dictation" : "Voice input"}
              aria-pressed={recording}
              onClick={handleVoiceToggle}
              className={cn(
                "flex size-8 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                recording
                  ? "bg-destructive/10 text-destructive [animation:pb-mic-pulse_1.2s_ease-out_infinite]"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Mic size={16} />
            </button>

            {streaming ? (
              <button
                type="button"
                aria-label="Stop generating"
                onClick={handleSubmit}
                className="flex size-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-transform hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Square size={12} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Send message"
                disabled={!canSend}
                onClick={handleSubmit}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  canSend
                    ? "bg-primary text-primary-foreground hover:opacity-90"
                    : "bg-muted text-muted-foreground opacity-60",
                  sending ? "scale-90" : "scale-100",
                )}
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  selected,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-popover-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-accent/70 font-medium text-accent-foreground" : "",
      )}
    >
      <Icon size={15} />
      <span className="truncate">{label}</span>
    </button>
  );
}
