import path from 'path';
import { promises as fs } from 'fs';
import yaml from 'yaml';

import { AbstractLifeCycleAwareModule, EventManager, InitEvent, on } from '@alliage/lifecycle';

import {
  ConfigPreLoadEvent,
  ConfigLoadEvent,
  ConfigPreFileLoadEvent,
  ConfigPreFileParseEvent,
  ConfigPostFileParseEvent,
  ConfigPostEnvVariableInjectionEvent,
  ConfigPostFileLoadEvent,
  ConfigPostLoadEvent,
} from './events.js';
import { injectEnvVariables } from './helpers.js';

const CONFIG_PATH = './config';

export default class ConfigurationLoaderModule extends AbstractLifeCycleAwareModule {
  getEventHandlers() {
    return [on(InitEvent, this.handleInit)];
  }

  handleInit = async (event: InitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const preloadEvent = await eventManager.emit(
      new ConfigPreLoadEvent({ configPath: path.resolve(CONFIG_PATH), configs: [] }),
    );
    const loadEvent = await eventManager.emit(
      new ConfigLoadEvent({ configs: [...preloadEvent.getConfigs()] }),
    );

    const configPath = preloadEvent.getConfigPath();
    const configs = loadEvent.getConfigs();

    await Promise.all(
      configs.map(async ({ fileName, validator }) => {
        const preFileLoadEvent = await eventManager.emit(
          new ConfigPreFileLoadEvent({
            configPath,
            fileName,
            filePath: `${configPath}/${fileName}.yaml`,
          }),
        );

        const configFilePath = preFileLoadEvent.getFilePath();
        try {
          await fs.stat(configFilePath);
        } catch (_e) {
          throw new Error(`Can't find the following configuration file: ${configFilePath}`);
        }
        const preFileParseEvent = await eventManager.emit(
          new ConfigPreFileParseEvent({
            fileName,
            filePath: configFilePath,
            content: await fs.readFile(configFilePath, { encoding: 'utf8' }),
          }),
        );
        let config = yaml.parse(preFileParseEvent.getContent());

        const postFileParseEvent = await eventManager.emit(
          new ConfigPostFileParseEvent({ fileName, filePath: configFilePath, config }),
        );

        config = injectEnvVariables(configFilePath, postFileParseEvent.getConfig());
        config = validator(configFilePath, config);

        const postEnvVariableInjectionEvent = await eventManager.emit(
          new ConfigPostEnvVariableInjectionEvent({ fileName, filePath: configFilePath, config }),
        );

        serviceContainer.setParameter(fileName, postEnvVariableInjectionEvent.getConfig());

        await eventManager.emit(
          new ConfigPostFileLoadEvent({ fileName, filePath: configFilePath }),
        );
      }),
    );

    await eventManager.emit(new ConfigPostLoadEvent({ configs }));
  };
}

export { loadConfig, defineConfig, ConfigDefinition } from './helpers.js';
export { toJSONSchema, writeConfigSchemas } from './json-schema.js';
export * from './events.js';
export * from './validators/index.js';
