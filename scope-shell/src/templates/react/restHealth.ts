import { useEffect, useMemo } from 'react';
import { api } from '../../api/client';
import { createResource, useResource } from '../../api/resource';
import type { AppStatus, ScopeAppProps, ShellApi } from '../../shell/contracts';

const endpoint = '/items';

export async function readRecordCount(signal: AbortSignal) {
  const data = await api.get<unknown>(endpoint, signal);
  if (!Array.isArray(data)) throw new Error('Expected a JSON array.');
  return data.length;
}

// Share one read between the background monitor and the opened workspace.
const records = createResource(readRecordCount);

export function useAppHealth(shell: ShellApi) {
  const { data, isError, updatedAt, refetch } = useResource(records);
  const status = useMemo<AppStatus>(() => {
    if (isError) return { level: 'unavailable', summary: 'Could not read the record list', dataUpdatedAt: updatedAt };
    if (data === undefined) return { level: 'initializing', summary: 'Loading records' };
    return { level: 'ready', summary: data === 1 ? '1 record' : data + ' records', dataUpdatedAt: updatedAt };
  }, [data, isError, updatedAt]);

  useEffect(() => shell.setStatus(status), [shell, status]);
  return { status, refresh: refetch };
}

export default function Monitor({ shell }: ScopeAppProps) {
  useAppHealth(shell);
  return null;
}
