"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Maximize2, Minus, Plus, RotateCw, X } from "lucide-react";

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

const clampScale = (value: number) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));

/**
 * Zoom / rotate / pan image viewer ported from the Angular preview-modal:
 * double-click zooms in, right-click zooms out, drag pans once zoomed past 1x.
 */
export default function ZoomableImage({
  src,
  alt,
  onDownload,
  onExpand,
  className,
}: {
  src: string;
  alt: string;
  onDownload?: () => void;
  onExpand?: () => void;
  className?: string;
}) {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // A new image starts from a clean transform.
  useEffect(() => {
    setScale(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }, [src]);

  const zoom = useCallback((factor: number) => {
    setScale((prev) => {
      const next = clampScale(prev * factor);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setScale(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (event: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      setPan({ x: drag.baseX + (event.clientX - drag.startX), y: drag.baseY + (event.clientY - drag.startY) });
    };
    const onUp = () => {
      dragRef.current = null;
      setIsDragging(false);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDragging]);

  const startDrag = (event: React.MouseEvent) => {
    if (scale <= 1) return;
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startY: event.clientY, baseX: pan.x, baseY: pan.y };
    setIsDragging(true);
  };

  const buttonClass = "rounded bg-black/60 p-1.5 text-white transition-colors hover:bg-black/80";

  return (
    <div className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-900 ${className ?? ""}`}>
      <div className="absolute left-3 top-3 z-10 flex items-center gap-1.5">
        <button type="button" title="Zoom out" onClick={() => zoom(1 / 1.2)} className={buttonClass}>
          <Minus className="h-4 w-4" />
        </button>
        <span className="rounded bg-black/60 px-2 py-1 text-xs font-semibold text-white">{Math.round(scale * 100)}%</span>
        <button type="button" title="Zoom in" onClick={() => zoom(1.2)} className={buttonClass}>
          <Plus className="h-4 w-4" />
        </button>
        <button type="button" title="Rotate" onClick={() => setRotation((prev) => (prev + 90) % 360)} className={buttonClass}>
          <RotateCw className="h-4 w-4" />
        </button>
        <button type="button" title="Reset view" onClick={reset} className={buttonClass}>
          <X className="h-4 w-4" />
        </button>
        {onExpand && (
          <button type="button" title="Open full screen" onClick={onExpand} className={buttonClass}>
            <Maximize2 className="h-4 w-4" />
          </button>
        )}
        {onDownload && (
          <button type="button" title="Download" onClick={onDownload} className={buttonClass}>
            <Download className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        onDoubleClick={() => zoom(1.2)}
        onContextMenu={(event) => {
          event.preventDefault();
          zoom(1 / 1.2);
        }}
        onMouseDown={startDrag}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${scale})`,
          cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in",
          transition: isDragging ? "none" : "transform 0.12s ease-out",
        }}
        className="max-h-full max-w-full select-none object-contain"
      />

      <p className="absolute bottom-2 right-3 text-[11px] text-white/60">
        Double-click to zoom in · right-click to zoom out · drag to pan
      </p>
    </div>
  );
}
