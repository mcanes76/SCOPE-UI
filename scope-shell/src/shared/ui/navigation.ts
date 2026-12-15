/** Return null for unrelated keys so the browser keeps its normal behavior. */
export function nextIndex(key: string, index: number, count: number, axis: 'horizontal' | 'vertical') {
  if (!count) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === (axis === 'horizontal' ? 'ArrowRight' : 'ArrowDown')) return (index + 1) % count;
  if (key === (axis === 'horizontal' ? 'ArrowLeft' : 'ArrowUp')) return index <= 0 ? count - 1 : index - 1;
  return null;
}
