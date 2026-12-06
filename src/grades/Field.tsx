import { useState, type InputHTMLAttributes } from 'react';

/** An input that saves on every keystroke but shows exactly what is typed while it has focus; once
 * it loses focus it shows the saved value (which may be shown converted, e.g. as a % of weight). */
export const Field = ({ value, onValue, onFocus, onBlur, ...rest }:
  Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: unknown; onValue: (v: string) => void }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === null || value === undefined ? '' : String(value);
  return (
    <input {...rest} value={draft ?? shown}
      onFocus={(e) => { setDraft(shown); onFocus?.(e); }}
      onChange={(e) => { setDraft(e.target.value); onValue(e.target.value); }}
      onBlur={(e) => { setDraft(null); onBlur?.(e); }} />
  );
};
