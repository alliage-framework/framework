import { Constructor, Dependency } from '@alliage/di';
import { defineEvent } from '@alliage/lifecycle';

export enum SERVICE_LOADER_EVENTS {
  BEFORE_ALL = '@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ALL',
  AFTER_ALL = '@service-loader/SERVICE_LOADER_EVENTS/AFTER_ALL',
  BEFORE_ONE = '@service-loader/SERVICE_LOADER_EVENTS/BEFORE_ONE',
  AFTER_ONE = '@service-loader/SERVICE_LOADER_EVENTS/AFTER_ONE',
}

export interface ServiceLoaderAllEventPayload {
  basePath: string;
  paths: readonly string[];
  exclude: readonly string[];
}

export class ServiceLoaderBeforeAllEvent extends defineEvent<ServiceLoaderAllEventPayload>()(
  SERVICE_LOADER_EVENTS.BEFORE_ALL,
  { writable: ['paths', 'exclude'], frozen: ['paths', 'exclude'] },
) {}

export class ServiceLoaderAfterAllEvent extends defineEvent<ServiceLoaderAllEventPayload>()(
  SERVICE_LOADER_EVENTS.AFTER_ALL,
  { frozen: ['paths', 'exclude'] },
) {}

export interface ServiceLoaderOneEventPayload {
  modulePath: string;
  name: string;
  constructor: Constructor;
  dependencies: readonly Dependency[];
}

export class ServiceLoaderBeforeOneEvent extends defineEvent<ServiceLoaderOneEventPayload>()(
  SERVICE_LOADER_EVENTS.BEFORE_ONE,
  { writable: ['constructor', 'dependencies'], frozen: ['dependencies'] },
) {}

export class ServiceLoaderAfterOneEvent extends defineEvent<ServiceLoaderOneEventPayload>()(
  SERVICE_LOADER_EVENTS.AFTER_ONE,
  { frozen: ['dependencies'] },
) {}
