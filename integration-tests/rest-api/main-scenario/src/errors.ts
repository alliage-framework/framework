/**
 * An error of the application, which knows nothing of HTTP: a listener says how it is answered
 */
export class MaintenanceError extends Error {
  constructor(public retryAfter: number) {
    super('The warehouse is closed for maintenance');
  }
}
