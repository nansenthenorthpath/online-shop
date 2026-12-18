import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from './Button';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  kind: 'dialog' | 'drawer';
  size?: 'default' | 'wide';
  side?: 'left' | 'right';
  role?: 'dialog' | 'alertdialog';
};

const EXIT_MS = 200;

function Overlay({ open, onClose, title, children, footer, kind, size = 'default', side = 'right', role = 'dialog' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (open) {
      opener.current = document.activeElement;
      setClosing(false);
      setMounted(true);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = setTimeout(() => {
      if (typeof ref.current?.close === 'function') ref.current.close();
      setMounted(false);
      setClosing(false);
      if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus();
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    const element = ref.current;
    if (!mounted || !open || !element || element.open) return;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
  }, [mounted, open]);

  useEffect(() => () => { if (typeof ref.current?.close === 'function') ref.current.close(); }, []);

  if (!mounted) return null;
  return (
    <dialog
      ref={ref}
      role={role}
      className={`overlay ${kind} ${size === 'wide' ? 'wide' : ''} ${kind === 'drawer' && side === 'left' ? 'left' : ''}`.trim()}
      aria-labelledby={titleId}
      data-closing={closing || undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="overlay-panel">
        <div className="overlay-head">
          <h2 id={titleId}>{title}</h2>
          <Button variant="plain" icon="x" aria-label="Close" onClick={onClose} />
        </div>
        <div className="overlay-body">{children}</div>
        {footer && <div className="overlay-foot">{footer}</div>}
      </div>
    </dialog>
  );
}

type Shared = Omit<Props, 'kind'>;

export function Dialog(props: Shared) {
  return <Overlay {...props} kind="dialog" />;
}

export function Drawer(props: Shared) {
  return <Overlay {...props} kind="drawer" />;
}

export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = 'Keep', destructive, loading, onConfirm, onClose }: {
  open: boolean; title: string; children?: ReactNode; confirmLabel: string; cancelLabel?: string; destructive?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      role="alertdialog"
      footer={
        <>
          <Button onClick={onClose}>{cancelLabel}</Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      {children && <div className="stack muted">{children}</div>}
    </Dialog>
  );
}
