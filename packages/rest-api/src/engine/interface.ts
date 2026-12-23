import { AbstractRequest } from "@alliage/webserver";

import { Config as OpenApiSpecs } from "../config/openapi-specs.js";
import { ActionInput, Contract } from "../contract.js";

export enum ERROR_SOURCE {
  BODY = "body",
  PARAMS = "params",
  QUERY = "query",
}

export interface ValidationIssue {
  message: string;
  /**
   * Where the invalid value is, inside its source
   */
  path: PropertyKey[];
  [detail: string]: unknown;
}

export type ValidationErrors = {
  source: ERROR_SOURCE;
  errors: ValidationIssue[];
};

export type ValidationResult<T> =
  | { success: true; value: T }
  | { success: false; errors: ValidationErrors[] };

/**
 * Everything the module delegates to the library that understands the contracts.
 * The rest of the module only knows this interface, never the library behind it.
 */
export interface RestEngine {
  /**
   * Extracts the params, the query and the body of a request and validates them
   * against the contract
   */
  validateRequest(
    contract: Contract,
    request: AbstractRequest
  ): Promise<ValidationResult<ActionInput<Contract>>>;

  /**
   * Validates what an action returned against the response of the contract
   */
  validateResponse(
    contract: Contract,
    body: unknown
  ): Promise<ValidationResult<unknown>>;

  /**
   * Generates the OpenAPI specification of the contracts on top of `baseSpecs`
   */
  generateSpecs(
    contracts: Contract[],
    baseSpecs: OpenApiSpecs
  ): Promise<OpenApiSpecs>;
}
