import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import { JobSchema, defineJob, validateJobData } from '../definition';
import { InvalidJobDataError } from '../errors';

describe('queue/definition', () => {
  describe('defineJob', () => {
    it('should return the definition it is given', () => {
      const definition = { queue: 'emails', name: 'welcome', data: z.object({ to: z.string() }) };

      expect(defineJob(definition)).toBe(definition);
    });
  });

  describe('validateJobData', () => {
    const target = (data: JobSchema) => ({ queue: 'emails', name: 'welcome', data });

    it('should return what the schema makes of the data', async () => {
      const schema = z.object({ to: z.string(), at: z.coerce.date() });

      expect(
        await validateJobData(target(schema), { to: 'jane', at: '1970-01-01T00:00:00.000Z', extra: 1 }),
      ).toEqual({ to: 'jane', at: new Date(0) });
    });

    it('should wait for a schema that validates asynchronously', async () => {
      const schema = z.string().refine(async (value) => value !== 'taken', 'Already taken');

      expect(await validateJobData(target(schema), 'free')).toEqual('free');
      await expect(validateJobData(target(schema), 'taken')).rejects.toThrow('Already taken');
    });

    it('should fail with where the data is wrong, and never with the data', async () => {
      const schema = z.object({ to: z.string(), tags: z.array(z.object({ label: z.string() })) });
      const error = await validateJobData(target(schema), {
        to: 'jane',
        tags: [{ label: 'a' }, { label: 'secret-value-that-is-a-number', id: 1 }, { label: 42 }],
      }).catch((thrown) => thrown);

      expect(error).toBeInstanceOf(InvalidJobDataError);
      expect(error.issues).toEqual([
        { path: 'tags.2.label', message: 'Invalid input: expected string, received number' },
      ]);
      expect(error.message).not.toContain('secret');
    });

    it('should read the path of an issue whatever the form of its segments, or without one', async () => {
      // What Standard Schema allows: a key, an object holding one, or no path at all
      const schema: JobSchema = {
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: () => ({
            issues: [
              { message: 'Wrong', path: ['items', { key: 0 }, { key: 'name' }] },
              { message: 'Not an object' },
            ],
          }),
        },
      };
      const error = await validateJobData(target(schema), null).catch((thrown) => thrown);

      expect(error.issues).toEqual([
        { path: 'items.0.name', message: 'Wrong' },
        { path: '', message: 'Not an object' },
      ]);
    });
  });
});
