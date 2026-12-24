import { describe, it, expect } from "vitest";

import {
  RestAPIPreValidateRequestEvent,
  RestAPIInvalidRequestEvent,
  RestAPIPostValidateRequestEvent,
  RestAPIPreValidateResponseEvent,
  RestAPIInvalidResponseEvent,
  RestAPIPostValidateResponseEvent,
  RestAPIPreErrorEvent,
  RestAPIPostErrorEvent,
  RestAPIPreGenerateSchemaEvent,
  RestAPIPostGenerateSchemaEvent,
} from "../events.js";

// What stands for the contract, the request and the response: the events only carry them
const request = () => ({ contract: { operationId: "dummy" }, request: { path: "/" } });
const response = () => ({ contract: { operationId: "dummy" }, response: { status: 200 } });
const error = () => ({
  request: { path: "/" },
  error: new Error("failed"),
  code: 500,
  body: { message: "failed" },
});

describe("rest-api/events", () => {
  // Each row: the class, its name, a payload, the writable fields, the frozen fields
  const EVENTS: [any, string, Record<string, any>, string[], string[]][] = [
    [
      RestAPIPreValidateRequestEvent,
      "@rest-api/REST_API_EVENTS/PRE_VALIDATE_REQUEST",
      request(),
      [],
      ["contract"],
    ],
    [
      RestAPIInvalidRequestEvent,
      "@rest-api/REST_API_EVENTS/INVALID_REQUEST",
      { ...request(), errors: [{ message: "invalid" }] },
      [],
      ["contract", "errors"],
    ],
    [
      RestAPIPostValidateRequestEvent,
      "@rest-api/REST_API_EVENTS/POST_VALIDATE_REQUEST",
      request(),
      [],
      ["contract"],
    ],
    [
      RestAPIPreValidateResponseEvent,
      "@rest-api/REST_API_EVENTS/PRE_VALIDATE_RESPONSE",
      response(),
      [],
      ["contract"],
    ],
    [
      RestAPIInvalidResponseEvent,
      "@rest-api/REST_API_EVENTS/INVALID_RESPONSE",
      { ...response(), errors: [{ message: "invalid" }] },
      [],
      ["contract", "errors"],
    ],
    [
      RestAPIPostValidateResponseEvent,
      "@rest-api/REST_API_EVENTS/POST_VALIDATE_RESPONSE",
      response(),
      [],
      ["contract"],
    ],
    [
      RestAPIPreErrorEvent,
      "@rest-api/REST_API_EVENTS/PRE_ERROR",
      error(),
      ["code", "body"],
      ["body"],
    ],
    [
      RestAPIPostErrorEvent,
      "@rest-api/REST_API_EVENTS/POST_ERROR",
      error(),
      [],
      ["body"],
    ],
    [
      RestAPIPreGenerateSchemaEvent,
      "@rest-api/REST_API_EVENTS/PRE_GENERATE_SCHEMA",
      { contracts: [] },
      ["contracts"],
      ["contracts"],
    ],
    [
      RestAPIPostGenerateSchemaEvent,
      "@rest-api/REST_API_EVENTS/POST_GENERATE_SCHEMA",
      { contracts: [], schema: { openapi: "3.1.0" } },
      ["schema"],
      ["contracts", "schema"],
    ],
  ];

  // The accessors come from defineEvent (tested in @alliage/lifecycle): what is checked here is
  // what each declaration says, the name, the fields and which of them are writable or frozen
  const accessor = (prefix: string, key: string) => `${prefix}${key[0].toUpperCase()}${key.slice(1)}`;

  it.each(EVENTS)("%o", (EventClass, type, payload, writable, frozen) => {
    const event = new EventClass(payload);
    const keys = Object.keys(payload);

    expect(EventClass.type).toEqual(type);
    expect(event.getType()).toEqual(type);
    keys.forEach((key) => expect(event[accessor("get", key)]()).toBe(payload[key]));
    expect(keys.filter((key) => typeof event[accessor("set", key)] === "function")).toEqual(writable);
    expect(
      keys.filter((key) => typeof payload[key] === "object" && Object.isFrozen(payload[key])),
    ).toEqual(frozen);

    writable.forEach((key) => {
      const value = { changed: key };
      expect(event[accessor("set", key)](value)).toBe(event);
      expect(event[accessor("get", key)]()).toBe(value);
    });
  });
});
