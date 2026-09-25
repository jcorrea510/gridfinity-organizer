/**
 * UI chrome state: open dialogs, mobile panels, context menu, confirmations.
 */
import { create } from 'zustand';
import type { Point } from '@/lib/geometry/rect';

export type DialogId =
  'layouts' | 'import' | 'export' | 'shortcuts' | 'preview3d' | 'about' | 'onboarding' | null;

/** Panels shown as sheets on small screens. */
export type MobilePanel = 'library' | 'bins' | 'layout' | 'inspector' | null;

export interface ContextMenuState {
  /** Screen position (viewport coordinates). */
  position: Point;
  /** Grid cell under the pointer when the menu opened. */
  cell: Point | null;
  /** Bin that was right-clicked, if any. */
  binId: string | null;
}

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'default';
  onConfirm: () => void;
}

interface UiState {
  dialog: DialogId;
  mobilePanel: MobilePanel;
  contextMenu: ContextMenuState | null;
  confirm: ConfirmRequest | null;
  /** Files dropped onto the window, awaiting the import dialog. */
  pendingImportText: { name: string; text: string } | null;
  /** Id of the text input to focus in the inspector (e.g. after adding a bin). */
  focusRequest: { target: 'bin-name'; nonce: number } | null;

  openDialog(dialog: DialogId): void;
  closeDialog(): void;
  setMobilePanel(panel: MobilePanel): void;
  openContextMenu(menu: ContextMenuState): void;
  closeContextMenu(): void;
  requestConfirm(request: ConfirmRequest): void;
  resolveConfirm(): void;
  setPendingImport(file: { name: string; text: string } | null): void;
  requestFocus(target: 'bin-name'): void;
}

export const useUiStore = create<UiState>()((set, get) => ({
  dialog: null,
  mobilePanel: null,
  contextMenu: null,
  confirm: null,
  pendingImportText: null,
  focusRequest: null,

  openDialog(dialog) {
    set({ dialog, contextMenu: null });
  },
  closeDialog() {
    set({ dialog: null });
  },
  setMobilePanel(panel) {
    set({ mobilePanel: panel });
  },
  openContextMenu(menu) {
    set({ contextMenu: menu });
  },
  closeContextMenu() {
    if (get().contextMenu) set({ contextMenu: null });
  },
  requestConfirm(request) {
    set({ confirm: request, contextMenu: null });
  },
  resolveConfirm() {
    set({ confirm: null });
  },
  setPendingImport(file) {
    set({ pendingImportText: file });
  },
  requestFocus(target) {
    set({ focusRequest: { target, nonce: Date.now() } });
  },
}));

export function confirmAction(request: ConfirmRequest): void {
  useUiStore.getState().requestConfirm(request);
}
