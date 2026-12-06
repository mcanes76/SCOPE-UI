import { useState } from 'react';

export function useApiMutation<TInput, TResult>(write: (input: TInput) => Promise<TResult>) {
  const [pending, setPending] = useState(0);

  async function mutateAsync(input: TInput): Promise<TResult> {
    setPending((count) => count + 1);
    try {
      return await write(input);
    } finally {
      setPending((count) => count - 1);
    }
  }

  return { mutateAsync, isPending: pending > 0 };
}
