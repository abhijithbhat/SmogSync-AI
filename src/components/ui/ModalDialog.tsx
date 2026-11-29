import { useLayoutEffect, useRef, type ReactNode } from 'react';

type DialogName = { label: string; labelledBy?: never } | { label?: never; labelledBy: string };
type Props = DialogName & { children: ReactNode; className: string; onDismiss: () => void };

export function ModalDialog({ label, labelledBy, onDismiss, className, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    (dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]') ?? dialog).focus();
    return () => {
      if (dialog.open) dialog.close();
      if (previous && previous !== document.body && previous.isConnected) previous.focus();
      else document.getElementById('main-content')?.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-modal="true"
      className={className}
      onCancel={(event) => { event.preventDefault(); onDismiss(); }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const candidates = [...event.currentTarget.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, summary, [tabindex]',
        )].filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
        const first = candidates[0];
        const last = candidates.at(-1);
        const active = document.activeElement;
        if (!first || !last) {
          event.preventDefault();
          return;
        }
        if ((!event.shiftKey && active === last) || (event.shiftKey && (active === first || !candidates.includes(active as HTMLElement)))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
    >
      {children}
    </dialog>
  );
}
