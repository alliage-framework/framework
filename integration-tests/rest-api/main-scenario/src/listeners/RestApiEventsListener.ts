import { AbstractEventsListener } from "@alliage/events-listener-loader";
import { on } from "@alliage/lifecycle";
import {
  Contract,
  RestAPIInvalidRequestEvent,
  RestAPIInvalidResponseEvent,
  RestAPIPostErrorEvent,
  RestAPIPostGenerateSchemaEvent,
  RestAPIPostValidateRequestEvent,
  RestAPIPostValidateResponseEvent,
  RestAPIPreErrorEvent,
  RestAPIPreGenerateSchemaEvent,
  RestAPIPreValidateRequestEvent,
  RestAPIPreValidateResponseEvent,
  ValidationErrors,
} from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";

import { MaintenanceError } from "../errors.js";
import { trace } from "../trace.js";

const route = ({ method, path }: Contract) => `${method} ${path}`;
const sources = (errors: readonly ValidationErrors[]) =>
  errors.map(({ source }) => source).join(",");

/**
 * Traces the events of the REST API, and uses the writable ones: an error of the application
 * gets an answer of its own, and the documentation leaves the internal contracts out
 */
@Service("rest_api_events_listener")
export default class RestApiEventsListener extends AbstractEventsListener {
  getEventHandlers() {
    return [
      on(RestAPIPreValidateRequestEvent, (event) =>
        trace(
          `PRE_VALIDATE_REQUEST ${route(event.getContract())} (${event.getRequest().getPath()})`
        )
      ),
      on(RestAPIInvalidRequestEvent, (event) =>
        trace(
          `INVALID_REQUEST ${route(event.getContract())} (${event.getRequest().getPath()}) sources=${sources(event.getErrors())}`
        )
      ),
      on(RestAPIPostValidateRequestEvent, (event) =>
        trace(
          `POST_VALIDATE_REQUEST ${route(event.getContract())} (${event.getRequest().getPath()})`
        )
      ),
      on(RestAPIPreValidateResponseEvent, (event) =>
        trace(
          `PRE_VALIDATE_RESPONSE ${route(event.getContract())} body=${JSON.stringify(event.getResponse().getBody())}`
        )
      ),
      on(RestAPIInvalidResponseEvent, (event) =>
        trace(
          `INVALID_RESPONSE ${route(event.getContract())} sources=${sources(event.getErrors())}`
        )
      ),
      on(RestAPIPostValidateResponseEvent, (event) =>
        trace(
          `POST_VALIDATE_RESPONSE ${route(event.getContract())} body=${JSON.stringify(event.getResponse().getBody())}`
        )
      ),
      on(RestAPIPreErrorEvent, this.handlePreError),
      on(RestAPIPostErrorEvent, (event) =>
        trace(
          `POST_ERROR (${event.getRequest().getPath()}) code=${event.getCode()} body=${JSON.stringify(event.getBody())}`
        )
      ),
      on(RestAPIPreGenerateSchemaEvent, this.handlePreGenerateSchema),
      on(RestAPIPostGenerateSchemaEvent, this.handlePostGenerateSchema),
    ];
  }

  handlePreError = (event: RestAPIPreErrorEvent) => {
    const error = event.getError();
    trace(
      `PRE_ERROR (${event.getRequest().getPath()}) code=${event.getCode()} error=${error.message}`
    );
    // Not an HTTP error: without this, an "Internal error"
    if (error instanceof MaintenanceError) {
      event
        .setCode(503)
        .setBody({ message: "Back soon", retryAfter: error.retryAfter });
    }
  };

  handlePreGenerateSchema = (event: RestAPIPreGenerateSchemaEvent) => {
    trace(`PRE_GENERATE_SCHEMA contracts=${event.getContracts().length}`);
    event.setContracts(
      event.getContracts().filter(({ tags }) => !tags?.includes("internal"))
    );
  };

  handlePostGenerateSchema = (event: RestAPIPostGenerateSchemaEvent) => {
    trace(`POST_GENERATE_SCHEMA contracts=${event.getContracts().length}`);
    // An extension of OpenAPI, added to what was generated
    event.setSchema({
      ...event.getSchema(),
      "x-documented-contracts": event.getContracts().length,
    });
  };
}
