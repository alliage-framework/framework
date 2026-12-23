import { HTTPMethod, HTTPPath, oc, ValidationError } from "@orpc/contract";
import { JsonSchemaCoercer } from "@orpc/json-schema";
import { OpenAPIGenerator } from "@orpc/openapi";
import { StandardOpenAPICodec } from "@orpc/openapi/standard";
import {
  StandardBracketNotationSerializer,
  StandardOpenAPIJsonSerializer,
  StandardOpenAPISerializer,
} from "@orpc/openapi-client/standard";
import { createProcedureClient, implement, ORPCError } from "@orpc/server";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { AbstractRequest } from "@alliage/webserver";
import { parse, Token } from "path-to-regexp";
import { z } from "zod";

import { Config as OpenApiSpecs } from "../../config/openapi-specs.js";
import { ActionInput, Contract, DEFAULT_STATUS } from "../../contract.js";
import {
  ERROR_SOURCE,
  RestEngine,
  ValidationIssue,
  ValidationResult,
} from "../interface.js";

type LazyRequest = Parameters<StandardOpenAPICodec["decode"]>[0];

const converter = new ZodToJsonSchemaConverter();

/**
 * Converts a path of the webserver (`/users/:id`) to an OpenAPI one (`/users/{id}`)
 */
function toOpenAPIPath(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "text") {
        return token.value;
      }
      if (token.type === "group") {
        return toOpenAPIPath(token.tokens);
      }
      return `{${token.name}}`;
    })
    .join("");
}

function createRoute(contract: Contract) {
  const status = contract.status ?? DEFAULT_STATUS;
  const description = contract.responseDescription ?? "Success response";

  return oc.route({
    method: contract.method as HTTPMethod,
    path: toOpenAPIPath(parse(contract.path).tokens) as HTTPPath,
    inputStructure: "detailed",
    successStatus: status,
    successDescription: description,
    summary: contract.summary,
    description: contract.description,
    tags: contract.tags,
    operationId: contract.operationId,
    spec: (operation) => ({
      ...operation,
      responses: {
        ...operation.responses,
        // Without a declared response, nothing is known about the body
        ...(!contract.response && { [status]: { description } }),
        ...Object.fromEntries(
          Object.entries(contract.errors ?? {}).map(([code, error]) => [
            code,
            {
              ...operation.responses?.[code],
              description: error.description ?? `${code} Error`,
            },
          ])
        ),
      },
    }),
  });
}

function createInputSchema({ params, query, body }: Contract) {
  return z.object({
    ...(params && { params }),
    ...(query && { query }),
    ...(body && { body }),
  });
}

/**
 * The contract as oRPC documents it in the OpenAPI specification
 */
function createDocumentedProcedure(contract: Contract) {
  const procedure = createRoute(contract)
    .input(createInputSchema(contract))
    .errors(
      Object.fromEntries(
        Object.entries(contract.errors ?? {}).map(([code, error]) => [
          `HTTP_${code}`,
          { status: Number(code), data: error.schema },
        ])
      )
    );

  return contract.response ? procedure.output(contract.response) : procedure;
}

/**
 * Two procedures returning what they receive: calling them only runs the validation
 * of oRPC, so that the request and the response can be validated at two different
 * moments of the request, around the action.
 */
function createValidators(contract: Contract) {
  const input = createInputSchema(contract);
  const route = createRoute(contract);
  const [, jsonSchema] = converter.convert(input, { strategy: "input" });

  return {
    // What the values of a request are converted with
    jsonSchema,
    request: implement(route.input(input)).handler(({ input }) => input),
    response: implement(
      route.input(z.unknown()).output(contract.response ?? z.unknown())
    ).handler(({ input }) => input as never),
  };
}

function getIssues(error: unknown): ValidationIssue[] {
  if (error instanceof ORPCError && error.cause instanceof ValidationError) {
    // Zod always gives the path of an issue, as a list of plain keys
    return error.cause.issues.map((issue) => ({
      ...issue,
      path: issue.path as PropertyKey[],
    }));
  }
  throw error;
}

/**
 * The only place of the module that knows oRPC: replacing it means writing
 * another implementation of `RestEngine`.
 */
export class ORPCEngine implements RestEngine {
  private validators = new WeakMap<
    Contract,
    ReturnType<typeof createValidators>
  >();

  private coercer = new JsonSchemaCoercer();

  private codec = new StandardOpenAPICodec(
    new StandardOpenAPISerializer(
      new StandardOpenAPIJsonSerializer(),
      new StandardBracketNotationSerializer()
    )
  );

  private generator = new OpenAPIGenerator({
    schemaConverters: [converter],
  });

  private getValidators(contract: Contract) {
    let validators = this.validators.get(contract);
    if (!validators) {
      validators = createValidators(contract);
      this.validators.set(contract, validators);
    }
    return validators;
  }

  async validateRequest(
    contract: Contract,
    request: AbstractRequest
  ): Promise<ValidationResult<ActionInput<Contract>>> {
    const { jsonSchema, request: procedure } = this.getValidators(contract);

    const decoded = await this.codec.decode(
      {
        method: request.getMethod(),
        url: new URL(request.getOriginalUrl(), "http://localhost"),
        headers: request.getHeaders(),
        body: async () => request.getBody(),
      } as LazyRequest,
      request.getParams() as Record<string, string>,
      procedure
    );
    // What comes from the URL is made of strings: the values are converted to the types
    // the contract expects, when they can be, before being validated
    const coerced = this.coercer.coerce(jsonSchema, decoded);

    try {
      const value = await createProcedureClient(procedure)(coerced as never);
      return { success: true, value: value as ActionInput<Contract> };
    } catch (error) {
      const issues = getIssues(error);
      return {
        success: false,
        errors: Object.values(ERROR_SOURCE)
          .map((source) => ({
            source,
            errors: issues
              .filter(({ path }) => path[0] === source)
              .map((issue) => ({ ...issue, path: issue.path.slice(1) })),
          }))
          .filter(({ errors }) => errors.length > 0),
      };
    }
  }

  async validateResponse(
    contract: Contract,
    body: unknown
  ): Promise<ValidationResult<unknown>> {
    const { response: procedure } = this.getValidators(contract);

    try {
      return {
        success: true,
        value: await createProcedureClient(procedure)(body),
      };
    } catch (error) {
      return {
        success: false,
        errors: [{ source: ERROR_SOURCE.BODY, errors: getIssues(error) }],
      };
    }
  }

  async generateSpecs(
    contracts: Contract[],
    { openapi: _openapi, paths, ...baseSpecs }: OpenApiSpecs
  ): Promise<OpenApiSpecs> {
    const specs = await this.generator.generate(
      // The keys name the contracts in the errors of the generator
      Object.fromEntries(
        contracts.map((contract) => [
          `${contract.method} ${contract.path}`,
          createDocumentedProcedure(contract),
        ])
      ),
      {
        ...(baseSpecs as object),
        // The body of an error is the payload given to `createHttpError`
        customErrorResponseBodySchema: ([[, , , schema]]) => schema,
      }
    );

    return {
      ...specs,
      paths: { ...specs.paths, ...(paths as object) },
    } as OpenApiSpecs;
  }
}
