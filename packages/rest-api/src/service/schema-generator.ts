import { EventManager } from "@alliage/lifecycle";
import { Logger } from "@alliage/logger";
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
    private openApiSpecs: OpenApiSpecs,
    private log: Logger
  ) {}

  /**
   * Gets the OpenAPI schema from the contracts the controllers implement
   * @returns OpenAPI schema
   */
  public async getSchema() {
    if (this.schema) {
      return this.schema;
    }
    const startedAt = Date.now();

    const preEvent = await this.eventManager.emit(
      new RestAPIPreGenerateSchemaEvent({
        contracts: this.controllers.flatMap((controller) =>
          controller.getRoutes().flatMap(([, , handler]): Contract[] => {
            const contract = getContract(handler);
            // An operation is identified by the name of its action by default: the one
            // of the method, or of the property that holds a function given to `implement`
            return contract
              ? [
                  {
                    ...contract,
                    operationId:
                      contract.operationId ??
                      (handler.name ||
                        Object.keys(controller).find(
                          (name) =>
                            controller[name as keyof AbstractController] ===
                            handler
                        )),
                  },
                ]
              : [];
          })
        ),
      })
    );

    const contracts = [...preEvent.getContracts()];

    const postEvent = await this.eventManager.emit(
      new RestAPIPostGenerateSchemaEvent({
        contracts,
        schema: await this.engine.generateSpecs(contracts, this.openApiSpecs),
      })
    );

    this.schema = postEvent.getSchema();
    this.log.debug("OpenAPI specification generated", {
      contracts: contracts.length,
      durationMs: Date.now() - startedAt,
    });
    return this.schema;
  }
}
