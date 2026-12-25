import { describe, it, expect } from 'vitest';

import { CONFIG_NAME, config, schema } from '../config';

describe('logger/config', () => {
  it('should be the configuration of config/logger.yaml', () => {
    expect(CONFIG_NAME).toEqual('logger');
    expect(config.name).toEqual(CONFIG_NAME);
    expect(config.schema).toBe(schema);
  });

  it('should log from "info" on the console by default', () => {
    expect(schema.parse({})).toEqual({
      level: 'info',
      scopes: {},
      fields: {},
      redact: [],
      transports: [{ type: 'console' }],
    });
  });

  it('should accept a complete configuration and keep what belongs to the transports', () => {
    const value = {
      level: 'silent',
      scopes: { webserver: 'warn', 'rest-api.validation': 'trace' },
      fields: { service: 'shop', version: 2 },
      redact: ['request.headers.authorization', '*.password'],
      transports: [
        { type: 'console', format: 'pretty', stream: 'stdout' },
        {
          type: 'file',
          path: 'var/log/app.log',
          level: 'debug',
          scopes: { only: ['app'], except: ['app.orders'] },
        },
        { type: 'custom', anything: { goes: true } },
      ],
    };

    expect(schema.parse(value)).toEqual(value);
  });

  it('should reject unknown keys, levels and scope filters', () => {
    expect(schema.safeParse({ levels: 'info' }).success).toBe(false);
    expect(schema.safeParse({ level: 'verbose' }).success).toBe(false);
    expect(schema.safeParse({ scopes: { app: 'verbose' } }).success).toBe(false);
    expect(schema.safeParse({ redact: 'password' }).success).toBe(false);
    expect(schema.safeParse({ transports: [{ format: 'json' }] }).success).toBe(false);
    expect(schema.safeParse({ transports: [{ type: 'console', level: 'verbose' }] }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ transports: [{ type: 'console', scopes: { include: ['app'] } }] }).success,
    ).toBe(false);
  });
});
