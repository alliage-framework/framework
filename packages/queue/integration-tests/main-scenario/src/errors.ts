/**
 * What a provider answers when it is asked too much: it says when to come back
 */
export class RateLimitedError extends Error {
  constructor(public retryAfter: number) {
    super('Too many reports');
  }
}
