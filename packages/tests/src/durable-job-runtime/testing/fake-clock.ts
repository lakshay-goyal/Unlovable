/** A clock tests move by hand. */
/** A clock tests move by hand. */
import type { Clock } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class FakeClock implements Clock {
  private current: Date;

  constructor(start: Date = new Date('2026-01-01T00:00:00.000Z')) {
    this.current = new Date(start);
  }

  now(): Date {
    return new Date(this.current);
  }

  advanceByMilliseconds(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }

  setNow(date: Date): void {
    this.current = new Date(date);
  }
}
