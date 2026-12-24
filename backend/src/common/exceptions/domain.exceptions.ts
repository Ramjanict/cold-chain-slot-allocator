import { ConflictException, UnprocessableEntityException } from '@nestjs/common';

export class InsufficientCapacityException extends ConflictException {
  constructor(message: string, details?: Record<string, unknown>) {
    super({
      statusCode: 409,
      code: 'INSUFFICIENT_CAPACITY',
      message,
      details,
    });
  }
}

export class IdempotencyConflictException extends ConflictException {
  constructor(message: string, code = 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD') {
    super({
      statusCode: 409,
      code,
      message,
    });
  }
}

export class RescuePlanConflictException extends ConflictException {
  constructor(message: string, details?: Record<string, unknown>) {
    super({
      statusCode: 409,
      code: 'RESCUE_PLAN_CONFLICT',
      message,
      details,
    });
  }
}

export class JourneyOverlapException extends ConflictException {
  constructor(message: string, details?: Record<string, unknown>) {
    super({
      statusCode: 409,
      code: 'JOURNEY_OVERLAP_CONFLICT',
      message,
      details,
    });
  }
}

export class DeterministicValidationException extends UnprocessableEntityException {
  constructor(message: string, violations: string[]) {
    super({
      statusCode: 422,
      code: 'DETERMINISTIC_VALIDATION_FAILED',
      message,
      violations,
    });
  }
}
