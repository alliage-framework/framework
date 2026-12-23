import { describe, it, expect, beforeAll, vi } from "vitest";
import path from "path";
import fs from "fs";

import yaml from "js-yaml";
import { ConfigLoadEvent, CONFIG_EVENTS } from "@alliage/config-loader";
import { DEPENDENCY, instanceOf, ServiceContainer } from "@alliage/di";
import {
  EventManager,
  INIT_EVENTS,
  LifeCycleInitEvent,
} from "@alliage/lifecycle";
import {
  AdapterPostControllerEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  ADAPTER_EVENTS,
  AbstractRequest,
  AbstractResponse,
  Params,
  AbstractController,
} from "@alliage/webserver";
import { Arguments, INITIALIZATION_CONTEXT } from "@alliage/framework";

import AlliageRestAPIModule, { DumpSchemaProcess, SchemaGenerator } from "../index.js";
import { ErrorMiddleware } from "../middleware/error-middleware.js";
import { JSONParserMiddleware } from "../middleware/json-parser-middleware.js";
import { SchemaMiddleware } from "../middleware/schema-middleware.js";
import { GenerateSchemaProcess } from "../process/generate-schema-process.js";
import { MetadataManager } from "../service/metadata-manager.js";
import { Validator } from "../service/validator.js";
import { GenerateSchemaTask } from "../task/generate-schema-task.js";
import { config as openApiConfig } from "../config/openapi-specs.js";
import { config as mainConfig, Config as MainConfig } from "../config/main.js";
import { HttpError } from "../error.js";
import {
  RestAPIInvalidRequestEvent,
  RestAPIInvalidResponseEvent,
  RestAPIPostValidateRequestEvent,
  RestAPIPreValidateRequestEvent,
  RestAPIPreValidateResponseEvent,
  REST_API_EVENTS,
} from "../events.js";
import { CORSMiddleware } from "../middleware/cors-middleware.js";

const METADATA_PATH = `/tmp/${path.basename(__filename)}.metadata.json`;
const DEFAULT_CONFIG = yaml.load(
  fs
    .readFileSync(path.resolve(__dirname, "../../base-files/main-config.yaml"))
    .toString()
) as MainConfig;

