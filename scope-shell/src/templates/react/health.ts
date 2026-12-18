import { useEffect } from 'react';
import type { AppStatus, ScopeAppProps, ShellApi } from '../../shell/contracts';

const status: AppStatus = { level: 'ready', summary: 'Local workspace' };

// The monitor and the opened view report the same status.
export function useAppHealth(shell: ShellApi): { status: AppStatus; refresh?: () => Promise<void> } {
  useEffect(() => shell.setStatus(status), [shell]);
  return { status };
}

export default function Monitor({ shell }: ScopeAppProps) {
  useAppHealth(shell);
  return null;
}
