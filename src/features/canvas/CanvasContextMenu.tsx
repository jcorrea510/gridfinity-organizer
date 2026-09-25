import {
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Maximize,
  PanelRightOpen,
  Plus,
  RotateCw,
  Scissors,
  SquareDashedMousePointer,
  Trash2,
} from 'lucide-react';
import { MenuItem, MenuLabel, MenuPopup, MenuSeparator } from '@/components/ui/Menu';
import { MOD_LABEL } from '@/lib/utils/platform';
import {
  addBin,
  alignSelection,
  copySelection,
  cutSelection,
  deleteSelection,
  distributeSelection,
  duplicateSelection,
  fitSelection,
  fitView,
  paste,
  rotateSelection,
  selectAll,
} from '@/state/commands';
import { useLayoutStore } from '@/state/layoutStore';
import { usePrefsStore } from '@/state/prefsStore';
import { useUiStore } from '@/state/uiStore';
import { useViewStore } from '@/state/viewStore';

export function CanvasContextMenu({ onOpenInspector }: { onOpenInspector?: () => void }) {
  const menu = useUiStore((s) => s.contextMenu);
  const close = useUiStore((s) => s.closeContextMenu);
  const count = useLayoutStore((s) => s.selection.length);
  const hasClipboard = useViewStore((s) => (s.clipboard?.bins.length ?? 0) > 0);
  const recent = usePrefsStore((s) => s.recentSizes);
  if (!menu) return null;

  const onBin = menu.binId !== null && count > 0;
  const sizes = (
    recent.length > 0
      ? recent
      : [
          { w: 1, d: 1 },
          { w: 2, d: 2 },
        ]
  ).slice(0, 3);

  return (
    <MenuPopup
      anchor={{ type: 'point', x: menu.position.x, y: menu.position.y }}
      onClose={() => {
        close();
        document.getElementById('canvas-viewport')?.focus({ preventScroll: true });
      }}
      label={onBin ? 'Bin actions' : 'Canvas actions'}
      minWidth={220}
    >
      {onBin ? (
        <>
          {onOpenInspector && (
            <MenuItem icon={<PanelRightOpen />} onSelect={onOpenInspector}>
              Edit details
            </MenuItem>
          )}
          <MenuItem icon={<CopyPlus />} shortcut={`${MOD_LABEL} D`} onSelect={duplicateSelection}>
            Duplicate
          </MenuItem>
          <MenuItem icon={<RotateCw />} shortcut="R" onSelect={rotateSelection}>
            Rotate 90°
          </MenuItem>
          <MenuItem
            icon={<Copy />}
            shortcut={`${MOD_LABEL} C`}
            onSelect={() => void copySelection()}
          >
            Copy
          </MenuItem>
          <MenuItem
            icon={<Scissors />}
            shortcut={`${MOD_LABEL} X`}
            onSelect={() => void cutSelection()}
          >
            Cut
          </MenuItem>
          <MenuItem icon={<Maximize />} shortcut="⇧ 2" onSelect={fitSelection}>
            Zoom to selection
          </MenuItem>
          {count >= 2 && (
            <>
              <MenuSeparator />
              <MenuLabel>Align</MenuLabel>
              <MenuItem icon={<AlignStartVertical />} onSelect={() => alignSelection('left')}>
                Align left
              </MenuItem>
              <MenuItem icon={<AlignEndVertical />} onSelect={() => alignSelection('right')}>
                Align right
              </MenuItem>
              <MenuItem icon={<AlignStartHorizontal />} onSelect={() => alignSelection('top')}>
                Align top
              </MenuItem>
              <MenuItem icon={<AlignEndHorizontal />} onSelect={() => alignSelection('bottom')}>
                Align bottom
              </MenuItem>
            </>
          )}
          {count >= 3 && (
            <>
              <MenuItem
                icon={<AlignHorizontalSpaceAround />}
                onSelect={() => distributeSelection('horizontal')}
              >
                Distribute horizontally
              </MenuItem>
              <MenuItem
                icon={<AlignVerticalSpaceAround />}
                onSelect={() => distributeSelection('vertical')}
              >
                Distribute vertically
              </MenuItem>
            </>
          )}
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} shortcut="Del" danger onSelect={deleteSelection}>
            Delete {count > 1 ? `${count} bins` : 'bin'}
          </MenuItem>
        </>
      ) : (
        <>
          {menu.cell && (
            <>
              <MenuLabel>
                Add bin at {menu.cell.x}, {menu.cell.y}
              </MenuLabel>
              {sizes.map((s) => (
                <MenuItem
                  key={`${s.w}x${s.d}`}
                  icon={<Plus />}
                  onSelect={() => addBin(s, { at: menu.cell! })}
                >
                  {s.w} × {s.d} bin
                </MenuItem>
              ))}
              <MenuSeparator />
            </>
          )}
          <MenuItem
            icon={<ClipboardPaste />}
            shortcut={`${MOD_LABEL} V`}
            disabled={!hasClipboard}
            onSelect={() => paste(menu.cell ? { at: menu.cell } : {})}
          >
            Paste {menu.cell ? 'here' : ''}
          </MenuItem>
          <MenuItem
            icon={<SquareDashedMousePointer />}
            shortcut={`${MOD_LABEL} A`}
            onSelect={selectAll}
          >
            Select all
          </MenuItem>
          <MenuItem icon={<Maximize />} shortcut="⇧ 1" onSelect={fitView}>
            Fit layout to screen
          </MenuItem>
        </>
      )}
    </MenuPopup>
  );
}
