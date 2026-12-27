import { fork } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { Logger, LoggerFactory } from '@alliage/logger';

import { Delivery } from './adapter/index.js';
import { validateJobData } from './definition.js';
import {
  DuplicateJobProcessorError,
  MissingJobProcessorError,
  UnknownJobError,
  UnrecoverableJobError,
} from './errors.js';
import {
  QueueJobFailedEvent,
  QueueJobPostProcessEvent,
  QueueJobPreProcessEvent,
  QueueWorkerPostStartEvent,
  QueueWorkerPreStartEvent,
} from './events.js';
import { Job } from './job.js';
import { AbstractJobProcessor, JobHandler } from './processor.js';
import { QueueManager } from './queue.js';

// The methods a queue gives its jobs to: by the name of the jobs they take, and under
// `undefined` the one that takes the others
type Route = Map<string | undefined, JobHandler & { processor: AbstractJobProcessor }>;

/**
 * Gives the jobs of the queues to their processors, and tells the adapter what became of
 * each: the same behaviour whatever the broker
 */
export class QueueWorker {
  constructor(
    private manager: QueueManager,
    private processors: AbstractJobProcessor[],
    private eventManager: EventManager,
    private log: Logger,
    private loggers: LoggerFactory,
  ) {}

  /**
   * Starts processing the jobs of the queues
   * @param queues Every queue that has a processor, when none is given
   */
  async start(queues: string[] = []) {
    const routes = this.createRoutes();
    const names = queues.length > 0 ? queues : [...routes.keys()];
    if (names.length === 0) {
      this.log.warn('No job processor: there is nothing to work on');
    }

    for (const name of names) {
      const { concurrency } = this.manager.getQueueConfig(name);
      const route = routes.get(name);
      if (!route) {
        throw new MissingJobProcessorError(name);
      }

      const preStartEvent = await this.eventManager.emit(
        new QueueWorkerPreStartEvent({ queue: name, concurrency }),
      );
      const started = { queue: name, concurrency: preStartEvent.getConcurrency() };
      await this.manager
        .getAdapter()
        .consume(name, { concurrency: started.concurrency }, (delivery) =>
          // One branch per job: what is bound in it is in everything logged while the job is
          // processed, whichever service logs it
          fork(() => this.handle(name, route, delivery)),
        );
      await this.eventManager.emit(new QueueWorkerPostStartEvent(started));
      this.log.info('Worker started', { ...started, adapter: this.manager.getAdapter().getName() });
    }
  }

  /**
   * Which processor gets which job, for each queue. Checked before anything is consumed: a
   * mistake stops the worker, not the first job it concerns
   */
  private createRoutes() {
    const routes = new Map<string, Route>();
    this.processors.forEach((processor) => {
      processor.getHandlers().forEach((handler) => {
        // Fails for a queue the configuration does not declare
        this.manager.getQueueConfig(handler.queue);
        const route: Route = routes.get(handler.queue) ?? new Map();
        routes.set(handler.queue, route);
        const other = route.get(handler.name);
        if (other) {
          throw new DuplicateJobProcessorError(handler.queue, handler.name, [
            other.processor.constructor.name,
            processor.constructor.name,
          ]);
        }
        route.set(handler.name, { ...handler, processor });
      });
    });
    return routes;
  }

  /**
   * Never rejects: what goes wrong with a job is told to the adapter, and what goes wrong
   * with that is logged, for a broker that will deliver the job again
   */
  private async handle(queue: string, route: Route, delivery: Delivery) {
    let job: Job = { ...delivery.job, queue, native: delivery.native };
    const log = this.loggers.getLogger('queue.job');
    const fields = { jobId: job.id, queue, name: job.name, attempt: job.attempt };
    this.loggers.bind({ jobId: job.id });
    const startedAt = Date.now();

    try {
      try {
        const handler = route.get(job.name) ?? route.get(undefined);
        if (!handler) {
          throw new UnknownJobError(queue, job.name);
        }
        const { processor, schema } = handler;
        if (schema) {
          // What the schema makes of the data: a job that does not match is not processed
          job = { ...job, data: await validateJobData({ queue, name: job.name, data: schema }, job.data) };
        }
        await this.eventManager.emit(new QueueJobPreProcessEvent({ job, processor }));
        const result = await handler.handle(job);
        await this.eventManager.emit(new QueueJobPostProcessEvent({ job, processor, result }));
      } catch (thrown) {
        const error = thrown instanceof Error ? thrown : new Error(String(thrown));
        const { attempts, delay, multiplier } = this.manager.getQueueConfig(queue).retry;
        let decision = {
          // Neither a job that says so nor a job nothing processes is worth another attempt
          retry:
            job.attempt < attempts &&
            !(error instanceof UnrecoverableJobError) &&
            !(error instanceof UnknownJobError),
          delay: delay * multiplier ** (job.attempt - 1),
        };
        try {
          const failedEvent = await this.eventManager.emit(
            new QueueJobFailedEvent({ job, error, ...decision }),
          );
          decision = { retry: failedEvent.getRetry(), delay: failedEvent.getDelay() };
        } catch (listenerError) {
          // The adapter must be told something about the job all the same
          log.error('Job failure listener failed', { ...fields, error: listenerError });
        }
        const durationMs = Date.now() - startedAt;
        if (decision.retry) {
          await delivery.retry(decision.delay);
          log.warn('Job failed, to be retried', {
            ...fields,
            durationMs,
            delayMs: decision.delay,
            error,
          });
        } else {
          await delivery.reject(error);
          log.error('Job failed', { ...fields, durationMs, error });
        }
        return;
      }
      await delivery.ack();
      log.info('Job completed', { ...fields, durationMs: Date.now() - startedAt });
    } catch (error) {
      log.error('Job outcome not delivered', { ...fields, error });
    }
  }
}
