import {
  Box,
  Check,
  CircleHelp,
  CloudOff,
  Download,
  Ellipsis,
  Grid3x3,
  Keyboard,
  LayoutGrid,
  Loader2,
  Monitor,
  Moon,
  PanelLeft,
  Redo2,
  Ruler,
  Sparkles,
  Sun,
  TriangleAlert,
  Undo2,
  Upload,
} from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/Field';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/Menu';
import { Tooltip } from '@/components/ui/Tooltip';
import { MOD_LABEL } from '@/lib/utils/platform';
import { MEASUREMENT_MODE_OPTIONS } from '@/features/layout-panel/options';
import { LayoutSwitcher } from '@/features/layouts/LayoutSwitcher';
import { resetApplicationData } from '@/state/app';
import { redo, undo } from '@/state/commands';
import { selectCanRedo, selectCanUndo, useLayoutStore } from '@/state/layoutStore';
import { useSaveStatus } from '@/state/persistence';
import { type ThemePreference, usePrefsStore } from '@/state/prefsStore';
import { confirmAction, useUiStore } from '@/state/uiStore';

function WorkspaceSwitch({ compact }: { compact: boolean }) {
  const workspace = usePrefsStore((s) => s.workspace);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  return (
    <SegmentedControl
      label="Workspace"
      value={workspace}
      size="xs"
      onChange={(v) => setPrefs({ workspace: v })}
      options={[
        {
          value: 'layout',
          label: compact ? <LayoutGrid size={14} aria-hidden="true" /> : 'Layout',
          ariaLabel: 'Drawer layout',
          title: 'Plan drawer layouts',
        },
        {
          value: 'designer',
          label: compact ? <Box size={14} aria-hidden="true" /> : 'Bin designer',
          ariaLabel: 'Bin designer',
          title: 'Design bins and download print files',
        },
      ]}
    />
  );
}

function SaveIndicator() {
  const { status, error } = useSaveStatus();
  if (status === 'error') {
    return (
      <Tooltip content={error ?? 'Changes could not be saved'}>
        <span
          className="flex items-center gap-1 rounded-[4px] bg-danger-soft px-1.5 py-0.5 text-[11.5px] font-medium text-danger"
          role="status"
        >
          <CloudOff size={13} aria-hidden="true" /> Not saved
        </span>
      </Tooltip>
    );
  }
  return (
    <Tooltip content="Changes are saved automatically in this browser">
      <span
        className="flex items-center gap-1 text-[11.5px] text-fg-3"
        role="status"
        aria-live="polite"
      >
        {status === 'saving' ? (
          <>
            <Loader2 size={12} className="animate-spin" aria-hidden="true" /> Saving…
          </>
        ) : (
          <>
            <Check size={12} aria-hidden="true" /> Saved
          </>
        )}
      </span>
    </Tooltip>
  );
}

const THEME_ICON: Record<ThemePreference, React.ReactNode> = {
  system: <Monitor size={15} />,
  light: <Sun size={15} />,
  dark: <Moon size={15} />,
};

function ThemeItems() {
  const theme = usePrefsStore((s) => s.theme);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  return (
    <>
      <MenuLabel>Theme</MenuLabel>
      {(['system', 'light', 'dark'] as const).map((t) => (
        <MenuItem key={t} checked={theme === t} onSelect={() => setPrefs({ theme: t })}>
          {t === 'system' ? 'Match system' : t === 'light' ? 'Light' : 'Dark'}
        </MenuItem>
      ))}
    </>
  );
}

function confirmReset() {
  confirmAction({
    title: 'Reset application data?',
    description:
      'This permanently deletes every layout and preference stored in this browser. Export your layouts first if you want to keep them. This cannot be undone.',
    confirmLabel: 'Delete everything',
    tone: 'danger',
    onConfirm: () => void resetApplicationData(),
  });
}

function HelpItems() {
  const openDialog = useUiStore((s) => s.openDialog);
  return (
    <>
      <MenuItem icon={<Keyboard />} shortcut="?" onSelect={() => openDialog('shortcuts')}>
        Keyboard shortcuts
      </MenuItem>
      <MenuItem icon={<Ruler />} onSelect={() => openDialog('about')}>
        How measurements work
      </MenuItem>
      <MenuItem icon={<Sparkles />} onSelect={() => openDialog('onboarding')}>
        Show welcome guide
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<TriangleAlert />} danger onSelect={confirmReset}>
        Reset application data…
      </MenuItem>
    </>
  );
}

