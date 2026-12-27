import { MemoryCacheStore } from '@alliage/cache';
import { Service } from '@alliage/service-loader';

/**
 * A store of the application: it keeps the entries as the memory store does, and writes
 * what it is asked to store
 */
@Service('recording_store')
export default class RecordingStore extends MemoryCacheStore {
  constructor() {
    super(10);
  }

  getName() {
    return 'recording';
  }

  set(key: string, value: unknown, ttl?: number) {
    process.stdout.write(`[store] ${key} for ${ttl}ms\n`);
    super.set(key, value, ttl);
  }
}
