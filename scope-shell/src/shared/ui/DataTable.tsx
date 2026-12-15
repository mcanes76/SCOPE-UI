import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { EmptyState } from './QueryState';

interface DataTableProps {
  label: string;
  columns: readonly string[];
  empty: string;
  className?: string;
  wrapperClass?: string;
  children: ReactNode;
}

/** Keep native table navigation and let each app render its own rows. */
export function DataTable({ label, columns, empty, className, wrapperClass = '', children }: DataTableProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const el = wrapper.current!;
    const observer = new ResizeObserver(() => {
      setScrollable(el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
    });
    observer.observe(el);
    observer.observe(el.querySelector('table')!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={wrapper} className={`table-wrap ${wrapperClass}`.trim()}
      role={scrollable ? 'region' : undefined} aria-label={scrollable ? label : undefined} tabIndex={scrollable ? 0 : undefined}>
      <table className={className}>
        <caption className="sr">{label}</caption>
        <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>
          {Children.count(children) ? children : (
            <tr><td colSpan={columns.length}><EmptyState>{empty}</EmptyState></td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
