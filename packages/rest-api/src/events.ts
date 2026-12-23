import { AbstractEvent, AbstractWritableEvent } from "@alliage/lifecycle";
import { AbstractRequest, AbstractResponse } from "@alliage/webserver";

import { Contract } from "./contract.js";
import { ValidationErrors } from "./engine/interface.js";
import { Config as OpenApiSpecs } from "./config/openapi-specs.js";

export enum REST_API_EVENTS {
  PRE_VALIDATE_REQUEST = "@rest-api/REST_API_EVENTS/PRE_VALIDATE_REQUEST",
  INVALID_REQUEST = "@rest-api/REST_API_EVENTS/INVALID_REQUEST",
  POST_VALIDATE_REQUEST = "@rest-api/REST_API_EVENTS/POST_VALIDATE_REQUEST",

  PRE_VALIDATE_RESPONSE = "@rest-api/REST_API_EVENTS/PRE_VALIDATE_RESPONSE",
  INVALID_RESPONSE = "@rest-api/REST_API_EVENTS/INVALID_RESPONSE",
  POST_VALIDATE_RESPONSE = "@rest-api/REST_API_EVENTS/POST_VALIDATE_RESPONSE",

  PRE_ERROR = "@rest-api/REST_API_EVENTS/PRE_ERROR",
  POST_ERROR = "@rest-api/REST_API_EVENTS/POST_ERROR",

  PRE_GENERATE_SCHEMA = "@rest-api/REST_API_EVENTS/PRE_GENERATE_SCHEMA",
  POST_GENERATE_SCHEMA = "@rest-api/REST_API_EVENTS/POST_GENERATE_SCHEMA",
}

interface RestAPIValidateRequestEventPayload {
  contract: Contract;
  request: AbstractRequest;
}

class AbstractValidateRequestEvent<
  P extends RestAPIValidateRequestEventPayload
> extends AbstractEvent<REST_API_EVENTS, P> {
  getContract() {
    return Object.freeze(this.getPayload().contract);
  }

  getRequest() {
    return this.getPayload().request;
  }
}

export type RestAPIPreValidateRequestEventPayload =
  RestAPIValidateRequestEventPayload;

export class RestAPIPreValidateRequestEvent extends AbstractValidateRequestEvent<RestAPIPreValidateRequestEventPayload> {
  constructor(contract: Contract, request: AbstractRequest) {
    super(REST_API_EVENTS.PRE_VALIDATE_REQUEST, { contract, request });
  }

  static getParams(contract: Contract, request: AbstractRequest) {
    return super.getParams(contract, request);
  }
}

export interface RestAPIInvalidRequestEventPayload
  extends RestAPIValidateRequestEventPayload {
  errors: ValidationErrors[];
}

export class RestAPIInvalidRequestEvent extends AbstractValidateRequestEvent<RestAPIInvalidRequestEventPayload> {
  constructor(
    contract: Contract,
    request: AbstractRequest,
    errors: ValidationErrors[]
  ) {
    super(REST_API_EVENTS.INVALID_REQUEST, { contract, request, errors });
  }

  getErrors() {
    return Object.freeze(this.getPayload().errors);
  }

  static getParams(
    contract: Contract,
    request: AbstractRequest,
    errors: ValidationErrors[]
  ) {
    return super.getParams(contract, request, errors);
  }
}

export type RestAPIPostValidateRequestEventPayload =
  RestAPIValidateRequestEventPayload;

export class RestAPIPostValidateRequestEvent extends AbstractValidateRequestEvent<RestAPIPostValidateRequestEventPayload> {
  constructor(contract: Contract, request: AbstractRequest) {
    super(REST_API_EVENTS.POST_VALIDATE_REQUEST, { contract, request });
  }

  static getParams(contract: Contract, request: AbstractRequest) {
    return super.getParams(contract, request);
  }
}

interface RestAPIValidateResponseEventPayload {
  contract: Contract;
  response: AbstractResponse;
}

class AbstractValidateResponseEvent<
  P extends RestAPIValidateResponseEventPayload
> extends AbstractEvent<REST_API_EVENTS, P> {
  getContract() {
    return Object.freeze(this.getPayload().contract);
  }

  getResponse() {
    return this.getPayload().response;
  }
}

export type RestAPIPreValidateResponseEventPayload =
  RestAPIValidateResponseEventPayload;

