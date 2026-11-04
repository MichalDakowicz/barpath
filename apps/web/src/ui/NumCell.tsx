import { useState } from "react";
import { kg } from "@barpath/core";

interface NumCellProps {
  label: string;
  value: number | undefined;
  /** Blank allowed: clearing the field gives undefined. */
  optional?: boolean;
  integer?: boolean;
  min?: number;
  max: number;
  placeholder?: string;
  onChange: (v: number | undefined) => void;
}

/** Compact number input for the plan builder tables. */
export function NumCell({ label, value, optional, integer, min = 0, max, placeholder = "–", onChange }: NumCellProps) {
  const [text, setText] = useState<string | null>(null);

  function type(t: string) {
    setText(t);
    if (t.trim() === "") return optional && onChange(undefined);
    const v = Number(t.replace(",", "."));
    if (Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v))) onChange(v);
  }

  return (
    <input
      className="num-cell"
      aria-label={label}
      inputMode={integer ? "numeric" : "decimal"}
      value={text ?? (value === undefined ? "" : kg(value))}
      placeholder={placeholder}
      onChange={(e) => type(e.target.value)}
      onBlur={() => setText(null)}
      onFocus={(e) => e.target.select()}
    />
  );
}
