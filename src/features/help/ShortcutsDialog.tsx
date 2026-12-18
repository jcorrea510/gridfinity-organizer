import { Dialog } from '@/components/ui/Dialog';
import { Kbd } from '@/components/ui/Kbd';
import { MOD_LABEL } from '@/lib/utils/platform';
import { useUiStore } from '@/state/uiStore';

const GROUPS: { title: string; items: [keys: string[], action: string][] }[] = [
  {
    title: 'Selection',
    items: [
      [['Click'], 'Select a bin'],
      [['Shift', 'Click'], 'Add or remove from selection'],
      [['Drag'], 'Select bins inside a box (on empty space)'],
      [[MOD_LABEL, 'A'], 'Select all'],
      [['Tab'], 'Select next bin (canvas focused)'],
      [['Esc'], 'Cancel drag / clear selection'],
    ],
  },
  {
    title: 'Editing',
    items: [
      [['Drag'], 'Move selected bins'],
      [['←', '↑', '→', '↓'], 'Move by one cell'],
      [['Shift', '←'], 'Move by five cells'],
      [['R'], 'Rotate 90°'],
      [['[', ']'], 'Lower / raise height by 1U'],
      [['N'], 'Add a bin (last used size)'],
      [['Del'], 'Delete selection'],
      [[MOD_LABEL, 'D'], 'Duplicate'],
      [[MOD_LABEL, 'C'], 'Copy'],
      [[MOD_LABEL, 'X'], 'Cut'],
      [[MOD_LABEL, 'V'], 'Paste'],
      [[MOD_LABEL, 'Z'], 'Undo'],
      [[MOD_LABEL, 'Shift', 'Z'], 'Redo'],
      [['Double-click'], 'Rename bin'],
    ],
  },
  {
    title: 'View',
    items: [
      [['Scroll'], 'Pan'],
      [['Space', 'Drag'], 'Pan'],
      [[MOD_LABEL, 'Scroll'], 'Zoom at pointer (or pinch)'],
      [['+', '−'], 'Zoom in / out'],
      [[MOD_LABEL, '0'], 'Zoom to 100%'],
      [['Shift', '1'], 'Fit layout'],
      [['Shift', '2'], 'Zoom to selection'],
      [['G'], 'Toggle grid sockets'],
    ],
  },
  {
    title: 'Bin designer',
    items: [
      [[MOD_LABEL, 'S'], 'Save bin'],
      [[MOD_LABEL, 'Shift', 'S'], 'Save as a new bin'],
    ],
  },
  {
    title: 'Files',
    items: [
      [[MOD_LABEL, 'E'], 'Export'],
      [[MOD_LABEL, 'O'], 'Import'],
      [['?'], 'This help'],
    ],
  },
];

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.dialog === 'shortcuts');
  const close = useUiStore((s) => s.closeDialog);
  return (
    <Dialog open={open} onClose={close} title="Keyboard shortcuts" width={640}>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-1.5 text-[11px] font-semibold tracking-[0.04em] text-fg-3 uppercase">
              {g.title}
            </h3>
            <dl className="space-y-1">
              {g.items.map(([keys, action]) => (
                <div key={action + keys.join()} className="flex items-center justify-between gap-3">
                  <dt className="text-[12.5px] text-fg-2">{action}</dt>
                  <dd className="flex shrink-0 items-center gap-0.5">
                    {keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
