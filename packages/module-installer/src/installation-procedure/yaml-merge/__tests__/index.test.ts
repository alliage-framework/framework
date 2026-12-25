import { createHash } from 'crypto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { YamlMergeInstallationProcedure, YamlMergeState } from '..';
import { MODULE_TYPE } from '../../../schemas/manifest';
import { capture, createProject } from '../../../__tests__/helpers';

const md5 = (fragment: object) => createHash('md5').update(JSON.stringify(fragment)).digest('hex');

const BUILDER = `# yaml-language-server: $schema=../node_modules/@alliage/builder/dist/schemas/builder.json
tasks: []
`;
const TASK = { name: 'typescript', params: { projectPath: './tsconfig.json' } };

describe('module-installer/installation-procedures/yaml-merge', () => {
  describe('YamlMergeInstallationProcedure', () => {
    let project: ReturnType<typeof createProject>;
    let stdout: ReturnType<typeof capture>;
    const procedure = new YamlMergeInstallationProcedure();
    const confirm = vi.fn<(question: string) => Promise<boolean>>();

    const manifest = (mergeYaml?: Record<string, Record<string, unknown>>) => ({
      type: MODULE_TYPE.MODULE,
      dependencies: [],
      installationProcedures: { mergeYaml } as { mergeYaml?: Record<string, Record<string, never>> },
    });
    const proceed = (mergeYaml?: Record<string, Record<string, unknown>>, state?: YamlMergeState) =>
      procedure.proceed(manifest(mergeYaml), '/module', { state, confirm });
    const revert = (mergeYaml?: Record<string, Record<string, unknown>>, state?: YamlMergeState) =>
      procedure.revert(manifest(mergeYaml), '/module', { state, confirm });

    beforeEach(() => {
      project = createProject({ 'config/builder.yaml': BUILDER });
      stdout = capture('stdout');
    });

    afterEach(() => {
      project.clear();
      vi.restoreAllMocks();
      vi.resetAllMocks();
    });

    describe('#getName', () => {
      it('should return the name of the procedure', () => {
        expect(procedure.getName()).toEqual('mergeYaml');
      });
    });

    describe('#getParamsSchema', () => {
      it('should accept fragments for YAML files of the project only', () => {
        const schema = procedure.getParamsSchema();

        expect(schema.safeParse({ 'config/builder.yaml': { tasks: [TASK] } }).success).toBe(true);
        expect(schema.safeParse({ 'config/builder.yml': {} }).success).toBe(true);
        expect(schema.safeParse({ 'package.json': { scripts: {} } }).success).toBe(false);
        expect(schema.safeParse({ '../config/builder.yaml': {} }).success).toBe(false);
        expect(schema.safeParse({ '/etc/builder.yaml': {} }).success).toBe(false);
        expect(schema.safeParse({ 'config/builder.yaml': [TASK] }).success).toBe(false);
        expect(schema.safeParse({ 'config/builder.yaml': { run: () => {} } }).success).toBe(false);
      });
    });

    describe('#proceed', () => {
      it('should add what is missing and leave the rest as it is written', async () => {
        project.write(
          'config/app.yaml',
          `# The application
name: 'app' # its name
server:
  port: 8080
plugins:
  - first
empty:
`,
        );
        const fragment = {
          name: 'app',
          server: { port: 8080, host: 'localhost' },
          plugins: ['first', 'second'],
          empty: { now: 'filled' },
          added: { deeply: [1] },
        };

        const state = await proceed({ 'config/app.yaml': fragment });

        expect(project.read('config/app.yaml')).toEqual(`# The application
name: 'app' # its name
server:
  port: 8080
  host: localhost
plugins:
  - first
  - second
empty:
  now: filled
added:
  deeply:
    - 1
`);
        expect(state).toEqual({ 'config/app.yaml': { hash: md5(fragment), replaced: [] } });
        expect(stdout.output).toEqual('Update config/app.yaml\n');
        expect(confirm).not.toHaveBeenCalled();
      });

      it('should add the items of a list on their own lines when the list is written as empty', async () => {
        await proceed({ 'config/builder.yaml': { tasks: [TASK] } });

        expect(project.read('config/builder.yaml')).toEqual(`# yaml-language-server: $schema=../node_modules/@alliage/builder/dist/schemas/builder.json
tasks:
  - name: typescript
    params:
      projectPath: ./tsconfig.json
`);
      });

      it('should fill an empty file', async () => {
        project.write('config/empty.yaml', '');

        await proceed({ 'config/empty.yaml': { tasks: [TASK] } });

        expect(project.read('config/empty.yaml')).toEqual(
          'tasks:\n  - name: typescript\n    params:\n      projectPath: ./tsconfig.json\n',
        );
      });

      it('should not write a file that already holds the fragment', async () => {
        // Written in a way that would not come back as it is
        const content = "tasks: [\n  { name: 'typescript', params: { projectPath: './tsconfig.json' } }\n]";
        project.write('config/builder.yaml', content);

        const state = await proceed({ 'config/builder.yaml': { tasks: [TASK] } });

        expect(project.read('config/builder.yaml')).toEqual(content);
        expect(state).toEqual({
          'config/builder.yaml': { hash: md5({ tasks: [TASK] }), replaced: [] },
        });
        expect(stdout.output).toEqual('');
      });

      it('should ask before replacing a value, and remember the one it replaced', async () => {
        project.write('config/services.yaml', "basePath: 'src'\npaths: all\n");
        const fragment = { basePath: 'dist', paths: ['services/**/*'] };
        confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

        const state = await proceed({ 'config/services.yaml': fragment });

        expect(confirm.mock.calls).toEqual([
          ['Replace "basePath" in config/services.yaml ("src") with "dist"?'],
          ['Replace "paths" in config/services.yaml ("all") with ["services/**/*"]?'],
        ]);
        expect(project.read('config/services.yaml')).toEqual("basePath: 'dist'\npaths: all\n");
        expect(state).toEqual({
          'config/services.yaml': { hash: md5(fragment), replaced: [[['basePath'], 'src']] },
        });
      });

      it('should skip a file that does not exist, and try again the next time', async () => {
        const state = await proceed({ 'config/missing.yaml': { tasks: [TASK] } });

        expect(state).toEqual({});
        expect(stdout.output).toEqual('Skip config/missing.yaml: it does not exist\n');
        expect(project.exists('config/missing.yaml')).toBe(false);
      });

      it('should not merge again a fragment that was already merged', async () => {
        const fragment = { tasks: [TASK] };
        const state = (await proceed({ 'config/builder.yaml': fragment })) as YamlMergeState;
        // The user does not want the task
        project.write('config/builder.yaml', BUILDER);

        expect(await proceed({ 'config/builder.yaml': fragment }, state)).toEqual(state);
        expect(project.read('config/builder.yaml')).toEqual(BUILDER);

        // The module changed it: it is merged again
        await proceed({ 'config/builder.yaml': { tasks: [{ ...TASK, description: 'Compile' }] } }, state);
        expect(project.read('config/builder.yaml')).toContain('description: Compile');
      });

      it("should not do anything if there's no configuration for the procedure in the manifest", async () => {
        expect(await proceed()).toBeUndefined();
        expect(stdout.output).toEqual('');
      });
    });

    describe('#revert', () => {
      it('should take out what is still as the fragment says and put back what it replaced', async () => {
        project.write(
          'config/app.yaml',
          `# The application
name: 'app'
server:
  port: 8080
plugins:
  - first
basePath: 'src'
`,
        );
        const fragment = {
          server: { host: 'localhost', timeout: 30 },
          plugins: ['second', 'third'],
          basePath: 'dist',
          // Removed as a whole: no empty object is left behind
          added: { deeply: { nested: true } },
        };
        confirm.mockResolvedValueOnce(true);
        const state = (await proceed({ 'config/app.yaml': fragment })) as YamlMergeState;
        // What the user changed since then is theirs
        project.write(
          'config/app.yaml',
          project.read('config/app.yaml').replace('timeout: 30', 'timeout: 60').replace('- third', '- fourth'),
        );
        stdout.restore();
        stdout = capture('stdout');

        await revert({ 'config/app.yaml': fragment }, state);

        expect(project.read('config/app.yaml')).toEqual(`# The application
name: 'app'
server:
  port: 8080
  timeout: 60
plugins:
  - first
  - fourth
basePath: 'src'
`);
        expect(stdout.output).toEqual('Update config/app.yaml\n');
        expect(confirm).toHaveBeenCalledTimes(1);
      });

      it('should work without what the installation recorded, and leave alone what holds nothing of the fragment', async () => {
        project.write('config/services.yaml', "basePath: 'dist'\n");
        project.write('config/other.yaml', '');

        await revert({
          'config/services.yaml': { basePath: 'dist' },
          'config/builder.yaml': { tasks: [TASK] },
          'config/other.yaml': { tasks: [TASK] },
          'config/missing.yaml': { tasks: [TASK] },
        });

        expect(project.read('config/services.yaml')).toEqual('{}\n');
        expect(project.read('config/builder.yaml')).toEqual(BUILDER);
        expect(project.read('config/other.yaml')).toEqual('');
        expect(stdout.output).toEqual('Update config/services.yaml\n');
      });

      it("should not do anything if there's no configuration for the procedure in the manifest", async () => {
        await revert();

        expect(stdout.output).toEqual('');
      });
    });
  });
});
