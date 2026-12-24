 
import http from 'http';
import https from 'https';

import { defineEvent } from '@alliage/lifecycle';

import { AbstractRequest } from '../network/request.js';
import { AbstractResponse } from '../network/response.js';
import { AbstractController, RouteHandler } from '../controller/index.js';

import { ServerOptions } from './interface.js';

export enum ADAPTER_EVENTS {
  PRE_REQUEST = '@webserver/ADAPTER_EVENTS/PRE_REQUEST',
  POST_REQUEST = '@webserver/ADAPTER_EVENTS/POST_REQUEST',
  NOT_FOUND = '@webserver/ADAPTER_EVENTS/NOT_FOUND',

  PRE_CONTROLLER = '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
  POST_CONTROLLER = '@webserver/ADAPTER_EVENTS/POST_CONTROLLER',

  SERVER_INITIALIZED = '@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED',
  SERVER_STARTED = '@webserver/ADAPTER_EVENTS/SERVER_STARTED',
  SERVER_STOPPED = '@webserver/ADAPTER_EVENTS/SERVER_STOPPED',
}

export interface AdapterRequestEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  adapter: string;
}

export class AdapterPreRequestEvent extends defineEvent<AdapterRequestEventPayload>()(
  ADAPTER_EVENTS.PRE_REQUEST,
) {}

export class AdapterPostRequestEvent extends defineEvent<AdapterRequestEventPayload>()(
  ADAPTER_EVENTS.POST_REQUEST,
) {}

export class AdapterNotFoundEvent extends defineEvent<AdapterRequestEventPayload>()(
  ADAPTER_EVENTS.NOT_FOUND,
) {}

interface AdapterPreControllerEventPayload {
  controller: AbstractController;
  handler: RouteHandler;
  request: AbstractRequest;
  response: AbstractResponse;
  arguments: unknown[];
  adapter: string;
}

export class AdapterPreControllerEvent extends defineEvent<AdapterPreControllerEventPayload>()(
  ADAPTER_EVENTS.PRE_CONTROLLER,
  { writable: ['arguments'] },
) {}

interface AdapterPostControllerEventPayload {
  controller: AbstractController;
  handler: RouteHandler;
  request: AbstractRequest;
  response: AbstractResponse;
  returnedValue: unknown;
  adapter: string;
}

export class AdapterPostControllerEvent extends defineEvent<AdapterPostControllerEventPayload>()(
  ADAPTER_EVENTS.POST_CONTROLLER,
) {}

export interface AdapterServerInitializedEventPayload {
  options: ServerOptions;
  adapter: string;
  server: http.Server | https.Server;
}

export class AdapterServerInitializedEvent extends defineEvent<AdapterServerInitializedEventPayload>()(
  ADAPTER_EVENTS.SERVER_INITIALIZED,
) {}

export interface AdapterServerStartedEventPayload {
  options: ServerOptions;
  adapter: string;
}

export class AdapterServerStartedEvent extends defineEvent<AdapterServerStartedEventPayload>()(
  ADAPTER_EVENTS.SERVER_STARTED,
) {}

interface AdapterServerStoppedEventPayload {
  adapter: string;
}

export class AdapterServerStoppedEvent extends defineEvent<AdapterServerStoppedEventPayload>()(
  ADAPTER_EVENTS.SERVER_STOPPED,
) {}
