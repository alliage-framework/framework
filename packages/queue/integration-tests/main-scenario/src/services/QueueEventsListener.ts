import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import {
  Job,
  QueueJobFailedEvent,
  QueueJobPostProcessEvent,
  QueueJobPreProcessEvent,
  QueuePostSendEvent,
  QueuePreSendEvent,
  QueueWorkerPostStartEvent,
  QueueWorkerPreStartEvent,
} from '@alliage/queue';
import { Service } from '@alliage/service-loader';

import { RateLimitedError } from '../errors.js';
import { trace } from '../trace.js';

const titleOf = (data: unknown) => (data as { title?: unknown } | null)?.title;
const describe = (job: Job) => `${job.queue} ${job.name} ${titleOf(job.data) ?? '-'} #${job.attempt}`;

/**
 * Traces the events of the queue module, and uses the writable ones to change what happens
 * to the reports: the jobs of the "emails" queue are left as they are
 */
@Service('queue_events_listener')
export default class QueueEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(QueuePreSendEvent, this.handlePreSend),
      on(QueuePostSendEvent, (event) =>
        trace(
          `POST_SEND ${event.getQueue()} ${event.getName()} id=${event.getId()} delay=${event.getDelay()} data=${JSON.stringify(event.getData())}`,
        ),
      ),
      on(QueueWorkerPreStartEvent, this.handleWorkerPreStart),
      // The test sends its signal to this process itself, whatever wraps it
      on(QueueWorkerPostStartEvent, (event) =>
        trace(
          `POST_START ${event.getQueue()} concurrency=${event.getConcurrency()} pid=${process.pid}`,
        ),
      ),
      on(QueueJobPreProcessEvent, this.handlePreProcess),
      on(QueueJobPostProcessEvent, this.handlePostProcess),
      on(QueueJobFailedEvent, this.handleFailed),
    ];
  }

  handlePreSend = (event: QueuePreSendEvent) => {
    trace(
      `PRE_SEND ${event.getQueue()} ${event.getName()} delay=${event.getDelay()} data=${JSON.stringify(event.getData())}`,
    );
    const title = titleOf(event.getData());
    if (event.getQueue() !== 'reports' || title === undefined) {
      return;
    }
    // Something every report is sent with, whatever sends it
    event.setData({ ...(event.getData() as object), requestedBy: 'listener' });
    if (title === 'scheduled') {
      event.setDelay(30).setNative({ label: 'scheduled' });
    }
    if (title === 'tampered') {
      // What a listener leaves must still be what the definition describes
      event.setData({ title: 42 });
    }
  };

  handleWorkerPreStart = (event: QueueWorkerPreStartEvent) => {
    trace(`PRE_START ${event.getQueue()} concurrency=${event.getConcurrency()}`);
    if (event.getQueue() === 'reports') {
      event.setConcurrency(2);
    }
  };

  handlePreProcess = (event: QueueJobPreProcessEvent) => {
    trace(`PRE_PROCESS ${describe(event.getJob())} processor=${event.getProcessor().constructor.name}`);
    if (titleOf(event.getJob().data) === 'blocked') {
      throw new Error('Reports are frozen');
    }
  };

  handlePostProcess = (event: QueueJobPostProcessEvent) => {
    trace(`POST_PROCESS ${describe(event.getJob())} result=${event.getResult()}`);
    if (titleOf(event.getJob().data) === 'unaudited') {
      throw new Error('Audit trail unavailable');
    }
  };

  handleFailed = (event: QueueJobFailedEvent) => {
    const error = event.getError();
    trace(
      `FAILED ${describe(event.getJob())} retry=${event.getRetry()} delay=${event.getDelay()} error=${error.message}`,
    );
    // The provider says when to come back, whatever the attempts the queue allows
    if (error instanceof RateLimitedError) {
      event.setRetry(true).setDelay(error.retryAfter);
    }
    if (titleOf(event.getJob().data) === 'jinxed') {
      throw new Error('The listener is jinxed too');
    }
  };
}
