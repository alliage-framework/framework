import { ORPCError } from "@orpc/contract";
import { z } from "zod";

import { Contract, ContractError } from "../../contract.js";

const PARTS = ["params", "query", "body"];

/**
 * What is read of an oRPC contract. Declared here instead of imported: the types of oRPC
 * reference a dependency applications do not have, and must stay out of the declarations
 * of this package.
 */
interface ORPCContract {
  "~orpc": {
    route: {
      method?: Contract["method"];
      path?: string;
      inputStructure?: "compact" | "detailed";
      outputStructure?: "compact" | "detailed";
      successStatus?: number;
      successDescription?: string;
      summary?: string;
      description?: string;
      tags?: readonly string[];
      operationId?: string;
    };
    inputSchema?: unknown;
    outputSchema?: unknown;
    errorMap: Record<
      string,
      { status?: number; message?: string; data?: unknown } | undefined
    >;
  };
}

type Part<I, K extends string> =
  I extends z.ZodObject<infer Shape>
    ? K extends keyof Shape
      ? Shape[K]
      : undefined
    : undefined;

/**
 * The contract `fromORPCContract` makes of the oRPC contract `P`
 */
type FromORPCContract<
  P extends ORPCContract,
  // Optional in oRPC, whatever the contract declares
  I = NonNullable<P["~orpc"]["inputSchema"]>,
  O = NonNullable<P["~orpc"]["outputSchema"]>,
> = Omit<Contract, "params" | "query" | "body" | "response"> & {
  params: Part<I, "params">;
  query: Part<I, "query">;
  body: Part<I, "body">;
  response: O extends z.ZodType ? O : undefined;
};

/**
 * Converts a contract written with oRPC to a contract of this module, so that the same
 * declaration can be shared with code that knows nothing of Alliage (a frontend...).
 *
 * The schemas must be Zod ones and, as an action receives `{ params, query, body }`,
 * a contract with an input must use the `detailed` input structure.
 * @param procedure
 * @returns The contract to give to `@Implement`
 */
export function fromORPCContract<P extends ORPCContract>(
  procedure: P
): FromORPCContract<P> {
  const { route, inputSchema, outputSchema, errorMap } = procedure["~orpc"];
  const method = route.method ?? "POST";

  const fail = (reason: string) =>
    new Error(
      `The oRPC contract "${method} ${route.path}" cannot be converted: ${reason}`
    );
  const zod = (schema: unknown, name: string) => {
    if (schema !== undefined && !(schema instanceof z.ZodType)) {
      throw fail(`its ${name} is not a Zod schema`);
    }
    return schema as z.ZodType | undefined;
  };

  // "/users/{id}" in oRPC, "/users/:id" in the webserver
  const path = route.path?.replace(/\{(\w+)\}/g, ":$1");
  if (!path || path.includes("{")) {
    throw fail(
      'it needs a path whose parameters are written "{name}" ("{+name}" is not supported)'
    );
  }

  let input: Record<string, z.ZodType> = {};
  if (inputSchema !== undefined) {
    // In the compact structure the place of a value depends on the path and the method,
    // which the types of oRPC do not carry: the input of the action could not be typed
    if (route.inputStructure !== "detailed") {
      throw fail('its input needs the "detailed" input structure');
    }
    if (!(inputSchema instanceof z.ZodObject)) {
      throw fail("its input is not a Zod object");
    }
    input = inputSchema.shape;
    const unknown = Object.keys(input).filter((key) => !PARTS.includes(key));
    if (unknown.length > 0) {
      // Dropping them would silently drop their validation
      throw fail(
        `its input declares ${unknown.join(", ")}, where only ${PARTS.join(", ")} are supported`
      );
    }
  }

  // An action returns the body of the response, with the status of the contract
  if (route.outputStructure === "detailed") {
    throw fail('the "detailed" output structure is not supported');
  }

  const errors: Record<number, ContractError> = {};
  for (const [code, error] of Object.entries(errorMap)) {
    if (error) {
      // The status and the message oRPC gives to the code when the contract does not
      const { status, message } = new ORPCError(code, error);
      if (errors[status]) {
        throw fail(`several of its errors have the status ${status}`);
      }
      errors[status] = {
        description: message,
        schema: zod(error.data, `"${code}" error data`),
      };
    }
  }

  const contract: Contract = {
    method,
    path,
    params: input.params,
    query: input.query,
    body: input.body,
    response: zod(outputSchema, "output"),
    responseDescription: route.successDescription,
    status: route.successStatus,
    errors,
    summary: route.summary,
    description: route.description,
    tags: route.tags && [...route.tags],
    operationId: route.operationId,
  };
  return contract as FromORPCContract<P>;
}
