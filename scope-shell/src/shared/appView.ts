import { useLayoutEffect, useRef } from 'react';

export interface AppViewSnapshot {
  state: unknown;
  busy?: boolean;
  dirty?: boolean;
}

export type CaptureAppView = () => AppViewSnapshot;

export interface AppViewTransfer {
  initialState: unknown;
  register(capture: CaptureAppView): () => void;
  onChange?(): void;
}

export function useAppView(transfer: AppViewTransfer | undefined, capture: CaptureAppView) {
  const latest = useRef(capture);
  useLayoutEffect(() => {
    latest.current = capture;
    transfer?.onChange?.();
  });
  useLayoutEffect(() => transfer?.register(() => latest.current()), [transfer]);
}
