import { Canvas } from '@/features/canvas/Canvas';
import { RULER_SIZE, Rulers } from '@/features/canvas/Rulers';
import { StatusBar } from '@/features/canvas/StatusBar';
import { ZoomControls } from '@/features/canvas/ZoomControls';
import { useActiveLayout } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';

export function Workspace({ compact = false }: { compact?: boolean }) {
  const layout = useActiveLayout();
  const showRulers = usePrefsStore((s) => s.showRulers) && !compact;
  if (!layout) return null;
  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Workspace">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {showRulers && <Rulers layout={layout} />}
        <Canvas
          layout={layout}
          className={showRulers ? 'right-0 bottom-0' : 'inset-0'}
          style={showRulers ? { top: RULER_SIZE, left: RULER_SIZE } : undefined}
        />
        <div className={compact ? 'absolute top-2 right-2 z-20' : 'absolute right-3 bottom-3 z-20'}>
          <ZoomControls layoutId={layout.id} />
        </div>
      </div>
      {!compact && <StatusBar />}
    </main>
  );
}
