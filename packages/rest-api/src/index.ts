import { allInstancesOf, defineService, instanceOf, parameter } from "@alliage/di";
import {
  INIT_EVENTS,
  LifeCycleInitEvent,
  AbstractLifeCycleAwareModule,
  EventManager,
} from "@alliage/lifecycle";
import {
  ADAPTER_EVENTS,
  AbstractController,
  AdapterPostControllerEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  HTTP_METHOD,
} from "@alliage/webserver";

import { config as mainConfig, Config as MainConfig } from "./config/main.js";
import { config as openapiSpecsConfig } from "./config/openapi-specs.js";
import { DEFAULT_STATUS } from "./contract.js";
import { getContract } from "./decorations.js";
import { RestEngine } from "./engine/interface.js";
import { ORPCEngine } from "./engine/orpc/index.js";
import { createHttpError } from "./error.js";
import { ErrorMiddleware } from "./middleware/error-middleware.js";
import {
  DEFAULT_MAX_BODY_SIZE,
  JSONParserMiddleware,
} from "./middleware/json-parser-middleware.js";
import { SchemaGenerator } from "./service/schema-generator.js";
import {
  RestAPIInvalidRequestEvent,
  RestAPIInvalidResponseEvent,
  RestAPIPostValidateRequestEvent,
  RestAPIPostValidateResponseEvent,
  RestAPIPreValidateRequestEvent,
  RestAPIPreValidateResponseEvent,
} from "./events.js";
import { DumpSchemaProcess } from "./process/dump-schema-process.js";
import { SchemaMiddleware } from "./middleware/schema-middleware.js";
import { addAccessControlHeaders } from "./utils/http.js";
import { CORSMiddleware } from "./middleware/cors-middleware.js";

export default class AlliageRestAPIModule extends AbstractLifeCycleAwareModule {
  provides = [
    mainConfig,
    openapiSpecsConfig,
    defineService("rest-engine", ORPCEngine),
    defineService("rest-schema-generator", SchemaGenerator, [
      instanceOf(EventManager),
      instanceOf(ORPCEngine),
      allInstancesOf(AbstractController),
      parameter(openapiSpecsConfig),
    ]),
    defineService("rest-json-parser-middleware", JSONParserMiddleware, [
      parameter(
        mainConfig,
        (config) => config.maxBodySize ?? DEFAULT_MAX_BODY_SIZE
      ),
    ]),
    defineService("rest-error-middleware", ErrorMiddleware, [
      instanceOf(EventManager),
      parameter("environment"),
    ]),
    defineService("rest-cors-middleware", CORSMiddleware, [
      // Not `undefined`, which the container reads as a missing parameter
      parameter(mainConfig, (config) => config.allowedOrigins ?? []),
    ]),
    defineService("rest-schema-middleware", SchemaMiddleware, [
      instanceOf(SchemaGenerator),
      parameter(mainConfig, (config) => config.schema),
    ]),
    defineService("rest-dump-schema-process", DumpSchemaProcess, [
      instanceOf(SchemaGenerator),
    ]),
  ];

  private engine!: RestEngine;
  private eventManager!: EventManager;
  private config!: MainConfig;

  getEventHandlers() {
    return {
      [INIT_EVENTS.POST_INIT]: this.handlePostInitEvent,
      [ADAPTER_EVENTS.PRE_REQUEST]: this.handlePreRequest,
      [ADAPTER_EVENTS.POST_CONTROLLER]: this.handlePostController,
      [ADAPTER_EVENTS.PRE_CONTROLLER]: this.handlePreController,
    };
  }

  handlePostInitEvent = (event: LifeCycleInitEvent) => {
    const serviceContainer = event.getServiceContainer();
    this.engine = serviceContainer.getInstanceOf(ORPCEngine);
    this.eventManager =
      serviceContainer.getInstanceOf(EventManager);
    this.config = serviceContainer.getParameter(mainConfig);
  };

