export const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60 } as const;

export type LogLevel = keyof typeof LEVELS;

/** What a level can be compared to: a level, or `silent` for nothing at all */
export const THRESHOLDS = { ...LEVELS, silent: Infinity } as const;

export type LogThreshold = keyof typeof THRESHOLDS;

export type LogFields = Record<string, unknown>;

export interface LogRecord {
  /** Milliseconds since the epoch, taken when the record was logged */
  time: number;
  level: LogLevel;
  scope: string;
  message: string;
  fields: LogFields;
}

/** Where a transport sends the records it accepts */
export interface LogWriter {
  write(record: LogRecord): void;
  /** For a writer that keeps records before sending them: called before the process ends */
  flush?(): void | Promise<void>;
}

/** A scope covers itself and what is under it: "rest-api" covers "rest-api.validation" */
export function isInScope(scope: string, parent: string) {
  return scope === parent || scope.startsWith(`${parent}.`);
}
