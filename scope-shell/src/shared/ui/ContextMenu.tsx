/**
 * Right-click menu placed at the pointer. Closes on a click outside, a scroll
 * wheel, a window resize or Escape. Any application can use it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

interface ContextMenuProps {
  /** Client (viewport) coordinates of the right-click. */
  x: number;
  y: number;
  onClose: () => void;
  /** Optional heading, e.g. the item that was right-clicked. */
  title?: ReactNode;
  children: ReactNode;
}

export function ContextMenu({ x, y, onClose, title, children }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  // Keep the menu on screen when opened near the right or bottom edge.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
    });
  }, [x, y]);

  useEffect(() => {
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('wheel', onClose, { capture: true, passive: true });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('wheel', onClose, { capture: true });
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="context-menu" role="menu" style={position} onContextMenu={(e) => e.preventDefault()}>
      {title && <div className="context-menu-title">{title}</div>}
      {children}
    </div>
  );
}

export function ContextMenuLabel({ children }: { children: ReactNode }) {
  return <div className="context-menu-label">{children}</div>;
}

export function ContextMenuItem({ children, onSelect, disabled, swatch }: { children: ReactNode; onSelect?: () => void; disabled?: boolean; swatch?: string }) {
  return (
    <button type="button" role="menuitem" className="context-menu-item" disabled={disabled} onClick={onSelect}>
      {swatch && <i className="context-menu-swatch" style={{ background: swatch }} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function ContextMenuNote({ children }: { children: ReactNode }) {
  return <div className="context-menu-note">{children}</div>;
}
