import { Cache } from '@alliage/cache';
import { instanceOf } from '@alliage/di';
import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

/**
 * Uses the cache as an application does, and writes what it got
 */
@Service('cache_process', [instanceOf(Cache)])
export default class CacheProcess extends AbstractProcess {
  constructor(private cache: Cache) {
    super();
  }

  getName() {
    return 'cache';
  }

  async execute() {
    let computations = 0;
    const findUser = async () => {
      computations += 1;
      return { name: 'Jane' };
    };

    await this.cache.set('greeting', 'hello');
    await this.cache.set('deleted', 'value');
    await this.cache.delete('deleted');

    process.stdout.write(
      `${JSON.stringify({
        greeting: await this.cache.get('greeting'),
        deleted: await this.cache.get('deleted') ?? null,
        users: [
          await this.cache.getOrSet('user', findUser, { ttl: 1000 }),
          await this.cache.getOrSet('user', findUser, { ttl: 1000 }),
        ],
        computations,
      })}\n`,
    );
    return true;
  }
}
