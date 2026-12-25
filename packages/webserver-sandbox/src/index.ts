 
import net from 'net';
import { setTimeout as wait } from 'timers/promises';

import { CommandOptions, Sandbox } from '@alliage/sandbox';
import getPort from 'get-port';
import axios, { AxiosInstance } from 'axios';

interface WebserverOptions {
  isSecure?: boolean;
  port?: number;
  commandOptions?: CommandOptions;
  environment?: string;
  timeout?: number;
}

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

export class WebserverSandbox {
  private sandbox: Sandbox;

  private command: ReturnType<Sandbox['run']> | undefined;

  private started = false;

  private client: AxiosInstance | undefined;

  constructor(sandbox: Sandbox) {
    this.sandbox = sandbox;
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

  static create(sandbox: Sandbox) {
    return new WebserverSandbox(sandbox);
  }
}

export * from './adapter-conformance.js';
