 
import net from 'net';
import { setTimeout as wait } from 'timers/promises';

import { CommandOptions, Sandbox } from '@alliage/sandbox';
import getPort from 'get-port';
import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';

interface WebserverOptions {
  isSecure?: boolean;
  port?: number;
  commandOptions?: CommandOptions;
  environment?: string;
  timeout?: number;
}

/**
 * What a route accepts and what it answers
 */
export interface Route {
  params?: unknown;
  query?: unknown;
  body?: unknown;
  response?: unknown;
}

/**
 * The routes of an application by name: what the methods of `routes` are typed with
 */
export type Routes = Record<string, Route>;

/**
 * Where a route is: all the sandbox needs to send it a request
 */
export interface RouteDefinition<R extends Route = Route> {
  method: string;
  path: string;
  /**
   * Never set: only there to carry what the route accepts and answers, so that the routes of
   * the sandbox are typed by the definitions it is given
   */
  '~route'?: R;
}

export type RouteDefinitions<R extends Routes> = {
  [K in keyof R]: RouteDefinition<R[K]>;
};

type Nothing = Record<never, never>;

// The parts of the request of a route; one that requires nothing can be left out
type Input<R, P = Omit<R, 'response'>> = {
  [K in keyof P as Nothing extends P[K] ? never : K]: P[K];
} & { [K in keyof P as Nothing extends P[K] ? K : never]?: P[K] };

type RequestArguments<R, I = Input<R>> = Nothing extends I
  ? // An empty object type accepts anything: a route without any part takes no input
    [input?: keyof I extends never ? undefined : I, config?: AxiosRequestConfig]
  : [input: I, config?: AxiosRequestConfig];

export class TimeoutExceededError extends Error {
  constructor(public stdout: string, public stderr: string) {
    super('Timeout Exceeded.');
  }
}

export class ServerExitedError extends Error {
  constructor(public stdout: string, public stderr: string) {
    super('Server exited before listening.');
  }
}

// How long to wait between two attempts to reach the server, in milliseconds
const PROBE_INTERVAL = 50;

/**
 * Whether something accepts the connections on the port: what a client needs to send a request
 */
function canConnect(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect(port, 'localhost');
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

export class WebserverSandbox<R extends Routes = Nothing> {
  /**
   * A method for each route the sandbox was given, named after it. It takes the parameters of
   * the path, the query string and the body of the request, then what else axios accepts
   * (`headers`, `validateStatus`...).
   */
  readonly routes: {
    [K in keyof R]: (...args: RequestArguments<R[K]>) => Promise<AxiosResponse<R[K]['response']>>;
  };

  private sandbox: Sandbox;

  private command: ReturnType<Sandbox['run']> | undefined;

  private started = false;

  private client: AxiosInstance | undefined;

  constructor(sandbox: Sandbox, routes?: RouteDefinitions<R>) {
    this.sandbox = sandbox;
    this.routes = Object.fromEntries<unknown>(
      Object.entries(routes ?? {}).map(([name, route]) => [
        name,
        (input?: Route, config?: AxiosRequestConfig) => this.send(route, input, config),
      ]),
    ) as typeof this.routes;
  }

  async start({
    isSecure = false,
    port,
    commandOptions,
    environment = 'production',
    timeout = 5000,
  }: WebserverOptions = {}) {
    const serverPort = port ?? (await getPort());
    // Whatever listens there already would be taken for the application
    if (await canConnect(serverPort)) {
      throw new Error(`Port ${serverPort} is already in use.`);
    }
    this.command = this.sandbox.run(
      ['web', serverPort.toString(), `--env=${environment}`],
      commandOptions,
    );
    this.client = axios.create({
      baseURL: `http${isSecure ? 's' : ''}://localhost:${serverPort}`,
    });

    const child = this.command.process;
    let output = '';
    let errorOutput = '';
    child.stdout!.on('data', (data) => {
      output += data;
    });
    child.stderr!.on('data', (data) => {
      errorOutput += data;
    });

    // The server is started once its port can be reached, whatever the application writes
    let waiting = true;
    let timer!: NodeJS.Timeout;
    const failure = new Promise<Error>((resolve) => {
      timer = setTimeout(() => resolve(new TimeoutExceededError(output, errorOutput)), timeout);
      // "close" rather than "exit": everything the application wrote has been read
      child.once('close', () => resolve(new ServerExitedError(output, errorOutput)));
    });
    const listening = (async () => {
      while (waiting && !(await canConnect(serverPort))) {
        await wait(PROBE_INTERVAL);
      }
    })();

    const error = await Promise.race([listening, failure]);
    waiting = false;
    clearTimeout(timer);
    if (error) {
      throw error;
    }
    this.started = true;
  }

  private throwIfNotStarted() {
    if (!this.started) {
      throw new Error('Server has not been started yet.');
    }
  }

  getClient() {
    this.throwIfNotStarted();
    return this.client!;
  }

  private send(
    { method, path }: { method: string; path: string },
    { params = {}, query, body }: Route = {},
    config?: AxiosRequestConfig,
  ) {
    return this.getClient().request({
      ...config,
      method,
      // ponytail: only the ":name" parameters. A wildcard or an optional group of the path
      // needs `compile()` of path-to-regexp; until then, such a route goes through getClient()
      url: path.replace(/:(\w+)/g, (_, name) =>
        encodeURIComponent(String((params as Record<string, unknown>)[name])),
      ),
      params: query,
      data: body,
    });
  }

  getProcess() {
    this.throwIfNotStarted();
    return this.command!.process;
  }

  stop() {
    this.throwIfNotStarted();
    const promise = this.command!.waitCompletion();
    this.command!.process.kill();
    return promise;
  }

  static create<R extends Routes = Nothing>(sandbox: Sandbox, routes?: RouteDefinitions<R>) {
    return new WebserverSandbox(sandbox, routes);
  }
}

export * from './adapter-conformance.js';
