import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { nextIndex } from './navigation';

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

interface TabState<T extends string> {
  prefix: string;
  value: T;
}

export function useTabs<T extends string>(value: T): TabState<T> {
  return { prefix: useId(), value };
}

interface TabsProps<T extends string> extends TabState<T> {
  label: string;
  items: TabItem<T>[];
  onChange(id: T): void;
}

export function Tabs<T extends string>({ prefix, label, items, value, onChange }: TabsProps<T>) {
  const selected = useRef<HTMLButtonElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    // Also move focus when a control inside a panel switches to another view.
    if (previous.current !== value) selected.current?.focus();
    previous.current = value;
  }, [value]);

  return (
    <div className="app-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button key={item.id} type="button" role="tab" ref={item.id === value ? selected : undefined}
          id={`${prefix}-tab-${item.id}`} aria-controls={`${prefix}-panel-${item.id}`}
          aria-selected={item.id === value} tabIndex={item.id === value ? 0 : -1}
          onClick={() => onChange(item.id)}
          onKeyDown={event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const next = nextIndex(event.key, index, items.length, 'horizontal');
            if (next === null) return;
            event.preventDefault();
            if (next !== index) onChange(items[next].id);
          }}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function TabPanel<T extends string>({ prefix, value, name, className, children }: TabState<T> & {
  name: NoInfer<T>; className: string; children: ReactNode;
}) {
  return (
    <div role="tabpanel" id={`${prefix}-panel-${name}`} aria-labelledby={`${prefix}-tab-${name}`}
      className={`tab-panel ${className}`} hidden={value !== name} tabIndex={0}>
      {children}
    </div>
  );
}
