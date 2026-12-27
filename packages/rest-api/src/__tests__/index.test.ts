import { describe, it, expect, beforeAll, vi } from "vitest";
import path from "path";
import fs from "fs";

import yaml from "js-yaml";
import { allInstancesOf, DEPENDENCY, instanceOf, ServiceContainer } from "@alliage/di";
import { LoggerFactory } from "@alliage/logger";
import { EventManager, PostInitEvent } from "@alliage/lifecycle";
import {
  AdapterPostControllerEvent,
  AdapterPreControllerEvent,
  AdapterPreRequestEvent,
  AbstractRequest,
  AbstractResponse,
  Params,
  AbstractController,
  RouteHandler,
} from "@alliage/webserver";
import { Arguments, INITIALIZATION_CONTEXT } from "@alliage/framework";
import { z } from "zod";

import AlliageRestAPIModule, {
  Contract,
  defineContract,
  DumpSchemaProcess,
  ERROR_SOURCE,
  Implement,
  RestEngine,
  SchemaGenerator,
  ValidationErrors,
} from "../index.js";
import { ORPCEngine } from "../engine/orpc/index.js";
import { ErrorMiddleware } from "../middleware/error-middleware.js";
import { JSONParserMiddleware } from "../middleware/json-parser-middleware.js";
import { SchemaMiddleware } from "../middleware/schema-middleware.js";
import { config as openApiConfig } from "../config/openapi-specs.js";
import { config as mainConfig, Config as MainConfig } from "../config/main.js";
import { HttpError } from "../error.js";
import {
  RestAPIInvalidRequestEvent,
  RestAPIInvalidResponseEvent,
  RestAPIPostValidateRequestEvent,
  RestAPIPostValidateResponseEvent,
  RestAPIPreValidateRequestEvent,
  RestAPIPreValidateResponseEvent,
} from "../events.js";
import { CORSMiddleware } from "../middleware/cors-middleware.js";

const DEFAULT_CONFIG = yaml.load(
  fs
    .readFileSync(path.resolve(__dirname, "../../base-files/main-config.yaml"))
    .toString()
) as MainConfig;

