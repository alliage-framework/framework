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

type RouteOf<C extends Contract> = {
  [K in "params" | "query" | "body" | "response" as C[K] extends z.ZodType
    ? K
    : never]: K extends "response"
    ? z.output<Extract<C[K], z.ZodType>>
    : z.input<Extract<C[K], z.ZodType>>;
};

/**
 * The contracts as `WebserverSandbox` takes the routes of an application: where each is,
 * and, as a type, what a client sends it and receives from it
 */
type RoutesOf<T> = {
  [N in keyof T as T[N] extends Contract ? N : never]: {
    method: string;
    path: string;
    "~route"?: RouteOf<Extract<T[N], Contract>>;
  };
};

export const DEFAULT_STATUS = 200;

/**
 * Declares the contract of an action: its route, what it accepts and what it returns
 * @param contract
 * @returns The same contract, with its exact type
 */
export function defineContract<C extends Contract>(contract: C) {
  return contract;
}

/**
 * Makes the routes of a `WebserverSandbox` out of contracts, so that a test has a method for
 * each of them, named after it and typed by it:
 * `new WebserverSandbox(sandbox, routesOf(contracts))`
 * @param contracts A module exporting contracts, or any object of contracts; what is not a
 * contract in it is ignored
 * @returns The same contracts, typed as the sandbox reads them
 */
export function routesOf<T extends object>(contracts: T) {
  return contracts as RoutesOf<T>;
}
