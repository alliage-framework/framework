import { defineEvent } from '@alliage/lifecycle';

export type Config = { fileName: string; validator: (configPath: string, config: unknown) => unknown };

export interface ConfigPreLoadEventPayload {
  configPath: string;
  /** Where the compiled files are written to by the build, and read from outside of development */
  compiledConfigPath: string;
  configs: Config[];
}

export class ConfigPreLoadEvent extends defineEvent<ConfigPreLoadEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/PRE_LOAD',
  { writable: ['configPath', 'compiledConfigPath', 'configs'], frozen: ['configs'] },
) {}

export interface ConfigLoadEventPayload {
  configs: Config[];
}

export class ConfigLoadEvent extends defineEvent<ConfigLoadEventPayload>()('@configuration-loader/CONFIG_EVENTS/LOAD', {
  writable: ['configs'],
  frozen: ['configs'],
}) {
  addConfig(config: Config) {
    this.setConfigs([...this.getConfigs(), config]);
    return this;
  }
}

export interface ConfigPreFileLoadEventPayload {
  configPath: string;
  filePath: string;
  fileName: string;
}

export class ConfigPreFileLoadEvent extends defineEvent<ConfigPreFileLoadEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/PRE_FILE_LOAD',
  { writable: ['filePath'] },
) {}

export interface ConfigPreFileParseEventPayload {
  fileName: string;
  filePath: string;
  content: string;
}

export class ConfigPreFileParseEvent extends defineEvent<ConfigPreFileParseEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/PRE_FILE_PARSE',
  { writable: ['content'] },
) {}

interface ConfigObject {
  [key: string]: ConfigValue;
}

type ConfigValue = string | number | boolean | ConfigObject | ConfigValue[];

export interface ConfigPostFileParseEventPayload {
  fileName: string;
  filePath: string;
  config: ConfigObject;
}

export class ConfigPostFileParseEvent extends defineEvent<ConfigPostFileParseEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/POST_FILE_PARSE',
  { writable: ['config'] },
) {}

export class ConfigPostEnvVariableInjectionEvent extends defineEvent<ConfigPostFileParseEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/POST_ENV_VARIABLE_INJECTION',
  { writable: ['config'] },
) {}

export interface ConfigPostFileLoadEventPayload {
  fileName: string;
  filePath: string;
}

export class ConfigPostFileLoadEvent extends defineEvent<ConfigPostFileLoadEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/POST_FILE_LOAD',
) {}

export interface ConfigPostLoadEventPayload {
  configs: readonly Config[];
}

export class ConfigPostLoadEvent extends defineEvent<ConfigPostLoadEventPayload>()(
  '@configuration-loader/CONFIG_EVENTS/POST_LOAD',
  { frozen: ['configs'] },
) {}
