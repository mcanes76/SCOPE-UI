import { useState } from 'react';

/** Latch the first visit for the lifetime of this keyed component. */
export function useVisited(active: boolean) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  return active || visited;
}
