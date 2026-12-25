import readline from 'node:readline/promises';
import { describe, it, expect, afterEach, vi } from 'vitest';

import { createConfirm } from '../confirm';
import { capture } from './helpers';

describe('module-installer/confirm', () => {
  describe('#createConfirm', () => {
    const isTTY = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };
    const setTerminal = (stdin: boolean, stdout: boolean) => {
      process.stdin.isTTY = stdin;
      process.stdout.isTTY = stdout;
    };

    afterEach(() => {
      setTerminal(isTTY.stdin, isTTY.stdout);
      vi.restoreAllMocks();
    });

    it('should give the answer chosen beforehand, and say so', async () => {
      setTerminal(true, true);
      const stdout = capture('stdout');

      expect(await createConfirm(true)('Overwrite?')).toBe(true);
      expect(await createConfirm(false)('Remove?')).toBe(false);
      expect(stdout.output).toEqual('Overwrite? yes\nRemove? no\n');
    });

    it('should refuse when there is no terminal to ask', async () => {
      const stdout = capture('stdout');

      setTerminal(false, true);
      expect(await createConfirm()('Overwrite?')).toBe(false);
      setTerminal(true, false);
      expect(await createConfirm()('Overwrite?')).toBe(false);

      expect(stdout.output).toEqual(
        'Overwrite? no (no terminal to ask: use --yes or --no)\n'.repeat(2),
      );
    });

    it('should ask on the terminal, and only take a yes for a yes', async () => {
      setTerminal(true, true);
      const question = vi.fn<(question: string) => Promise<string>>();
      const close = vi.fn();
      vi.spyOn(readline, 'createInterface').mockReturnValue({
        question,
        close,
      } as unknown as readline.Interface);
      const confirm = createConfirm();

      for (const [answer, expected] of [
        ['y', true],
        [' YES\n', true],
        ['', false],
        ['no', false],
        ['yep', false],
      ] as const) {
        question.mockResolvedValueOnce(answer);
        expect(await confirm('Overwrite?')).toBe(expected);
      }

      expect(question).toHaveBeenCalledWith('Overwrite? [y/N] ');
      expect(close).toHaveBeenCalledTimes(5);
    });
  });
});
