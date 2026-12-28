import { ActionInput, createHttpError, Implement } from "@alliage/rest-api";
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

@Service("items_controller")
export default class ItemsController extends AbstractController {
  @Implement(getItem)
  async getItem({ params, query }: ActionInput<typeof getItem>) {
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
  }

  @Implement(createItem)
  async createItem({ body }: ActionInput<typeof createItem>) {
    return { id: 2, name: body.name };
  }

  @Implement(replaceItem)
  async replaceItem(input: ActionInput<typeof replaceItem>) {
    return { received: input };
  }

  @Implement(getBrokenItem)
  async getBrokenItem() {
    return { id: "not a number", name: "Broken item" } as never;
  }

  @Implement(getUncheckedItem)
  async getUncheckedItem() {
    return { id: 3, name: "Unchecked item", secret: "sent anyway" };
  }

  // Declared, for once: a method that only throws is inferred as returning nothing
  @Implement(getFailingItem)
  async getFailingItem(): Promise<never> {
    throw new Error("The database is down");
  }

  // Not the name of its contract: the operation is documented under this one
  @Implement(updateItem)
  async patchItem(input: ActionInput<typeof updateItem>) {
    return { outcome: "updated", version: [2, "second"], received: input };
  }

  // The request and the response come after the input, for what a contract does not describe
  @Implement(deleteItem)
  async deleteItem(
    { params }: ActionInput<typeof deleteItem>,
    request: AbstractRequest,
    response: AbstractResponse
  ) {
    response.setHeader(
      "X-Deleted",
      `item ${params.id} by ${request.getHeader("X-User") ?? "nobody"}`
    );
  }

  @Implement(getStock)
  async getStock(): Promise<never> {
    throw new MaintenanceError(120);
  }

  // Not a contract: the module leaves the route to the webserver
  @Get("/health")
  health(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody({ status: "ok" });
  }
}
