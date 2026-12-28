import { AdapterSendOptions, JobPayload, MemoryQueueAdapter } from '@alliage/queue';
import { Service } from '@alliage/service-loader';

/**
 * An adapter of the application itself: it carries the jobs as the memory one does, and
 * writes what it is asked to send
 */
@Service('recording_adapter')
export default class RecordingAdapter extends MemoryQueueAdapter {
  getName() {
    return 'recording';
  }

  send(queue: string, job: JobPayload, options: AdapterSendOptions) {
    // The options of the broker, when the job has some
    const native = options.native === undefined ? '' : ` native=${JSON.stringify(options.native)}`;
    process.stdout.write(`[adapter] ${queue} ${job.name} delay=${options.delay}${native}\n`);
    return super.send(queue, job, options);
  }
}
