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
