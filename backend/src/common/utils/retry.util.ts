/**
 * Bounded retry helper for PostgreSQL transient serialization/deadlock errors
 * (SQLSTATE 40001 serialization_failure, 40P01 deadlock_detected).
 */
export async function withPgRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 4,
  baseDelayMs = 25,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err: any) {
      attempt++;
      const message = String(err?.message ?? '');
      const code = err?.code ?? err?.meta?.code;
      const isRetryable =
        code === 'P2034' ||
        code === '40001' ||
        code === '40P01' ||
        message.includes('40001') ||
        message.includes('40P01') ||
        message.includes('deadlock detected') ||
        message.includes('could not serialize access');

      if (!isRetryable || attempt >= maxAttempts) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 25);
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt + jitter));
    }
  }
}
