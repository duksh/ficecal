import { useId } from 'react';
import type { EvidenceLevel } from '@ficecal/engine';
import { EvidenceChip } from './EvidenceChip';

interface Props {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  hint?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  evidence?: EvidenceLevel;
  /** Show and edit a 0..1 fraction as a percentage. */
  percent?: boolean;
}

export function NumberField({ label, value, onChange, unit, hint, min, max, step = 'any', evidence, percent }: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  const shown = percent ? Math.round(value * 1000) / 10 : value;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {evidence && <EvidenceChip level={evidence} />}
      </label>
      <div className="field-input">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={Number.isFinite(shown) ? shown : ''}
          min={min}
          max={max}
          step={step}
          aria-describedby={hint ? hintId : undefined}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            onChange(Number.isNaN(n) ? NaN : percent ? n / 100 : n);
          }}
        />
        {(unit || percent) && <span className="unit">{percent ? '%' : unit}</span>}
      </div>
      {hint && (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  );
}
