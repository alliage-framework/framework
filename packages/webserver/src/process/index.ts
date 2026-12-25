import { once } from 'events';
import http from 'http';
import https from 'https';

import { EventManager } from '@alliage/lifecycle';
import { Logger, LoggerFactory } from '@alliage/logger';
import { AbstractProcess } from '@alliage/process-manager';
import { Arguments, CommandBuilder } from '@alliage/framework';

import {
  AdapterServerInitializedEvent,
  AdapterServerStartedEvent,
  AdapterServerStoppedEvent,
  AbstractAdapter,
  ServerOptions,
} from '../adapter/index.js';
import { Config } from '../config.js';
import { AbstractController } from '../controller/index.js';
import { AbstractMiddleware } from '../middleware/index.js';

import { createRequestHandlers } from './pipeline.js';

export class WebProcess extends AbstractProcess {
  private server?: http.Server | https.Server;

  constructor(
    private config: Config,
    private adapter: AbstractAdapter,
    private middlewares: AbstractMiddleware[],
    private controllers: AbstractController[],
    private eventManager: EventManager,
    private log: Logger,
    private loggers: LoggerFactory,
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

    const options: ServerOptions = {
      ...this.config,
      port,
    };
    const adapter = this.adapter.getName();

    const middlewares = this.getSortedMiddlewares();
    const listener = await this.adapter.createRequestListener(
      createRequestHandlers({
        controllers: this.controllers,
        middlewares,
        eventManager: this.eventManager,
        loggers: this.loggers,
        adapter,
      }),
    );
    this.controllers.forEach((controller) => {
      controller.getRoutes().forEach(([method, path]) => {
        this.log.debug('Route mapped', { method, path, controller: controller.constructor.name });
      });
    });
    this.log.debug('Middlewares ordered', {
      middlewares: middlewares.map((middleware) => middleware.constructor.name),
    });
    const server = options.isSecured
      ? https.createServer({ cert: options.certificate, key: options.privateKey }, listener)
      : http.createServer(listener);
    this.server = server;
    await this.eventManager.emit(new AdapterServerInitializedEvent({ options, adapter, server }));

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, options.host, () => {
        // Once it listens, nothing waits for the promise anymore: an error is logged
        server.off('error', reject);
        server.on('error', (error) => this.log.error('Server error', { error }));
        resolve();
      });
    });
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
    if (this.server?.listening) {
      this.server.close();
      await once(this.server, 'close');
    }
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
