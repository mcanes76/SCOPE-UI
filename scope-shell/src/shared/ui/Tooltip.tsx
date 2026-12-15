import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';

function Tooltip({ anchor, text }: { anchor: HTMLButtonElement; text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current!;
    function position() {
      const rect = anchor.getBoundingClientRect();
      const left = rect.left + (rect.width - tip.offsetWidth) / 2;
      tip.style.left = Math.max(6, Math.min(left, window.innerWidth - tip.offsetWidth - 6)) + 'px';
      tip.style.top = (rect.top > tip.offsetHeight + 10 ? rect.top - tip.offsetHeight - 6 : rect.bottom + 6) + 'px';
    }
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [anchor, text]);
  // The button already supplies the accessible name and keyboard shortcut.
  return createPortal(<span ref={ref} className="control-tip" aria-hidden="true">{text}</span>, document.body);
}

export function IconButton({ label, ...props }: ComponentProps<'button'> & { label: string }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!anchor) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setAnchor(null);
      }
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [anchor]);
  const shortcut = props['aria-keyshortcuts'];
  return (
    <>
      <button type="button" aria-label={label} {...props}
        onMouseEnter={event => setAnchor(event.currentTarget)} onMouseLeave={() => setAnchor(null)}
        onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setAnchor(event.currentTarget); }}
        onBlur={() => setAnchor(null)} />
      {anchor && <Tooltip anchor={anchor} text={shortcut ? `${label} (${shortcut})` : label} />}
    </>
  );
}
