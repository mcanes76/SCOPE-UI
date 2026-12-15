import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from './icons';
import type { PaneController } from './usePaneState';

interface SidePaneProps {
  side: 'left' | 'right';
  label: string;
  pane: PaneController;
  /** Title area in the expanded header. */
  heading: ReactNode;
  /** Icons-only content shown when the pane is collapsed. */
  rail: ReactNode;
  /** Expanded content. */
  children: ReactNode;
}

/**
 * Shared behavior for the navigation and status panes.
 *
 * Collapse / expand: the arrows point the way the pane will move. The left
 * pane collapses with a left arrow and expands with a right arrow, and the
 * right pane the other way round.
 *
 * Resize: hovering the pane's inner edge shows a grip with left and right
 * arrows. Drag it to widen the pane (never narrower than the default), and
 * double-click it to go back to the default width.
 */
export function SidePane({ side, label, pane, heading, rail, children }: SidePaneProps) {
  const Tag = side === 'left' ? 'nav' : 'aside';
  const ExpandIcon = side === 'left' ? ChevronRightIcon : ChevronLeftIcon;
  const CollapseIcon = side === 'left' ? ChevronLeftIcon : ChevronRightIcon;

  const drag = useRef<{ x: number; width: number } | null>(null);
  const [resizing, setResizing] = useState(false);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width: pane.width };
    setResizing(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // The left pane grows when dragged right; the right pane grows when dragged left.
    const delta = side === 'left' ? event.clientX - d.x : d.x - event.clientX;
    pane.setWidth(Math.max(pane.minWidth, Math.min(pane.maxWidth, d.width + delta)));
  };

  const endDrag = () => {
    drag.current = null;
    setResizing(false);
  };

  return (
    <Tag className={`side ${side}${resizing ? ' is-resizing' : ''}`} data-mode={pane.mode} aria-label={label}>
      {pane.mode === 'rail' ? (
        <div className="rail">
          <div className="rail-head">
            <button className="icon-btn" type="button" title={`Expand ${label.toLowerCase()} (Alt+${side === 'left' ? '1' : '2'})`} aria-label={`Expand ${label}`} onClick={pane.expand}>
              <ExpandIcon />
            </button>
          </div>
          {rail}
        </div>
      ) : (
        <>
          <div className="expanded">
            <div className="pane-head">
              <div>{heading}</div>
              <div className="tools">
                <button className="icon-btn" type="button" title={`Collapse (Alt+${side === 'left' ? '1' : '2'})`} aria-label={`Collapse ${label}`} onClick={pane.collapse}>
                  <CollapseIcon />
                </button>
              </div>
            </div>
            {children}
          </div>
          {pane.mode === 'docked' && <div
            className="pane-resizer"
            tabIndex={0}
            onKeyDown={event => {
              if (event.key === 'Home') pane.resetWidth();
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                const delta = (event.key === 'ArrowLeft') === (side === 'left') ? -16 : 16;
                pane.setWidth(Math.max(pane.minWidth, Math.min(pane.maxWidth, pane.width + delta)));
              } else return;
              event.preventDefault();
            }}
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize ${label}`}
            aria-valuemin={pane.minWidth}
            aria-valuemax={pane.maxWidth}
            aria-valuenow={pane.width}
            title="Drag to widen · double-click to reset"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={pane.resetWidth}
          >
            <span className="pane-resizer-grip" aria-hidden="true">
              <ChevronLeftIcon />
              <ChevronRightIcon />
            </span>
          </div>}
        </>
      )}
    </Tag>
  );
}
