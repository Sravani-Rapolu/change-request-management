"use client";

import React from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

interface DateInputProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  min?: string; // YYYY-MM-DD — navigation disabled before this date
  max?: string; // YYYY-MM-DD — navigation disabled after this date
  className?: string;
}

function parseYMD(dateStr: string): Date | null {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? null : dt;
}

function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const CustomInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ value, onClick, className }, ref) => (
  <input
    ref={ref}
    value={value as string}
    onClick={onClick}
    readOnly
    className={className}
  />
));
CustomInput.displayName = "CustomInput";

export default function DateInput({
  value,
  onChange,
  min,
  max,
  className,
}: DateInputProps) {
  const selected = parseYMD(value);
  const minDate = min ? parseYMD(min) ?? undefined : undefined;
  const maxDate = max ? parseYMD(max) ?? undefined : undefined;

  return (
    <DatePicker
      selected={selected}
      onChange={(date: Date | null) => {
        if (date) onChange(formatYMD(date));
      }}
      minDate={minDate}
      maxDate={maxDate}
      dateFormat="MM/dd/yyyy"
      customInput={<CustomInput className={className} />}
    />
  );
}