  /**
   * Handles CORS preflight requests
   */
  handlePreRequest = (event: AdapterPreRequestEvent) => {
    const request = event.getRequest();
    const response = event.getResponse();
    const corsConfigs = this.config.allowedOrigins;
    const reqOrigin = request.getHeader("Origin");

    if (
      corsConfigs &&
      reqOrigin &&
      request.getMethod() === HTTP_METHOD.OPTIONS &&
      (request.getHeader("Access-Control-Request-Method") !== undefined ||
        request.getHeader("Access-Control-Request-Headers") !== undefined)
    ) {
      addAccessControlHeaders(request, response, corsConfigs);
      response.setStatus(204);
      response.end();
    }
  };

  /**
   * Gives the action its input: the params, the query and the body of the request,
   * validated against the contract it implements
   */
  handlePreController = async (event: AdapterPreControllerEvent) => {
    const contract = getContract(event.getHandler());
    if (!contract) {
      return;
    }

    const request = event.getRequest();
    let input: unknown = {
      params: request.getParams(),
      query: request.getQuery(),
      body: request.getBody(),
    };

    if (
      this.config.validation.requests.enable &&
      contract.validateInput !== false
    ) {
      const preValidateRequestEvent = new RestAPIPreValidateRequestEvent(
        contract,
        request
      );
      await this.eventManager.emit(
        preValidateRequestEvent.getType(),
        preValidateRequestEvent
      );
      const result = await this.engine.validateRequest(contract, request);
      if (!result.success) {
        const invalidRequestEvent = new RestAPIInvalidRequestEvent(
          contract,
          request,
          result.errors
        );
        await this.eventManager.emit(
          invalidRequestEvent.getType(),
          invalidRequestEvent
        );
        throw createHttpError(400, invalidRequestEvent.getErrors());
      }
      input = result.value;
      const postValidateRequestEvent = new RestAPIPostValidateRequestEvent(
        contract,
        request
      );
      await this.eventManager.emit(
        postValidateRequestEvent.getType(),
        postValidateRequestEvent
      );
    }

    event.setArguments([input, ...event.getArguments()]);
  };

  /**
   * Sets the status code and the body of the response from what the action returned,
   * validated against the contract it implements
   */
  handlePostController = async (event: AdapterPostControllerEvent) => {
    const contract = getContract(event.getHandler());
    if (!contract) {
      return;
    }

    const response = event.getResponse();
    const returnedValue = event.getReturnedValue();

    if (returnedValue) {
      response.setBody(returnedValue);
    }
    response.setStatus(contract.status ?? DEFAULT_STATUS);

    if (
      !this.config.validation.responses.enable ||
      contract.validateOutput === false ||
      !contract.response
    ) {
      return;
    }

    const preValidateResponseEvent = new RestAPIPreValidateResponseEvent(
      contract,
      response
    );
    await this.eventManager.emit(
      preValidateResponseEvent.getType(),
      preValidateResponseEvent
    );
    const result = await this.engine.validateResponse(
      contract,
      response.getBody()
    );
    if (result.success) {
      // The validated body only holds what the contract declares
      response.setBody(result.value as object);
    } else {
      const { returnErrors, statusCode } =
        this.config.validation.responses.errors;
      const invalidResponseEvent = new RestAPIInvalidResponseEvent(
        contract,
        response,
        result.errors
      );
      await this.eventManager.emit(
        invalidResponseEvent.getType(),
        invalidResponseEvent
      );
      // Never sent as it is: it may hold what the contract does not declare
      throw createHttpError(
        statusCode,
        returnErrors
          ? invalidResponseEvent.getErrors()
          : { message: "Internal error" }
      );
    }

    const postValidateResponseEvent = new RestAPIPostValidateResponseEvent(
      contract,
      response
    );
    await this.eventManager.emit(
      postValidateResponseEvent.getType(),
      postValidateResponseEvent
    );
  };
}

// Exported for `alliage-config-schemas`, which generates the JSON Schemas of the files from them
export { mainConfig, openapiSpecsConfig };
export * from "./contract.js";
export { Implement } from "./decorations.js";
export * from "./engine/interface.js";
export * from "./events.js";
export * from "./error.js";
export * from "./middleware/index.js";
export * from "./process/index.js";
export * from "./service/index.js";
