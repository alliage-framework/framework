import fs from 'fs';
import os from 'os';
import path from 'path';

type Files = Record<string, string | object>;

/**
 * A project in a temporary directory, which becomes the working directory: the installer reads
 * and writes its files, and resolves its packages, from there. A file given as an object is
 * written as JSON.
 */
export function createProject(files: Files = {}) {
  const previous = process.cwd();
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'alliage-module-installer-')));

  const project = {
    root,
    write(file: string, content: string | object) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(
        path.join(root, file),
        typeof content === 'string' ? content : JSON.stringify(content),
      );
    },
    read: (file: string) => fs.readFileSync(path.join(root, file), 'utf8'),
    readJson: (file: string) => JSON.parse(project.read(file)),
    exists: (file: string) => fs.existsSync(path.join(root, file)),
    clear() {
      process.chdir(previous);
      fs.rmSync(root, { recursive: true, force: true });
    },
  };

  Object.entries(files).forEach(([file, content]) => project.write(file, content));
  process.chdir(root);
  return project;
}

/** What was written on a stream of the process, which stays silent meanwhile */
export function capture(stream: 'stdout' | 'stderr') {
  let output = '';
  const spy = vi.spyOn(process[stream], 'write').mockImplementation((chunk) => {
    output += chunk;
    return true;
  });
  return {
    get output() {
      return output;
    },
    restore: () => spy.mockRestore(),
  };
}
