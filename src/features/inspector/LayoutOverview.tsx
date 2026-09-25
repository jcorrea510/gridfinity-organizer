import { useId, useState } from 'react';
import { MousePointerClick } from 'lucide-react';
import { FieldLabel, Input, TextArea } from '@/components/ui/Field';
import { Section } from '@/components/ui/Section';
import { LIMITS } from '@/config/gridfinity';
import { setDescription } from '@/lib/layout/operations';
import { useLayoutStore } from '@/state/layoutStore';
import type { Layout } from '@/types/layout';

/** Inspector content when nothing is selected: layout name and notes. */
export function LayoutOverview({ layout }: { layout: Layout }) {
  const rename = useLayoutStore((s) => s.renameLayout);
  const apply = useLayoutStore((s) => s.apply);
  const seal = useLayoutStore((s) => s.sealHistory);
  const [name, setName] = useState(layout.name);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const descId = useId();

  const commitName = () => {
    if (name === layout.name) return setError(null);
    const result = rename(layout.id, name);
    if (!result.ok) setError(result.error);
    else setError(null);
  };

  return (
    <div>
      <Section title="Layout">
        <div className="space-y-2.5">
          <div>
            <FieldLabel htmlFor={nameId}>Name</FieldLabel>
            <Input
              id={nameId}
              value={name}
              maxLength={LIMITS.maxNameLength}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${nameId}-err` : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitName();
                if (e.key === 'Escape') {
                  setName(layout.name);
                  setError(null);
                }
              }}
            />
            {error && (
              <p id={`${nameId}-err`} className="mt-1 text-[11.5px] text-danger" role="alert">
                {error}
              </p>
            )}
          </div>
          <div>
            <FieldLabel htmlFor={descId}>Notes</FieldLabel>
            <TextArea
              id={descId}
              rows={3}
              value={layout.description}
              placeholder="Where does this organizer live? What's it for?"
              onChange={(e) =>
                apply((l) => setDescription(l, e.target.value), {
                  coalesceKey: `desc:${layout.id}`,
                })
              }
              onBlur={seal}
            />
          </div>
        </div>
      </Section>
      <div className="flex items-start gap-2.5 px-3 py-3 text-[12px] leading-relaxed text-fg-3">
        <MousePointerClick size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>
          Select a bin to edit its name, contents, size and position. Shift-click or drag a box on
          empty space to select several bins.
        </p>
      </div>
    </div>
  );
}