describe("rest-api", () => {
  describe("AlliageRestAPIModule", () => {
    const module = new AlliageRestAPIModule();

    describe("#getEventHandlers", () => {
      it("should listen to the load, post init, and the webserver events", () => {
        expect(module.getEventHandlers()).toEqual([
          { type: "@lifecycle/INIT_EVENTS/POST_INIT", listener: module.handlePostInitEvent },
          { type: "@webserver/ADAPTER_EVENTS/PRE_REQUEST", listener: module.handlePreRequest },
          {
            type: "@webserver/ADAPTER_EVENTS/POST_CONTROLLER",
            listener: module.handlePostController,
          },
          {
            type: "@webserver/ADAPTER_EVENTS/PRE_CONTROLLER",
            listener: module.handlePreController,
          },
        ]);
      });
    });

    describe("#registerServices", () => {
      const serviceContainer = new ServiceContainer();
      const registerServiceSpy = vi.spyOn(serviceContainer, "registerService");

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
        module.provides.forEach(
        (provided) =>
          provided.kind === "service" && serviceContainer.register(provided)
      );
      });

      it("should register the engine", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-engine",
          ORPCEngine,
          []
        );
      });

      it("should register the schema generator", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-schema-generator",
          SchemaGenerator,
          expect.any(Array)
        );
        expect(injected("rest-schema-generator")).toEqual([
          instanceOf(EventManager),
          instanceOf(ORPCEngine),
          allInstancesOf(AbstractController as never),
          { openapi: "3.1.0" },
          expect.objectContaining({
            type: DEPENDENCY.DERIVED,
            source: instanceOf(LoggerFactory),
          }),
        ]);
      });

      it("should register the json parser middleware", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-json-parser-middleware",
          JSONParserMiddleware,
          expect.any(Array)
        );
        expect(injected("rest-json-parser-middleware")).toEqual([
          DEFAULT_CONFIG.maxBodySize,
        ]);
        // 1 MiB when the configuration does not set it
        const [maxBodySize] = registerServiceSpy.mock.calls.find(
          ([name]) => name === "rest-json-parser-middleware"
        )![2]!;
        expect(
          (maxBodySize as { getter: (parameters: never) => unknown }).getter({
            "rest-api": { ...DEFAULT_CONFIG, maxBodySize: undefined },
          } as never)
        ).toEqual(1024 * 1024);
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
          expect.objectContaining({
            type: DEPENDENCY.DERIVED,
            source: instanceOf(LoggerFactory),
          }),
        ]);
        // Their own logger, under the scope of the module
        expect(
          (injected("rest-error-middleware").at(-1) as any)
            .derive(new LoggerFactory())
            .getScope()
        ).toEqual("rest-api");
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
        // No origin when the configuration does not set any, as in the default file
        const [allowedOrigins] = registerServiceSpy.mock.calls.find(
          ([name]) => name === "rest-cors-middleware"
        )![2]!;
        expect(
          (allowedOrigins as { getter: (parameters: never) => unknown }).getter({
            "rest-api": DEFAULT_CONFIG,
          } as never)
        ).toEqual([]);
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

      it("should register the dump schema process", () => {
        expect(registerServiceSpy).toHaveBeenCalledWith(
          "rest-dump-schema-process",
          DumpSchemaProcess,
          [instanceOf(SchemaGenerator)]
        );
      });

      it("should not register anything else", () => {
        expect(registerServiceSpy).toHaveBeenCalledTimes(7);
      });
    });

    describe("#provides", () => {
      it("should provide the main and the openAPI specs configurations", () => {
        expect(module.provides).toContain(mainConfig);
        expect(module.provides).toContain(openApiConfig);
      });
    });

    describe("Webserver event handlers", () => {
      const contract = defineContract({
        method: "POST",
        path: "/api/check-age/:country",
        status: 201,
        params: z.object({ country: z.string() }),
        body: z.object({ age: z.number() }),
        response: z.object({ message: z.string() }),
      });

      /**
       * Returns the handler of a route implementing the given contract
       */
      function createHandler(contract: Contract) {
        class Controller extends AbstractController {
          @Implement(contract)
          action() {
            return undefined;
          }
        }
        return new Controller().getRoutes()[0][2];
      }

      const handler = createHandler(contract);
      const controller = {} as AbstractController;
      const ERRORS: ValidationErrors[] = [
        {
          source: ERROR_SOURCE.BODY,
          errors: [{ message: "Invalid input", path: ["age"] }],
        },
      ];

      function createServicesAndModule({
        env = "production",
        config = DEFAULT_CONFIG,
      } = {}) {
        const eventManager = new EventManager();
        // The module looks its engine up by class
        const engine = Object.assign(Object.create(ORPCEngine.prototype), {
          validateRequest: vi.fn(),
          validateResponse: vi.fn(),
          generateSpecs: vi.fn(),
        } satisfies RestEngine);
        const serviceContainer = new ServiceContainer();

        const loggers = new LoggerFactory();
        const log = vi.spyOn(loggers, "log");

        serviceContainer.addService("rest-engine", engine);
        serviceContainer.addService("event_manager", eventManager);
        serviceContainer.addService("logger_factory", loggers);
        serviceContainer.setParameter("rest-api", config);

        const module = new AlliageRestAPIModule();

        module.handlePostInitEvent(
          new PostInitEvent({
            serviceContainer,
            env,
            arguments: Arguments.create(),
            context: INITIALIZATION_CONTEXT.RUN,
          })
        );
        return {
          services: { eventManager, engine, serviceContainer, log },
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
          getHeader: vi
            .fn()
            .mockImplementation((name: string) => headers[name]),
          getBody: vi.fn().mockReturnValue(body),
          getQuery: vi.fn().mockReturnValue(query),
          getParams: vi.fn().mockReturnValue(params),
          getPath: vi.fn().mockReturnValue(path),
        } as unknown as AbstractRequest;
      }

      function createResponse() {
        let body: unknown;
        const response = {
          setStatus: vi.fn(),
          setHeader: vi.fn(),
          append: vi.fn(),
          setBody: vi.fn((newBody: unknown) => {
            body = newBody;
            return response;
          }),
          getBody: vi.fn(() => body),
          end: vi.fn(),
          isFinished: vi.fn(() => false),
        };
        return response as typeof response & AbstractResponse;
      }

      function withValidation(
        validation: {
          requests?: Partial<MainConfig["validation"]["requests"]>;
          responses?: Partial<MainConfig["validation"]["responses"]>;
        } = {}
      ): MainConfig {
        return {
          ...DEFAULT_CONFIG,
          validation: {
            requests: {
              ...DEFAULT_CONFIG.validation.requests,
              ...validation.requests,
            },
            responses: {
              ...DEFAULT_CONFIG.validation.responses,
              ...validation.responses,
            },
          },
        };
      }

      describe("#handlePreRequest", () => {
        it("should add the access control headers and return a 204 status code when the method is OPTION and a CORS config is defined", async () => {
          const {
            restApiModule,
            services: { log },
          } = await createServicesAndModule({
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
          );

          expect(log.mock.calls).toEqual([
            [
              "debug",
              "rest-api",
              "Preflight request answered",
              undefined,
              { origin: "https://acme.com" },
            ],
          ]);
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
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
            new AdapterPreRequestEvent({ request, response, adapter: "express" })
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setHeader).not.toHaveBeenCalled();
        });
      });

      describe("#handlePreController", () => {
        function createEvent(
          request: AbstractRequest,
          routeHandler: RouteHandler = handler
        ) {
          return new AdapterPreControllerEvent({
            controller,
            handler: routeHandler,
            request,
            response: createResponse(),
            arguments: [request, "RESPONSE", "express"],
            adapter: "express",
          });
        }

        function listen(eventManager: EventManager) {
          const listeners = {
            pre: vi.fn(),
            invalid: vi.fn(),
            post: vi.fn(),
          };
          eventManager.on(RestAPIPreValidateRequestEvent, listeners.pre);
          eventManager.on(RestAPIInvalidRequestEvent, listeners.invalid);
          eventManager.on(RestAPIPostValidateRequestEvent, listeners.post);
          return listeners;
        }

        it("should give the validated input to the action if the request is valid", async () => {
          const {
            restApiModule,
            services: { eventManager, engine },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const request = createRequest();
          const event = createEvent(request);
          const input = { params: { country: "USA" }, body: { age: 18 } };
          engine.validateRequest.mockResolvedValueOnce({
            success: true,
            value: input,
          });

          await restApiModule.handlePreController(event);

          expect(engine.validateRequest).toHaveBeenCalledWith(contract, request);
          expect(event.getArguments()).toEqual([
            input,
            request,
            "RESPONSE",
            "express",
          ]);

          const preEvent: RestAPIPreValidateRequestEvent =
            listeners.pre.mock.calls[0][0];
          expect(preEvent.getContract()).toBe(contract);
          expect(preEvent.getRequest()).toBe(request);
          const postEvent: RestAPIPostValidateRequestEvent =
            listeners.post.mock.calls[0][0];
          expect(postEvent.getContract()).toBe(contract);
          expect(postEvent.getRequest()).toBe(request);
          expect(listeners.invalid).not.toHaveBeenCalled();
        });

        it("should send an error if the request is not valid", async () => {
          const {
            restApiModule,
            services: { eventManager, engine, log },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const request = createRequest();
          const event = createEvent(request);
          engine.validateRequest.mockResolvedValueOnce({
            success: false,
            errors: [
              {
                source: ERROR_SOURCE.BODY,
                errors: [
                  { message: "Invalid input", path: ["user", 0, "age"], received: "secret" },
                ],
              },
            ],
          });

          const rejected = await restApiModule
            .handlePreController(event)
            .catch((e) => e);

          // Where and why, without what the client sent
          expect(rejected).toMatchObject({ code: 400 });
          expect(log.mock.calls).toEqual([
            [
              "debug",
              "rest-api",
              "Request validation failed",
              undefined,
              {
                method: "POST",
                path: "/api/check-age/:country",
                issues: [{ source: "body", path: "user.0.age", message: "Invalid input" }],
              },
            ],
          ]);

          log.mockClear();
          listeners.pre.mockClear();
          listeners.invalid.mockClear();
          engine.validateRequest.mockResolvedValueOnce({
            success: false,
            errors: ERRORS,
          });

          const error = await restApiModule
            .handlePreController(event)
            .catch((e) => e);

          expect(error).toBeInstanceOf(HttpError);
          expect(error).toMatchObject({ code: 400, payload: ERRORS });

          expect(listeners.pre).toHaveBeenCalledTimes(1);
          const invalidEvent: RestAPIInvalidRequestEvent =
            listeners.invalid.mock.calls[0][0];
          expect(invalidEvent.getContract()).toBe(contract);
          expect(invalidEvent.getRequest()).toBe(request);
          expect(invalidEvent.getErrors()).toEqual(ERRORS);
          expect(listeners.post).not.toHaveBeenCalled();
          expect(event.getArguments()).toEqual([request, "RESPONSE", "express"]);
        });

        it.each([
          [
            "the config",
            withValidation({ requests: { enable: false } }),
            handler,
          ],
          [
            "the contract",
            DEFAULT_CONFIG,
            createHandler({ ...contract, validateInput: false }),
          ],
        ])(
          "should give the raw input to the action if the validation is disabled in %s",
          async (_, config, routeHandler) => {
            const {
              restApiModule,
              services: { eventManager, engine },
            } = createServicesAndModule({ config });
            const listeners = listen(eventManager);
            const request = createRequest({
              params: { country: "USA" },
              query: { lang: "en" },
              body: { age: "18" },
            });
            const event = createEvent(request, routeHandler);

            await restApiModule.handlePreController(event);

            expect(engine.validateRequest).not.toHaveBeenCalled();
            expect(listeners.pre).not.toHaveBeenCalled();
            expect(listeners.post).not.toHaveBeenCalled();
            expect(event.getArguments()).toEqual([
              {
                params: { country: "USA" },
                query: { lang: "en" },
                body: { age: "18" },
              },
              request,
              "RESPONSE",
              "express",
            ]);
          }
        );

        it("should do nothing if the action does not implement a contract", async () => {
          const {
            restApiModule,
            services: { eventManager, engine },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const request = createRequest();
          const event = createEvent(request, () => undefined);

          await restApiModule.handlePreController(event);

          expect(engine.validateRequest).not.toHaveBeenCalled();
          expect(listeners.pre).not.toHaveBeenCalled();
          expect(event.getArguments()).toEqual([request, "RESPONSE", "express"]);
        });

        it("should do nothing if another listener already answered the request", async () => {
          const {
            restApiModule,
            services: { eventManager, engine },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const request = createRequest();
          const event = createEvent(request);
          vi.mocked(event.getResponse().isFinished).mockReturnValue(true);

          await restApiModule.handlePreController(event);

          expect(engine.validateRequest).not.toHaveBeenCalled();
          expect(listeners.pre).not.toHaveBeenCalled();
          expect(event.getArguments()).toEqual([request, "RESPONSE", "express"]);
        });
      });

      describe("#handlePostController", () => {
        function createEvent(
          response: AbstractResponse,
          returnedValue: unknown,
          routeHandler: RouteHandler = handler
        ) {
          return new AdapterPostControllerEvent({
            controller,
            handler: routeHandler,
            request: createRequest(),
            response,
            returnedValue,
            adapter: "express",
          });
        }

        function listen(eventManager: EventManager) {
          const listeners = {
            pre: vi.fn(),
            invalid: vi.fn(),
            post: vi.fn(),
          };
          eventManager.on(RestAPIPreValidateResponseEvent, listeners.pre);
          eventManager.on(RestAPIInvalidResponseEvent, listeners.invalid);
          eventManager.on(RestAPIPostValidateResponseEvent, listeners.post);
          return listeners;
        }

        it("should set the status code and the validated body if the response is valid", async () => {
          const {
            restApiModule,
            services: { eventManager, engine },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const response = createResponse();
          const returnedValue = { message: "OK", secret: "42" };
          engine.validateResponse.mockResolvedValueOnce({
            success: true,
            value: { message: "OK" },
          });

          await restApiModule.handlePostController(
            createEvent(response, returnedValue)
          );

          expect(engine.validateResponse).toHaveBeenCalledWith(
            contract,
            returnedValue
          );
          expect(response.setStatus).toHaveBeenCalledWith(201);
          expect(response.getBody()).toEqual({ message: "OK" });

          const preEvent: RestAPIPreValidateResponseEvent =
            listeners.pre.mock.calls[0][0];
          expect(preEvent.getContract()).toBe(contract);
          expect(preEvent.getResponse()).toBe(response);
          const postEvent: RestAPIPostValidateResponseEvent =
            listeners.post.mock.calls[0][0];
          expect(postEvent.getContract()).toBe(contract);
          expect(postEvent.getResponse()).toBe(response);
          expect(listeners.invalid).not.toHaveBeenCalled();
        });

        it("should use the status code 200 by default and leave the body empty when the action returns nothing", async () => {
          const {
            restApiModule,
            services: { engine },
          } = createServicesAndModule();
          const response = createResponse();

          await restApiModule.handlePostController(
            createEvent(
              response,
              undefined,
              createHandler({ method: "DELETE", path: "/api/users/:id" })
            )
          );

          expect(response.setStatus).toHaveBeenCalledWith(200);
          expect(response.setBody).not.toHaveBeenCalled();
          expect(engine.validateResponse).not.toHaveBeenCalled();
        });

        it("should send an error without the validation errors if the response is not valid and the errors must not be returned", async () => {
          const {
            restApiModule,
            services: { eventManager, engine, log },
          } = createServicesAndModule();
          const listeners = listen(eventManager);
          const response = createResponse();
          engine.validateResponse.mockResolvedValueOnce({
            success: false,
            errors: ERRORS,
          });

          // What the contract does not declare must not reach the client
          const error = await restApiModule
            .handlePostController(
              createEvent(response, { message: 42, passwordHash: "secret" })
            )
            .catch((e) => e);

          // The application's mistake, told to whoever runs it
          expect(log.mock.calls).toEqual([
            [
              "error",
              "rest-api",
              "Response validation failed",
              undefined,
              {
                method: "POST",
                path: "/api/check-age/:country",
                issues: [{ source: "body", path: "age", message: "Invalid input" }],
              },
            ],
          ]);
          expect(error).toBeInstanceOf(HttpError);
          expect(error).toMatchObject({
            code: 500,
            payload: { message: "Internal error" },
          });
          expect(listeners.pre).toHaveBeenCalledTimes(1);
          const invalidEvent: RestAPIInvalidResponseEvent =
            listeners.invalid.mock.calls[0][0];
          expect(invalidEvent.getContract()).toBe(contract);
          expect(invalidEvent.getResponse()).toBe(response);
          expect(invalidEvent.getErrors()).toEqual(ERRORS);
          expect(listeners.post).not.toHaveBeenCalled();
        });

        it("should send an error if the response is not valid and the errors must be returned", async () => {
          const {
            restApiModule,
            services: { eventManager, engine },
          } = createServicesAndModule({
            config: withValidation({
              responses: { errors: { returnErrors: true, statusCode: 502 } },
            }),
          });
          const listeners = listen(eventManager);
          engine.validateResponse.mockResolvedValueOnce({
            success: false,
            errors: ERRORS,
          });

          const error = await restApiModule
            .handlePostController(
              createEvent(createResponse(), { message: 42 })
            )
            .catch((e) => e);

          expect(error).toBeInstanceOf(HttpError);
          expect(error).toMatchObject({ code: 502, payload: ERRORS });
          expect(listeners.invalid).toHaveBeenCalledTimes(1);
          expect(listeners.post).not.toHaveBeenCalled();
        });

        it.each([
          [
            "it is disabled in the config",
            withValidation({ responses: { enable: false } }),
            handler,
          ],
          [
            "it is disabled in the contract",
            DEFAULT_CONFIG,
            createHandler({ ...contract, validateOutput: false }),
          ],
          [
            "the contract does not declare a response",
            DEFAULT_CONFIG,
            createHandler({ ...contract, response: undefined }),
          ],
        ])(
          "should not validate the response if %s",
          async (_, config, routeHandler) => {
            const {
              restApiModule,
              services: { eventManager, engine },
            } = createServicesAndModule({ config });
            const listeners = listen(eventManager);
            const response = createResponse();
            const returnedValue = { message: 42 };

            await restApiModule.handlePostController(
              createEvent(response, returnedValue, routeHandler)
            );

            expect(response.setStatus).toHaveBeenCalledWith(201);
            expect(response.getBody()).toBe(returnedValue);
            expect(engine.validateResponse).not.toHaveBeenCalled();
            expect(listeners.pre).not.toHaveBeenCalled();
            expect(listeners.post).not.toHaveBeenCalled();
          }
        );

        it("should do nothing if the action does not implement a contract", async () => {
          const {
            restApiModule,
            services: { engine },
          } = createServicesAndModule();
          const response = createResponse();

          await restApiModule.handlePostController(
            createEvent(response, { message: "OK" }, () => undefined)
          );

          expect(response.setStatus).not.toHaveBeenCalled();
          expect(response.setBody).not.toHaveBeenCalled();
          expect(engine.validateResponse).not.toHaveBeenCalled();
        });
      });
    });
  });
});
