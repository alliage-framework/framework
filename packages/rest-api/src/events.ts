import { defineEvent } from "@alliage/lifecycle";
import { AbstractRequest, AbstractResponse } from "@alliage/webserver";

import { Contract } from "./contract.js";
import { ValidationErrors } from "./engine/interface.js";
import { Config as OpenApiSpecs } from "./config/openapi-specs.js";

interface RestAPIValidateRequestEventPayload {
  contract: Contract;
  request: AbstractRequest;
}

export type RestAPIPreValidateRequestEventPayload =
  RestAPIValidateRequestEventPayload;

export class RestAPIPreValidateRequestEvent extends defineEvent<RestAPIPreValidateRequestEventPayload>()(
  "@rest-api/REST_API_EVENTS/PRE_VALIDATE_REQUEST",
  { frozen: ["contract"] }
) {}

export interface RestAPIInvalidRequestEventPayload
  extends RestAPIValidateRequestEventPayload {
  errors: ValidationErrors[];
}

export class RestAPIInvalidRequestEvent extends defineEvent<RestAPIInvalidRequestEventPayload>()(
  "@rest-api/REST_API_EVENTS/INVALID_REQUEST",
  { frozen: ["contract", "errors"] }
) {}

export type RestAPIPostValidateRequestEventPayload =
  RestAPIValidateRequestEventPayload;

export class RestAPIPostValidateRequestEvent extends defineEvent<RestAPIPostValidateRequestEventPayload>()(
  "@rest-api/REST_API_EVENTS/POST_VALIDATE_REQUEST",
  { frozen: ["contract"] }
) {}

interface RestAPIValidateResponseEventPayload {
  contract: Contract;
  response: AbstractResponse;
}

export type RestAPIPreValidateResponseEventPayload =
  RestAPIValidateResponseEventPayload;

export class RestAPIPreValidateResponseEvent extends defineEvent<RestAPIPreValidateResponseEventPayload>()(
  "@rest-api/REST_API_EVENTS/PRE_VALIDATE_RESPONSE",
  { frozen: ["contract"] }
) {}

export interface RestAPIInvalidResponseEventPayload
  extends RestAPIValidateResponseEventPayload {
  errors: ValidationErrors[];
}

export class RestAPIInvalidResponseEvent extends defineEvent<RestAPIInvalidResponseEventPayload>()(
  "@rest-api/REST_API_EVENTS/INVALID_RESPONSE",
  { frozen: ["contract", "errors"] }
) {}

export type RestAPIPostValidateResponseEventPayload =
  RestAPIValidateResponseEventPayload;

export class RestAPIPostValidateResponseEvent extends defineEvent<RestAPIPostValidateResponseEventPayload>()(
  "@rest-api/REST_API_EVENTS/POST_VALIDATE_RESPONSE",
  { frozen: ["contract"] }
) {}

interface RestAPIErrorEventPayload {
  request: AbstractRequest;
  error: Error;
  code: number;
  body: JSONObject;
}

type Primitive = bigint | boolean | null | number | string | symbol | undefined;

type JSONValue = Primitive | JSONObject | JSONArray;

interface JSONObject {
  [key: string]: JSONValue;
}

type JSONArray = Array<JSONValue>;

export type RestAPIPreErrorEventPayload = RestAPIErrorEventPayload;

export class RestAPIPreErrorEvent extends defineEvent<RestAPIPreErrorEventPayload>()(
  "@rest-api/REST_API_EVENTS/PRE_ERROR",
  { writable: ["code", "body"], frozen: ["body"] }
) {}

export type RestAPIPostErrorEventPayload = RestAPIErrorEventPayload;

export class RestAPIPostErrorEvent extends defineEvent<RestAPIPostErrorEventPayload>()(
  "@rest-api/REST_API_EVENTS/POST_ERROR",
  { frozen: ["body"] }
) {}

export interface RestAPIPreGenerateSchemaEventPayload {
  contracts: Contract[];
}

export class RestAPIPreGenerateSchemaEvent extends defineEvent<RestAPIPreGenerateSchemaEventPayload>()(
  "@rest-api/REST_API_EVENTS/PRE_GENERATE_SCHEMA",
  { writable: ["contracts"], frozen: ["contracts"] }
) {}

export interface RestAPIPostGenerateSchemaEventPayload {
  contracts: Contract[];
  schema: OpenApiSpecs;
}

export class RestAPIPostGenerateSchemaEvent extends defineEvent<RestAPIPostGenerateSchemaEventPayload>()(
  "@rest-api/REST_API_EVENTS/POST_GENERATE_SCHEMA",
  { writable: ["schema"], frozen: ["contracts", "schema"] }
) {}
