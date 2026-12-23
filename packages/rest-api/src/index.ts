import {
  CONFIG_EVENTS,
  ConfigLoadEvent,
  validators,
} from "@alliage/config-loader";
import {
  allInstancesOf,
  Constructor,
  instanceOf,
  parameter,
  ServiceContainer,
} from "@alliage/di";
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

import {
  CONFIG_NAME as MAIN_CONFIG_NAME,
  Config as MainConfig,
  schema as mainSchema,
} from "./config/main.js";
import {
  CONFIG_NAME as OPENAPI_SPECS_CONFIG_NAME,
  schema as openapiSpecsSchema,
} from "./config/openapi-specs.js";
import { DEFAULT_STATUS } from "./contract.js";
import { getContract } from "./decorations.js";
import { RestEngine } from "./engine/interface.js";
import { ORPCEngine } from "./engine/orpc/index.js";
import { createHttpError } from "./error.js";
import { ErrorMiddleware } from "./middleware/error-middleware.js";
import { JSONParserMiddleware } from "./middleware/json-parser-middleware.js";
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
  private engine!: RestEngine;
  private eventManager!: EventManager;
  private config!: MainConfig;

  getEventHandlers() {
    return {
      [CONFIG_EVENTS.LOAD]: this.handleConfigLoadEvent,
      [INIT_EVENTS.POST_INIT]: this.handlePostInitEvent,
      [ADAPTER_EVENTS.PRE_REQUEST]: this.handlePreRequest,
      [ADAPTER_EVENTS.POST_CONTROLLER]: this.handlePostController,
      [ADAPTER_EVENTS.PRE_CONTROLLER]: this.handlePreController,
    };
  }

  handleConfigLoadEvent = (event: ConfigLoadEvent) => {
    event
      .addConfig({
        fileName: MAIN_CONFIG_NAME,
        validator: validators.zod(mainSchema),
      })
      .addConfig({
        fileName: OPENAPI_SPECS_CONFIG_NAME,
        validator: validators.zod(openapiSpecsSchema),
      });
  };

  handlePostInitEvent = (event: LifeCycleInitEvent) => {
    const serviceContainer = event.getServiceContainer();
    this.engine = serviceContainer.getService<RestEngine>("rest-engine");
    this.eventManager =
      serviceContainer.getService<EventManager>("event_manager");
    this.config = serviceContainer.getParameter(MAIN_CONFIG_NAME);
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
      const { returnErrors } = this.config.validation.responses.errors;
      const invalidResponseEvent = new RestAPIInvalidResponseEvent(
        contract,
        response,
        result.errors
      );
      await this.eventManager.emit(
        invalidResponseEvent.getType(),
        invalidResponseEvent
      );
      // @TODO log error
      if (returnErrors) {
        throw createHttpError(
          this.config.validation.responses.errors.statusCode,
          invalidResponseEvent.getErrors()
        );
      }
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

  registerServices(serviceContainer: ServiceContainer) {
    serviceContainer.registerService("rest-engine", ORPCEngine);
    serviceContainer.registerService("rest-schema-generator", SchemaGenerator, [
      instanceOf(EventManager),
      instanceOf(ORPCEngine),
      allInstancesOf(<Constructor>AbstractController),
      parameter(OPENAPI_SPECS_CONFIG_NAME),
    ]);
    serviceContainer.registerService(
      "rest-json-parser-middleware",
      JSONParserMiddleware
    );
    serviceContainer.registerService("rest-error-middleware", ErrorMiddleware, [
      instanceOf(EventManager),
      parameter("environment"),
    ]);
    serviceContainer.registerService("rest-cors-middleware", CORSMiddleware, [
      parameter(`${MAIN_CONFIG_NAME}.allowedOrigins`),
    ]);
    serviceContainer.registerService(
      "rest-schema-middleware",
      SchemaMiddleware,
      [instanceOf(SchemaGenerator), parameter(`${MAIN_CONFIG_NAME}.schema`)]
    );
    serviceContainer.registerService(
      "rest-dump-schema-process",
      DumpSchemaProcess,
      [instanceOf(SchemaGenerator)]
    );
  }
}

export * from "./contract.js";
export { Implement } from "./decorations.js";
export * from "./engine/interface.js";
export * from "./events.js";
export * from "./error.js";
export * from "./middleware/index.js";
export * from "./process/index.js";
export * from "./service/index.js";
