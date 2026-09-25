import { useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useUiStore } from '@/state/uiStore';

/** Global confirmation dialog driven by `confirmAction()`. */
export function ConfirmDialog() {
  const confirm = useUiStore((s) => s.confirm);
  const resolve = useUiStore((s) => s.resolveConfirm);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={confirm !== null}
      onClose={resolve}
      title={confirm?.title ?? ''}
      width={400}
      initialFocusRef={cancelRef}
      footer={
        <>
          <Button ref={cancelRef} onClick={resolve}>
            Cancel
          </Button>
          <Button
            variant={confirm?.tone === 'danger' ? 'danger' : 'primary'}
            onClick={() => {
              const action = confirm?.onConfirm;
              resolve();
              action?.();
            }}
          >
            {confirm?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-fg-2">{confirm?.description}</p>
    </Dialog>
  );
}
