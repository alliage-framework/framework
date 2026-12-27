export class UnknownCacheStoreError extends Error {
  constructor(name: string, available: string[]) {
    super(
      `Unknown cache store "${name}". Available stores: ${available.join(', ')}. Please check the "store" option of "config/cache.yaml"`,
    );
  }
}
