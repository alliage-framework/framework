import { randomUUID } from 'crypto';
import http, { Server } from 'http';
import https, { Server as SecureServer } from 'https';
import { createRequire } from 'module';

import express, {
  Express,
  Request as NativeRequest,
  Response as NativeResponse,
  NextFunction,
} from 'express';
import {
  AbstractAdapter,
  InitializeParameters,
  REQUEST_PHASE,
  ServerOptions,
  AbstractController,
  AbstractMiddleware,
  Context,
  AdapterNotFoundEvent,
  AdapterPostControllerEvent,
  AdapterPostRequestEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
} from '@alliage/webserver';
import { fork } from '@alliage/di';
import { EventManager } from '@alliage/lifecycle';
import { Logger, LoggerFactory } from '@alliage/logger';

import { Request } from '../network/request.js';
import { Response } from '../network/response.js';
import { Config } from '../config.js';

const require = createRequire(import.meta.url);
const expressVersion = require('express/package.json').version;
export const ADAPTER_NAME = `express-${expressVersion}`;

export class ExpressAdapter extends AbstractAdapter {
  private config: Config;

  private eventManager: EventManager;

  private app: Express;

  private server?: Server | SecureServer = undefined;

  private serverStarted = false;

  // Weak: a request that never reaches the last handler (unhandled error, native middleware
  // answering by itself, aborted connection) must not be kept in memory
  private requests = new WeakMap<NativeRequest, Request>();

  private responses = new WeakMap<NativeResponse, Response>();

  private log: Logger;

  private requestLog: Logger;

  constructor(
    config: Config,
    eventManager: EventManager,
    private loggers: LoggerFactory,
    private env = 'production',
  ) {
    super();
    this.eventManager = eventManager;
    this.config = config;
    this.log = loggers.getLogger('webserver-express');
    // The scope of the web server, whatever the adapter: applications filter on it
    this.requestLog = loggers.getLogger('webserver.request');
    this.app = express();
  }

  getName = () => ADAPTER_NAME;

  initialize({ middlewares, controllers, options }: InitializeParameters) {
    // Express reads NODE_ENV, which nothing sets in an Alliage application, and answers an
    // unhandled error with its stack trace unless its "env" is "production"
    this.app.set('env', this.env === 'development' ? 'development' : 'production');
    Object.entries(this.config.settings).forEach(([key, value]) => this.app.set(key, value));

    const [preMiddlewares, postMiddlewares] = middlewares.reduce(
      ([pre, post], middleware) => {
        const part = middleware.getRequestPhase() === REQUEST_PHASE.PRE_CONTROLLER ? pre : post;
        part.push(middleware);
        return [pre, post];
      },
      [[], []] as [AbstractMiddleware[], AbstractMiddleware[]],
    );

    this.app.use((req, res, next) =>
      // One branch per request: what is bound in it is in everything logged while the request
      // is handled, whichever service logs it
      fork(async () => {
        const requestId = randomUUID();
        this.loggers.bind({ requestId });
        this.logRequest(req, res, requestId);

        const request = this.getRequest(req);
        const response = this.getResponse(res);
        await this.eventManager.emit(
          new AdapterPreRequestEvent({ request, response, adapter: ADAPTER_NAME }),
        );
        next();
      }),
    );

    this.registerMiddlewares(preMiddlewares);

    controllers.forEach((controller: AbstractController) => {
      const routes = controller.getRoutes();
      routes.forEach(([method, path, handler]) => {
        const verb = method.toLowerCase() as keyof Express;
        this.app[verb](
          path,
          async (req: NativeRequest, res: NativeResponse, next: NextFunction) => {
            const request = this.getRequest(req);
            const response = this.getResponse(res);
            // Only the first route matching the request runs its action
            if (request.getExtraPayload('controller_matched')) {
              next();
              return;
            }
            request.setExtraPayload('controller_matched', true);
            try {
              if (!response.isFinished()) {
                const preControllerEvent = await this.eventManager.emit(
                  new AdapterPreControllerEvent({
                    controller,
                    handler,
                    request,
                    response,
                    arguments: [request, response, ADAPTER_NAME],
                    adapter: ADAPTER_NAME,
                  }),
                );
                const returnedValue = await handler.call(
                  controller,
                  ...preControllerEvent.getArguments(),
                );
                await this.eventManager.emit(
                  new AdapterPostControllerEvent({
                    controller,
                    handler,
                    request,
                    response,
                    returnedValue,
                    adapter: ADAPTER_NAME,
                  }),
                );
              }
              next();
            } catch (e) {
              next(e);
            }
          },
        );
      });
    });
    this.app.use(async (req: NativeRequest, res: NativeResponse, next: NextFunction) => {
      const request = this.getRequest(req);
      const response = this.getResponse(res);

      if (!request.getExtraPayload('controller_matched')) {
        response.setStatus(404).setBody('Not found');
        await this.eventManager.emit(
          new AdapterNotFoundEvent({ request, response, adapter: ADAPTER_NAME }),
        );
        response.end();
      }
      next();
    });

    this.registerMiddlewares(postMiddlewares);

    // End the response
    this.app.use(async (req, res) => {
      const response = this.getResponse(res);
      const request = this.getRequest(req);
      response.end();
      await this.eventManager.emit(
        new AdapterPostRequestEvent({ request, response, adapter: ADAPTER_NAME }),
      );
    });

    // An error that nothing handled: told with the request it belongs to, then left to
    // Express, which answers it
    this.app.use((error: Error, _req: NativeRequest, _res: NativeResponse, next: NextFunction) => {
      this.requestLog.error('Request failed', { error });
      next(error);
    });

    this.server = options.isSecured
      ? https.createServer(
          {
            cert: options.certificate,
            key: options.privateKey,
          },
          this.app,
        )
      : http.createServer(this.app);

    return this;
  }

