import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { LIMITS } from '@/config/gridfinity';
import { FieldLabel } from '@/components/ui/Field';

/** Chip-style tag editor. Enter or comma adds a tag; Backspace on empty removes the last. */
export function TagInput({
  label,
  tags,
  onChange,
  suggestions = [],
}: {
  label: string;
  tags: readonly string[];
  onChange: (tags: string[]) => void;
  suggestions?: readonly string[];
}) {
  const [draft, setDraft] = useState('');
  const id = useId();
  const listId = `${id}-suggestions`;

  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const existing = new Set(tags.map((t) => t.toLowerCase()));
    const next = [...tags];
    for (const p of parts) {
      if (!existing.has(p.toLowerCase()) && next.length < LIMITS.maxTags) {
        next.push(p.slice(0, LIMITS.maxTagLength));
        existing.add(p.toLowerCase());
      }
    }
    onChange(next);
    setDraft('');
  };

  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex min-h-7 flex-wrap items-center gap-1 rounded-[5px] border border-line bg-surface-2 px-1 py-[3px] transition-colors focus-within:border-accent focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent-soft hover:border-line-strong">
        {tags.map((t) => (
          <span
            key={t}
            className="inline-flex h-5 items-center gap-0.5 rounded-[3px] bg-surface-3 pr-0.5 pl-1.5 text-[11.5px] font-medium text-fg-2"
          >
            {t}
            <button
              type="button"
              aria-label={`Remove tag ${t}`}
              onClick={() => onChange(tags.filter((x) => x !== t))}
              className="rounded-[2px] p-px text-fg-3 hover:bg-line-strong hover:text-fg"
            >
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          id={id}
          list={suggestions.length ? listId : undefined}
          value={draft}
          placeholder={tags.length === 0 ? 'Add tags…' : ''}
          onChange={(e) => {
            const v = e.target.value;
            if (v.endsWith(',')) add(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
              onChange(tags.slice(0, -1));
            }
          }}
          onBlur={() => draft && add(draft)}
          className="h-5 min-w-[60px] flex-1 bg-transparent px-1 text-[12.5px] text-fg placeholder:text-fg-3 focus:outline-none"
        />
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions
              .filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()))
              .map((s) => (
                <option key={s} value={s} />
              ))}
          </datalist>
        )}
      </div>
    </div>
  );
}
