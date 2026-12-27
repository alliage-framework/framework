# Alliage Cache

Keeps the result of what is slow or expensive, in a store you choose: the memory of the process by default, anything else through a store of your own.

## Dependencies

- [@alliage/di](../di)
- [@alliage/lifecycle](../lifecycle)
- [@alliage/config-loader](../config-loader)
- [@alliage/module-installer](../module-installer)
- [@alliage/logger](../logger)

## Installation

```bash
# Using yarn
yarn add @alliage/cache

# Using npm
npm install @alliage/cache
```

## Registration

If you've already installed [@alliage/module-installer](../module-installer), simply run:

```bash
$(npm bin)/alliage-scripts install @alliage/cache
```

Otherwise, update your `alliage-modules.json` file by adding this to the bottom, and create [`config/cache.yaml`](#configuration):

```json
{
  // ... other modules
  "@alliage/cache": {
    "module": "@alliage/cache",
    "deps": [
      "@alliage/config-loader",
      "@alliage/di",
      "@alliage/lifecycle",
      "@alliage/module-installer",
      "@alliage/logger"
    ],
    "envs": []
  }
}
```

## Usage

A service asks for the `Cache`:

```ts
import { Cache } from '@alliage/cache';
import { instanceOf } from '@alliage/di';
import { Service } from '@alliage/service-loader';

@Service('user_repository', [instanceOf(Cache), instanceOf(Database)])
export default class UserRepository {
  constructor(
    private cache: Cache,
    private database: Database,
  ) {}

  find(id: string) {
    // Read from the cache, or from the database and then cached for a minute
    return this.cache.getOrSet(`user:${id}`, () => this.database.findUser(id), { ttl: 60000 });
  }

  async rename(id: string, name: string) {
    await this.database.renameUser(id, name);
    await this.cache.delete(`user:${id}`);
  }
}
```

In the TypeScript code of an application, `service('cache')` works as well and is typed as `Cache` ([typed names](../di#typed-names)).

### `Cache`

| Method | |
|---|---|
| `get<T>(key)` | The value cached under the key, `undefined` when there is none or when it has expired. |
| `set(key, value, { ttl }?)` | Caches a value. |
| `getOrSet<T>(key, factory, { ttl }?)` | The value cached under the key or, when there is none, what `factory` returns, which is then cached. |
| `delete(key)` | Removes an entry. |
| `clear()` | Removes every entry of the store. |

All of them return a promise.

- **A TTL is a number of milliseconds.** Without one, `set` uses the [`ttl` of the configuration](#configuration); without that either, the entry does not expire. Pass `Infinity` for an entry that must not expire whatever the configuration says. Anything that is not a positive number is refused.
- **`undefined` is not a value**: it is what `get` answers for a missing key. `set` refuses it, and a `factory` that returns it caches nothing, so that it is called again the next time. Cache `null` for "nothing was found".
- **A value is copied when it is cached and each time it is read**, so what you do to an object afterwards never changes what is cached. It must therefore be made of what the [structured clone algorithm](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Structured_clone_algorithm) handles — plain objects, arrays, strings, numbers, booleans, `null`, dates, maps, sets, buffers — and not of functions or of instances of your classes, which come back as plain objects. A store that keeps the entries elsewhere has the same needs: write for them and your code works with any store.
- **`getOrSet` runs the factory once** for all those that ask for the same key while it runs: a hundred requests arriving on a cold cache make one query, not a hundred. This holds within one process. When the factory throws, they all get its error and nothing is cached.
- **Keys are shared by the whole application.** Prefix them with what they are about (`user:42`, `report:2024-06`).

## Configuration

`config/cache.yaml`:

```yaml
store: memory
ttl: 60000
memory:
  maxEntries: 1000
```

| Option | | |
|---|---|---|
| `store` | required | Name of the [store](#stores) the entries are kept in. |
| `ttl` | optional | How long an entry is kept when `set` is not given a TTL, in milliseconds. Without it, such an entry does not expire. |
| `memory.maxEntries` | required | Number of entries the `memory` store keeps: above it, it forgets the one that has not been used for the longest. |

Every value can come from an [environment variable](../config-loader): `store: "$(CACHE_STORE?memory)"`.

## Stores

### `memory`

Keeps the entries in the memory of the process. There is nothing to install, which makes it right for development, for tests and for an application that runs as a single process. Mind what it means otherwise:

- each process has its own entries: two instances of the application do not see what the other cached, nor what it deleted;
- nothing is left after a restart;
- it is bounded by a number of entries (`memory.maxEntries`), not by their size.

### Writing a store

A store is a service that extends `AbstractCacheStore`. The one whose `getName()` is the `store` of the configuration is used; an unknown name is an error that lists the available ones.

```ts
import { AbstractCacheStore } from '@alliage/cache';
import { instanceOf } from '@alliage/di';
import { Service } from '@alliage/service-loader';

@Service('redis_cache_store', [instanceOf(RedisClient)])
export default class RedisCacheStore extends AbstractCacheStore {
  constructor(private redis: RedisClient) {
    super();
  }

  getName() {
    return 'redis';
  }

  async get(key: string) {
    const value = await this.redis.get(key);
    // `undefined` for an entry that does not exist or has expired
    return value === null ? undefined : JSON.parse(value);
  }

  async set(key: string, value: unknown, ttl?: number) {
    // `ttl` is in milliseconds; without it, the entry does not expire
    await this.redis.set(key, JSON.stringify(value), ttl === undefined ? {} : { PX: ttl });
  }

  async delete(key: string) {
    await this.redis.del(key);
  }

  async clear() {
    await this.redis.flushDb();
  }
}
```

```yaml
# config/cache.yaml
store: redis
```

A store only stores. The default TTL, the events and the computations in progress are the `Cache`'s, so they are the same whatever the store.

## Events

| Event | Name | |
|---|---|---|
| `CacheHitEvent` | `@cache/CACHE_EVENTS/HIT` | `get` found a value. |
| `CacheMissEvent` | `@cache/CACHE_EVENTS/MISS` | `get` found nothing. |
| `CachePreSetEvent` | `@cache/CACHE_EVENTS/PRE_SET` | A value is about to be cached. |
| `CachePostSetEvent` | `@cache/CACHE_EVENTS/POST_SET` | A value was cached. |
| `CachePostDeleteEvent` | `@cache/CACHE_EVENTS/POST_DELETE` | An entry was removed. |
| `CachePostClearEvent` | `@cache/CACHE_EVENTS/POST_CLEAR` | The store was emptied. |

`getOrSet` goes through `get` and `set`, and emits their events.

#### CacheHitEvent

- `getKey(): string`
- `getValue(): unknown` - The value read from the store
- `setValue(value: unknown): this` - Replaces the value `get` returns

#### CacheMissEvent, CachePostDeleteEvent

- `getKey(): string`

#### CachePreSetEvent

- `getKey(): string`
- `getValue(): unknown`
- `setValue(value: unknown): this` - Replaces the value that is cached
- `getTtl(): number | undefined` - In milliseconds; `undefined` for an entry that does not expire
- `setTtl(ttl: number | undefined): this` - Changes how long the entry is kept

#### CachePostSetEvent

- `getKey(): string`
- `getValue(): unknown` - The value that was cached
- `getTtl(): number | undefined`

#### CachePostClearEvent

- `getStore(): string` - Name of the store that was emptied

For example, to count what the cache saves:

```ts
import { CacheHitEvent, CacheMissEvent } from '@alliage/cache';
import { instanceOf } from '@alliage/di';
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

@Service('cache_metrics', [instanceOf(Metrics)])
export default class CacheMetrics extends AbstractEventsListener {
  constructor(private metrics: Metrics) {
    super();
  }

  getEventHandlers() {
    return [on(CacheHitEvent, this.handleHit), on(CacheMissEvent, this.handleMiss)];
  }

  handleHit = () => {
    this.metrics.increment('cache.hit');
  };

  handleMiss = () => {
    this.metrics.increment('cache.miss');
  };
}
```

## Logs

Under the `cache` scope, the module logs the store it uses (`Cache store selected`, `debug`), once. It logs nothing about an entry: a key often holds what identifies a user or a request. Listen to the [events](#events) to follow what the cache does.
