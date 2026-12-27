---
name: modules-cache
description: 'The cache module: the Cache service and what it owns (default TTL, events, computations in progress), stores selected by name, the memory store and why it copies values, what undefined means, why nothing is logged about an entry.'
---

# Cache

`packages/cache`. A key-value cache for any application, web or not: it
depends on nothing above `logger`, so that a CLI application can use it
without installing a web server. Caching HTTP responses is another module's
job, built on this one:
[`response-cache`](/.agents/context/web/response-cache.md). Public API: `packages/cache/README.md`.

## Two layers

| | Role |
|---|---|
| `Cache` (`src/cache.ts`, service `cache`) | what applications and modules inject: `get`, `set`, `getOrSet`, `delete`, `clear` |
| `AbstractCacheStore` (`src/store/`) | where the entries are: `getName()`, `get`, `set(key, value, ttl?)`, `delete`, `clear` |

**A store only stores.** The default TTL, the validation of what is cached,
the events and the computations in progress are in `Cache`, so that they are
the same with every store and a store is five methods nobody can get subtly
wrong — the split the [web server](/.agents/context/web/webserver.md#the-adapter-contract)
makes with its adapters. A new need of the cache is met in `Cache`, not by a
new duty of the stores.

The store is **selected by name**: `Cache` takes
`allInstancesOf(AbstractCacheStore)` and keeps the one whose `getName()` is
the `store` of `config/cache.yaml`, as the builder picks its tasks. An unknown
name throws `UnknownCacheStoreError`, which lists the available ones. It is
not `instanceOf(AbstractCacheStore)`: the module registers the memory store
itself, so a second store would make that lookup ambiguous, and the
configuration could not choose per environment.

The selection happens in the constructor, hence when the service is first
requested, not at startup: an application that never uses the cache does not
fail on its configuration.

## What is easy to break

- **`undefined` means "no entry"**, for a store (`get`) and for `Cache.get`.
  So it cannot be cached: `set` refuses it (after `PRE_SET`, whose listeners
  may have replaced the value), and `getOrSet` caches nothing when the factory
  returns it. `null`, `0`, `''` and `false` are values.
- **TTLs are milliseconds**, like every duration here. `set` falls back to the
  `ttl` of the configuration, and to no expiry without it; a store receives
  `undefined` for an entry that does not expire. `Infinity` is how a caller
  asks for no expiry despite the configuration. Anything else that is not a
  positive number is refused: a TTL of `0` or `NaN` would be an entry that is
  stored and never found.
- **The memory store copies values** (`structuredClone`) on `set` and on
  `get`. Without it, changing an object after caching it — or after reading
  it — changes what the next reader gets, which a remote store never does: the
  code would work in development and break with Redis, or the other way
  round.
- **The memory store is an LRU bounded by a number of entries**
  (`memory.maxEntries`), with no timer: an expired entry is removed when it is
  read, or pushed out by newer ones. A `Map` keeps its keys in insertion
  order, so "used" is "deleted and inserted again" and the least recently
  used entry is the first key.
- **`getOrSet` shares a computation in progress** between the callers of one
  key, in a map of promises emptied when each settles. It is per process, and
  not a lock: two instances of the application compute twice. A caller that
  joins gets the value the factory returned, not a copy read from the store.
- **An error of the store is not caught**: it reaches the caller. A cache that
  silently stops caching hides an outage until the load it was absorbing
  arrives.

## Events

`src/events.ts`, named `@cache/CACHE_EVENTS/…`: `HIT` (writable `value`),
`MISS`, `PRE_SET` (writable `value` and `ttl`), `POST_SET`, `POST_DELETE`,
`POST_CLEAR`. `getOrSet` goes through `get` and `set`, so it emits theirs and
has none of its own. `HIT` and `PRE_SET` are writable as a pair: what a
listener does to a value before it is stored (wrapping, encrypting) it can
undo when it is read.

## Logs

Scope `cache`: `Cache store selected` (`debug`), once. **Nothing per entry**:
a key commonly holds what identifies a user or a request (the query string of
a URL, for a cached response), which the
[logging rules](/.agents/context/modules/logging.md#writing-logs-in-a-module)
keep out of the logs. The events are how an application counts hits and
misses.

## Tests

- Unit: `Cache` against a store with asynchronous methods and a real
  `EventManager`; the memory store with fake timers.
- `packages/cache/integration-tests`: the installation (the default file is
  the one a real application starts with), a process using the cache, a store
  of the application selected by the configuration, an unknown store.

## Related

- [modules/configuration.md](/.agents/context/modules/configuration.md)
- [modules/dependency-injection.md](/.agents/context/modules/dependency-injection.md)
- [modules/lifecycle-events.md](/.agents/context/modules/lifecycle-events.md)
