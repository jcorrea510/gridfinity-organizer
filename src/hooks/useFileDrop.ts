import { useEffect, useState } from 'react';
import { MAX_IMPORT_BYTES } from '@/lib/persistence/schema';
import { readFileAsText } from '@/lib/utils/download';
import { toast } from '@/state/toastStore';
import { useUiStore } from '@/state/uiStore';

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}

/** Dropping a JSON file anywhere on the window opens the import dialog with it. */
export function useFileDrop(): boolean {
  const [active, setActive] = useState(false);
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setActive(false);
    };
    const onDrop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setActive(false);
      const file = e.dataTransfer?.files[0];
      if (!file) return;
      try {
        const text = await readFileAsText(file, MAX_IMPORT_BYTES);
        const ui = useUiStore.getState();
        ui.setPendingImport({ name: file.name, text });
        ui.openDialog('import');
      } catch (err) {
        toast.error('Could not read the file', err instanceof Error ? err.message : undefined);
      }
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  return active;
}
