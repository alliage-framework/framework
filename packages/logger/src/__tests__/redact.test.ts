import { describe, it, expect } from 'vitest';

import { redact, REDACTED } from '../redact';

describe('logger/redact', () => {
  it('should hide what is at the path, in a copy', () => {
    const fields = { user: { name: 'ada', password: 'secret' }, orderId: 1 };

    expect(redact(fields, ['user', 'password'])).toEqual({
      user: { name: 'ada', password: REDACTED },
      orderId: 1,
    });
    expect(fields.user.password).toEqual('secret');
  });

  it('should hide a whole value', () => {
    expect(redact({ token: { value: 'secret' }, other: 1 }, ['token'])).toEqual({
      token: REDACTED,
      other: 1,
    });
  });

  it('should return the value itself when nothing is at the path', () => {
    const fields = { user: 'ada', list: [1], nothing: null };

    expect(redact(fields, ['password'])).toBe(fields);
    expect(redact(fields, ['user', 'password'])).toEqual(fields);
    expect(redact(fields, ['nothing', 'password'])).toEqual(fields);
    expect(redact({}, ['*', 'password'])).toEqual({});
  });

  it('should take "*" for every key of a level, the items of an array included', () => {
    expect(
      redact({ first: { password: 'a', name: 'x' }, second: { password: 'b' }, third: 3 }, [
        '*',
        'password',
      ]),
    ).toEqual({
      first: { password: REDACTED, name: 'x' },
      second: { password: REDACTED },
      third: 3,
    });
    expect(
      redact({ users: [{ password: 'a' }, { password: 'b' }] }, ['users', '*', 'password']),
    ).toEqual({
      users: [{ password: REDACTED }, { password: REDACTED }],
    });
    expect(redact({ headers: { a: 1, b: 2 } }, ['headers', '*'])).toEqual({
      headers: { a: REDACTED, b: REDACTED },
    });
  });

  it('should keep an error an error', () => {
    const error = Object.assign(new Error('Request failed'), { config: { token: 'secret' } });

    const { error: redacted } = redact({ error }, ['error', 'config', 'token']);

    expect(redacted).toBeInstanceOf(Error);
    expect(redacted).not.toBe(error);
    expect(redacted.message).toEqual('Request failed');
    expect(redacted.stack).toEqual(error.stack);
    expect(redacted.config).toEqual({ token: REDACTED });
    // Only what could be listed before can be listed after
    expect(Object.keys(redacted)).toEqual(['config']);
    expect(error.config.token).toEqual('secret');
  });
});
