import { EventManager } from "@alliage/lifecycle";
import { AbstractController } from "@alliage/webserver";

import { Config as OpenApiSpecs } from "../config/openapi-specs.js";
import { Contract } from "../contract.js";
import { getContract } from "../decorations.js";
import { RestEngine } from "../engine/interface.js";
import {
  RestAPIPostGenerateSchemaEvent,
  RestAPIPreGenerateSchemaEvent,
} from "../events.js";

export class SchemaGenerator {
  private schema: OpenApiSpecs | undefined;

  constructor(
    private eventManager: EventManager,
    private engine: RestEngine,
    private controllers: AbstractController[],
    private openApiSpecs: OpenApiSpecs
  ) {}

  /**
   * Gets the OpenAPI schema from the contracts the controllers implement
   * @returns OpenAPI schema
   */
  public async getSchema() {
    if (this.schema) {
      return this.schema;
    }

    const preEvent = new RestAPIPreGenerateSchemaEvent(
      this.controllers.flatMap((controller) =>
        controller.getRoutes().flatMap(([, , handler]): Contract[] => {
          const contract = getContract(handler);
          // An operation is identified by the name of its action by default
          return contract
            ? [{ ...contract, operationId: contract.operationId ?? handler.name }]
            : [];
        })
      )
    );
    await this.eventManager.emit(preEvent.getType(), preEvent);

    const contracts = [...preEvent.getContracts()];

    const postEvent = new RestAPIPostGenerateSchemaEvent(
      contracts,
      await this.engine.generateSpecs(contracts, this.openApiSpecs)
    );
    await this.eventManager.emit(postEvent.getType(), postEvent);

    this.schema = postEvent.getSchema();
    return this.schema;
  }
}