  start({ port, host }: ServerOptions) {
    const server = this.getNativeServer();
    return new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, async () => {
        // Once it listens, nothing waits for the promise anymore: an error is logged
        server.off('error', reject);
        server.on('error', (error) => this.log.error('Server error', { error }));
        this.serverStarted = true;
        resolve();
      });
    });
  }

  stop() {
    return new Promise<void>((resolve, reject) => {
      if (!this.server || !this.serverStarted) {
        resolve();
        return;
      }
      this.server.removeAllListeners('error');
      this.server.close(async (err?: Error) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  }

  getNativeServer(): http.Server | https.Server {
    if (!this.server) {
      throw new Error('The server is not initialized yet.');
    }
    return this.server;
  }

  private registerMiddlewares(middlewares: AbstractMiddleware[]) {
    middlewares.forEach((middleware) => {
      const handlesError = middleware.apply.length > 1;
      const handler = async (
        req: NativeRequest,
        res: NativeResponse,
        next: NextFunction,
        error?: Error,
      ) => {
        const request = this.getRequest(req);
        const response = this.getResponse(res);
        if (response.isFinished()) {
          next();
          return;
        }
        try {
          await middleware.apply(new Context(request, response, ADAPTER_NAME), error);
          next();
        } catch (e) {
          next(e);
        }
      };
      this.app.use(
        handlesError
          ? (err: Error, req: NativeRequest, res: NativeResponse, next: NextFunction) =>
              handler(req, res, next, err)
          : (req: NativeRequest, res: NativeResponse, next: NextFunction) =>
              handler(req, res, next),
      );
    });
  }

  /**
   * Logs how the request ends, from the native response: it is the only one that sees every
   * end (a native middleware that answers, an error left to Express, a client that goes away)
   * and the status that was really sent
   */
  private logRequest(req: NativeRequest, res: NativeResponse, requestId: string) {
    const startedAt = Date.now();
    // Without the query string, where secrets travel
    const { method, path } = req;
    res.once('close', () => {
      // Given explicitly: this listener can be called outside the branch of the request
      const fields = { requestId, method, path, durationMs: Date.now() - startedAt };
      if (!res.writableFinished) {
        this.requestLog.warn('Request aborted', fields);
      } else {
        this.requestLog[res.statusCode >= 500 ? 'error' : 'info']('Request handled', {
          ...fields,
          status: res.statusCode,
        });
      }
    });
  }

  private getRequest(req: NativeRequest) {
    let request = this.requests.get(req);
    if (!request) {
      request = new Request(req);
      this.requests.set(req, request);
    }
    return request;
  }

  private getResponse(res: NativeResponse) {
    let response = this.responses.get(res);
    if (!response) {
      response = new Response(res);
      this.responses.set(res, response);
    }
    return response;
  }
}
