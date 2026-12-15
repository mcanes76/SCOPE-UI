/**
 * Right-click menu placed at the pointer. Closes on a click outside, a scroll
 * wheel, a window resize or Escape. Any application can use it.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { nextIndex } from './navigation';

function enabledItems(menu: HTMLElement) {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled'));
}

interface ContextMenuProps {
  label: string;
  /** Client (viewport) coordinates of the right-click. */
  x: number;
  y: number;
  onClose: () => void;
  /** Optional heading, e.g. the item that was right-clicked. */
  title?: ReactNode;
  children: ReactNode;
}

export function ContextMenu({ label, x, y, onClose, title, children }: ContextMenuProps) {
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

  useLayoutEffect(() => {
    const menu = ref.current!;
    const trigger = document.activeElement;
    (enabledItems(menu)[0] ?? menu).focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('wheel', outside, { capture: true });
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
      // Unsubscribe first so returning focus cannot dismiss a remounted menu.
      if (menu.contains(document.activeElement) && (trigger instanceof HTMLElement || trigger instanceof SVGElement)) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [x, y, onClose]);

  return createPortal(
    <div ref={ref} className="context-menu" role="menu" aria-label={label} tabIndex={-1}
      style={position} onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          if (event.key === 'Escape') event.preventDefault();
          onClose();
          return;
        }
        const items = enabledItems(event.currentTarget);
        const index = items.findIndex(item => item === document.activeElement);
        const next = nextIndex(event.key, index, items.length, 'vertical');
        if (next !== null) {
          event.preventDefault();
          items[next].focus();
        }
      }}>
      {title && <div className="context-menu-title">{title}</div>}
      {children}
    </div>, document.body,
  );
}

export function ContextMenuLabel({ children }: { children: ReactNode }) {
  return <div className="context-menu-label">{children}</div>;
}

export function ContextMenuItem({ children, onSelect, disabled, swatch }: { children: ReactNode; onSelect?: () => void; disabled?: boolean; swatch?: string }) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} className="context-menu-item" disabled={disabled} onClick={onSelect}>
      {swatch && <i className="context-menu-swatch" style={{ background: swatch }} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  );
}

export function ContextMenuNote({ children }: { children: ReactNode }) {
  return <div className="context-menu-note">{children}</div>;
}