describe("rest-api", () => {
  describe("AlliageRestAPIModule", () => {
    const module = new AlliageRestAPIModule();

    describe("#getEventHandlers", () => {
      it("should listen to the load, post init, and all webserver events", () => {
        expect(module.getEventHandlers()).toEqual({
          [CONFIG_EVENTS.LOAD]: module.handleConfigLoadEvent,
          [INIT_EVENTS.POST_INIT]: module.handlePostInitEvent,
          [ADAPTER_EVENTS.PRE_REQUEST]: module.handlePreRequest,
          [ADAPTER_EVENTS.POST_CONTROLLER]: module.handlePostController,
          [ADAPTER_EVENTS.PRE_CONTROLLER]: module.handlePreController,
          [ADAPTER_EVENTS.SERVER_STARTED]: module.handleServerStarted,
        });
      });
    });

    describe("#registerServices", () => {
      const serviceContainer = new ServiceContainer();
      const registerServiceSpy = vi.spyOn(
        serviceContainer,
        "registerService"
      );

      // What the container would inject for each parameter dependency
      const parameters = {
        environment: "test",
        "rest-api": { ...DEFAULT_CONFIG, allowedOrigins: [{ origin: "*" }] },
        "rest-api-openapi-specs": { openapi: "3.1.0" },
      };
      const injected = (serviceName: string) =>
        registerServiceSpy.mock.calls
          .find(([name]) => name === serviceName)![2]!
          .map((dependency) =>
            dependency.type === DEPENDENCY.PARAMETER
              ? dependency.getter(parameters as never)
              : dependency
          );

      beforeAll(() => {
        module.provides.forEach((definition) => serviceContainer.register(definition));
      });

      it("should register the metadata manager", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-metadata-manager",
          MetadataManager,
          expect.any(Array)
        );
        expect(injected("rest-metadata-manager")).toEqual([
          "test",
          DEFAULT_CONFIG.metadata.sources,
          DEFAULT_CONFIG.metadata.path,
          DEFAULT_CONFIG.development.disableMetadataGeneration,
        ]);
      });

      it("should register the schema generator", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-schema-generator",
          SchemaGenerator,
          expect.any(Array)
        );
        expect(injected("rest-schema-generator")).toEqual([
          instanceOf(EventManager),
          instanceOf(MetadataManager),
          { openapi: "3.1.0" },
        ]);
      });

      it("should register the validator", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-validator",
          Validator,
          []
        );
      });

      it("should register the json parser middleware", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-json-parser-middleware",
          JSONParserMiddleware,
          []
        );
      });

      it("should register the error middleware", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-error-middleware",
          ErrorMiddleware,
          expect.any(Array)
        );
        expect(injected("rest-error-middleware")).toEqual([
          instanceOf(EventManager),
          "test",
        ]);
      });

      it("should register the CORS middleware", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-cors-middleware",
          CORSMiddleware,
          expect.any(Array)
        );
        expect(injected("rest-cors-middleware")).toEqual([
          [{ origin: "*" }],
        ]);
      });

      it("should register the schema middleware", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-schema-middleware",
          SchemaMiddleware,
          expect.any(Array)
        );
        expect(injected("rest-schema-middleware")).toEqual([
          instanceOf(SchemaGenerator),
          DEFAULT_CONFIG.schema,
        ]);
      });

      it("should register the generate schema process", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-generate-schema-process",
          GenerateSchemaProcess,
          [instanceOf(MetadataManager)]
        );
      });

      it("should register the dump schema process", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-dump-schema-process",
          DumpSchemaProcess,
          [instanceOf(SchemaGenerator)]
        );
      });

      it("should register the generate schema task", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-generate-schema-task",
          GenerateSchemaTask,
          [instanceOf(MetadataManager)]
        );
      });
    });

    describe("#handleConfigLoadEvent", () => {
      const event = new ConfigLoadEvent();
      beforeAll(() => {
        module.handleConfigLoadEvent(event);
      });

      it("should load the main config file", () => {
        expect(event.getConfigs()).toContainEqual({
          fileName: "rest-api",
          validator: mainConfig.validator,
        });
      });

      it("should load the openAPI specs config file", () => {
        expect(event.getConfigs()).toContainEqual({
          fileName: "rest-api-openapi-specs",
          validator: openApiConfig.validator,
        });
      });
    });

    describe("Webserver event handlers", () => {
      async function createServicesAndModule({
        env = "production",
        sources = [] as string[],
        config = DEFAULT_CONFIG,
      } = {}) {
        const eventManager = new EventManager();
        const metadataManager = new MetadataManager(
          env,
          sources,
          METADATA_PATH,
          false,
          path.resolve(__dirname, "./fixtures/tsconfig.json")
        );
        const validator = new Validator();
        const serviceContainer = new ServiceContainer();

        serviceContainer.addService("rest-metadata-manager", metadataManager);
        serviceContainer.addService("rest-validator", validator);
        serviceContainer.addService("event_manager", eventManager);
        serviceContainer.setParameter("rest-api", config);

        const module = new AlliageRestAPIModule();

        await metadataManager.generateMetadata();
        await metadataManager.loadMetadata();
        module.handlePostInitEvent(
          new LifeCycleInitEvent(INIT_EVENTS.POST_INIT, {
            serviceContainer,
            env,
            args: Arguments.create(),
            context: INITIALIZATION_CONTEXT.RUN,
          })
        );
        return {
          services: {
            eventManager,
            metadataManager,
            validator,
            serviceContainer,
          },
          restApiModule: module,
        };
      }

      function createRequest({
        headers = {} as Record<string, string>,
        method = "GET",
        body = {} as Record<string, unknown>,
        params = {} as Params,
        query = {} as Params,
        path = "",
      } = {}) {
        return {
          getMethod: vi.fn().mockReturnValue(method),
          getHeader: vi.fn()
            .mockImplementation((name: string) => headers[name]),
          getBody: vi.fn().mockReturnValue(body),
          getQuery: vi.fn().mockReturnValue(query),
          getParams: vi.fn().mockReturnValue(params),
          getPath: vi.fn().mockReturnValue(path),
        } as unknown as AbstractRequest;
      }

      function createResponse({
        status = 200,
        headers = {} as Record<string, string>,
        body = undefined as unknown,
      } = {}) {
        return {
          setStatus: vi.fn(),
          setHeader: vi.fn(),
          setBody: vi.fn(),
          getStatus: vi.fn().mockReturnValue(status),
          getHeader: vi.fn()
            .mockImplementation((name: string) => headers[name]),
          getBody: vi.fn().mockReturnValue(body),
          end: vi.fn(),
        } as unknown as AbstractResponse;
      }

      describe("#handleServerStarted", () => {
        it("should load the metadata", async () => {
          const { restApiModule, services } = await createServicesAndModule();

          const loadMetadataSpy = vi.spyOn(services.metadataManager, "loadMetadata")
            .mockResolvedValue();

          await restApiModule.handleServerStarted();

          expect(loadMetadataSpy).toHaveBeenCalled();
        });
      });

      describe("#handlePreRequest", () => {
        it("should add the access control headers and return a 204 status code when the method is OPTION and a CORS config is defined", async () => {
          const { restApiModule } = await createServicesAndModule({
            config: {
              ...DEFAULT_CONFIG,
              allowedOrigins: [
                {
                  origin: "https://acme.com",
                  headers: ["X-Custom-Header1", "X-Custom-Header2"],
                  methods: ["POST", "PUT"],
                  maxAge: 4800,
                },
              ],
            },
          });
          const request = createRequest({
            method: "OPTIONS",
            headers: {
              Origin: "https://acme.com",
              "Access-Control-Request-Method": "",
              "Access-Control-Request-Headers": "",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).toHaveBeenCalledWith(204);
          expect(response.end).toHaveBeenCalled();
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Origin",
            "https://acme.com"
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Headers",
            "X-Custom-Header1, X-Custom-Header2"
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Methods",
            "POST, PUT"
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Max-Age",
            "4800"
          );
        });

        it("should return empty values for CORS config properties that are not defined", async () => {
          const { restApiModule } = await createServicesAndModule({
            config: {
              ...DEFAULT_CONFIG,
              allowedOrigins: [
                {
                  origin: "https://acme.com",
                },
              ],
            },
          });
          const request = createRequest({
            method: "OPTIONS",
            headers: {
              Origin: "https://acme.com",
              "Access-Control-Request-Method": "",
              "Access-Control-Request-Headers": "",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).toHaveBeenCalledWith(204);
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Origin",
            "https://acme.com"
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Headers",
            ""
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Allow-Methods",
            ""
          );
          expect(response.setHeader).toHaveBeenCalledWith(
            "Access-Control-Max-Age",
            ""
          );
        });

        it("should do nothing if there's no CORS config at all", async () => {
          const { restApiModule } = await createServicesAndModule();
          const request = createRequest({
            method: "OPTIONS",
            headers: {
              Origin: "https://acme.com",
              "Access-Control-Request-Method": "",
              "Access-Control-Request-Headers": "",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setHeader).not.toHaveBeenCalled();
        });

        it("should do nothing if there's no origin header in the request", async () => {
          const { restApiModule } = await createServicesAndModule({
            config: {
              ...DEFAULT_CONFIG,
              allowedOrigins: [
                {
                  origin: "https://acme.com",
                  headers: ["X-Custom-Header1", "X-Custom-Header2"],
                  methods: ["POST", "PUT"],
                  maxAge: 4800,
                },
              ],
            },
          });
          const request = createRequest({
            method: "OPTIONS",
            headers: {
              "Access-Control-Request-Method": "",
              "Access-Control-Request-Headers": "",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setHeader).not.toHaveBeenCalled();
        });

        it("should do nothing if the request's method is not OPTIONS", async () => {
          const { restApiModule } = await createServicesAndModule({
            config: {
              ...DEFAULT_CONFIG,
              allowedOrigins: [
                {
                  origin: "https://acme.com",
                  headers: ["X-Custom-Header1", "X-Custom-Header2"],
                  methods: ["POST", "PUT"],
                  maxAge: 4800,
                },
              ],
            },
          });
          const request = createRequest({
            method: "POST",
            headers: {
              Origin: "https://acme.com",
              "Access-Control-Request-Method": "",
              "Access-Control-Request-Headers": "",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setHeader).not.toHaveBeenCalled();
        });

        it("should do nothing if the request doesn't have any access control headers at all", async () => {
          const { restApiModule } = await createServicesAndModule({
            config: {
              ...DEFAULT_CONFIG,
              allowedOrigins: [
                {
                  origin: "https://acme.com",
                  headers: ["X-Custom-Header1", "X-Custom-Header2"],
                  methods: ["POST", "PUT"],
                  maxAge: 4800,
                },
              ],
            },
          });
          const request = createRequest({
            method: "OPTIONS",
            headers: {
              Origin: "https://acme.com",
            },
          });
          const response = createResponse();

          await restApiModule.handlePreRequest(
            new AdapterPreRequestEvent(request, response, "express")
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setHeader).not.toHaveBeenCalled();
        });
      });

      describe("#handlePreController", () => {
        it("should send an error if the request is not valid", async () => {
          const {
            restApiModule,
            services: { eventManager, metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              // This part of the request is not valid
              age: "dix-huit",
            },
            query: {
              country: "USA",
            },
          });
          const response = createResponse();

          const expectedMetadata = metadataManager.findMetadata(
            "POST",
            "/api/check-age"
          );

          const preValidateRequestHandler = vi.fn(
            (e: RestAPIPreValidateRequestEvent) => {
              expect(e.getType()).toEqual(REST_API_EVENTS.PRE_VALIDATE_REQUEST);
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getRequest()).toBe(request);
            }
          );
          const invalidRequestHandler = vi.fn(
            (e: RestAPIInvalidRequestEvent) => {
              expect(e.getType()).toEqual(REST_API_EVENTS.INVALID_REQUEST);
              expect(e.getErrors()).toEqual([
                {
                  errors: [
                    {
                      instancePath: "/age",
                      keyword: "type",
                      message: "must be number",
                      params: {
                        type: "number",
                      },
                      schemaPath: "#/properties/age/type",
                    },
                  ],
                  source: "body",
                },
              ]);
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getRequest()).toBe(request);
            }
          );
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_REQUEST,
            preValidateRequestHandler
          );
          eventManager.on(
            REST_API_EVENTS.INVALID_REQUEST,
            invalidRequestHandler
          );

          try {
            await restApiModule.handlePreController(
              new AdapterPreControllerEvent(
                {} as AbstractController,
                () => undefined,
                request,
                response,
                [],
                "express"
              )
            );
            throw new Error("Didn't throw error");
          } catch (e) {
            if (!(e instanceof HttpError)) {
              throw e;
            }
            const error = e as HttpError<number, unknown>;
            expect(error.getData()).toEqual({
              code: 400,
              payload: [
                {
                  errors: [
                    {
                      instancePath: "/age",
                      keyword: "type",
                      message: "must be number",
                      params: {
                        type: "number",
                      },
                      schemaPath: "#/properties/age/type",
                    },
                  ],
                  source: "body",
                },
              ],
            });
          }

          expect(preValidateRequestHandler).toHaveBeenCalledTimes(1);
          expect(invalidRequestHandler).toHaveBeenCalledTimes(1);
        });

        it("should not send an error if the request is valid", async () => {
          const {
            restApiModule,
            services: { eventManager, metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: "18",
            },
            query: {
              country: "USA",
            },
          });
          const response = createResponse();

          const expectedMetadata = metadataManager.findMetadata(
            "POST",
            "/api/check-age"
          );

          const preValidateRequestHandler = vi.fn(
            (e: RestAPIPreValidateRequestEvent) => {
              expect(e.getType()).toEqual(REST_API_EVENTS.PRE_VALIDATE_REQUEST);
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getRequest()).toBe(request);
            }
          );
          const postValidateRequestHandler = vi.fn(
            (e: RestAPIPostValidateRequestEvent) => {
              expect(e.getType()).toEqual(
                REST_API_EVENTS.POST_VALIDATE_REQUEST
              );
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getRequest()).toBe(request);
            }
          );
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_REQUEST,
            preValidateRequestHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_REQUEST,
            postValidateRequestHandler
          );

          await restApiModule.handlePreController(
            new AdapterPreControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              [],
              "express"
            )
          );

          expect(preValidateRequestHandler).toHaveBeenCalledTimes(1);
          expect(postValidateRequestHandler).toHaveBeenCalledTimes(1);
        });

        it("should do nothing if the request validation is disabled in the config", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                requests: {
                  ...DEFAULT_CONFIG.validation.requests,
                  enable: false,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: "18",
            },
            query: {
              country: "USA",
            },
          });
          const response = createResponse();

          const preValidateRequestHandler = vi.fn();
          const postValidateRequestHandler = vi.fn();

          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_REQUEST,
            preValidateRequestHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_REQUEST,
            postValidateRequestHandler
          );

          await restApiModule.handlePreController(
            new AdapterPreControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              [],
              "express"
            )
          );

          expect(preValidateRequestHandler).not.toHaveBeenCalled();
          expect(postValidateRequestHandler).not.toHaveBeenCalled();
        });

        it("should do nothing if there are no metadata for the given request", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [],
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: "18",
            },
            query: {
              country: "USA",
            },
          });
          const response = createResponse();

          const preValidateRequestHandler = vi.fn();
          const postValidateRequestHandler = vi.fn();

          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_REQUEST,
            preValidateRequestHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_REQUEST,
            postValidateRequestHandler
          );

          await restApiModule.handlePreController(
            new AdapterPreControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              [],
              "express"
            )
          );

          expect(preValidateRequestHandler).not.toHaveBeenCalled();
          expect(postValidateRequestHandler).not.toHaveBeenCalled();
        });

        it("should do nothing if the validation is disabled in the controller", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/validation-metadata-controller.ts"
              ),
            ],
          });
          const request = createRequest({
            path: "/api/get-action",
            method: "GET",
          });
          const response = createResponse();

          const preValidateRequestHandler = vi.fn();
          const postValidateRequestHandler = vi.fn();

          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_REQUEST,
            preValidateRequestHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_REQUEST,
            postValidateRequestHandler
          );

          await restApiModule.handlePreController(
            new AdapterPreControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              [],
              "express"
            )
          );

          expect(preValidateRequestHandler).not.toHaveBeenCalled();
          expect(postValidateRequestHandler).not.toHaveBeenCalled();
        });
      });

      describe("#handlePostController", () => {
        it("should send an error if the response is not valid", async () => {
          const {
            restApiModule,
            services: { eventManager, metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  errors: {
                    returnErrors: true,
                    statusCode: 500,
                  },
                  enable: true,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const invalidBody = { invalid: "body" };

          const response = createResponse({ body: invalidBody });

          const expectedMetadata = metadataManager.findMetadata(
            "POST",
            "/api/check-age"
          );
          const expectedErrors = [
            {
              errors: [
                {
                  instancePath: "",
                  keyword: "required",
                  message: "must have required property 'message'",
                  params: {
                    missingProperty: "message",
                  },
                  schemaPath: "#/required",
                },
                {
                  instancePath: "",
                  keyword: "additionalProperties",
                  message: "must NOT have additional properties",
                  params: {
                    additionalProperty: "invalid",
                  },
                  schemaPath: "#/additionalProperties",
                },
              ],
              source: "body",
            },
          ];

          const preValidateResponseHandler = vi.fn(
            (e: RestAPIPreValidateResponseEvent) => {
              expect(e.getType()).toEqual(
                REST_API_EVENTS.PRE_VALIDATE_RESPONSE
              );
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          const invalidResponseHandler = vi.fn(
            (e: RestAPIInvalidResponseEvent) => {
              expect(e.getType()).toEqual(REST_API_EVENTS.INVALID_RESPONSE);
              expect(e.getErrors()).toEqual(expectedErrors);
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.INVALID_RESPONSE,
            invalidResponseHandler
          );

          try {
            await restApiModule.handlePostController(
              new AdapterPostControllerEvent(
                {} as AbstractController,
                () => undefined,
                request,
                response,
                invalidBody,
                "express"
              )
            );
            throw new Error("Didn't throw error");
          } catch (e) {
            if (!(e instanceof HttpError)) {
              throw e;
            }
            const error = e as HttpError<number, unknown>;
            expect(error.getData()).toEqual({
              code: 500,
              payload: expectedErrors,
            });
          }

          expect(preValidateResponseHandler).toHaveBeenCalledTimes(1);
          expect(invalidResponseHandler).toHaveBeenCalledTimes(1);
        });

        it("should not send an error if the response is valid", async () => {
          const {
            restApiModule,
            services: { eventManager, metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  errors: {
                    returnErrors: true,
                    statusCode: 500,
                  },
                  enable: true,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const validBody = { message: "test" };

          const response = createResponse({ body: validBody });

          const expectedMetadata = metadataManager.findMetadata(
            "POST",
            "/api/check-age"
          );

          const preValidateResponseHandler = vi.fn(
            (e: RestAPIPreValidateResponseEvent) => {
              expect(e.getType()).toEqual(
                REST_API_EVENTS.PRE_VALIDATE_RESPONSE
              );
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          const postValidateResponseHandler = vi.fn(
            (e: RestAPIInvalidResponseEvent) => {
              expect(e.getType()).toEqual(
                REST_API_EVENTS.POST_VALIDATE_RESPONSE
              );
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_RESPONSE,
            postValidateResponseHandler
          );

          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              validBody,
              "express"
            )
          );

          expect(response.setBody).toHaveBeenCalledWith(validBody);
          expect(response.setStatus).toHaveBeenCalledWith(200);
          expect(preValidateResponseHandler).toHaveBeenCalledTimes(1);
          expect(postValidateResponseHandler).toHaveBeenCalledTimes(1);
        });

        it("should not send error in case of invalid request if it's disabled in the config", async () => {
          const {
            restApiModule,
            services: { eventManager, metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  errors: {
                    returnErrors: false,
                    statusCode: 500,
                  },
                  enable: true,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const invalidBody = { invalid: "body" };

          const response = createResponse({ body: invalidBody });

          const expectedMetadata = metadataManager.findMetadata(
            "POST",
            "/api/check-age"
          );
          const expectedErrors = [
            {
              errors: [
                {
                  instancePath: "",
                  keyword: "required",
                  message: "must have required property 'message'",
                  params: {
                    missingProperty: "message",
                  },
                  schemaPath: "#/required",
                },
                {
                  instancePath: "",
                  keyword: "additionalProperties",
                  message: "must NOT have additional properties",
                  params: {
                    additionalProperty: "invalid",
                  },
                  schemaPath: "#/additionalProperties",
                },
              ],
              source: "body",
            },
          ];

          const preValidateResponseHandler = vi.fn(
            (e: RestAPIPreValidateResponseEvent) => {
              expect(e.getType()).toEqual(
                REST_API_EVENTS.PRE_VALIDATE_RESPONSE
              );
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          const invalidResponseHandler = vi.fn(
            (e: RestAPIInvalidResponseEvent) => {
              expect(e.getType()).toEqual(REST_API_EVENTS.INVALID_RESPONSE);
              expect(e.getErrors()).toEqual(expectedErrors);
              expect(e.getMetadata()).toEqual(expectedMetadata);
              expect(e.getResponse()).toBe(response);
            }
          );
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.INVALID_RESPONSE,
            invalidResponseHandler
          );

          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              invalidBody,
              "express"
            )
          );

          expect(preValidateResponseHandler).toHaveBeenCalledTimes(1);
          expect(invalidResponseHandler).toHaveBeenCalledTimes(1);
        });

        it("should not validate the response if there's not metadata for the given request", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  errors: {
                    returnErrors: true,
                    statusCode: 500,
                  },
                  enable: true,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const validBody = { message: "test" };

          const response = createResponse({ body: validBody });

          const preValidateResponseHandler = vi.fn();
          const postValidateResponseHandler = vi.fn();
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_RESPONSE,
            postValidateResponseHandler
          );

          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              validBody,
              "express"
            )
          );

          expect(response.setBody).toHaveBeenCalledWith(validBody);
          expect(response.setStatus).not.toHaveBeenCalled();
          expect(preValidateResponseHandler).not.toHaveBeenCalled();
          expect(postValidateResponseHandler).not.toHaveBeenCalled();
        });

        it("should not validate the response if it's disabled in the config", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  ...DEFAULT_CONFIG.validation.responses,
                  enable: false,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const validBody = { message: "test" };

          const response = createResponse({ body: validBody });

          const preValidateResponseHandler = vi.fn();
          const postValidateResponseHandler = vi.fn();
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_RESPONSE,
            postValidateResponseHandler
          );

          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              validBody,
              "express"
            )
          );

          expect(response.setBody).toHaveBeenCalledWith(validBody);
          expect(response.setStatus).toHaveBeenCalledWith(200);
          expect(preValidateResponseHandler).not.toHaveBeenCalled();
          expect(postValidateResponseHandler).not.toHaveBeenCalled();
        });

        it("should not validate the response if it's disabled in the controller", async () => {
          const {
            restApiModule,
            services: { eventManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/validation-metadata-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  errors: {
                    returnErrors: true,
                    statusCode: 500,
                  },
                  enable: true,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/post-action",
            method: "POST",
          });
          const response = createResponse();

          const preValidateResponseHandler = vi.fn();
          const postValidateResponseHandler = vi.fn();
          eventManager.on(
            REST_API_EVENTS.PRE_VALIDATE_RESPONSE,
            preValidateResponseHandler
          );
          eventManager.on(
            REST_API_EVENTS.POST_VALIDATE_RESPONSE,
            postValidateResponseHandler
          );

          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              undefined,
              "express"
            )
          );

          expect(preValidateResponseHandler).not.toHaveBeenCalled();
          expect(postValidateResponseHandler).not.toHaveBeenCalled();
        });
      });

      describe("#getRequestMetadata", () => {
        it("should not fetch metadata twice for the same request", async () => {
          const {
            restApiModule,
            services: { metadataManager },
          } = await createServicesAndModule({
            sources: [
              path.resolve(
                __dirname,
                "./fixtures/controllers/test1-controller.ts"
              ),
            ],
            config: {
              ...DEFAULT_CONFIG,
              validation: {
                ...DEFAULT_CONFIG.validation,
                responses: {
                  ...DEFAULT_CONFIG.validation.responses,
                  enable: false,
                },
              },
            },
          });
          const request = createRequest({
            path: "/api/check-age",
            method: "POST",
            body: {
              age: 18,
            },
            query: {
              country: "USA",
            },
          });
          const body = { message: "test" };
          const response = createResponse({ body });

          const findMetadataSpy = vi.spyOn(metadataManager, "findMetadata");

          await restApiModule.handlePreController(
            new AdapterPreControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              [],
              "express"
            )
          );
          await restApiModule.handlePostController(
            new AdapterPostControllerEvent(
              {} as AbstractController,
              () => undefined,
              request,
              response,
              body,
              "express"
            )
          );

          expect(findMetadataSpy).toHaveBeenCalledTimes(1);
        });
      });
    });
  });
});
