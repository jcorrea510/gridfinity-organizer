import { Component, lazy, type ReactNode, Suspense } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { LiveRegion, Toaster } from '@/components/ui/Toaster';
import { BinListPanel } from '@/features/bins/BinListPanel';
import { CanvasContextMenu } from '@/features/canvas/CanvasContextMenu';
import { Workspace } from '@/features/canvas/Workspace';
import { AboutMeasurementsDialog } from '@/features/help/AboutMeasurementsDialog';
import { ShortcutsDialog } from '@/features/help/ShortcutsDialog';
import { Inspector } from '@/features/inspector/Inspector';
import { StatsPanel } from '@/features/inspector/StatsPanel';
import { ExportDialog } from '@/features/io/ExportDialog';
import { ImportDialog } from '@/features/io/ImportDialog';
import { LayoutPanel } from '@/features/layout-panel/LayoutPanel';
import { LayoutManagerDialog } from '@/features/layouts/LayoutManagerDialog';
import { LibraryDragGhost } from '@/features/library/LibraryDragGhost';
import { LibraryPanel } from '@/features/library/LibraryPanel';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { Preview3DDialog } from '@/features/preview3d/Preview3DDialog';
import { LeftPanel } from '@/features/shell/LeftPanel';
import { MobileNav, MobileSelectionBar } from '@/features/shell/MobileNav';
import { TopBar } from '@/features/shell/TopBar';
import { useFileDrop } from '@/hooks/useFileDrop';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useBreakpoint } from '@/hooks/useMediaQuery';
import { useApplyTheme } from '@/hooks/useTheme';
import { setWorkspace } from '@/state/commands';
import { useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { type MobilePanel, useUiStore } from '@/state/uiStore';

const DesignerView = lazy(() => import('@/features/designer/DesignerView'));

/**
 * If the designer can't load (its chunk is gone after an update, or it fails
 * to render), say so here with a way back to the layouts. Without this the
 * app-wide error screen would take over, and since the workspace choice is
 * remembered, every reload would open the broken designer again.
 */
class DesignerErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error): void {
    console.error('The bin designer failed to load', error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <p className="max-w-[44ch] text-[13px] leading-snug text-fg-2">
          The bin designer couldn’t load. Your layouts and saved bins are still stored in this
          browser. Reload to try again, or go back to your layouts.
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button size="sm" onClick={() => setWorkspace('layout')}>
            Back to layouts
          </Button>
        </div>
      </div>
    );
  }
}

function Designer({ variant }: { variant: 'desktop' | 'tablet' | 'mobile' }) {
  return (
    <DesignerErrorBoundary>
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-fg-3">
            <Loader2 size={15} className="animate-spin" aria-hidden="true" /> Loading the bin
            designer…
          </div>
        }
      >
        <DesignerView variant={variant} />
      </Suspense>
    </DesignerErrorBoundary>
  );
}

const useDesigner = () => usePrefsStore((s) => s.workspace === 'designer');

const SHEET_TITLES: Record<Exclude<MobilePanel, null>, string> = {
  library: 'Add bins',
  bins: 'Bins',
  layout: 'Layout',
  inspector: 'Details',
};

function Dialogs() {
  return (
    <>
      <LayoutManagerDialog />
      <ImportDialog />
      <ExportDialog />
      <ShortcutsDialog />
      <AboutMeasurementsDialog />
      <Preview3DDialog />
      <Onboarding />
      <ConfirmDialog />
    </>
  );
}

function InspectorColumn({ className }: { className?: string }) {
  return (
    <aside
      aria-label="Inspector"
      className={`flex min-h-0 flex-col border-l border-line bg-surface ${className ?? ''}`}
    >
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <Inspector />
      </div>
      <div className="scroll-thin max-h-[45%] shrink-0 overflow-y-auto">
        <StatsPanel />
      </div>
    </aside>
  );
}

