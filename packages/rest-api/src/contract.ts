import { HTTP_METHOD } from "@alliage/webserver";
import { z } from "zod";

export interface ContractError {
  /**
   * Description of the error in the OpenAPI specification
   */
  description?: string;
  /**
   * Schema of the payload given to `createHttpError`
   */
  schema?: z.ZodType;
}

export interface Contract {
  method: `${HTTP_METHOD}`;
  /**
   * Path of the route, in the syntax of the webserver (`/api/users/:id`)
   */
  path: string;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  response?: z.ZodType;
  /**
   * Description of the successful response in the OpenAPI specification
   */
  responseDescription?: string;
  /**
   * Status code of the successful response (200 by default)
   */
  status?: number;
  /**
   * Errors the action can throw with `createHttpError`, by status code
   */
  errors?: Record<number, ContractError>;
  summary?: string;
  description?: string;
  tags?: string[];
  /**
   * Name of the action's method by default
   */
  operationId?: string;
  /**
   * Set to `false` to skip the validation of the request for this action
   */
  validateInput?: boolean;
  /**
   * Set to `false` to skip the validation of the response for this action
   */
  validateOutput?: boolean;
}

type Parsed<S> = S extends z.ZodType ? z.output<S> : undefined;

/**
 * What an action implementing the contract `C` receives as its first argument
 */
export interface ActionInput<C extends Contract> {
  params: Parsed<C["params"]>;
  query: Parsed<C["query"]>;
  body: Parsed<C["body"]>;
}

/**
 * What an action implementing the contract `C` must return
 */
export type ActionOutput<C extends Contract> = C["response"] extends z.ZodType
  ? z.input<C["response"]>
  : unknown;

/**
 * The routes of the contracts a module exports (`typeof contracts`, or
 * `typeof users & typeof items` for several files), by method and path: what a client
 * sends and what it receives. It is the type `WebserverSandbox` takes to check the requests
 * of a test: `new WebserverSandbox<RoutesOf<typeof contracts>>(sandbox)`.
 *
 * A contract whose path is not known to the compiler, such as one made by `fromORPCContract`,
 * has no route.
 */
export type RoutesOf<T> = {
  [C in Extract<T[keyof T], Contract> as string extends C["path"]
    ? never
    : `${C["method"]} ${C["path"]}`]: {
    [K in "params" | "query" | "body" | "response" as C[K] extends z.ZodType
      ? K
      : never]: K extends "response"
      ? z.output<Extract<C[K], z.ZodType>>
      : z.input<Extract<C[K], z.ZodType>>;
  };
};

export const DEFAULT_STATUS = 200;

/**
 * Declares the contract of an action: its route, what it accepts and what it returns
 * @param contract
 * @returns The same contract, with its exact type: `const`, so that its method and its path
 * are known to the compiler (see `RoutesOf`)
 */
export function defineContract<const C extends Contract>(contract: C) {
  return contract;
}
