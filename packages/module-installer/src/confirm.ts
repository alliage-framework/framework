import readline from 'node:readline/promises';

/** Asks a yes/no question about something that cannot be undone */
export type Confirm = (question: string) => Promise<boolean>;

/**
 * `answer` is the one given beforehand, with `--yes` or `--no`. Without it the question is asked
 * on the terminal, and answered "no" when there is none (a `postinstall` script, the CI): nothing
 * is ever overwritten or removed without somebody saying so.
 */
export function createConfirm(answer?: boolean): Confirm {
  return async (question) => {
    if (answer !== undefined || !process.stdin.isTTY || !process.stdout.isTTY) {
      process.stdout.write(
        `${question} ${answer ? 'yes' : 'no'}${answer === undefined ? ' (no terminal to ask: use --yes or --no)' : ''}\n`,
      );
      return answer ?? false;
    }
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      return /^y(es)?$/i.test((await prompt.question(`${question} [y/N] `)).trim());
    } finally {
      prompt.close();
    }
  };
}
