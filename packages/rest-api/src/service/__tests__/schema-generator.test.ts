import { describe, it, expect, vi } from "vitest";

import { EventManager } from "@alliage/lifecycle";
import { LoggerFactory } from "@alliage/logger";
import { AbstractController, Get } from "@alliage/webserver";

import { Config as OpenApiSpecs } from "../../config/openapi-specs.js";
import { defineContract } from "../../contract.js";
import { Implement, implement } from "../../decorations.js";
import {
  RestAPIPostGenerateSchemaEvent,
  RestAPIPreGenerateSchemaEvent,
} from "../../events.js";
import { SchemaGenerator } from "../schema-generator.js";

describe("service/schema-generator", () => {
  describe("SchemaGenerator", () => {
    const getUser = defineContract({ method: "GET", path: "/api/users/:id" });
    const createUser = defineContract({
      method: "POST",
      path: "/api/users",
      operationId: "addUser",
    });
    const sayHello = defineContract({ method: "GET", path: "/api/hello" });

    class UserController extends AbstractController {
      @Implement(getUser)
      getUser() {
        // empty
      }

      @Implement(createUser)
      createUser() {
        // empty
      }

      @Get("/users")
      notDocumented() {
        // empty
      }
    }

    // An action given to `implement`: a function without a name, held by a property
    class HelloController extends AbstractController {
      sayHello = implement(this, sayHello, () => {
        // empty
      });
    }

    const CONTRACTS = [
      { ...getUser, operationId: "getUser" },
      createUser,
      { ...sayHello, operationId: "sayHello" },
    ];
    const openApiSpecs = {
      openapi: "3.1.0",
      info: { title: "Alliage", version: "1.0.0" },
      paths: {},
    } as OpenApiSpecs;
    const generatedSpecs = { ...openApiSpecs, paths: { "/generated": {} } };

    function createSchemaGenerator() {
      const eventManager = new EventManager();
      const engine = {
        validateRequest: vi.fn(),
        validateResponse: vi.fn(),
        generateSpecs: vi.fn().mockResolvedValue(generatedSpecs),
      };
      const loggers = new LoggerFactory();
      const log = vi.spyOn(loggers, "log");
      const schemaGenerator = new SchemaGenerator(
        eventManager,
        engine,
        [new UserController(), new HelloController()],
        openApiSpecs,
        loggers.getLogger("rest-api")
      );
      return { eventManager, engine, schemaGenerator, log };
    }

    describe("#getSchema", () => {
      it("should generate the schema of the contracts the controllers implement", async () => {
        const { eventManager, engine, schemaGenerator } =
          createSchemaGenerator();
        const preHandler = vi.fn((event: RestAPIPreGenerateSchemaEvent) => {
          expect(event.getContracts()).toEqual(CONTRACTS);
        });
        const postHandler = vi.fn((event: RestAPIPostGenerateSchemaEvent) => {
          expect(event.getContracts()).toEqual(CONTRACTS);
          expect(event.getSchema()).toBe(generatedSpecs);
        });
        eventManager.on(RestAPIPreGenerateSchemaEvent, preHandler);
        eventManager.on(RestAPIPostGenerateSchemaEvent, postHandler);

        expect(await schemaGenerator.getSchema()).toBe(generatedSpecs);

        expect(engine.generateSpecs).toHaveBeenCalledWith(
          CONTRACTS,
          openApiSpecs
        );
        expect(preHandler).toHaveBeenCalledTimes(1);
        expect(postHandler).toHaveBeenCalledTimes(1);
      });

      it("should generate the schema only once", async () => {
        const { engine, schemaGenerator, log } = createSchemaGenerator();

        const schema = await schemaGenerator.getSchema();

        expect(await schemaGenerator.getSchema()).toBe(schema);
        expect(engine.generateSpecs).toHaveBeenCalledTimes(1);
        expect(log.mock.calls).toEqual([
          [
            "debug",
            "rest-api",
            "OpenAPI specification generated",
            undefined,
            { contracts: CONTRACTS.length, durationMs: expect.any(Number) },
          ],
        ]);
      });

      it("should allow to change the contracts before the generation and the schema after it", async () => {
        const { eventManager, engine, schemaGenerator } =
          createSchemaGenerator();
        const updatedSpecs = { ...generatedSpecs, paths: {} };
        eventManager.on(
          RestAPIPreGenerateSchemaEvent,
          (event: RestAPIPreGenerateSchemaEvent) => {
            event.setContracts([createUser]);
          }
        );
        eventManager.on(
          RestAPIPostGenerateSchemaEvent,
          (event: RestAPIPostGenerateSchemaEvent) => {
            expect(event.getContracts()).toEqual([createUser]);
            event.setSchema(updatedSpecs);
          }
        );

        expect(await schemaGenerator.getSchema()).toBe(updatedSpecs);
        expect(engine.generateSpecs).toHaveBeenCalledWith(
          [createUser],
          openApiSpecs
        );
      });
    });
  });
});
