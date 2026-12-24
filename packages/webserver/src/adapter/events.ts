 
import http from 'http';
import https from 'https';

import { defineEvent } from '@alliage/lifecycle';

import { AbstractRequest } from '../network/request.js';
import { AbstractResponse } from '../network/response.js';
import { AbstractController, RouteHandler } from '../controller/index.js';

import { ServerOptions } from './interface.js';

export interface AdapterRequestEventPayload {
  request: AbstractRequest;
  response: AbstractResponse;
  adapter: string;
}

export class AdapterPreRequestEvent extends defineEvent<AdapterRequestEventPayload>()(
  '@webserver/ADAPTER_EVENTS/PRE_REQUEST',
) {}

export class AdapterPostRequestEvent extends defineEvent<AdapterRequestEventPayload>()(
  '@webserver/ADAPTER_EVENTS/POST_REQUEST',
) {}

export class AdapterNotFoundEvent extends defineEvent<AdapterRequestEventPayload>()(
  '@webserver/ADAPTER_EVENTS/NOT_FOUND',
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
  '@webserver/ADAPTER_EVENTS/PRE_CONTROLLER',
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
  '@webserver/ADAPTER_EVENTS/POST_CONTROLLER',
) {}

export interface AdapterServerInitializedEventPayload {
  options: ServerOptions;
  adapter: string;
  server: http.Server | https.Server;
}

export class AdapterServerInitializedEvent extends defineEvent<AdapterServerInitializedEventPayload>()(
  '@webserver/ADAPTER_EVENTS/SERVER_INITIALIZED',
) {}

export interface AdapterServerStartedEventPayload {
  options: ServerOptions;
  adapter: string;
}

export class AdapterServerStartedEvent extends defineEvent<AdapterServerStartedEventPayload>()(
  '@webserver/ADAPTER_EVENTS/SERVER_STARTED',
) {}

interface AdapterServerStoppedEventPayload {
  adapter: string;
}

export class AdapterServerStoppedEvent extends defineEvent<AdapterServerStoppedEventPayload>()(
  '@webserver/ADAPTER_EVENTS/SERVER_STOPPED',
) {}
