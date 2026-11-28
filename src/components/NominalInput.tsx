import { useLayoutEffect, useRef } from 'react';
import { formatNominalInput, parseNominalDigits } from '../lib/formatters';

interface NominalInputProps {
  value: number;
  onChange: (nextValue: number) => void;
  placeholder?: string;
  prefix?: string;
  ariaLabel?: string;
  className?: string;
}

export function NominalInput({
  value,
  onChange,
  placeholder = '2.200.000.000',
  prefix = 'Rp',
  ariaLabel,
  className = '',
}: NominalInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingDigitsBeforeCaretRef = useRef<number | null>(null);

  const formattedValue = formatNominalInput(value);

  useLayoutEffect(() => {
    const targetDigits = pendingDigitsBeforeCaretRef.current;
    const input = inputRef.current;
    if (targetDigits === null || !input) return;

    pendingDigitsBeforeCaretRef.current = null;
    if (document.activeElement !== input) return;

    let seenDigits = 0;
    let nextCaretPos = formattedValue.length;
    for (let i = 0; i < formattedValue.length; i++) {
      if (/[0-9]/.test(formattedValue[i])) {
        seenDigits++;
      }
      if (seenDigits >= targetDigits) {
        nextCaretPos = targetDigits === 0 ? 0 : i + 1;
        break;
      }
    }
    if (targetDigits === 0) {
      nextCaretPos = 0;
    }
    input.setSelectionRange(nextCaretPos, nextCaretPos);
  }, [formattedValue]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/[^0-9]/g, '').length;
    pendingDigitsBeforeCaretRef.current = digitsBeforeCaret;
    onChange(parseNominalDigits(raw));
  };

  return (
    <div className={`relative flex items-center ${className}`}>
      {prefix && (
        <span className="pointer-events-none absolute left-3 text-xs font-mono font-medium text-[#666159]">
          {prefix}
        </span>
      )}
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={formattedValue}
        onChange={handleChange}
        placeholder={placeholder}
        className={`w-full py-2 pr-3 text-sm font-mono tabular-nums border border-[#E3DDD3] rounded-lg focus:outline-none focus:border-[#9A6B3F] ${
          prefix ? 'pl-9' : 'pl-3'
        }`}
      />
    </div>
  );
}
