import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Grid3x3,
  LayoutGrid,
  MousePointer2,
  PencilLine,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { cn } from '@/lib/utils/cn';
import { useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';

const STEPS = [
  {
    icon: <LayoutGrid size={20} />,
    title: 'Create a layout',
    body: 'A layout is one organizer — a drawer, a toolbox, a shelf. Set its size in grid units (42 mm each) in the Layout tab, or match it to your drawer. Switch between layouts from the menu at the top.',
  },
  {
    icon: <Plus size={20} />,
    title: 'Add Gridfinity bins',
    body: 'Pick a common size like 1×1 or 2×3 from the library, or enter a custom one. Every size shows its exact physical dimensions.',
  },
  {
    icon: <MousePointer2 size={20} />,
    title: 'Drag them onto the grid',
    body: 'Drag sizes from the library straight onto the grid, then drag bins to rearrange. They snap to cells and never overlap unless you allow it. Shift-click or drag a box to select several.',
  },
  {
    icon: <PencilLine size={20} />,
    title: 'Enter what each bin holds',
    body: 'Select a bin to name it, list its contents, add tags and a colour. Search finds bins by any of these — try “M3”.',
  },
  {
    icon: <Download size={20} />,
    title: 'Saved automatically — export any time',
    body: 'Everything is saved in this browser as you work. Export to JSON for backups or to move layouts to another device, and import them back.',
  },
];

/**
 * Lightweight first-run guide. Shown once; closing it in any way dismisses it
 * permanently. It can be reopened from the Help menu.
 */
export function Onboarding() {
  const dismissed = usePrefsStore((s) => s.onboardingDismissed);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const reopened = useUiStore((s) => s.dialog === 'onboarding');
  const closeDialog = useUiStore((s) => s.closeDialog);
  const hydrated = useLayoutStore((s) => s.hydrated);
  const [step, setStep] = useState(0);
  const open = hydrated && (reopened || !dismissed);

  const finish = () => {
    setPrefs({ onboardingDismissed: true });
    setStep(0);
    if (reopened) closeDialog();
  };

  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <Dialog
      open={open}
      onClose={finish}
      title="Welcome to Gridfinity Organizer"
      hideHeader
      width={440}
    >
      <div className="pt-1">
        <div className="-mx-4 -mt-1 mb-4 flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-accent text-on-accent">
            <Grid3x3 size={18} />
          </span>
          <div>
            <p className="text-[14px] font-semibold text-fg">Welcome to Gridfinity Organizer</p>
            <p className="text-[12px] text-fg-3">Plan your storage in five quick steps.</p>
          </div>
        </div>

        <div className="flex gap-3" aria-live="polite">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
            {current.icon}
          </span>
          <div className="min-h-[108px]">
            <p className="text-[11px] font-semibold tracking-wide text-fg-3 uppercase">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="mt-0.5 text-[14px] font-semibold text-fg">{current.title}</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-fg-2">{current.body}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-center gap-1.5" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={cn(
                'h-1.5 rounded-full transition-all duration-200',
                i === step ? 'w-5 bg-accent' : 'w-1.5 bg-line-strong',
              )}
            />
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <Button variant="ghost" onClick={finish}>
            Skip
          </Button>
          <div className="flex gap-1.5">
            {step > 0 && (
              <Button icon={<ArrowLeft size={14} />} onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            <Button
              variant="primary"
              iconRight={last ? undefined : <ArrowRight size={14} />}
              onClick={() => (last ? finish() : setStep(step + 1))}
              autoFocus
            >
              {last ? 'Start designing' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
