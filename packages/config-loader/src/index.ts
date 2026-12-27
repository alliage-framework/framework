import path from 'path';
import { promises as fs } from 'fs';
import { pathToFileURL } from 'url';

import { defineService } from '@alliage/di';
import { AbstractLifeCycleAwareModule, EventManager, InitEvent, on } from '@alliage/lifecycle';

import {
  ConfigPreLoadEvent,
  ConfigLoadEvent,
  ConfigPreFileLoadEvent,
  ConfigPreFileParseEvent,
  ConfigPostFileParseEvent,
  ConfigPostFileParseEventPayload,
  ConfigPostEnvVariableInjectionEvent,
  ConfigPostFileLoadEvent,
  ConfigPostLoadEvent,
} from './events.js';
import { createEnvVariableReaders, injectEnvVariables } from './helpers.js';
import { ConfigCompiler } from './compiler.js';

const CONFIG_PATH = './config';

export default class ConfigurationLoaderModule extends AbstractLifeCycleAwareModule {
  provides = [defineService('config_compiler', ConfigCompiler, [])];

  getEventHandlers() {
    return [on(InitEvent, this.handleInit)];
  }

  handleInit = async (event: InitEvent) => {
    const serviceContainer = event.getServiceContainer();
    const eventManager = serviceContainer.getInstanceOf(EventManager);

    const compiler = serviceContainer.getInstanceOf(ConfigCompiler);

    const preloadEvent = await eventManager.emit(
      new ConfigPreLoadEvent({
        configPath: path.resolve(CONFIG_PATH),
        compiledConfigPath: compiler.outputPath,
        configs: [],
      }),
    );
    const loadEvent = await eventManager.emit(
      new ConfigLoadEvent({ configs: [...preloadEvent.getConfigs()] }),
    );

    const configPath = preloadEvent.getConfigPath();
    const configs = loadEvent.getConfigs();
    compiler.outputPath = preloadEvent.getCompiledConfigPath();

    await Promise.all(
      configs.map(async ({ fileName, validator }) => {
        // Development reads what is being edited. Elsewhere the compiled version is read when
        // there is one: an application that was not built, or has no builder, still starts
        const compiledFilePath = compiler.getFilePath(fileName);
        const compiled =
          event.getEnv() !== 'development' &&
          (await fs.access(compiledFilePath).then(
            () => true,
            () => false,
          ));

        const preFileLoadEvent = await eventManager.emit(
          new ConfigPreFileLoadEvent({
            configPath: compiled ? compiler.outputPath : configPath,
            fileName,
            filePath: compiled ? compiledFilePath : `${configPath}/${fileName}.yaml`,
          }),
        );

        const configFilePath = preFileLoadEvent.getFilePath();
        let config: unknown;
        if (compiled) {
          const { default: read } = await import(pathToFileURL(configFilePath).href);
          config = read(createEnvVariableReaders(configFilePath));
        } else {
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
          // Imported here: reading the compiled files must not cost the load of the YAML parser
          const { parse } = await import('yaml');

          const postFileParseEvent = await eventManager.emit(
            new ConfigPostFileParseEvent({
              fileName,
              filePath: configFilePath,
              config: parse(preFileParseEvent.getContent()),
            }),
          );
          compiler.add(fileName, configFilePath, postFileParseEvent.getConfig());

          config = injectEnvVariables(configFilePath, postFileParseEvent.getConfig());
        }

        const postEnvVariableInjectionEvent = await eventManager.emit(
          new ConfigPostEnvVariableInjectionEvent({
            fileName,
            filePath: configFilePath,
            config: validator(configFilePath, config) as ConfigPostFileParseEventPayload['config'],
          }),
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
export { ConfigCompiler, ConfigCompilationError } from './compiler.js';
export { toJSONSchema, writeConfigSchemas } from './json-schema.js';
export * from './events.js';
export * from './validators/index.js';
