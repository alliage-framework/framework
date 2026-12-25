import { defineEvent } from '@alliage/lifecycle';

import { Config } from './config.js';

export interface LoggerConfigureEventPayload {
  config: Config;
}

/** Before the configuration of `config/logger.yaml` is applied: a listener can replace it */
export class LoggerPreConfigureEvent extends defineEvent<LoggerConfigureEventPayload>()(
  '@logger/LOGGER_EVENTS/PRE_CONFIGURE',
  { writable: ['config'] },
) {}

/** Once the records are written where the configuration says */
export class LoggerPostConfigureEvent extends defineEvent<LoggerConfigureEventPayload>()(
  '@logger/LOGGER_EVENTS/POST_CONFIGURE',
) {}
