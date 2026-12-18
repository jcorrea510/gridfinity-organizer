/**
 * Interactive 3D view of a generated bin. Z is up, the print bed is Z = 0, and
 * the bin's front (scoop side) faces the default camera.
 *
 * Rendering is on demand (see `binScene.ts`), so an idle designer costs
 * nothing. When WebGL is missing or the GPU context is lost, a message (and a
 * restart button) takes the view's place.
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { MeshData } from '@/lib/bin-generator/generate';
import { cn } from '@/lib/utils/cn';
import {
  createBinScene,
  reducedMotionQuery,
  type SceneController,
  type ViewPreset,
  type ViewportStatus,
} from '@/features/designer/binScene';

export type { ViewPreset, ViewportStatus } from '@/features/designer/binScene';

export interface BinViewportProps {
  mesh: MeshData | null;
  /** CSS colour (e.g. `var(--bin-blue)`), resolved against the current theme. */
  color: string;
  /** Cut the bin in half front-to-back to show walls, floor and dividers. */
  section: boolean;
  showEdges: boolean;
  /** Change `nonce` to move the camera to a preset. */
  view: { preset: ViewPreset; nonce: number };
  /** Accessible name of the view. */
  label?: string;
  /** Id of an element with a text description of the bin. */
  describedBy?: string;
  /** Told whenever the view becomes ready, unavailable or lost. */
  onStatusChange?: (status: ViewportStatus) => void;
  className?: string;
}

const DEFAULT_LABEL =
  '3D preview of the bin. Drag to rotate, scroll or pinch to zoom, right-drag to pan.';

export function BinViewport({
  mesh,
  color,
  section,
  showEdges,
  view,
  label = DEFAULT_LABEL,
  describedBy,
  onStatusChange,
  className,
}: BinViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneController | null>(null);
  const [status, setStatus] = useState<ViewportStatus>('ready');
  // Bumped to throw the renderer away and start again (after a lost context).
  const [generation, setGeneration] = useState(0);
  const latest = useRef({ mesh, color, section, showEdges, preset: view.preset });
  useEffect(() => {
    latest.current = { mesh, color, section, showEdges, preset: view.preset };
  });

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  // Create / destroy the renderer. Declared before the prop effects below so
  // that they find the scene on their first run.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let s: SceneController;
    try {
      s = createBinScene(host, {
        onContextLost: () => setStatus('lost'),
        onContextRestored: () => setStatus('ready'),
      });
    } catch (e) {
      console.warn('3D preview unavailable:', e);
      queueMicrotask(() => setStatus('unavailable'));
      return;
    }
    const now = latest.current;
    s.setColor(now.color);
    s.setSection(now.section);
    s.setEdges(now.showEdges);
    if (now.preset !== 'iso') s.setView(now.preset);
    s.setMesh(now.mesh);
    sceneRef.current = s;

    const themeObserver = new MutationObserver(() => s.refreshTheme());
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    const motion = reducedMotionQuery();
    const onMotion = () => s.setReducedMotion(!!motion?.matches);
    motion?.addEventListener?.('change', onMotion);
    return () => {
      themeObserver.disconnect();
      motion?.removeEventListener?.('change', onMotion);
      s.dispose();
      if (sceneRef.current === s) sceneRef.current = null;
    };
  }, [generation]);

  useEffect(() => sceneRef.current?.setMesh(mesh), [mesh]);
  useEffect(() => sceneRef.current?.setColor(color), [color]);
  useEffect(() => sceneRef.current?.setSection(section), [section]);
  useEffect(() => sceneRef.current?.setEdges(showEdges), [showEdges]);
  useEffect(() => {
    if (view.nonce > 0) sceneRef.current?.setView(view.preset);
  }, [view]);

  return (
    <div className={cn('relative', className)} data-testid="bin-viewport" data-status={status}>
      <div
        ref={hostRef}
        className="absolute inset-0"
        role={status === 'ready' ? 'img' : undefined}
        aria-label={status === 'ready' ? label : undefined}
        aria-describedby={status === 'ready' ? describedBy : undefined}
        hidden={status === 'unavailable'}
      />
      {status === 'unavailable' && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <p className="max-w-[36ch] text-center text-[13px] leading-snug text-fg-2">
            This browser can’t show the 3D preview. You can still change the bin, save it and
            download print files.
          </p>
        </div>
      )}
      {status === 'lost' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-surface/70 p-6">
          <p className="max-w-[36ch] text-center text-[13px] leading-snug text-fg-2">
            The 3D preview stopped because the graphics driver reset. It usually comes back on its
            own.
          </p>
          <Button
            size="sm"
            icon={<RotateCcw size={13} aria-hidden="true" />}
            onClick={() => {
              setStatus('ready');
              setGeneration((g) => g + 1);
            }}
          >
            Restart 3D preview
          </Button>
        </div>
      )}
    </div>
  );
}
