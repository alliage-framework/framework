/**
 * Writes what happens to stdout, for the tests asserting on the order of things
 */
export function trace(message: string) {
  if (process.env.APP_TRACE) {
    process.stdout.write(`[trace] ${message}\n`);
  }
}
