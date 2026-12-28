import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

const item = z.object({
  id: z.number(),
  name: z.string(),
});

export const getItem = defineContract({
  method: "GET",
  path: "/api/items/:id",
  summary: "Gets an item",
  params: z.object({
    id: z.number().int(),
  }),
  query: z.object({
    uppercase: z.boolean().optional(),
  }),
  response: item,
  errors: {
    404: {
      description: "The item does not exist.",
      schema: z.object({ message: z.string() }),
    },
  },
});

export const createItem = defineContract({
  method: "POST",
  path: "/api/items",
  summary: "Creates an item",
  status: 201,
  body: z.object({
    name: z.string(),
  }),
  response: item,
  responseDescription: "The created item.",
});

// The request is not validated: the action receives it as it came
export const replaceItem = defineContract({
  method: "PUT",
  path: "/api/items/:id",
  validateInput: false,
  params: z.object({
    id: z.number().int(),
  }),
  body: z.object({
    name: z.string(),
  }),
  response: z.object({
    received: z.unknown(),
  }),
});

// Its action returns something else than an item
export const getBrokenItem = defineContract({
  method: "GET",
  path: "/api/broken-item",
  response: item,
});

// The response is not validated: it is sent as the action returned it
export const getUncheckedItem = defineContract({
  method: "GET",
  path: "/api/unchecked-item",
  validateOutput: false,
  response: item,
});

// Its action throws an error that is not an HTTP error
export const getFailingItem = defineContract({
  method: "GET",
  path: "/api/failing-item",
  response: item,
});

// Only what the contract declares reaches the action, with the defaults of its schemas
export const updateItem = defineContract({
  method: "PATCH",
  path: "/api/items/:id",
  params: z.object({
    id: z.number().int(),
  }),
  body: z.object({
    name: z.string(),
    quantity: z.number().default(1),
  }),
  // An enum and a tuple: the action returns them without declaring its return type
  response: z.object({
    outcome: z.enum(["updated", "unchanged"]),
    version: z.tuple([z.number(), z.string()]),
    received: z.unknown(),
  }),
});

// No response: the status of the contract and nothing else, and everything the OpenAPI
// operation can be given
export const deleteItem = defineContract({
  method: "DELETE",
  path: "/api/items/:id",
  status: 204,
  summary: "Deletes an item",
  description: "The item is gone for good.",
  tags: ["items"],
  operationId: "removeItem",
  responseDescription: "The item was deleted.",
  params: z.object({
    id: z.number().int(),
  }),
});

// Not for the documentation: a listener leaves the contracts with this tag out of it. Its
// action throws an error only a listener knows how to answer
export const getStock = defineContract({
  method: "GET",
  path: "/api/stock",
  tags: ["internal"],
  response: z.object({ items: z.number() }),
});
