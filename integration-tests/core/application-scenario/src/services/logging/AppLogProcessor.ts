import { AbstractLogProcessor, LogRecord } from '@alliage/logger';
import { Service } from '@alliage/service-loader';

@Service('app_log_processor')
export default class AppLogProcessor extends AbstractLogProcessor {
  process(record: LogRecord) {
    if (record.message === 'Dropped by the processor') {
      return null;
    }
    return record.scope === 'app.orders'
      ? { ...record, fields: { ...record.fields, processed: true } }
      : record;
  }
}
