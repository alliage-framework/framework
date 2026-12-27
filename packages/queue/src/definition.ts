import { InvalidJobDataError } from './errors.js';
import { Job } from './job.js';

/**
 * What describes the data of a job: any schema of a library that implements Standard Schema
 * (https://standardschema.dev), such as Zod. Only that interface is used, so that the schemas
 * of an application are validated by its own copy of its own library
 */
export interface JobSchema<Input = unknown, Output = Input> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => JobSchemaResult<Output> | Promise<JobSchemaResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

export interface JobSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

type JobSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<JobSchemaIssue> };

/**
 * A kind of job, declared once: the queue it goes through, its name and the shape of its
 * data. What sends it and what processes it are both typed from it
 */
export interface JobDefinition<
  Q extends string = string,
  N extends string = string,
  S extends JobSchema = JobSchema,
> {
  readonly queue: Q;
  readonly name: N;
  readonly data: S;
}

/**
 * What a method of a processor can be given the jobs of: a definition, or else a queue and
 * a name for jobs whose data nothing describes — those something else publishes. Without a
 * name, every job of the queue that no other method names
 */
export interface JobTarget {
  readonly queue: string;
  readonly name?: string | undefined;
  readonly data?: JobSchema | undefined;
}

/**
 * Declares a kind of job
 * @returns The same definition, with its exact type
 */
export function defineJob<const Q extends string, const N extends string, S extends JobSchema>(
  definition: JobDefinition<Q, N, S>,
) {
  return definition;
}

type Types<S extends JobSchema> = NonNullable<S['~standard']['types']>;

/**
 * What a job is sent with: what its schema accepts
 */
export type JobInput<D extends JobTarget> = D extends { data: infer S extends JobSchema }
  ? Types<S>['input']
  : unknown;

/**
 * What a method processing these jobs receives: the job, with its data as the schema
 * returns it
 */
export type JobOf<D extends JobTarget, Native = unknown> = Job<
  D extends { data: infer S extends JobSchema } ? Types<S>['output'] : unknown,
  Native
>;

/**
 * Validates the data of a job against its schema
 * @returns What the schema makes of the data
 */
export async function validateJobData(target: Required<JobTarget>, data: unknown) {
  const result = await target.data['~standard'].validate(data);
  if (result.issues) {
    throw new InvalidJobDataError(
      target.queue,
      target.name,
      result.issues.map(({ message, path = [] }) => ({
        message,
        // A segment is a key, or an object that holds one
        path: path
          .map((segment) => String(typeof segment === 'object' ? segment.key : segment))
          .join('.'),
      })),
    );
  }
  return result.value;
}
