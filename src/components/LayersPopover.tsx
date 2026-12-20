'use client';

import { CloudRain, Layers } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MapStyle } from '@/types/maps';

interface LayersPopoverProps {
  mapStyle: MapStyle;
  onMapStyleChange: (style: MapStyle) => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  showRadar: boolean;
  onToggleRadar: () => void;
  radarTimeLabel?: string | null;
}

export function LayersPopover({
  mapStyle,
  onMapStyleChange,
  showLabels,
  onToggleLabels,
  showRadar,
  onToggleRadar,
  radarTimeLabel,
}: LayersPopoverProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`map-surface relative flex h-10 w-10 items-center justify-center rounded-xl shadow-floating transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-route active:scale-95 ${
          open || showRadar ? 'border-route/60 text-route' : 'text-ink-muted hover:text-ink'
        }`}
        aria-label="Map layers"
        aria-expanded={open}
        title="Map layers"
      >
        <Layers className="h-[18px] w-[18px]" />
        {showRadar && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-route ring-2 ring-[#10141c]" />
        )}
      </button>

      {open && (
        <div
          className="map-surface absolute bottom-0 right-12 z-[1100] w-56 rounded-2xl p-3.5 shadow-popover"
          role="dialog"
          aria-label="Map layers"
        >
          <p className="mb-2 text-xs font-medium text-ink-muted">Map type</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
            {(['satellite', 'dark', 'light'] as MapStyle[]).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => onMapStyleChange(style)}
                className={`rounded-lg py-1.5 text-xs font-medium capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-route ${
                  mapStyle === style
                    ? 'bg-surface-raised text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {style}
              </button>
            ))}
          </div>

          <div className="mt-3 space-y-2 border-t border-line pt-3">
            {mapStyle === 'satellite' && (
              <label className="flex cursor-pointer items-center justify-between text-xs text-ink">
                <span>Place labels</span>
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={onToggleLabels}
                  className="h-4 w-4 accent-[#4da6ff]"
                />
              </label>
            )}

            <label className="flex cursor-pointer items-center justify-between text-xs text-ink">
              <span className="inline-flex items-center gap-1.5">
                <CloudRain className="h-3.5 w-3.5 text-route" />
                Rain radar
              </span>
              <input
                type="checkbox"
                checked={showRadar}
                onChange={onToggleRadar}
                className="h-4 w-4 accent-[#4da6ff]"
              />
            </label>
            {showRadar && radarTimeLabel && (
              <p className="text-[11px] text-ink-subtle">Radar frame · {radarTimeLabel}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
