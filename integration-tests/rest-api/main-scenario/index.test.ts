import fs from "fs";
import { Readable } from "stream";
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";

import { Sandbox } from "@alliage/sandbox";
import { WebserverSandbox } from "@alliage/webserver-sandbox";
import { createORPCClient } from "@orpc/client";
import { ContractRouterClient } from "@orpc/contract";
import { JsonifiedClient } from "@orpc/openapi-client";
import { OpenAPILink } from "@orpc/openapi-client/fetch";

import { fromORPCContract, routesOf } from "@alliage/rest-api";

import * as hello from "./src/contracts/hello.js";
import * as items from "./src/contracts/items.js";
import { renamePlanet } from "./src/contracts/planets.js";
import { execute, traces, withFile } from "../../helpers.js";

// The files the module is installed with
const baseFiles = `${__dirname}/../../../packages/rest-api/base-files`;
// What the application adds to the default configuration: the origin its frontend is served from
const allowedOrigins = `allowedOrigins:
  - origin: "http://acme.com"
    headers: ["X-Custom-Header-1", "X-Custom-Header-2"]
    methods: ["GET", "POST", "PUT", "DELETE"]
    maxAge: 4800
`;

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
  const webserverSandbox = new WebserverSandbox(sandbox, routesOf(contracts));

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

  const configPath = (name: string) => `${sandbox.getPath()}/config/${name}.yaml`;

  it("should install correctly and create its configuration files", async () => {
    const { exitCode } = await execute(sandbox, "install", [
      "@alliage/rest-api",
      "--env=development",
    ]);

    expect(exitCode).toBe(0);
    expect(fs.readFileSync(configPath("rest-api")).toString()).toEqual(
      fs.readFileSync(`${baseFiles}/main-config.yaml`).toString()
    );
    expect(fs.readFileSync(configPath("rest-api-openapi-specs")).toString()).toEqual(
      fs.readFileSync(`${baseFiles}/openapi-specs-config.yaml`).toString()
    );
    expect(
      JSON.parse(fs.readFileSync(`${sandbox.getPath()}/alliage-modules.json`).toString())
    ).toEqual(
      expect.objectContaining({
        "@alliage/rest-api": expect.objectContaining({
          module: "@alliage/rest-api",
          deps: [
            "@alliage/config-loader",
            "@alliage/di",
            "@alliage/lifecycle",
            "@alliage/process-manager",
            "@alliage/module-installer",
            "@alliage/webserver",
            "@alliage/logger",
          ],
          envs: [],
        }),
      })
    );

    // The tests below run with the defaults, and requests of an origin of their own
    fs.appendFileSync(configPath("rest-api"), allowedOrigins);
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

    it("should serve the files of the Swagger UI, and nothing else", async () => {
      const get = (path: string) =>
        webserverSandbox
          .getClient()
          .get(path, { responseType: "text", validateStatus: () => true });
      const stylesheet = await get("/api/specs/swagger-ui.css");
      const initializer = await get("/api/specs/swagger-initializer.js");

      expect(stylesheet.status).toEqual(200);
      expect(stylesheet.data).toContain(".swagger-ui");
      expect(stylesheet.headers).toEqual(
        expect.objectContaining({
          "content-type": "text/css",
          "cache-control": "public, max-age=3600",
          "x-content-type-options": "nosniff",
          "x-frame-options": "SAMEORIGIN",
        })
      );
      // Not the file of the package: the one that loads the specification of this application
      expect(initializer.status).toEqual(200);
      expect(initializer.data).toContain('url: "/api/specs/schema.json"');

      expect((await get("/api/specs/unknown.css")).status).toEqual(404);
      // Neither a kind of file the UI has, nor a path that leaves its directory
      expect((await get("/api/specs/package.json")).status).toEqual(403);
      expect((await get("/api/specs/..%2Fpackage.json")).status).toEqual(403);
      // Another path, which only starts like the one of the UI: left to the webserver
      expect((await get("/api/specsfoo")).data).toEqual("Not found");
    });

    it("should serve a specification that is never kept by a cache", async () => {
      const res = await webserverSandbox.getClient().get("/api/specs/schema.json");

      expect(res.headers).toEqual(
        expect.objectContaining({
          "cache-control": "no-cache, no-store, must-revalidate",
          "x-content-type-options": "nosniff",
        })
      );
    });

    it("should document each contract with what it declares, and leave out what a listener removes", async () => {
      const { data } = await webserverSandbox.getClient().get("/api/specs/schema.json");
      const item = data.paths["/api/items/{id}"];

      expect(item.delete).toEqual(
        expect.objectContaining({
          operationId: "removeItem",
          summary: "Deletes an item",
          description: "The item is gone for good.",
          tags: ["items"],
          responses: { "204": { description: "The item was deleted." } },
        })
      );
      // Without an "operationId": the name of the method that implements the contract
      expect(item.patch.operationId).toEqual("patchItem");
      expect(item.get.responses["404"]).toEqual(
        expect.objectContaining({ description: "The item does not exist." })
      );
      expect(data.paths["/api/items"].post.responses["201"]).toEqual(
        expect.objectContaining({ description: "The created item." })
      );
      // The contracts tagged "internal" are implemented, and not documented
      expect(data.paths).not.toHaveProperty("/api/stock");
      expect(data["x-documented-contracts"]).toEqual(Object.keys(contracts).length - 1);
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

    it("should parse a body announced as JSON with a charset, and no other one", async () => {
      const post = (contentType: string) =>
        webserverSandbox.getClient().post("/api/items", '{"name": "Third item"}', {
          headers: { "Content-Type": contentType },
          transformRequest: [(data) => data],
          validateStatus: () => true,
        });
      const json = await post("application/json; charset=utf-8");
      const text = await post("text/plain");

      expect(json.status).toEqual(201);
      expect(json.data).toEqual({ id: 2, name: "Third item" });
      // Not parsed: the action was sent no body the contract knows
      expect(text.status).toEqual(400);
      expect(text.data).toEqual([
        {
          source: "body",
          errors: [expect.objectContaining({ path: [], expected: "object" })],
        },
      ]);
    });

    it("should only give the action what its contract declares, with the defaults of its schemas", async () => {
      const res = await webserverSandbox
        .getClient()
        .patch("/api/items/7?page=2", { name: "Seventh item", color: "red" });

      // No "query" in the contract, no "color" in its body, and a default for "quantity"
      expect(res.data).toEqual({
        outcome: "updated",
        version: [2, "second"],
        received: {
          params: { id: 7 },
          body: { name: "Seventh item", quantity: 1 },
        },
      });
    });

    it("should give the action the request and the response after its input, and answer without a body", async () => {
      const res = await webserverSandbox.routes.deleteItem(
        { params: { id: 7 } },
        { headers: { "X-User": "jane" } }
      );

      expect(res.status).toEqual(204);
      expect(res.data).toEqual("");
      expect(res.headers["x-deleted"]).toEqual("item 7 by jane");
    });

    it("should answer an error of the application as a listener decides", async () => {
      const res = await webserverSandbox
        .getClient()
        .get("/api/stock", { validateStatus: () => true });

      // Not an HTTP error: an "Internal error" without the listener
      expect(res.status).toEqual(503);
      expect(res.data).toEqual({ message: "Back soon", retryAfter: 120 });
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

    it("should tell that a preflight request was answered, and for which origin", async () => {
      await loggingWebserverSandbox.getClient().options("/api/hello/John", {
        headers: {
          "Access-Control-Request-Method": "POST",
          Origin: "http://acme.com",
        },
      });

      expect((await requestLogs())[0]).toEqual(
        expect.objectContaining({
          level: "debug",
          scope: "rest-api",
          message: "Preflight request answered",
          origin: "http://acme.com",
        })
      );
    });

    it("should tell that the specification was generated, the first time it is asked for", async () => {
      const client = loggingWebserverSandbox.getClient();
      await client.get("/api/specs/schema.json");
      const [first] = await requestLogs();
      stderr = "";
      await client.get("/api/specs/schema.json");

      expect(first).toEqual(
        expect.objectContaining({
          level: "debug",
          scope: "rest-api",
          message: "OpenAPI specification generated",
          contracts: Object.keys(contracts).length - 1,
          durationMs: expect.any(Number),
        })
      );
      // Kept for the next requests
      expect((await requestLogs()).map(({ message }) => message)).toEqual(["Request handled"]);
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

  describe("Events", () => {
    const tracingWebserverSandbox = new WebserverSandbox(sandbox, routesOf(contracts));
    let stdout = "";
    // What the listener of the scenario traced since the test began, once the last event
    // the test expects is there: they are written by another process
    const events = (last: string) =>
      vi.waitFor(() => {
        const lines = traces(stdout);
        expect(lines.at(-1)).toContain(last);
        return lines;
      });
    const quiet = { validateStatus: () => true };

    beforeAll(async () => {
      await tracingWebserverSandbox.start({ commandOptions: { env: { APP_TRACE: "1" } } });
      tracingWebserverSandbox.getProcess().stdout?.on("data", (chunk) => {
        stdout += chunk;
      });
    }, 8000);

    beforeEach(() => {
      stdout = "";
    });

    afterAll(async () => {
      await tracingWebserverSandbox.stop();
    });

    it("should tell that a request, then its response, are validated", async () => {
      await tracingWebserverSandbox.routes.getItem({ params: { id: 1 } });

      expect(await events("POST_VALIDATE_RESPONSE")).toEqual([
        "PRE_VALIDATE_REQUEST GET /api/items/:id (/api/items/1)",
        "POST_VALIDATE_REQUEST GET /api/items/:id (/api/items/1)",
        // What the action returned, then what the contract keeps of it
        'PRE_VALIDATE_RESPONSE GET /api/items/:id body={"id":1,"name":"First item","secret":"not for the clients"}',
        'POST_VALIDATE_RESPONSE GET /api/items/:id body={"id":1,"name":"First item"}',
      ]);
    });

    it("should tell that a request is invalid, then that an error is answered", async () => {
      await tracingWebserverSandbox
        .getClient()
        .post("/api/hello/42?language=it", { age: 26 }, quiet);

      expect(await events("POST_ERROR")).toEqual([
        "PRE_VALIDATE_REQUEST POST /api/hello/:name (/api/hello/42)",
        "INVALID_REQUEST POST /api/hello/:name (/api/hello/42) sources=params,query",
        "PRE_ERROR (/api/hello/42) code=400 error=HTTP Error: 400",
        expect.stringMatching(
          /^POST_ERROR \(\/api\/hello\/42\) code=400 body=\[\{"source":"params",.*\{"source":"query",/
        ),
      ]);
    });

    it("should tell that a response is invalid, then that an error replaces it", async () => {
      await tracingWebserverSandbox.getClient().get("/api/broken-item", quiet);

      expect(await events("POST_ERROR")).toEqual([
        "PRE_VALIDATE_REQUEST GET /api/broken-item (/api/broken-item)",
        "POST_VALIDATE_REQUEST GET /api/broken-item (/api/broken-item)",
        'PRE_VALIDATE_RESPONSE GET /api/broken-item body={"id":"not a number","name":"Broken item"}',
        "INVALID_RESPONSE GET /api/broken-item sources=body",
        "PRE_ERROR (/api/broken-item) code=500 error=HTTP Error: 500",
        'POST_ERROR (/api/broken-item) code=500 body={"message":"Internal error"}',
      ]);
    });

    it("should give the error and its answer to the listeners, and answer what they leave", async () => {
      await tracingWebserverSandbox.getClient().get("/api/stock", quiet);

      expect((await events("POST_ERROR")).slice(-2)).toEqual([
        "PRE_ERROR (/api/stock) code=500 error=The warehouse is closed for maintenance",
        'POST_ERROR (/api/stock) code=503 body={"message":"Back soon","retryAfter":120}',
      ]);
    });

    it("should only tell about the validations that happen", async () => {
      const client = tracingWebserverSandbox.getClient();
      // A contract that opts out for its requests, one for its responses, one without a
      // response, and a route without a contract
      await client.put("/api/items/abc", { name: 42 });
      await client.get("/api/unchecked-item");
      await client.delete("/api/items/7");
      await client.get("/health");
      // The events of a last request tell that those of the others were all written
      await client.get("/api/stock", quiet);

      expect((await events("POST_ERROR")).slice(0, -4)).toEqual([
        expect.stringContaining("PRE_VALIDATE_RESPONSE PUT /api/items/:id"),
        expect.stringContaining("POST_VALIDATE_RESPONSE PUT /api/items/:id"),
        "PRE_VALIDATE_REQUEST GET /api/unchecked-item (/api/unchecked-item)",
        "POST_VALIDATE_REQUEST GET /api/unchecked-item (/api/unchecked-item)",
        "PRE_VALIDATE_REQUEST DELETE /api/items/:id (/api/items/7)",
        "POST_VALIDATE_REQUEST DELETE /api/items/:id (/api/items/7)",
      ]);
    });

    it("should generate the specification once, from the contracts the listeners leave", async () => {
      const client = tracingWebserverSandbox.getClient();
      await client.get("/api/specs/schema.json");
      await client.get("/api/specs/schema.json");
      await client.get("/api/stock", quiet);

      expect(
        (await events("POST_ERROR")).filter((line) => line.includes("GENERATE_SCHEMA"))
      ).toEqual([
        `PRE_GENERATE_SCHEMA contracts=${Object.keys(contracts).length}`,
        `POST_GENERATE_SCHEMA contracts=${Object.keys(contracts).length - 1}`,
      ]);
    });
  });

  describe("Rest API with another configuration", () => {
    const strictWebserverSandbox = new WebserverSandbox(sandbox);

    beforeAll(async () => {
      fs.writeFileSync(
        configPath("rest-api"),
        fs
          .readFileSync(configPath("rest-api"))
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

  describe("Rest API with its validations, its limit and its path changed", () => {
    const lenientWebserverSandbox = new WebserverSandbox(sandbox);
    let stdout = "";
    const quiet = { validateStatus: () => true };

    beforeAll(async () => {
      // No "allowedOrigins": no CORS
      fs.writeFileSync(
        configPath("rest-api"),
        `schema:
  enable: true
  path: /docs
maxBodySize: 64
validation:
  requests:
    enable: false
  responses:
    enable: false
    errors:
      returnErrors: false
      statusCode: 500
`
      );
      await lenientWebserverSandbox.start({ commandOptions: { env: { APP_TRACE: "1" } } });
      lenientWebserverSandbox.getProcess().stdout?.on("data", (chunk) => {
        stdout += chunk;
      });
    }, 8000);

    afterAll(async () => {
      await lenientWebserverSandbox.stop();
    });

    it("should validate neither the requests nor the responses, whatever the contracts say", async () => {
      const client = lenientWebserverSandbox.getClient();
      const hello = await client.post("/api/hello/42?language=it", { age: "old" });
      const broken = await client.get("/api/broken-item");
      // The events of an error tell that those of the requests before it were all written
      await client.get("/api/stock", quiet);
      await vi.waitFor(() => expect(traces(stdout).at(-1)).toContain("POST_ERROR"));

      // The action received the request as it came, and what it returned was sent as it was
      expect(hello.data).toEqual({ message: "Hello 42, you are old" });
      expect(broken.data).toEqual({ id: "not a number", name: "Broken item" });
      expect(traces(stdout).filter((line) => line.includes("VALID"))).toEqual([]);
    });

    it("should refuse a body larger than the limit of the configuration, announced or not", async () => {
      const client = lenientWebserverSandbox.getClient();
      const body = JSON.stringify({ name: "a".repeat(100) });
      const announced = await client.post("/api/items", body, {
        headers: { "Content-Type": "application/json" },
        ...quiet,
      });
      // Sent in chunks, without its length: refused while it is read
      const streamed = await client.post("/api/items", Readable.from([body]), {
        headers: { "Content-Type": "application/json" },
        ...quiet,
      });

      for (const res of [announced, streamed]) {
        expect(res.status).toEqual(413);
        expect(res.data).toEqual({ message: "Payload too large" });
      }
      expect(streamed.request.getHeader("content-length")).toBeUndefined();
    });

    it("should neither add CORS headers nor answer preflight requests without allowed origins", async () => {
      const client = lenientWebserverSandbox.getClient();
      const headers = { Origin: "http://acme.com", "Access-Control-Request-Method": "GET" };
      const res = await client.get("/api/unchecked-item", { headers });
      const preflight = await client.options("/api/unchecked-item", { headers, ...quiet });

      expect(res.headers).not.toHaveProperty("access-control-allow-origin");
      expect(res.headers).not.toHaveProperty("vary");
      // Left to the webserver, which has no such route
      expect(preflight.status).toEqual(404);
    });

    it("should serve the Swagger UI and the specification under the path of the configuration", async () => {
      const client = lenientWebserverSandbox.getClient();
      const initializer = await client.get("/docs/swagger-initializer.js");

      expect((await client.get("/docs/")).status).toEqual(200);
      expect((await client.get("/docs/schema.json")).data.openapi).toEqual("3.1.1");
      expect(initializer.data).toContain('url: "/docs/schema.json"');
      expect((await client.get("/api/specs/schema.json", quiet)).status).toEqual(404);
    });
  });

  describe("The specification of the configuration", () => {
    it("should complete what the contracts generate, and replace it where both describe a path", async () => {
      const specs = `openapi: 3.0.3
info:
  title: Shop API
  version: 2.0.0
  x-audience: partners
servers:
  - url: https://api.example.com
    description: Production
tags:
  - name: items
    description: What the shop sells
paths:
  /status:
    get:
      summary: Tells whether the shop is open
      responses:
        "200":
          description: It is
  /api/items:
    post:
      summary: Written by hand
      responses:
        "201":
          description: Created
`;

      await withFile(sandbox, "config/rest-api-openapi-specs.yaml", specs, async () => {
        const { stdout, exitCode } = await execute(sandbox, "run", ["rest:dump-schema"]);
        const document = JSON.parse(stdout);

        expect(exitCode).toBe(0);
        // Always an OpenAPI 3.1 document, whatever the file says
        expect(document.openapi).toEqual("3.1.1");
        // An extension of OpenAPI is kept
        expect(document.info).toEqual({
          title: "Shop API",
          version: "2.0.0",
          "x-audience": "partners",
        });
        expect(document.servers).toEqual([
          { url: "https://api.example.com", description: "Production" },
        ]);
        expect(document.tags).toEqual([{ name: "items", description: "What the shop sells" }]);
        expect(document.paths["/status"].get.summary).toEqual("Tells whether the shop is open");
        // The path of the file replaces the one generated from the contract
        expect(document.paths["/api/items"]).toEqual({
          post: { summary: "Written by hand", responses: { "201": { description: "Created" } } },
        });
        expect(document.paths["/api/items/{id}"].get.operationId).toEqual("getItem");
      });
    });
  });

  describe("An application whose contracts cannot work", () => {
    const withContract = async (
      file: string,
      change: (source: string) => string,
      callback: () => Promise<void>
    ) => {
      const source = fs.readFileSync(`${__dirname}/src/contracts/${file}`).toString();
      await withFile(sandbox, `src/contracts/${file}`, change(source), callback);
    };

    it("should refuse an oRPC contract it cannot convert, when its controller is loaded", async () => {
      await withContract(
        "planets.ts",
        (source) => source.replace('    inputStructure: "detailed",\n', ""),
        async () => {
          const { stderr, exitCode } = await execute(sandbox, "run", ["rest:dump-schema"]);

          expect(stderr).toContain(
            'Error: The oRPC contract "PUT /api/planets/{id}" cannot be converted: its input needs the "detailed" input structure'
          );
          expect(exitCode).toBe(1);
        }
      );
    });

    it("should refuse to generate the specification of a path whose parameters are not declared", async () => {
      await withContract(
        "hello.ts",
        (source) => source.replace(/ {2}params: z\.object\(\{\n.*\n {2}\}\),\n/, ""),
        async () => {
          const { stderr, exitCode } = await execute(sandbox, "run", ["rest:dump-schema"], {
            LOG_LEVEL: "error",
          });
          const [stopping] = stderr
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line))
            .filter(({ message }) => message === "Process stopping");

          // The error names the contract
          expect(stopping.error.message).toContain("POST /api/hello/:name");
          expect(stopping.error.message).toContain(
            'the "params" schema must be an object with all dynamic params as required'
          );
          expect(exitCode).toBe(1);
        }
      );
    });
  });
});
