import { defineService, instanceOf, ServiceDefinition } from '@alliage/di';
import {
  AbstractLifeCycleAwareModule,
  EventManager,
  on,
  PostInitEvent,
  PreInitEvent,
} from '@alliage/lifecycle';

import { config, schema } from './config.js';
import { AbstractLoggerEngine } from './engine/abstract-engine.js';
import { PinoEngine } from './engine/pino/index.js';
import { LoggerPostConfigureEvent, LoggerPreConfigureEvent } from './events.js';
import { LoggerFactory } from './logger-factory.js';
import { Narrator } from './narrator.js';
import { AbstractLogProcessor } from './processor.js';
import {
  AbstractLogTransport,
  CONSOLE_TRANSPORT_NAME,
  ConsoleTransport,
  FILE_TRANSPORT_NAME,
  FileTransport,
} from './transport/index.js';

// The factories whose configuration has not been loaded yet. One set and one listener for the
// whole process: an installation builds a module for every script it starts
const unconfigured = new Set<LoggerFactory>();
let isWatchingExit = false;

/**
 * A process that ends before the configuration is loaded has not written anything, and does
 * not know which level was asked for: the warnings and errors it kept are written as they are
 */
function writeUnconfigured() {
  unconfigured.forEach((loggers) => {
    loggers.configure(
      { ...schema.parse({}), level: 'warn' },
      [new ConsoleTransport(new PinoEngine())],
      [],
    );
  });
}

export default class LoggerModule extends AbstractLifeCycleAwareModule {
  provides = [
    config,
    defineService('logger_factory', LoggerFactory),
    // Typed as what it stands for: the library behind it is not part of the module's API
    defineService('logger_engine', PinoEngine) as ServiceDefinition<
      'logger_engine',
      AbstractLoggerEngine
    >,
    defineService(`logger_${CONSOLE_TRANSPORT_NAME}_transport`, ConsoleTransport, [
      instanceOf(AbstractLoggerEngine),
    ]),
    defineService(`logger_${FILE_TRANSPORT_NAME}_transport`, FileTransport, [
      instanceOf(AbstractLoggerEngine),
    ]),
  ];

  private narrator = new Narrator();

  getEventHandlers() {
    return [
      ...this.narrator.getEventHandlers(),
      on(PreInitEvent, this.handlePreInit),
      on(PostInitEvent, this.handlePostInit),
    ];
  }

  handlePreInit = (event: PreInitEvent) => {
    const loggers = event.getServiceContainer().getInstanceOf(LoggerFactory);
    unconfigured.add(loggers);
    if (!isWatchingExit) {
      isWatchingExit = true;
      process.on('exit', writeUnconfigured);
    }
    this.narrator.start(loggers, event);
  };

  // Every service is registered by now, the transports and processors of the application included
  handlePostInit = async (event: PostInitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);
    const loggers = serviceContainer.getInstanceOf(LoggerFactory);

    const preConfigureEvent = await eventManager.emit(
      new LoggerPreConfigureEvent({ config: serviceContainer.getParameter(config) }),
    );

    loggers.configure(
      preConfigureEvent.getConfig(),
      serviceContainer.getAllInstancesOf(AbstractLogTransport),
      serviceContainer.getAllInstancesOf(AbstractLogProcessor),
    );
    unconfigured.delete(loggers);
    await eventManager.emit(
      new LoggerPostConfigureEvent({ config: preConfigureEvent.getConfig() }),
    );
  };
}

export * from './config.js';
export * from './dependencies.js';
export * from './engine/abstract-engine.js';
export * from './events.js';
export * from './logger.js';
export * from './logger-factory.js';
export * from './processor.js';
export * from './record.js';
export * from './transport/index.js';
