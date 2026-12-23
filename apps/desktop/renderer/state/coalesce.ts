/**
 * Runs `run` one call at a time. A call made while one is running is answered
 * by a single further run that starts after it, so what the last caller
 * wanted to see is always read. Every caller's promise settles after the run
 * that answers it.
 */
export function coalesce(run: () => Promise<void>): () => Promise<void> {
  let current: Promise<void> | null = null;
  let again = false;
  return () => {
    if (current) {
      again = true;
      return current;
    }
    current = (async () => {
      try {
        do {
          again = false;
          try {
            await run();
          } catch (error) {
            // A failure is replaced by the run that was asked for meanwhile.
            if (!again) throw error;
          }
        } while (again);
      } finally {
        current = null;
      }
    })();
    return current;
  };
}