export function TopBar({
  variant,
  onToggleLibrary,
}: {
  variant: 'desktop' | 'tablet' | 'mobile';
  onToggleLibrary?: () => void;
}) {
  const canUndo = useLayoutStore(selectCanUndo);
  const canRedo = useLayoutStore(selectCanRedo);
  const openDialog = useUiStore((s) => s.openDialog);
  const theme = usePrefsStore((s) => s.theme);
  const mode = usePrefsStore((s) => s.measurementMode);
  const setPrefs = usePrefsStore((s) => s.setPrefs);
  const designer = usePrefsStore((s) => s.workspace === 'designer');
  const mobile = variant === 'mobile';

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-surface px-2 sm:px-3">
      {onToggleLibrary && (
        <IconButton
          label="Show library and layout settings"
          icon={<PanelLeft size={16} />}
          onClick={onToggleLibrary}
        />
      )}
      <div className="mr-1 flex items-center gap-2">
        <span
          className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-accent text-on-accent"
          aria-hidden="true"
        >
          <Grid3x3 size={16} strokeWidth={2.25} />
        </span>
        {variant === 'desktop' && (
          <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap text-fg">
            Gridfinity Organizer
          </span>
        )}
      </div>
      <WorkspaceSwitch compact={variant !== 'desktop'} />
      <div className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
      {!designer && <LayoutSwitcher className="min-w-0 flex-shrink" />}
      {!mobile && !designer && <SaveIndicator />}

      <div className="ml-auto flex items-center gap-0.5">
        {!designer && (
          <>
            <IconButton
              label="Undo"
              shortcut={`${MOD_LABEL} Z`}
              icon={<Undo2 size={16} />}
              disabled={!canUndo}
              onClick={undo}
            />
            <IconButton
              label="Redo"
              shortcut={`${MOD_LABEL} ⇧ Z`}
              icon={<Redo2 size={16} />}
              disabled={!canRedo}
              onClick={redo}
            />
          </>
        )}
        {!mobile && (
          <>
            {!designer && <div className="mx-1.5 h-5 w-px bg-line" aria-hidden="true" />}
            {variant === 'desktop' && !designer && (
              <SegmentedControl
                label="Measurement display"
                value={mode}
                options={MEASUREMENT_MODE_OPTIONS}
                onChange={(v) => setPrefs({ measurementMode: v })}
                size="xs"
                className="mr-1.5"
              />
            )}
            {!designer && (
              <IconButton
                label="3D preview"
                icon={<Box size={16} />}
                onClick={() => openDialog('preview3d')}
              />
            )}
            <IconButton
              label="Import layouts"
              shortcut={`${MOD_LABEL} O`}
              icon={<Upload size={16} />}
              onClick={() => openDialog('import')}
            />
            <IconButton
              label="Export layouts"
              shortcut={`${MOD_LABEL} E`}
              icon={<Download size={16} />}
              onClick={() => openDialog('export')}
            />
            <Menu
              label="Theme"
              align="end"
              trigger={(props) => <IconButton {...props} label="Theme" icon={THEME_ICON[theme]} />}
            >
              <ThemeItems />
            </Menu>
            <Menu
              label="Help"
              align="end"
              minWidth={240}
              trigger={(props) => (
                <IconButton {...props} label="Help and settings" icon={<CircleHelp size={16} />} />
              )}
            >
              <HelpItems />
            </Menu>
          </>
        )}
        {mobile && (
          <Menu
            label="More"
            align="end"
            minWidth={240}
            trigger={(props) => (
              <IconButton {...props} label="More actions" icon={<Ellipsis size={16} />} />
            )}
          >
            {!designer && (
              <MenuItem icon={<Box />} onSelect={() => openDialog('preview3d')}>
                3D preview
              </MenuItem>
            )}
            <MenuItem icon={<Upload />} onSelect={() => openDialog('import')}>
              Import layouts…
            </MenuItem>
            <MenuItem icon={<Download />} onSelect={() => openDialog('export')}>
              Export layouts…
            </MenuItem>
            <MenuSeparator />
            <ThemeItems />
            <MenuSeparator />
            <HelpItems />
          </Menu>
        )}
      </div>
    </header>
  );
}
