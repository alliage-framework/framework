import { BranchState } from '@alliage/di';

import type { Config } from './config.js';
import { Logger } from './logger.js';
import { AbstractLogProcessor } from './processor.js';
import {
  isInScope,
  LEVELS,
  LogFields,
  LogLevel,
  LogRecord,
  LogThreshold,
  LogWriter,
  THRESHOLDS,
} from './record.js';
import { redact } from './redact.js';
import {
  AbstractLogTransport,
  TransportParamsValidationError,
  UnknownTransportError,
} from './transport/abstract-transport.js';

interface Output {
  level: number;
  only?: string[];
  except: string[];
  writer: LogWriter;
}

interface Pipeline {
  fields: LogFields;
  redactions: string[][];
  processors: AbstractLogProcessor[];
  outputs: Output[];
}

/**
 * Creates the loggers and holds what they share: the levels, the fields bound
 * to the current branch and where the records go. Until it is configured it
 * keeps every record, and writes them once it knows what was asked for.
 */
export class LoggerFactory {
  private bindings = new BranchState<LogFields>({});

  private pending: LogRecord[] = [];

  private pipeline?: Pipeline;

  private level: number = THRESHOLDS.trace;

  private scopeLevels: [string, number][] = [];

  private thresholds = new Map<string, number>();

  private routes = new Map<string, Output[]>();

  getLogger(scope: string) {
    return new Logger(this, scope);
  }

  /**
   * Adds fields to every record logged from the current branch, whatever the
   * scope, and from the branches forked from it afterwards
   */
  bind(fields: LogFields) {
    this.bindings.set({ ...this.bindings.get(), ...fields });
  }

  /** Changes the level of a scope and what is under it, or of everything else */
  setLevel(level: LogThreshold, scope?: string) {
    if (scope === undefined) {
      this.level = THRESHOLDS[level];
    } else {
      this.scopeLevels = [
        ...this.scopeLevels.filter(([name]) => name !== scope),
        [scope, THRESHOLDS[level]],
      ];
    }
    this.thresholds.clear();
  }

  isLevelEnabled(level: LogLevel, scope: string) {
    return LEVELS[level] >= this.getThreshold(scope);
  }

  isConfigured() {
    return this.pipeline !== undefined;
  }

  configure(
    config: Config,
    transports: AbstractLogTransport[],
    processors: AbstractLogProcessor[],
  ) {
    const outputs = config.transports.map(({ type, level = 'trace', scopes = {}, ...params }) => {
      const transport = transports.find((candidate) => candidate.getName() === type);
      if (!transport) {
        throw new UnknownTransportError(
          type,
          transports.map((candidate) => candidate.getName()),
        );
      }
      const result = transport.getParamsSchema().safeParse(params);
      if (!result.success) {
        throw new TransportParamsValidationError(type, result.error.issues);
      }
      return {
        level: THRESHOLDS[level],
        only: scopes.only,
        except: scopes.except ?? [],
        writer: transport.createWriter(result.data),
      };
    });

    this.level = THRESHOLDS[config.level];
    this.scopeLevels = Object.entries(config.scopes).map(([scope, level]) => [
      scope,
      THRESHOLDS[level],
    ]);
    this.thresholds.clear();
    this.routes.clear();
    this.pipeline = {
      fields: config.fields,
      redactions: config.redact.map((path) => path.split('.')),
      processors,
      outputs,
    };

    // What was logged before the levels were known
    const { pending } = this;
    this.pending = [];
    pending
      .filter(({ level, scope }) => this.isLevelEnabled(level, scope))
      .forEach((record) => this.write(record, this.pipeline as Pipeline));
  }

  /** Lets the writers send what they still hold: await it before ending the process */
  async flush() {
    await Promise.all((this.pipeline?.outputs ?? []).map(({ writer }) => writer.flush?.()));
  }

  /** What the loggers call. `fields` are the logger's own, then those of the call */
  log(level: LogLevel, scope: string, message: string, ...fields: (LogFields | undefined)[]) {
    if (!this.isLevelEnabled(level, scope)) {
      return;
    }
    const record = {
      time: Date.now(),
      level,
      scope,
      message,
      fields: Object.assign({}, this.bindings.get(), ...fields),
    };
    if (this.pipeline) {
      this.write(record, this.pipeline);
    } else {
      this.pending.push(record);
    }
  }

  private write(record: LogRecord, { fields, redactions, processors, outputs }: Pipeline) {
    let processed: LogRecord | null = { ...record, fields: { ...fields, ...record.fields } };
    for (const processor of processors) {
      processed = processor.process(processed);
      if (!processed) {
        return;
      }
    }
    // After the processors: what they add is hidden too
    const written = { ...processed, fields: redactions.reduce(redact, processed.fields) };

    let route = this.routes.get(written.scope);
    if (!route) {
      route = outputs.filter(
        ({ only, except }) =>
          (!only || only.some((scope) => isInScope(written.scope, scope))) &&
          !except.some((scope) => isInScope(written.scope, scope)),
      );
      this.routes.set(written.scope, route);
    }
    route
      .filter((output) => LEVELS[written.level] >= output.level)
      .forEach((output) => output.writer.write(written));
  }

  private getThreshold(scope: string) {
    let threshold = this.thresholds.get(scope);
    if (threshold === undefined) {
      // The most specific scope wins: "rest-api.validation" before "rest-api"
      threshold = this.scopeLevels
        .filter(([name]) => isInScope(scope, name))
        .reduce(
          (closest, current) => (current[0].length > closest[0].length ? current : closest),
          ['', this.level],
        )[1];
      this.thresholds.set(scope, threshold);
    }
    return threshold;
  }
}
