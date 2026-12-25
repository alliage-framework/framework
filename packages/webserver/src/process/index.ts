import { EventManager } from '@alliage/lifecycle';
import { Logger } from '@alliage/logger';
import { AbstractProcess } from '@alliage/process-manager';
import { Arguments, CommandBuilder } from '@alliage/framework';

import {
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
  AbstractAdapter,
} from '../adapter/index.js';
import { Config } from '../config.js';
import { AbstractController } from '../controller/index.js';
import { AbstractMiddleware } from '../middleware/index.js';

export class WebProcess extends AbstractProcess {
  constructor(
    private config: Config,
    private adapter: AbstractAdapter,
    private middlewares: AbstractMiddleware[],
    private controllers: AbstractController[],
    private eventManager: EventManager,
    private log: Logger,
  ) {
    super();
  }

  getName = () => 'web';

  configure(config: CommandBuilder) {
    config.addArgument('port', {
      describe: "Server's port",
      type: 'number',
      default: this.config.port,
    });
  }

  async execute(args: Arguments) {
    const port = args.get<number>('port');

    const options = {
      ...this.config,
      port,
    };

    const middlewares = this.getSortedMiddlewares();
    this.adapter.initialize({
      controllers: this.controllers,
      middlewares,
      options,
    });
    this.controllers.forEach((controller) => {
      controller.getRoutes().forEach(([method, path]) => {
        this.log.debug('Route mapped', { method, path, controller: controller.constructor.name });
      });
    });
    this.log.debug('Middlewares ordered', {
      middlewares: middlewares.map((middleware) => middleware.constructor.name),
    });
    const adapter = this.adapter.getName();
    await this.eventManager.emit(
      new AdapterServerInitializedEvent({
        options,
        adapter,
        server: this.adapter.getNativeServer(),
      }),
    );

    await this.adapter.start(options);
    await this.eventManager.emit(new AdapterServerStartedEvent({ options, adapter }));

    // Never the options as a whole: they hold the private key
    this.log.info('Server started', {
      adapter,
      port,
      host: options.host,
      secured: options.isSecured === true,
    });
    // Not a log: what starts the application waits for this line on the standard output
    process.stdout.write(`Webserver started - Listening on: ${port}\n`);

    return this.waitToBeShutdown();
  }

  async terminate() {
    await this.adapter.stop();
    await this.eventManager.emit(
      new AdapterServerStoppedEvent({ adapter: this.adapter.getName() }),
    );
    this.log.info('Server stopped', { adapter: this.adapter.getName() });
  }

  /**
   * Orders the middlewares so that every `applyBefore` / `applyAfter` holds, whatever
   * sits between two of them; otherwise they keep the order they were registered in
   */
  private getSortedMiddlewares() {
    type MiddlewareClass = typeof AbstractMiddleware;
    const sorted: AbstractMiddleware[] = [];
    const visiting = new Set<AbstractMiddleware>();

    const visit = (middleware: AbstractMiddleware) => {
      if (sorted.includes(middleware)) {
        return;
      }
      if (visiting.has(middleware)) {
        throw new Error(
          `Circular order between middlewares on "${middleware.constructor.name}". Please check their "applyBefore" and "applyAfter" methods`,
        );
      }
      visiting.add(middleware);
      this.middlewares
        .filter(
          (other) =>
            other !== middleware &&
            (other.applyBefore().includes(middleware.constructor as MiddlewareClass) ||
              middleware.applyAfter().includes(other.constructor as MiddlewareClass)),
        )
        .forEach(visit);
      sorted.push(middleware);
    };

    this.middlewares.forEach(visit);
    return sorted;
  }
}
