import type { ReactNode } from 'react';

function Icon({ children, className = 'icon' }: { children: ReactNode; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

export const ChevronLeftIcon = () => <Icon><path d="M14 6l-6 6 6 6" /></Icon>;
export const ChevronRightIcon = () => <Icon><path d="M10 6l6 6-6 6" /></Icon>;
export const LinkIcon = () => <Icon><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></Icon>;
export const PulseIcon = () => <Icon><path d="M3 12h4l3-7 4 14 3-7h4" /></Icon>;
export const ListIcon = () => <Icon><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></Icon>;