export class RestAPIPreValidateResponseEvent extends AbstractValidateResponseEvent<RestAPIPreValidateResponseEventPayload> {
  constructor(contract: Contract, response: AbstractResponse) {
    super(REST_API_EVENTS.PRE_VALIDATE_RESPONSE, { contract, response });
  }

  static getParams(contract: Contract, response: AbstractResponse) {
    return super.getParams(contract, response);
  }
}

export interface RestAPIInvalidResponseEventPayload
  extends RestAPIValidateResponseEventPayload {
  errors: ValidationErrors[];
}

export class RestAPIInvalidResponseEvent extends AbstractValidateResponseEvent<RestAPIInvalidResponseEventPayload> {
  constructor(
    contract: Contract,
    response: AbstractResponse,
    errors: ValidationErrors[]
  ) {
    super(REST_API_EVENTS.INVALID_RESPONSE, { contract, response, errors });
  }

  getErrors() {
    return Object.freeze(this.getPayload().errors);
  }

  static getParams(
    contract: Contract,
    response: AbstractResponse,
    errors: ValidationErrors[]
  ) {
    return super.getParams(contract, response, errors);
  }
}

export type RestAPIPostValidateResponseEventPayload =
  RestAPIValidateResponseEventPayload;

export class RestAPIPostValidateResponseEvent extends AbstractValidateResponseEvent<RestAPIPostValidateResponseEventPayload> {
  constructor(contract: Contract, response: AbstractResponse) {
    super(REST_API_EVENTS.POST_VALIDATE_RESPONSE, { contract, response });
  }

  static getParams(contract: Contract, response: AbstractResponse) {
    return super.getParams(contract, response);
  }
}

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

export class RestAPIPreErrorEvent extends AbstractWritableEvent<
  REST_API_EVENTS,
  RestAPIPreErrorEventPayload
> {
  constructor(
    request: AbstractRequest,
    error: Error,
    code: number,
    body: JSONObject
  ) {
    super(REST_API_EVENTS.PRE_ERROR, { request, error, code, body });
  }

  getRequest() {
    return this.getPayload().request;
  }

  getError() {
    return this.getPayload().error;
  }

  getCode() {
    return this.getWritablePayload().code;
  }

  getBody() {
    return Object.freeze(this.getWritablePayload().body);
  }

  setCode(code: number) {
    this.getWritablePayload().code = code;
    return this;
  }

  setBody(body: JSONObject) {
    this.getWritablePayload().body = body;
    return this;
  }
}

export type RestAPIPostErrorEventPayload = RestAPIErrorEventPayload;

export class RestAPIPostErrorEvent extends AbstractEvent<
  REST_API_EVENTS,
  RestAPIPreErrorEventPayload
> {
  constructor(
    request: AbstractRequest,
    error: Error,
    code: number,
    body: JSONObject
  ) {
    super(REST_API_EVENTS.POST_ERROR, { request, error, code, body });
  }

  getRequest() {
    return this.getPayload().request;
  }

  getError() {
    return this.getPayload().error;
  }

  getCode() {
    return this.getPayload().code;
  }

  getBody() {
    return Object.freeze(this.getPayload().body);
  }
}

export interface RestAPIPreGenerateSchemaEventPayload {
  contracts: Contract[];
}

export class RestAPIPreGenerateSchemaEvent extends AbstractWritableEvent<
  REST_API_EVENTS,
  RestAPIPreGenerateSchemaEventPayload
> {
  constructor(contracts: Contract[]) {
    super(REST_API_EVENTS.PRE_GENERATE_SCHEMA, { contracts });
  }

  getContracts() {
    return Object.freeze(this.getWritablePayload().contracts);
  }

  setContracts(contracts: Contract[]) {
    this.getWritablePayload().contracts = contracts;
    return this;
  }
}

export interface RestAPIPostGenerateSchemaEventPayload {
  contracts: Contract[];
  schema: OpenApiSpecs;
}

export class RestAPIPostGenerateSchemaEvent extends AbstractWritableEvent<
  REST_API_EVENTS,
  RestAPIPostGenerateSchemaEventPayload
> {
  constructor(contracts: Contract[], schema: OpenApiSpecs) {
    super(REST_API_EVENTS.POST_GENERATE_SCHEMA, { contracts, schema });
  }

  getContracts() {
    return Object.freeze(this.getPayload().contracts);
  }

  getSchema() {
    return Object.freeze(this.getWritablePayload().schema);
  }

  setSchema(schema: OpenApiSpecs) {
    this.getWritablePayload().schema = schema;
    return this;
  }
}
