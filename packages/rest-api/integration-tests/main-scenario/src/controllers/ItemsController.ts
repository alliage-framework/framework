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
  getBrokenItem,
  getFailingItem,
  getItem,
  getUncheckedItem,
  replaceItem,
} from "../contracts/items.js";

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

  @Implement(getFailingItem)
  async getFailingItem(): Promise<never> {
    throw new Error("The database is down");
  }

  // Not a contract: the module leaves the route to the webserver
  @Get("/health")
  health(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody({ status: "ok" });
  }
}
