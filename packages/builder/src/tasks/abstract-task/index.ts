import { z } from 'zod';

export abstract class AbstractTask<Schema extends z.ZodType = z.ZodType> {
  getParamsSchema(): Schema {
    return z.unknown() as unknown as Schema;
  }

  abstract getName(): string;

  abstract run(params: z.infer<Schema>): void | Promise<void>;
}

export class TaskParamsValidationError extends Error {
  public errors: object[] | null | undefined;

  public taskName: string;

  constructor(taskName: string, errors: object[] | null | undefined) {
    super(`Invalid params for ${taskName} build task`);
    this.errors = errors;
    this.taskName = taskName;
  }
}

export class UnknownTaskError extends Error {
  constructor(taskName: string, availableTasks: string[]) {
    super(
      `Unknown build task "${taskName}". Available build tasks: ["${availableTasks.join('", "')}"]`,
    );
  }
}

export function validateParams(taskName: string, schema: z.ZodType, params: unknown) {
  const result = schema.safeParse(params);
  if (!result.success) {
    throw new TaskParamsValidationError(taskName, result.error.issues);
  }
}