function DesktopShell() {
  const designer = useDesigner();
  return (
    <div className="flex h-full flex-col">
      <TopBar variant="desktop" />
      {designer ? (
        <Designer variant="desktop" />
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside
            aria-label="Library and settings"
            className="w-[272px] shrink-0 border-r border-line bg-surface"
          >
            <LeftPanel />
          </aside>
          <Workspace />
          <InspectorColumn className="w-[304px] shrink-0" />
        </div>
      )}
      <CanvasContextMenu />
    </div>
  );
}

function TabletShell() {
  const panel = useUiStore((s) => s.mobilePanel);
  const setPanel = useUiStore((s) => s.setMobilePanel);
  const designer = useDesigner();
  const open = !designer && (panel === 'library' || panel === 'bins' || panel === 'layout');
  return (
    <div className="flex h-full flex-col">
      <TopBar
        variant="tablet"
        onToggleLibrary={designer ? undefined : () => setPanel(open ? null : 'library')}
      />
      {designer ? (
        <Designer variant="tablet" />
      ) : (
        <div className="flex min-h-0 flex-1">
          <Workspace />
          <InspectorColumn className="w-[288px] shrink-0" />
        </div>
      )}
      <Dialog
        open={open}
        onClose={() => setPanel(null)}
        title="Library and settings"
        variant="drawer"
        hideHeader
        bodyClassName="px-0 pb-0"
      >
        <LeftPanel />
      </Dialog>
      <CanvasContextMenu />
    </div>
  );
}

function MobileShell() {
  const panel = useUiStore((s) => s.mobilePanel);
  const setPanel = useUiStore((s) => s.setMobilePanel);
  const designer = useDesigner();
  const close = () => setPanel(null);
  return (
    <div className="flex h-full flex-col">
      <TopBar variant="mobile" />
      {designer ? (
        <Designer variant="mobile" />
      ) : (
        <>
          <div className="relative flex min-h-0 flex-1 flex-col">
            <Workspace compact />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
              <MobileSelectionBar />
            </div>
          </div>
          <MobileNav />
        </>
      )}
      <Dialog
        open={!designer && panel !== null}
        onClose={close}
        title={panel ? SHEET_TITLES[panel] : ''}
        variant="sheet"
        bodyClassName={panel === 'bins' ? 'px-0 pb-0 flex flex-col min-h-[50vh]' : 'px-0'}
      >
        {panel === 'library' && <LibraryPanel onAdd={close} />}
        {panel === 'bins' && <BinListPanel onSelect={close} />}
        {panel === 'layout' && <LayoutPanel />}
        {panel === 'inspector' && (
          <>
            <Inspector />
            <StatsPanel collapsible={false} />
          </>
        )}
      </Dialog>
      <CanvasContextMenu onOpenInspector={() => setPanel('inspector')} />
    </div>
  );
}

export default function App() {
  useApplyTheme();
  useKeyboardShortcuts();
  const dropping = useFileDrop();
  const breakpoint = useBreakpoint();
  const hydrated = useLayoutStore((s) => s.hydrated);
  if (!hydrated) return null;

  return (
    <>
      {breakpoint === 'desktop' ? (
        <DesktopShell />
      ) : breakpoint === 'tablet' ? (
        <TabletShell />
      ) : (
        <MobileShell />
      )}
      <Dialogs />
      <LibraryDragGhost />
      <Toaster className={breakpoint === 'mobile' ? 'bottom-20' : undefined} />
      <LiveRegion />
      {dropping && (
        <div className="pointer-events-none fixed inset-0 z-[980] flex items-center justify-center bg-[var(--backdrop)]">
          <div className="flex flex-col items-center rounded-[10px] border-2 border-dashed border-accent bg-surface px-10 py-8 shadow-lg">
            <FileUp size={26} className="text-accent" aria-hidden="true" />
            <p className="mt-2 text-[14px] font-semibold text-fg">Drop to import layouts</p>
            <p className="text-[12px] text-fg-3">Gridfinity Organizer JSON files</p>
          </div>
        </div>
      )}
    </>
  );
}
