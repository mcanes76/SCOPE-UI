import type { ReactNode } from 'react';
import { statusTone, statusWord, type HealthLevel } from '../status';

export function StatusTag({ level, children }: { level: HealthLevel; children?: ReactNode }) {
  return (
    <span className="status-tag" style={{ ['--st' as string]: statusTone(level) }}>
      {children ?? statusWord[level]}
    </span>
  );
}
