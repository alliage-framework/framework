import { createHttpError, implement } from "@alliage/rest-api";
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  Get,
} from "@alliage/webserver";
import { Service } from "@alliage/service-loader";

import {
  createItem,
  deleteItem,
  getBrokenItem,
  getFailingItem,
  getItem,
  getStock,
  getUncheckedItem,
  replaceItem,
  updateItem,
} from "../contracts/items.js";
import { MaintenanceError } from "../errors.js";

// Its actions are functions given to `implement`: their input and what they return are
// typed by their contract, and none of them declares a type
@Service("items_controller")
export default class ItemsController extends AbstractController {
  getItem = implement(this, getItem, async ({ params, query }) => {
    // The id comes from the URL: it only equals a number once converted
    if (params.id !== 1) {
      throw createHttpError(404, { message: `Item ${params.id} not found` });
    }
    return {
      id: params.id,
      name: query.uppercase === true ? "FIRST ITEM" : "First item",
      // Not in the contract: left out of the response
      secret: "not for the clients",
    };
  });

  createItem = implement(this, createItem, async ({ body }) => ({
    id: 2,
    name: body.name,
  }));

  replaceItem = implement(this, replaceItem, async (input) => ({
    received: input,
  }));

  getBrokenItem = implement(
    this,
    getBrokenItem,
    async () => ({ id: "not a number", name: "Broken item" }) as never
  );

  getUncheckedItem = implement(this, getUncheckedItem, async () => ({
    id: 3,
    name: "Unchecked item",
    secret: "sent anyway",
  }));

  getFailingItem = implement(this, getFailingItem, async () => {
    throw new Error("The database is down");
  });

  // Not the name of its contract: the operation is documented under the name of the
  // property. An enum and a tuple, returned as they are written
  patchItem = implement(this, updateItem, async (input) => ({
    outcome: "updated",
    version: [2, "second"],
    received: input,
  }));

  // The request and the response come after the input, for what a contract does not describe
  deleteItem = implement(
    this,
    deleteItem,
    async ({ params }, request: AbstractRequest, response: AbstractResponse) => {
      response.setHeader(
        "X-Deleted",
        `item ${params.id} by ${request.getHeader("X-User") ?? "nobody"}`
      );
    }
  );

  getStock = implement(this, getStock, async () => {
    throw new MaintenanceError(120);
  });

  // Not a contract: the module leaves the route to the webserver
  @Get("/health")
  health(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody({ status: "ok" });
  }
}
