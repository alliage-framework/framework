import fs from "fs";
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";

import { Sandbox } from "@alliage/sandbox";
import { WebserverSandbox } from "@alliage/webserver-sandbox";
import { createORPCClient } from "@orpc/client";
import { ContractRouterClient } from "@orpc/contract";
import { JsonifiedClient } from "@orpc/openapi-client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";

import { fromORPCContract, RoutesOf } from "@alliage/rest-api";

import * as hello from "./src/contracts/hello.js";
import * as items from "./src/contracts/items.js";
import { renamePlanet } from "./src/contracts/planets.js";

// The contracts the application implements, under the names of the methods of the sandbox
const contracts = {
  ...hello,
  ...items,
  renamePlanet: fromORPCContract(renamePlanet),
};

describe("Main scenario", () => {
  const sandbox = new Sandbox({
    scenarioPath: __dirname,
  });

  // Its `routes` have a method for each contract, which only accepts what the contract declares
  const webserverSandbox = new WebserverSandbox<RoutesOf<typeof contracts>>(
    sandbox,
    contracts
  );

  beforeAll(async () => {
    try {
      await sandbox.init();
    } catch (e) {
      console.error(e);
    }
  });

  afterAll(async () => {
    await sandbox.clear();
  });

  describe("Schema generation", () => {
    it("should generate the schema", async () => {
      const p = await sandbox.run(["rest:dump-schema"]);
      const chunks: string[] = [];
      p.process.stdout?.on("data", (c: string) => {
        chunks.push(c);
      });

      await p.waitCompletion();

      const content = chunks.join("");

      expect(JSON.parse(content)).toMatchSnapshot();
    }, 8000);
  });

  describe("Rest API", () => {
    beforeAll(async () => {
      try {
        await webserverSandbox.start();
      } catch (e) {
        console.error(e);
        process.exit(-1);
      }
    }, 8000);

    afterAll(async () => {
      await webserverSandbox.stop();
    });

    it("should provide a OpenAPI spec", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/specs/schema.json");

      expect(res.status).toEqual(200);
      expect(res.data).toMatchSnapshot();
    });

    it("should redirect to the same URL with a trailing slash", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/specs", { maxRedirects: 0, validateStatus: () => true });
      expect(res.status).toEqual(301);
      expect(res.headers).toEqual(
        expect.objectContaining({
          location: "/api/specs/",
        })
      );
    });

    it("should provide a Swagger UI", async () => {
      const res = await webserverSandbox.getClient().get("/api/specs/");
      expect(res.status).toEqual(200);
      expect(res.data).toMatchSnapshot();
    });

    it("should say hello in french", async () => {
      const res = await webserverSandbox.routes.sayHello({
        params: { name: "Jean" },
        query: { language: "fr" },
        body: { age: 42 },
      });

      expect(res.status).toEqual(200);
      expect(res.data).toEqual({ message: "Bonjour Jean, tu as 42 ans" });
    });

    it("should say hello in english", async () => {
      const res = await webserverSandbox.routes.sayHello({
        params: { name: "John" },
        query: { language: "en" },
        body: { age: 26 },
      });

      expect(res.status).toEqual(200);
      expect(res.data).toEqual({ message: "Hello John, you are 26" });
    });

    it("should refuse a body larger than the limit", async () => {
      const res = await webserverSandbox
        .getClient()
        .post(
          "/api/hello/John",
          { age: 26, padding: "a".repeat(1024 * 1024) },
          { validateStatus: () => true }
        );

      expect(res.status).toEqual(413);
      expect(res.data).toEqual({ message: "Payload too large" });
    });

    it("should return an error when the body is invalid", async () => {
      const res = await webserverSandbox
        .getClient()
        .post(
          "/api/hello/John?language=fr",
          { age: "twenty-six" },
          { validateStatus: () => true }
        );

      expect(res.status).toEqual(400);
      expect(res.data).toEqual([
        {
          errors: [
            {
              code: "invalid_type",
              expected: "number",
              message: "Invalid input: expected number, received string",
              path: ["age"],
            },
          ],
          source: "body",
        },
      ]);
    });

    it("should return an error when the params are invalid", async () => {
      const res = await webserverSandbox
        .getClient()
        .post(
          "/api/hello/42?language=fr",
          { age: 26 },
          { validateStatus: () => true }
        );

      expect(res.status).toEqual(400);
      expect(res.data).toEqual([
        {
          errors: [
            {
              code: "invalid_format",
              format: "regex",
              message: "Invalid string: must match pattern /^[a-zA-Z]+$/",
              origin: "string",
              path: ["name"],
              pattern: "/^[a-zA-Z]+$/",
            },
          ],
          source: "params",
        },
      ]);
    });

    it("should return an error when the query is invalid", async () => {
      const res = await webserverSandbox
        .getClient()
        .post(
          "/api/hello/John?language=it",
          { age: 26 },
          { validateStatus: () => true }
        );

      expect(res.status).toEqual(400);
      expect(res.data).toEqual([
        {
          errors: [
            {
              code: "invalid_value",
              message: 'Invalid option: expected one of "fr"|"en"',
              path: ["language"],
              values: ["fr", "en"],
            },
          ],
          source: "query",
        },
      ]);
    });

    it("should handle preflight requests", async () => {
      const res = await webserverSandbox
        .getClient()
        .options("/api/hello/John", {
          headers: {
            "Access-Control-Request-Method": "",
            "Access-Control-Request-Headers": "",
            Origin: "http://acme.com",
          },
        });

      expect(res.status).toBe(204);
      expect(res.headers).toEqual(
        expect.objectContaining({
          "access-control-allow-origin": "http://acme.com",
          "access-control-allow-headers":
            "X-Custom-Header-1, X-Custom-Header-2",
          "access-control-allow-methods": "GET, POST, PUT, DELETE",
          "access-control-max-age": "4800",
          vary: "Origin",
        })
      );
    });

    it("should not answer the preflight requests of an origin that is not allowed", async () => {
      const res = await webserverSandbox
        .getClient()
        .options("/api/hello/John", {
          headers: {
            "Access-Control-Request-Method": "POST",
            Origin: "http://unknown.com",
          },
        });

      expect(res.headers).not.toHaveProperty("access-control-allow-origin");
    });

    it("should only add the CORS headers for an allowed origin", async () => {
      const client = webserverSandbox.getClient();
      const allowed = await client.get("/api/items/1", {
        headers: { Origin: "http://acme.com" },
      });
      const unknown = await client.get("/api/items/1", {
        headers: { Origin: "http://unknown.com" },
      });

      expect(allowed.headers["access-control-allow-origin"]).toEqual(
        "http://acme.com"
      );
      expect(unknown.headers).not.toHaveProperty("access-control-allow-origin");
    });

    it("should convert what comes from the URL and only return what the contract declares", async () => {
      const first = await webserverSandbox.routes.getItem({
        params: { id: 1 },
      });
      const uppercase = await webserverSandbox.routes.getItem({
        params: { id: 1 },
        query: { uppercase: true },
      });

      expect(first.data).toEqual({ id: 1, name: "First item" });
      expect(uppercase.data).toEqual({ id: 1, name: "FIRST ITEM" });
    });

    it("should answer with the status code of the contract", async () => {
      const res = await webserverSandbox.routes.createItem({
        body: { name: "Second item" },
      });

      expect(res.status).toEqual(201);
      expect(res.data).toEqual({ id: 2, name: "Second item" });
    });

    it("should answer with the HTTP error thrown by the action", async () => {
      const res = await webserverSandbox.routes.getItem(
        { params: { id: 2 } },
        { validateStatus: () => true }
      );

      expect(res.status).toEqual(404);
      expect(res.data).toEqual({ message: "Item 2 not found" });
    });

    it("should hide the errors that are not HTTP errors", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/failing-item", { validateStatus: () => true });

      expect(res.status).toEqual(500);
      expect(res.data).toEqual({ message: "Internal error" });
    });

    it("should return an error when the body is not valid JSON", async () => {
      const res = await webserverSandbox
        .getClient()
        .post("/api/items", '{"name": ', {
          headers: { "Content-Type": "application/json" },
          // Sent as it is: axios would turn it into a valid JSON string
          transformRequest: [(data) => data],
          validateStatus: () => true,
        });

      expect(res.status).toEqual(400);
      expect(res.data).toEqual({ message: "Invalid JSON" });
    });

    it("should not validate the request of a contract that opts out", async () => {
      const res = await webserverSandbox
        .getClient()
        .put("/api/items/abc?unknown=1", { name: 42 });

      expect(res.status).toEqual(200);
      expect(res.data).toEqual({
        received: {
          params: { id: "abc" },
          query: { unknown: "1" },
          body: { name: 42 },
        },
      });
    });

    describe("with a contract written with oRPC", () => {
      // What a frontend does with the contract the application implements
      const getPlanetsClient = () => {
        const contract = { renamePlanet };
        const client: JsonifiedClient<ContractRouterClient<typeof contract>> =
          createORPCClient(
            new OpenAPILink(contract, {
              url: webserverSandbox.getClient().defaults.baseURL!,
            })
          );
        return client;
      };

      it("should answer the client made from the same contract", async () => {
        expect(
          await getPlanetsClient().renamePlanet({
            params: { id: 3 },
            query: { uppercase: true },
            body: { name: "Earth" },
          })
        ).toEqual({ id: 3, name: "EARTH" });
      });

      it("should answer the sandbox, which has a method for the converted contract", async () => {
        const res = await webserverSandbox.routes.renamePlanet({
          params: { id: 3 },
          body: { name: "Earth" },
        });

        expect(res.data).toEqual({ id: 3, name: "Earth" });
      });

      it("should give this client the HTTP error thrown by the action", async () => {
        await expect(
          getPlanetsClient().renamePlanet({
            params: { id: 4 },
            query: {},
            body: { name: "Mars" },
          })
        ).rejects.toMatchObject({
          code: "NOT_FOUND",
          status: 404,
          // The body is the payload of the error, as for any contract
          data: { body: { id: 4 } },
        });
      });

      it("should validate the requests as for any contract", async () => {
        const res = await webserverSandbox
          .getClient()
          .put("/api/planets/three", { name: "" }, { validateStatus: () => true });

        expect(res.status).toEqual(400);
        expect(res.data).toEqual([
          {
            source: "body",
            errors: [expect.objectContaining({ path: ["name"] })],
          },
          {
            source: "params",
            errors: [expect.objectContaining({ path: ["id"] })],
          },
        ]);
      });
    });

    it("should not validate the response of a contract that opts out", async () => {
      const res = await webserverSandbox.getClient().get("/api/unchecked-item");

      expect(res.data).toEqual({
        id: 3,
        name: "Unchecked item",
        secret: "sent anyway",
      });
    });

    it("should replace an invalid response by an error without its details", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/broken-item", { validateStatus: () => true });

      expect(res.status).toEqual(500);
      expect(res.data).toEqual({ message: "Internal error" });
    });

    it("should leave the routes that implement no contract to the webserver", async () => {
      const res = await webserverSandbox.getClient().get("/health");

      expect(res.status).toEqual(200);
      expect(res.data).toEqual({ status: "ok" });
    });

    it("should answer with a 404 when no route matches", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/unknown", { validateStatus: () => true });

      expect(res.status).toEqual(404);
      expect(res.data).toEqual("Not found");
    });
  });

  describe("Logs", () => {
    const loggingWebserverSandbox = new WebserverSandbox(sandbox);
    let stderr = "";
    const records = () =>
      stderr
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line));
    // The line of the request is the last one to be written
    const requestLogs = () =>
      vi.waitFor(() => {
        const logs = records();
        expect(logs.at(-1)?.message).toEqual("Request handled");
        return logs;
      });

    beforeAll(async () => {
      await loggingWebserverSandbox.start({
        commandOptions: { env: { LOG_LEVEL: "debug" } },
      });
      loggingWebserverSandbox.getProcess().stderr?.on("data", (chunk) => {
        stderr += chunk;
      });
    }, 8000);

    beforeEach(() => {
      stderr = "";
    });

    afterAll(async () => {
      await loggingWebserverSandbox.stop();
    });

    it("should tell why a request is rejected, without what it held", async () => {
      await loggingWebserverSandbox
        .getClient()
        .post(
          "/api/hello/John?language=fr",
          { age: "twenty-six" },
          { validateStatus: () => true }
        );

      const logs = await requestLogs();
      const { requestId } = logs.at(-1);

      expect(
        logs.map(({ level, scope, message }) => `${level} ${scope} ${message}`)
      ).toEqual([
        "debug rest-api Request validation failed",
        "debug rest-api HTTP error returned",
        "info webserver.request Request handled",
      ]);
      expect(logs[0]).toEqual(
        expect.objectContaining({
          requestId,
          method: "POST",
          path: "/api/hello/:name",
          issues: [
            {
              source: "body",
              path: "age",
              message: "Invalid input: expected number, received string",
            },
          ],
        })
      );
      expect(logs[1]).toEqual(expect.objectContaining({ requestId, status: 400 }));
      expect(logs[2]).toEqual(
        expect.objectContaining({ path: "/api/hello/John", status: 400 })
      );
      expect(stderr).not.toContain("twenty-six");
    });

    it("should keep the error the client is not told about", async () => {
      const res = await loggingWebserverSandbox
        .getClient()
        .get("/api/failing-item", { validateStatus: () => true });

      const logs = await requestLogs();

      expect(res.data).toEqual({ message: "Internal error" });
      expect(logs).toEqual([
        expect.objectContaining({
          level: "error",
          scope: "rest-api",
          message: "Unexpected error",
          error: expect.objectContaining({
            type: "Error",
            message: "The database is down",
            stack: expect.stringContaining("ItemsController"),
          }),
        }),
        expect.objectContaining({
          level: "error",
          scope: "webserver.request",
          message: "Request handled",
          status: 500,
        }),
      ]);
      expect(logs[0].requestId).toEqual(logs[1].requestId);
    });

    it("should tell that an action does not honour its contract", async () => {
      await loggingWebserverSandbox
        .getClient()
        .get("/api/broken-item", { validateStatus: () => true });

      const logs = await requestLogs();

      expect(
        logs.map(({ level, scope, message }) => `${level} ${scope} ${message}`)
      ).toEqual([
        "error rest-api Response validation failed",
        "debug rest-api HTTP error returned",
        "error webserver.request Request handled",
      ]);
      expect(logs[0]).toEqual(
        expect.objectContaining({
          method: "GET",
          path: "/api/broken-item",
          issues: [expect.objectContaining({ source: "body" })],
        })
      );
    });
  });

  describe("Rest API with another configuration", () => {
    const strictWebserverSandbox = new WebserverSandbox(sandbox);

    beforeAll(async () => {
      const configPath = `${sandbox.getPath()}/config/rest-api.yaml`;
      fs.writeFileSync(
        configPath,
        fs
          .readFileSync(configPath)
          .toString()
          .replace("enable: true\n  path: /api/specs", "enable: false\n  path: /api/specs")
          .replace("returnErrors: false", "returnErrors: true")
          .replace("statusCode: 500", "statusCode: 502")
      );
      try {
        await strictWebserverSandbox.start({ environment: "development" });
      } catch (e) {
        console.error(e);
        throw e;
      }
    }, 8000);

    afterAll(async () => {
      await strictWebserverSandbox.stop();
    });

    it("should return the errors of an invalid response with the configured status code", async () => {
      const res = await strictWebserverSandbox
        .getClient()
        .get("/api/broken-item", { validateStatus: () => true });

      expect(res.status).toEqual(502);
      expect(res.data).toEqual([
        {
          errors: [
            {
              code: "invalid_type",
              expected: "number",
              message: "Invalid input: expected number, received string",
              path: ["id"],
            },
          ],
          source: "body",
        },
      ]);
    });

    it("should give the details of an error in the development environment", async () => {
      const res = await strictWebserverSandbox
        .getClient()
        .get("/api/failing-item", { validateStatus: () => true });

      expect(res.status).toEqual(500);
      expect(res.data).toEqual({
        message: "Internal error",
        debug: {
          name: "Error",
          message: "The database is down",
          stack: expect.stringContaining("ItemsController"),
        },
      });
    });

    it("should not serve the OpenAPI specification when it is disabled", async () => {
      const res = await strictWebserverSandbox
        .getClient()
        .get("/api/specs/schema.json", { validateStatus: () => true });

      expect(res.status).toEqual(404);
    });
  });
});
