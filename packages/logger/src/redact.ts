export const REDACTED = '[REDACTED]';

/**
 * Replaces what is at `path` (keys, or `*` for every key of a level) and
 * returns a copy: the objects that were logged still belong to the application
 */
export function redact<T>(value: T, [key, ...rest]: string[]): T {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const keys = key === '*' ? Object.keys(value) : key in value ? [key] : [];
  if (keys.length === 0) {
    return value;
  }
  // The prototype and the hidden properties are kept: an error stays an error. Their values
  // are read from the original, which is the only one that can tell its stack
  const copy = Array.isArray(value) ? [...value] : Object.create(Object.getPrototypeOf(value));
  if (!Array.isArray(value)) {
    Object.getOwnPropertyNames(value).forEach((name) => {
      Object.defineProperty(copy, name, {
        value: (value as Record<string, unknown>)[name],
        enumerable: Object.prototype.propertyIsEnumerable.call(value, name),
        writable: true,
        configurable: true,
      });
    });
  }
  keys.forEach((name) => {
    copy[name] = rest.length > 0 ? redact(copy[name], rest) : REDACTED;
  });
  return copy;
}
