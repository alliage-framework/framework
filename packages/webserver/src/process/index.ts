import { EventManager } from '@alliage/lifecycle';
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

    this.adapter.initialize({
      controllers: this.controllers,
      middlewares: this.getSortedMiddlewares(),
      options,
    });
    const initializedEvent = new AdapterServerInitializedEvent(
      options,
      this.adapter.getName(),
      this.adapter.getNativeServer(),
    );
    await this.eventManager.emit(initializedEvent.getType(), initializedEvent);

    await this.adapter.start(options);
    const startedEvent = new AdapterServerStartedEvent(options, this.adapter.getName());
    await this.eventManager.emit(startedEvent.getType(), startedEvent);

    process.stdout.write(`Webserver started - Listening on: ${port}\n`);

    return this.waitToBeShutdown();
  }

  async terminate() {
    await this.adapter.stop();
    const stoppedEvent = new AdapterServerStoppedEvent(this.adapter.getName());
    await this.eventManager.emit(stoppedEvent.getType(), stoppedEvent);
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
