import { RequestListener } from 'http';

import express from 'express';
import { AbstractAdapter, RequestListenerParameters } from '@alliage/webserver';

import { Request } from '../network/request.js';
import { Response } from '../network/response.js';
import { Config } from '../config.js';

export const ADAPTER_NAME = 'express';

export class ExpressAdapter extends AbstractAdapter {
  constructor(
    private config: Config,
    private env = 'production',
  ) {
    super();
  }

  getName = () => ADAPTER_NAME;

  // Annotated: the inferred type names packages this one does not depend on
  createRequestListener({ routes, fallback }: RequestListenerParameters): RequestListener {
    const app = express();
    // Express reads NODE_ENV, which nothing sets in an Alliage application, and answers an
    // error of its own (a URL it cannot decode...) with its stack trace unless its "env" is
    // "production"
    app.set('env', this.env === 'development' ? 'development' : 'production');
    Object.entries(this.config.settings).forEach(([key, value]) => app.set(key, value));

    // "next" is never called: only the first route matching a request gets it
    routes.forEach(({ method, path, handle }) => {
      app[method.toLowerCase() as 'get'](path, (req, res) => {
        handle(new Request(req), new Response(res));
      });
    });
    app.use((req, res) => {
      fallback(new Request(req), new Response(res));
    });

    return app;
  }
}
