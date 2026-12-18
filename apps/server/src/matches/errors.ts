import type { ErrorCode } from '@golu/shared';

/** Expected, client-visible failure. Thrown inside service transactions to roll back. */
export class ServiceError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly reason?: string,
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}
