import fs from 'fs';
import type { Sandbox } from '@alliage/sandbox';

type Script = 'install' | 'build' | 'run';

/**
 * Runs a script of the sandboxed application to its end and returns what it wrote and its exit
 * code. It waits for the streams to be closed, which `waitCompletion()` does not.
 */
export async function execute(
  sandbox: Sandbox,
  script: Script,
  args: string[],
  env: Record<string, string> = {},
) {
  const { process: child } = sandbox[script](args, { env });
  let stdout = '';
  let stderr = '';
  child.stdout!.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr!.on('data', (chunk) => {
    stderr += chunk;
  });
  await new Promise((resolve) => {
    child.on('close', resolve);
  });
  return { stdout, stderr, exitCode: child.exitCode };
}

/**
 * The lines written by the `trace()` helper of a scenario, in order
 */
export function traces(output: string) {
  return output
    .split('\n')
    .filter((line) => line.startsWith('[trace] '))
    .map((line) => line.slice('[trace] '.length));
}

/**
 * Replaces a file of the sandboxed application (or removes it, with `null`) while the callback
 * runs, then puts it back as it was
 */
export async function withFile(
  sandbox: Sandbox,
  file: string,
  content: string | null,
  callback: () => Promise<void>,
) {
  const filePath = `${sandbox.getPath()}/${file}`;
  const original = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
  const restore = (previous: string | Buffer | null) =>
    previous === null ? fs.rmSync(filePath, { force: true }) : fs.writeFileSync(filePath, previous);

  restore(content);
  try {
    await callback();
  } finally {
    restore(original);
  }
}
