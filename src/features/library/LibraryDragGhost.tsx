import { createPortal } from 'react-dom';
import { useLibraryGhost } from '@/features/library/libraryDrag';

/** Small label following the pointer while a size is dragged from the library. */
export function LibraryDragGhost() {
  const ghost = useLibraryGhost((s) => s.ghost);
  if (!ghost) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed z-[1000] rounded-[5px] border border-accent bg-surface px-2 py-1 text-[12px] font-semibold text-accent-text shadow-md tabular"
      style={{ left: ghost.x + 12, top: ghost.y + 12, opacity: ghost.overCanvas ? 0.9 : 1 }}
      aria-hidden="true"
    >
      {ghost.label ?? `${ghost.size.w} × ${ghost.size.d}`}
      {!ghost.overCanvas && <span className="ml-1.5 font-normal text-fg-3">drop on the grid</span>}
    </div>,
    document.body,
  );
}
