import * as fs from 'fs';
import { Sandbox } from '@alliage/sandbox';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';

import { execute, traces, withFile } from '../../helpers.js';

// What the application traces before the script's own events, in production
const INITIALIZATION = (script: string) => [
  `base-module kernel init (context: ${script.toUpperCase()}, env: production, main script: true)`,
  `base-module kernel ${script} (script: ${script}, base_module: initialized, set: FrozenContainerError)`,
  'app-module registerServices (env: production)',
  '@lifecycle/INIT_EVENTS/PRE_INIT',
  '@configuration-loader/CONFIG_EVENTS/PRE_LOAD',
  '@configuration-loader/CONFIG_EVENTS/POST_LOAD',
  '@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ALL',
  '@service-loader/SERVICE_LOADER_EVENTS/AFTER_ALL',
  '@lifecycle/INIT_EVENTS/INIT',
  `@lifecycle/INIT_EVENTS/POST_INIT (context: ${script.toUpperCase()})`,
];

describe('Application scenario', () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });

  beforeAll(async () => {
    await sandbox.init();
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  const run = (args: string[], env?: Record<string, string>) => execute(sandbox, 'run', args, env);
  const build = (args: string[], env?: Record<string, string>) =>
    execute(sandbox, 'build', args, env);
  const inspect = async (args: string[] = [], env?: Record<string, string>) =>
    JSON.parse((await run(['inspect', ...args], env)).stdout);
  const replaceFile = (file: string, content: string | null, callback: () => Promise<void>) =>
    withFile(sandbox, file, content, callback);
  const exists = (file: string) => fs.existsSync(`${sandbox.getPath()}/${file}`);
  const readFile = (file: string) => fs.readFileSync(`${sandbox.getPath()}/${file}`).toString();

  describe('Modules and lifecycle', () => {
    it('should load the modules in dependency order and emit the events of a run in order', async () => {
      const { stdout, exitCode } = await run(['exit', 'success'], { APP_TRACE: '1' });

      // "base-module" is listed after "app-module", which depends on it
      expect(traces(stdout)).toEqual([
        ...INITIALIZATION('run'),
        '@lifecycle/RUN_EVENTS/PRE_RUN (registerService: FrozenError)',
        '@lifecycle/RUN_EVENTS/RUN',
        '@process-manager/PROCESS_EVENT/PRE_CONFIGURE (process: exit)',
        '@process-manager/PROCESS_EVENT/POST_CONFIGURE (process: exit)',
        '@process-manager/PROCESS_EVENT/PRE_EXECUTE (process: exit)',
        '@process-manager/PROCESS_EVENT/PRE_TERMINATE (process: exit)',
        '@process-manager/PROCESS_EVENT/POST_TERMINATE (process: exit)',
        // Emitted by the process manager, which exits before the lifecycle could
        '@lifecycle/RUN_EVENTS/POST_RUN',
      ]);
      expect(exitCode).toBe(0);
    });

    it('should emit the events of an installation in order', async () => {
      const { stdout } = await execute(sandbox, 'install', ['not-a-package'], { APP_TRACE: '1' });

      expect(traces(stdout)).toEqual([
        ...INITIALIZATION('install'),
        '@lifecycle/INSTALL_EVENTS/PRE_INSTALL',
        '@lifecycle/INSTALL_EVENTS/INSTALL',
        '@lifecycle/INSTALL_EVENTS/POST_INSTALL',
        // An events listener bound to the class of the event
        '@lifecycle/INSTALL_EVENTS/POST_INSTALL (events listener, env: production)',
      ]);
    });

    it('should only load a module in the environments it is limited to', async () => {
      const production = await run(['exit', 'success'], { APP_TRACE: '1' });
      const development = await run(['exit', 'success', '--env=development'], { APP_TRACE: '1' });

      expect(traces(production.stdout)).not.toContain('dev-module kernel init');
      expect(traces(development.stdout).slice(0, 3)).toEqual([
        'base-module kernel init (context: RUN, env: development, main script: true)',
        'dev-module kernel init',
        'base-module kernel run (script: run, base_module: initialized, set: FrozenContainerError)',
      ]);
    });

    it('should refuse modules that depend on each other', async () => {
      const modules = JSON.parse(readFile('alliage-modules.json'));
      modules['base-module'].deps = ['app-module'];

      await replaceFile('alliage-modules.json', JSON.stringify(modules), async () => {
        const { stdout, stderr, exitCode } = await run(['exit', 'success']);

        expect(stderr).toContain('CircularReferenceError: Circular reference on app-module');
        expect(stdout).toEqual('');
        expect(exitCode).toBe(1);
      });
    });

    it('should refuse a dependency that is not registered', async () => {
      const modules = JSON.parse(readFile('alliage-modules.json'));
      modules['base-module'].deps = ['ghost-module'];

      await replaceFile('alliage-modules.json', JSON.stringify(modules), async () => {
        const { stdout, stderr, exitCode } = await run(['exit', 'success']);

        expect(stderr).toContain('UnknownModuleError: Unknown module "ghost-module".');
        expect(stdout).toEqual('');
        expect(exitCode).toBe(1);
      });
    });
  });

  describe('Configuration', () => {
    it('should load the configuration files with the defaults of their placeholders and schemas', async () => {
      const { app, parameters, nestedValue, listLength } = await inspect();

      expect(app).toEqual({
        greeting: 'Hello',
        port: 8080,
        debug: false,
        tags: ['a', 'b'],
        extra: { level: 1 },
        // Not in the file: the default of the schema
        retries: 3,
      });
      // "addedByAppModule" comes from a listener of the POST_FILE_PARSE event
      expect(parameters).toEqual({ nested: { value: 42 }, list: ['one', 'two'], addedByAppModule: true });
      expect(nestedValue).toEqual(42);
      expect(listLength).toEqual(2);
    });

    it('should inject the environment variables with the type of their placeholder', async () => {
      const { app } = await inspect([], {
        APP_GREETING: 'Bonjour',
        APP_PORT: '3000',
        APP_DEBUG: 'true',
        APP_TAGS: 'x,y , z',
        APP_EXTRA: '{"a":[1,2]}',
      });

      expect(app).toEqual({
        greeting: 'Bonjour',
        port: 3000,
        debug: true,
        tags: ['x', 'y', 'z'],
        extra: { a: [1, 2] },
        retries: 3,
      });
    });

    it('should reject a configuration that does not match its schema', async () => {
      await replaceFile(
        'config/app.yaml',
        'greeting: Hello\nport: "8080"\ndebug: false\ntags: []\nextra: {}\nunknown: true\n',
        async () => {
          const { stdout, stderr, exitCode } = await run(['inspect']);

          expect(stderr).toMatch(
            /^ConfigurationSchemaValidationError: The configuration schema is invalid in '.*\/config\/app\.yaml'$/m,
          );
          expect(stderr).toContain('Invalid input: expected number, received string');
          expect(stderr).toContain('Unrecognized key: "unknown"');
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });

    it('should reject a missing configuration file', async () => {
      await replaceFile('config/app.yaml', null, async () => {
        const { stdout, stderr, exitCode } = await run(['inspect']);

        expect(stderr).toMatch(
          /^Error: Can't find the following configuration file: .*\/config\/app\.yaml$/m,
        );
        expect(stdout).toEqual('');
        expect(exitCode).toBe(1);
      });
    });

    it('should reject a placeholder with an unknown type', async () => {
      await replaceFile('config/app.yaml', 'greeting: "$(APP_GREETING:nope)"\n', async () => {
        const { stderr, exitCode } = await run(['inspect']);

        expect(stderr).toMatch(
          /^WrongEnvVariableTypeError: Wrong 'nope' env variable type at 'greeting' in '.*\/config\/app\.yaml'$/m,
        );
        expect(exitCode).toBe(1);
      });
    });

    it('should reject an environment variable that can not be converted', async () => {
      const { stdout, stderr, exitCode } = await run(['inspect'], { APP_EXTRA: '{oops' });

      expect(stderr).toMatch(
        /^UnprocessableEnvVariableError: Failed to process env variable at 'extra' in '.*\/config\/app\.yaml':$/m,
      );
      expect(stdout).toEqual('');
      expect(exitCode).toBe(1);
    });
  });

  describe('Services', () => {
    it('should inject services by name, by class and all the instances of a class', async () => {
      const result = await inspect();

      expect(result).toEqual(
        expect.objectContaining({
          // A service of the module, built from a parameter
          greeting: 'Hello Alliage',
          greeterIsShared: true,
          greeterInstances: 1,
          // Services of the application, found by the class they extend
          plugins: ['alpha', 'beta'],
          environment: 'production',
        }),
      );
    });

    it('should inject a value derived from another dependency', async () => {
      const { derivedGreeting, greeterInstances } = await inspect();

      expect(derivedGreeting).toEqual('Hello derived');
      // Derived from the one greeter, which is not built again
      expect(greeterInstances).toEqual(1);
    });

    it('should keep the state of a branch out of the others', async () => {
      const { branchValues, rootBranchValue } = await inspect();

      expect(branchValues).toEqual(['first', 'second']);
      expect(rootBranchValue).toEqual('root');
    });

    it('should only instantiate a service when it is needed, once', async () => {
      const result = await inspect();

      expect(result).toEqual(
        expect.objectContaining({
          lazyInstancesBefore: 0,
          lazyInstancesAfter: 1,
          lazyIsShared: true,
        }),
      );
    });

    it('should write the types of the services next to them, in development only', async () => {
      fs.rmSync(`${sandbox.getPath()}/src/alliage-services.d.ts`, { force: true });

      await inspect();
      expect(exists('src/alliage-services.d.ts')).toBe(false);

      await inspect(['--env=development']);
      const types = readFile('src/alliage-services.d.ts');
      // The class each file exports, under the name of its service
      expect(types).toContain(
        '    "alpha_plugin": InstanceType<typeof import("./services/plugins/AlphaPlugin.js").default>;\n',
      );
      expect(types).toContain(
        '    "inspect_process": InstanceType<typeof import("./services/processes/InspectProcess.js").default>;\n',
      );
      // A service of a module is typed from the module, not from here
      expect(types).not.toContain('"greeter"');
    });

    it('should not import the files matching the "exclude" patterns', async () => {
      await replaceFile('config/services.yaml', "basePath: 'src'\npaths:\n  - 'services/**/*'\n", async () => {
        const { stdout, stderr } = await run(['inspect']);

        expect(stderr).toContain(
          'A file matching "exclude" in config/services.yaml must not be imported',
        );
        expect(stdout).toEqual('');
      });
    });

    it('should reject a service depending on an unknown service', async () => {
      await replaceFile(
        'src/services/processes/OrphanProcess.ts',
        `import { service } from '@alliage/di';
import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

@Service('orphan_process', [service('missing')])
export default class OrphanProcess extends AbstractProcess {
  constructor(_missing: unknown) {
    super();
  }

  getName() {
    return 'orphan';
  }

  async execute() {
    return true;
  }
}
`,
        async () => {
          const { stdout, stderr, exitCode } = await run(['inspect']);

          expect(stderr).toContain('UnknownServiceError: The service "missing" does not exist');
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });

    it('should reject an events listener of the initialization events', async () => {
      await replaceFile(
        'src/services/listeners/InitEventsListener.ts',
        `import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { InitEvent, on } from '@alliage/lifecycle';
import { Service } from '@alliage/service-loader';

@Service('init_events_listener')
export default class InitEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [on(InitEvent, () => {})];
  }
}
`,
        async () => {
          const { stdout, stderr, exitCode } = await run(['inspect']);

          expect(stderr).toContain(
            "Events listener can't listen to events happening during the initialization phase",
          );
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });

    it('should reject an events listener still returning its handlers by event name', async () => {
      await replaceFile(
        'src/services/listeners/NamedEventsListener.ts',
        `import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { Service } from '@alliage/service-loader';

@Service('named_events_listener')
export default class NamedEventsListener extends AbstractEventsListener {
  // What getEventHandlers() returned before the events had a class
  getEventHandlers(): any {
    return { '@lifecycle/RUN_EVENTS/PRE_RUN': () => {} };
  }
}
`,
        async () => {
          const { stdout, stderr, exitCode } = await run(['inspect']);

          // The class is the one @Service wraps the listener in
          expect(stderr).toMatch(
            /NamedEventsListener\w*\.getEventHandlers\(\) must return a list of bindings: \[on\(MyEvent, handler\)\]/,
          );
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });
  });

  describe('Logging', () => {
    const logs = (stderr: string) =>
      stderr
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
    const summary = (records: { level: string; scope: string; message: string }[]) =>
      records.map(({ level, scope, message }) => `${level} ${scope} ${message}`);

    it('should not write anything when the level is "silent"', async () => {
      const { stdout, stderr, exitCode } = await run(['log']);

      expect(stdout).toEqual('');
      expect(stderr).toEqual('');
      expect(exitCode).toBe(0);
    });

    it('should tell the story of a run, from what happened before its configuration to the exit of the process', async () => {
      const { stdout, stderr, exitCode } = await run(['log'], { LOG_LEVEL: 'debug' });
      const records = logs(stderr);
      // The configuration files are loaded at the same time, and so are the services
      const isFileLoaded = ({ message }: { message: string }) => message === 'Configuration file loaded';
      const isService = ({ scope, level }: { scope: string; level: string }) =>
        scope === 'service-loader' && level === 'debug';

      expect(stdout).toEqual('');
      expect(exitCode).toBe(0);
      expect(
        summary(records.filter((record) => !isFileLoaded(record) && !isService(record))),
      ).toEqual([
        'info lifecycle Script starting',
        'info config-loader Configuration loaded',
        'info service-loader Services loaded',
        'debug events-listener-loader Listener subscribed',
        'debug events-listener-loader Listener subscribed',
        'debug events-listener-loader Listener subscribed',
        'debug lifecycle Initialization done',
        'info process-manager Process starting',
        'debug app.orders Orders loading',
        'info app.worker Order prepared',
        'info app.worker Order prepared',
        'info app.orders Order placed',
        'error app.orders Payment failed',
        'info process-manager Process stopping',
        // On PostRunEvent, which the process manager emits once the process is terminated
        'info lifecycle Script done',
        // Logged right before the process manager exits
        'info process-manager Process stopped',
      ]);
      const services = records.filter(isService);
      const registered = services.filter(({ message }) => message === 'Service registered');
      expect(registered.map(({ name }) => name)).toEqual(
        expect.arrayContaining(['log_process', 'order_worker', 'app_log_processor', 'plain_transport']),
      );
      // "helpers.ts" matches the paths of config/services.yaml without declaring a service
      expect(
        services
          .filter(({ message }) => message === 'File without a service skipped')
          .map(({ file }) => file.replace(sandbox.getPath(), '')),
      ).toEqual(['/src/services/helpers.ts']);
      expect(records.find(({ message }) => message === 'Services loaded')).toEqual(
        expect.objectContaining({ services: registered.length, files: registered.length + 1 }),
      );
      expect(
        records
          .filter(({ message }) => message === 'Listener subscribed')
          .map(({ listener }) => listener)
          .sort(),
      // The name of the class at run time: the one the @Service decorator gives it
      ).toEqual([
        'BuildEventsListenerServiceWrapper',
        'LifecycleEventsListenerServiceWrapper',
        'ProcessEventsListenerServiceWrapper',
      ]);
      expect(records.filter(({ scope }) => scope === 'process-manager')).toEqual([
        expect.objectContaining({ message: 'Process starting', process: 'log' }),
        expect.objectContaining({ message: 'Process stopping', process: 'log', reason: 'SUCCESS_SHUTDOWN' }),
        expect.objectContaining({
          message: 'Process stopped',
          process: 'log',
          exitCode: 0,
          durationMs: expect.any(Number),
        }),
      ]);
      expect(
        records
          .filter(isFileLoaded)
          .map(({ level, scope, name, path }) => `${level} ${scope} ${name} ${path.replace(sandbox.getPath(), '')}`)
          .sort(),
      ).toEqual([
        'debug config-loader app /config/app.yaml',
        'debug config-loader logger /config/logger.yaml',
        'debug config-loader parameters /config/parameters.yaml',
        'debug config-loader services /config/services.yaml',
      ]);
      expect(records[0]).toEqual({
        level: 'info',
        time: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
        scope: 'lifecycle',
        script: 'run',
        environment: 'production',
        message: 'Script starting',
      });
      // In the order they were logged, with the time they were logged at
      expect(records.map(({ time }) => time)).toEqual(records.map(({ time }) => time).sort());
      expect(records.find(({ message }) => message === 'Configuration loaded').files).toEqual(4);
    });

    it('should give each service its own scope, and each branch its own fields', async () => {
      const records = logs((await run(['log'], { LOG_LEVEL: 'info' })).stderr);

      expect(summary(records)).not.toContain('debug app.orders Orders loading');
      // One worker, called from two branches at the same time
      expect(records.filter(({ scope }) => scope === 'app.worker')).toEqual([
        expect.objectContaining({ requestId: 'first', message: 'Order prepared' }),
        expect.objectContaining({ requestId: 'second', message: 'Order prepared' }),
      ]);
      expect(records.find(({ message }) => message === 'Order placed')).toEqual({
        level: 'info',
        time: expect.any(String),
        scope: 'app.orders',
        orderId: 1,
        user: { name: 'ada', password: 'secret' },
        // Added by a processor of the application, which also drops a record
        processed: true,
        message: 'Order placed',
      });
      expect(records.find(({ message }) => message === 'Payment failed')).toEqual({
        level: 'error',
        time: expect.any(String),
        scope: 'app.orders',
        step: 'payment',
        error: {
          type: 'Error',
          message: 'Card declined',
          stack: expect.stringContaining('Error: Card declined\n    at '),
          code: 'E_CARD',
        },
        processed: true,
        message: 'Payment failed',
      });
    });

    it('should write lines made for a person with the "pretty" format', async () => {
      const { stderr } = await run(['log'], { LOG_LEVEL: 'info', LOG_FORMAT: 'pretty' });

      expect(stderr).toMatch(/^\[\d\d:\d\d:\d\d\.\d{3}\] INFO: \(lifecycle\) Script starting \{"script":"run","environment":"production"\}\n/);
      expect(stderr).toMatch(/^\[\d\d:\d\d:\d\d\.\d{3}\] INFO: \(app\.worker\) Order prepared \{"requestId":"first"\}$/m);
      expect(stderr).toMatch(/^\[\d\d:\d\d:\d\d\.\d{3}\] ERROR: \(app\.orders\) Payment failed \{"step":"payment","processed":true\}$/m);
      expect(stderr).toContain('Error: Card declined\n');
    });

    it('should apply the levels of the scopes, the filters of the transports, the fields and the redaction', async () => {
      await replaceFile(
        'config/logger.yaml',
        [
          // Nothing but the application, and less of its orders
          'level: silent',
          'scopes:',
          '  app: debug',
          '  app.orders: info',
          'fields:',
          '  service: shop',
          'redact:',
          '  - user.password',
          'transports:',
          '  - type: console',
          '    level: error',
          '  - type: file',
          '    path: var/log/app.log',
          '    scopes:',
          '      only: [app]',
          // A transport of the application
          '  - type: plain',
          '    prefix: "[log]"',
          '    scopes:',
          '      except: [app.orders]',
          '',
        ].join('\n'),
        async () => {
          const { stdout, stderr, exitCode } = await run(['log']);

          expect(exitCode).toBe(0);
          expect(summary(logs(stderr))).toEqual(['error app.orders Payment failed']);
          expect(stdout).toEqual('[log] info app.worker Order prepared\n[log] info app.worker Order prepared\n');

          const records = logs(readFile('var/log/app.log'));
          expect(summary(records)).toEqual([
            'info app.worker Order prepared',
            'info app.worker Order prepared',
            'info app.orders Order placed',
            'error app.orders Payment failed',
          ]);
          expect(records.every(({ service }) => service === 'shop')).toBe(true);
          expect(records[2].user).toEqual({ name: 'ada', password: '[REDACTED]' });
        },
      );
    });

    it('should write the warnings logged before a configuration that cannot be loaded', async () => {
      await replaceFile('config/logger.yaml', 'level: verbose\n', async () => {
        const { stdout, stderr, exitCode } = await run(['log'], { APP_EARLY_WARNING: '1' });
        const [error, ...rest] = stderr.trim().split('\n').reverse();

        expect(stdout).toEqual('');
        expect(exitCode).toBe(1);
        expect(stderr).toMatch(/^ConfigurationSchemaValidationError: /);
        // Written when the process ends, after the error
        expect(JSON.parse(error)).toEqual({
          level: 'warn',
          time: expect.any(String),
          scope: 'app.module',
          early: true,
          message: 'Early warning',
        });
        expect(rest.join('\n')).not.toContain('Script starting');
      });
    });

    it('should reject a transport that does not exist and the options a transport does not know', async () => {
      await replaceFile('config/logger.yaml', 'transports:\n  - type: loki\n', async () => {
        const { stderr, exitCode } = await run(['log']);

        expect(stderr).toContain(
          'UnknownTransportError: Unknown log transport "loki". Available transports: ["console", "file", "plain"]',
        );
        expect(exitCode).toBe(1);
      });
      await replaceFile('config/logger.yaml', 'transports:\n  - type: console\n    colour: true\n', async () => {
        const { stderr, exitCode } = await run(['log']);

        expect(stderr).toContain('TransportParamsValidationError: Invalid params for the "console" log transport');
        expect(stderr).toMatch(/keys: \[ 'colour' \]/);
        expect(exitCode).toBe(1);
      });
    });
  });

  describe('Processes', () => {
    it('should parse the arguments and the options of a process', async () => {
      const { stdout } = await run(['args', 'bob', '5', '--loud', '--suffix=?', '--env=development']);

      expect(JSON.parse(stdout)).toEqual({
        name: 'bob',
        count: 5,
        loud: true,
        suffix: '?',
        env: 'development',
        process: 'args',
        script: 'run',
      });
    });

    it('should use the defaults of the arguments and the options', async () => {
      const { stdout } = await run(['args', 'bob']);

      expect(JSON.parse(stdout)).toEqual(
        expect.objectContaining({ name: 'bob', count: 2, loud: false, suffix: '!', env: 'production' }),
      );
    });

    it('should display the help of the process when a required argument is missing', async () => {
      const { stdout, stderr, exitCode } = await run(['args']);

      expect(stderr).toContain('Prints its arguments');
      expect(stderr).toMatch(/name +A required argument +\[string\]/);
      expect(stderr).toMatch(/count +An optional argument +\[number\] \[default: 2\]/);
      expect(stderr).toMatch(/--loud +A flag +\[boolean\] \[default: false\]/);
      expect(stdout).toEqual('');
      expect(exitCode).toBe(1);
    });

    it.each([
      ['no process is given', []],
      ['the process does not exist', ['unknown']],
    ])('should display the available processes when %s', async (_case, args) => {
      const { stdout, stderr, exitCode } = await run(args);

      expect(stderr).toContain('Runs a process');
      for (const name of ['args', 'exit', 'inspect', 'replaced', 'substitute']) {
        expect(stderr).toContain(`"${name}"`);
      }
      expect(stdout).toEqual('');
      expect(exitCode).toBe(1);
    });

    it.each([
      ['success', 'SUCCESS_SHUTDOWN', 0],
      ['failure', 'FAILURE_SHUTDOWN', 1],
    ])('should exit according to the result of the process (%s)', async (mode, signal, code) => {
      const { stdout, stderr, exitCode } = await run(['exit', mode]);

      expect(stdout).toEqual(`terminate: @process-manager/SIGNAL/${signal}\n`);
      expect(stderr).toEqual('');
      expect(exitCode).toBe(code);
    });

    it.each([
      ['throw', 'UNHANDLED_REJECTION', 'thrown by execute'],
      ['uncaught', 'UNCAUGHT_EXCEPTION', 'thrown later'],
      ['rejection', 'UNHANDLED_REJECTION', 'rejected later'],
    ])('should terminate the process and fail on an error (%s)', async (mode, signal, message) => {
      const { stdout, stderr, exitCode } = await run(['exit', mode]);

      expect(stdout).toEqual(`terminate: @process-manager/SIGNAL/${signal} (${message})\n`);
      // Displayed by the error handler
      expect(stderr).toMatch(new RegExp(`^Error: ${message}\\nstack trace:\\nError: ${message}\\n`));
      expect(exitCode).toBe(1);
    });

    it.each(['SIGTERM', 'SIGINT'] as const)(
      'should terminate a long-running process on %s',
      async (signal) => {
        const { process: child } = sandbox.run(['exit', 'wait']);
        let stdout = '';

        // The process writes its own id once it is waiting: the signal goes straight to it
        await new Promise<void>((resolve) => {
          child.stdout!.on('data', (chunk) => {
            stdout += chunk;
            const pid = /^waiting (\d+)$/m.exec(stdout)?.[1];
            if (pid) {
              process.kill(Number(pid), signal);
              resolve();
            }
          });
        });
        await new Promise((resolve) => {
          child.on('close', resolve);
        });

        expect(stdout).toMatch(new RegExp(`\\nterminate: @process-manager/SIGNAL/${signal}\\n$`));
        expect(child.exitCode).toBe(0);
      },
    );

    it('should run the process a listener of PRE_EXECUTE puts in place of the requested one', async () => {
      const { stdout, exitCode } = await run(['replaced'], { APP_TRACE: '1' });

      expect(stdout).toContain('substitute process executed\n');
      expect(stdout).not.toContain('replaced process executed');
      expect(traces(stdout).slice(-4)).toEqual([
        '@process-manager/PROCESS_EVENT/PRE_EXECUTE (process: replaced)',
        '@process-manager/PROCESS_EVENT/PRE_TERMINATE (process: substitute)',
        '@process-manager/PROCESS_EVENT/POST_TERMINATE (process: substitute)',
        '@lifecycle/RUN_EVENTS/POST_RUN',
      ]);
      expect(exitCode).toBe(0);
    });
  });

  describe('Build', () => {
    it('should not build outside the environments the builder is limited to', async () => {
      const { stdout, stderr } = await build([], { APP_TRACE: '1' });

      expect(traces(stdout)).toEqual([
        ...INITIALIZATION('build'),
        '@lifecycle/BUILD_EVENTS/PRE_BUILD',
        '@lifecycle/BUILD_EVENTS/BUILD',
        '@lifecycle/BUILD_EVENTS/POST_BUILD',
      ]);
      expect(stderr).toEqual('');
      expect(exists('build')).toBe(false);
    });

    it('should run the tasks in order, with the environment injected in their parameters', async () => {
      const { stdout, stderr, exitCode } = await build(['--env=development'], { APP_TRACE: '1' });

      const lines = stdout.trimEnd().split('\n');
      expect(lines.slice(lines.indexOf('[trace] @lifecycle/BUILD_EVENTS/PRE_BUILD'))).toEqual([
        '[trace] @lifecycle/BUILD_EVENTS/PRE_BUILD',
        '[trace] @lifecycle/BUILD_EVENTS/BUILD',
        '[trace] @builder/BUILDER_EVENTS/BEFORE_ALL_TASKS',
        '[trace] @builder/BUILDER_EVENTS/BEFORE_TASK (task: write-file)',
        '[trace] @builder/BUILDER_EVENTS/AFTER_TASK',
        '[trace] @builder/BUILDER_EVENTS/BEFORE_TASK (task: shell)',
        '[trace] @builder/tasks/SHELL_TASK/EVENTS/BEFORE_RUN (command: ls build/development > build/listing.txt)',
        '[trace] @builder/tasks/SHELL_TASK/EVENTS/SUCCESS',
        '[trace] @builder/BUILDER_EVENTS/AFTER_TASK',
        '[trace] @builder/BUILDER_EVENTS/AFTER_ALL_TASKS',
        '[trace] @lifecycle/BUILD_EVENTS/POST_BUILD',
      ]);
      expect(stderr).toEqual('');
      expect(exitCode).toBe(0);
      // Written by a task of the application, then listed by the shell task
      expect(readFile('build/development/marker.txt')).toEqual('built for development');
      expect(readFile('build/listing.txt')).toEqual('marker.txt\n');
    });

    it('should use what the listeners of the writable events changed', async () => {
      const { stdout, stderr } = await build(['--env=development'], {
        APP_BUILD_SUFFIX: ' (changed)',
        LOG_LEVEL: 'info',
      });

      // What the build does is logged, with the descriptions the listener changed
      expect(stdout).toEqual('');
      expect(
        stderr
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
          .filter(({ scope }) => scope === 'builder')
          .map(({ message, task, description }) => `${message}: ${task}, ${description}`),
      ).toEqual([
        'Task starting: write-file, Write the marker (changed)',
        'Task done: write-file, Write the marker (changed)',
        'Task starting: shell, List the build directory (changed)',
        'Task done: shell, List the build directory (changed)',
      ]);
      expect(readFile('build/listing.txt')).toEqual('marker.txt\nchanged\n');
    });

    it('should reject an unknown task', async () => {
      await replaceFile(
        'config/builder.yaml',
        'tasks:\n  - name: unknown\n    description: Unknown\n    params: {}\n',
        async () => {
          const { stdout, stderr, exitCode } = await build(['--env=development']);

          expect(stderr).toMatch(
            /^UnknownTaskError: Unknown build task "unknown"\. Available build tasks: \[.*"write-file".*\]$/m,
          );
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });

    it('should reject parameters that do not match the schema of the task', async () => {
      await replaceFile(
        'config/builder.yaml',
        'tasks:\n  - name: write-file\n    description: Invalid\n    params:\n      path: 12\n',
        async () => {
          const { stdout, stderr, exitCode } = await build(['--env=development']);

          expect(stderr).toContain(
            'TaskParamsValidationError: Invalid params for write-file build task',
          );
          expect(stderr).toContain('Invalid input: expected string, received number');
          expect(stdout).toEqual('');
          expect(exitCode).toBe(1);
        },
      );
    });

    it('should stop at the first task that fails', async () => {
      await replaceFile(
        'config/builder.yaml',
        `tasks:
  - name: shell
    description: Fail
    params:
      cmd: 'echo output; echo problem >&2; exit 3'
  - name: write-file
    description: Never run
    params:
      path: never.txt
      content: never
`,
        async () => {
          const { stdout, stderr, exitCode } = await build(['--env=development'], { APP_TRACE: '1' });

          expect(traces(stdout).slice(-2)).toEqual([
            '@builder/tasks/SHELL_TASK/EVENTS/BEFORE_RUN (command: echo output; echo problem >&2; exit 3)',
            '@builder/tasks/SHELL_TASK/EVENTS/ERROR',
          ]);
          // The error carries what the command wrote
          expect(stderr).toMatch(/^CommandError: Command failed: echo output; echo problem >&2; exit 3$/m);
          expect(stderr).toMatch(/^stdout:\noutput\n/m);
          expect(stderr).toMatch(/^stderr:\nproblem\n/m);
          expect(exists('never.txt')).toBe(false);
          expect(exitCode).toBe(1);

          // With a logger that writes, the error is one record among the others
          const logged = await build(['--env=development'], { LOG_LEVEL: 'info' });
          const records = logged.stderr
            .trim()
            .split('\n')
            .map((line) => JSON.parse(line));

          expect(records.map(({ level, scope, message }) => `${level} ${scope} ${message}`)).toEqual([
            'info lifecycle Script starting',
            'info config-loader Configuration loaded',
            'info service-loader Services loaded',
            'info builder Task starting',
            'fatal error-handler Uncaught error',
          ]);
          expect(records[4].error).toEqual(
            expect.objectContaining({
              type: 'CommandError',
              message: 'Command failed: echo output; echo problem >&2; exit 3\nproblem\n',
              stdout: 'output\n',
              stderr: 'problem\n',
            }),
          );
          expect(logged.stderr).not.toContain('stack trace:');
          expect(logged.exitCode).toBe(1);
        },
      );
    });
  });

  describe('Compiled configuration', () => {
    const CHANGED_APP = 'greeting: Changed\nport: 1\ndebug: true\ntags: []\nextra: {}\n';
    // The build of an application whose only task compiles its configuration
    const compile = (env?: Record<string, string>) =>
      replaceFile(
        'config/builder.yaml',
        'tasks:\n  - name: config\n    description: Compile the configuration\n    params: {}\n',
        async () => {
          expect(await build(['--env=development'], env)).toEqual({ stdout: '', stderr: '', exitCode: 0 });
        },
      );

    // The other tests run in production too, and must keep reading the YAML files
    afterEach(() => {
      ['dist', 'var'].forEach((directory) =>
        fs.rmSync(`${sandbox.getPath()}/${directory}`, { recursive: true, force: true }),
      );
    });

    it('should compile each configuration file to JavaScript, the placeholders to calls', async () => {
      // What the environment holds during the build is not written in the files
      await compile({ APP_GREETING: 'Built', APP_PORT: '1' });

      expect(fs.readdirSync(`${sandbox.getPath()}/dist/config`).sort()).toEqual([
        'app.mjs',
        'builder.mjs',
        'logger.mjs',
        'parameters.mjs',
        'services.mjs',
      ]);
      expect(readFile('dist/config/app.mjs')).toEqual(`// Compiled by @alliage/config-loader from the YAML file of the same name: build again instead of editing it
export default (env) => ({
  "greeting": env.string("APP_GREETING", "Hello"),
  "port": env.number("APP_PORT", "8080"),
  "debug": env.boolean("APP_DEBUG", "false"),
  "tags": env.array("APP_TAGS", "a, b"),
  "extra": env.json("APP_EXTRA", "{\\"level\\":1}"),
});
`);
      // A file is compiled as it was loaded: with what a listener of POST_FILE_PARSE added
      expect(readFile('dist/config/parameters.mjs')).toContain('"addedByAppModule": true');
    });

    it('should read the compiled files in production and the YAML files in development', async () => {
      await compile();

      await replaceFile('config/app.yaml', CHANGED_APP, async () => {
        // Production does not see the change, but still reads the environment and applies the schema
        expect((await inspect([], { APP_PORT: '9090', APP_TAGS: 'x' })).app).toEqual({
          greeting: 'Hello',
          port: 9090,
          debug: false,
          tags: ['x'],
          extra: { level: 1 },
          retries: 3,
        });
        expect((await inspect()).parameters).toEqual({
          nested: { value: 42 },
          list: ['one', 'two'],
          addedByAppModule: true,
        });
        expect((await inspect(['--env=development'])).app.greeting).toEqual('Changed');

        // A configuration without a compiled version is read from its YAML file
        fs.rmSync(`${sandbox.getPath()}/dist/config/app.mjs`);
        expect((await inspect()).app.greeting).toEqual('Changed');
      });
    });

    it('should validate what a compiled file gives, and tell which file it is', async () => {
      await compile();

      const { stderr, exitCode } = await run(['inspect'], { APP_PORT: 'not-a-number' });

      expect(stderr).toContain('ConfigurationSchemaValidationError');
      expect(stderr).toContain('/dist/config/app.mjs');
      expect(exitCode).toBe(1);
    });

    it('should compile to the directory a listener of PRE_LOAD sets, and read from it', async () => {
      const env = { APP_COMPILED_CONFIG_PATH: 'var/config' };
      await compile(env);

      expect(exists('var/config/app.mjs')).toBe(true);
      expect(exists('dist')).toBe(false);

      await replaceFile('config/app.yaml', CHANGED_APP, async () => {
        expect((await inspect([], env)).app.greeting).toEqual('Hello');
        // Nothing is compiled where the loader looks by default
        expect((await inspect()).app.greeting).toEqual('Changed');
      });
    });
  });

  describe('Compiled list of services', () => {
    const GAMMA_PLUGIN = `import { Service } from '@alliage/service-loader';

import { AbstractPlugin } from '../../lib/AbstractPlugin.js';

@Service('gamma_plugin')
export default class GammaPlugin extends AbstractPlugin {
  getName() {
    return 'gamma';
  }
}
`;
    // The build of an application whose only task compiles the list of its services. They are
    // loaded from "src" in this application, which tsx runs
    const compile = (basePath: string, callback: (result: Awaited<ReturnType<typeof build>>) => void) =>
      replaceFile(
        'config/builder.yaml',
        `tasks:\n  - name: services\n    description: Compile the services\n    params:\n      basePath: ${basePath}\n`,
        async () => callback(await build(['--env=development'])),
      );
    const compileSources = () =>
      compile('src', (result) => expect(result).toEqual({ stdout: '', stderr: '', exitCode: 0 }));

    // The other tests run in production too, and must keep searching the directory
    afterEach(() => {
      fs.rmSync(`${sandbox.getPath()}/src/alliage-services.mjs`, { force: true });
    });

    it('should compile the files the configuration matches to a file importing them', async () => {
      await compileSources();

      const compiled = readFile('src/alliage-services.mjs');
      expect(compiled).toMatch(
        /^\/\/ Compiled by @alliage\/service-loader .+\nimport \* as file0 from "\.\/services\/LazyService\.ts";\n/,
      );
      expect(compiled).toContain('  ["services/plugins/AlphaPlugin.ts", file');
      // What the "exclude" patterns leave out is not imported
      expect(compiled).not.toContain('excluded');
      expect(compiled.match(/^import /gm)).toHaveLength(
        fs.readdirSync(`${sandbox.getPath()}/src/services`, { recursive: true }).filter((file) =>
          /(?<!\.excluded)\.ts$/.test(file as string),
        ).length,
      );
    });

    it('should read the compiled list in production and search the directory in development', async () => {
      await compileSources();

      // A service written after the build
      await replaceFile('src/services/plugins/GammaPlugin.ts', GAMMA_PLUGIN, async () => {
        const production = await inspect();
        expect(production.plugins).toEqual(['alpha', 'beta']);
        // The services are the ones a search finds, built the same way
        expect(production.greeting).toEqual('Hello Alliage');
        expect((await inspect(['--env=development'])).plugins).toEqual(['alpha', 'beta', 'gamma']);

        // Without a compiled list, production searches the directory as well
        fs.rmSync(`${sandbox.getPath()}/src/alliage-services.mjs`);
        expect((await inspect()).plugins).toEqual(['alpha', 'beta', 'gamma']);
      });
    });

    it('should refuse to compile a directory where no service is', async () => {
      await compile('dist', ({ stderr, exitCode }) => {
        expect(stderr).toMatch(
          /^ServiceCompilationError: No file to compile in '.+\/dist': the services must be there before their list is compiled$/m,
        );
        expect(exitCode).toBe(1);
      });
      expect(exists('dist')).toBe(false);
    });
  });
});
