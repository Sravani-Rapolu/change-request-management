"use client";

import React, { useState, useRef, useEffect } from "react";
import { CalendarDays, ChevronRight } from "lucide-react";
import DateInput from "@disconnect/components/DateInput";

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns today's date as YYYY-MM-DD (local timezone)
 */
export function todayStr(): string {
  return localDateStr(new Date());
}

/**
 * Returns the date 2 months ago as YYYY-MM-DD (local timezone)
 */
export function twoMonthsAgoStr(): string {
  const d = new Date();
  d.setMonth(d.getMonth() - 2);
  d.setDate(1);
  return localDateStr(d);
}

function addDays(dateStr: string, days: number): string {
  const [y, mo, day] = dateStr.split("-").map(Number);
  const d = new Date(y, mo - 1, day);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

/** Format YYYY-MM-DD as "Mon D", omitting year if same as reference year */
function formatShort(dateStr: string, refYear?: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const base = `${SHORT_MONTHS[m - 1]} ${d}`;
  return refYear !== undefined && y !== refYear ? `${base}, ${y}` : base;
}

/** Returns "May 5-11" or "Apr 12-May 11" style string */
function formatRange(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fy === ty && fm === tm) {
    // Same month: "May 5-11"
    return `${SHORT_MONTHS[fm - 1]} ${fd}-${td}`;
  }
  // Different months: "Apr 12-May 11"
  const fromPart = `${SHORT_MONTHS[fm - 1]} ${fd}`;
  const toPart = `${SHORT_MONTHS[tm - 1]} ${td}`;
  return `${fromPart}-${toPart}`;
}

interface RelativePreset {
  label: string;
  days: number;
}

const PRESETS: RelativePreset[] = [
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Last 60 days", days: 60 },
];

function getPresetDates(days: number): { from: string; to: string } {
  const today = todayStr();
  const from = addDays(today, -(days - 1));
  return { from, to: today };
}

interface DateRangePickerProps {
  fromDate: string;
  toDate: string;
  onFromChange: (date: string) => void;
  onToChange: (date: string) => void;
  noOfDays: number | null;
  onNoOfDaysChange: (days: number | null) => void;
  className?: string;
}

export default function DateRangePicker({
  fromDate,
  toDate,
  onFromChange,
  onToChange,
  noOfDays,
  onNoOfDaysChange,
  className = "",
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const today = todayStr();
  const minDate = twoMonthsAgoStr();

  // Detect which preset is currently active (if any)
  const activePreset = PRESETS.find(({ days }) => days === noOfDays);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setShowCustom(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handlePresetClick = (days: number) => {
    const { from, to } = getPresetDates(days);
    onFromChange(from);
    onToChange(to);
    onNoOfDaysChange(days);
    setOpen(false);
    setShowCustom(false);
  };

  const handleFromChange = (date: string) => {
    onFromChange(date);
    if (toDate < date) onToChange(date);
    onNoOfDaysChange(null);
  };

  // Button label
  const buttonLabel = activePreset
    ? activePreset.label
    : noOfDays === null
    ? `${formatShort(fromDate)} – ${formatShort(toDate)}`
    : `${formatShort(fromDate)} – ${formatShort(toDate)}`;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger button */}
      <button
        onClick={() => {
          setOpen((v) => !v);
          setShowCustom(false);
        }}
        className="flex items-center gap-2 text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
      >
        <CalendarDays className="w-4 h-4 text-slate-400 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-2">
          {/* Section header */}
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-4 pt-1 pb-2">
            Relative days
          </p>

          {/* Preset rows */}
          {PRESETS.map(({ label, days }) => {
            const { from, to } = getPresetDates(days);
            const isActive = fromDate === from && toDate === to;
            return (
              <button
                key={days}
                onClick={() => handlePresetClick(days)}
                className={`w-full flex items-center justify-between px-4 py-2 text-sm transition-colors ${
                  isActive
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className={isActive ? "font-medium" : ""}>{label}</span>
                <span className={`text-xs ${isActive ? "text-blue-500" : "text-slate-400"}`}>
                  {formatRange(from, to)}
                </span>
              </button>
            );
          })}

          {/* Divider */}
          <div className="border-t border-slate-100 my-1" />

          {/* Custom date range toggle */}
          <button
            onClick={() => setShowCustom((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <span>Custom date range</span>
            <ChevronRight
              className={`w-4 h-4 text-slate-400 transition-transform ${showCustom ? "rotate-90" : ""}`}
            />
          </button>

          {/* Inline custom pickers */}
          {showCustom && (
            <div className="px-4 pb-3 pt-1 space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500 w-8 shrink-0">From</label>
                <DateInput
                  value={fromDate}
                  min={minDate}
                  max={today}
                  onChange={handleFromChange}
                  className="flex-1 text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500 w-8 shrink-0">To</label>
                <DateInput
                  value={toDate}
                  min={fromDate}
                  max={today}
                  onChange={(val) => { onToChange(val); onNoOfDaysChange(null); }}
                  className="flex-1 text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                />
              </div>
              <button
                onClick={() => setOpen(false)}
                className="w-full mt-1 text-xs bg-blue-600 text-white rounded-lg py-1.5 hover:bg-blue-700 transition-colors"
              >
                Apply
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
