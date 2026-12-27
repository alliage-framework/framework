export class UnknownThrottlerStorageError extends Error {
  constructor(name: string, available: string[]) {
    super(
      `Unknown throttler storage "${name}". Available storages: ${available.join(', ')}. Please check the "storage" option of "config/throttler.yaml"`,
    );
  }
}
