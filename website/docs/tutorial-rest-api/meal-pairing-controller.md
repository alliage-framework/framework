---
sidebar_position: 3
title: 'Creating a controller'
---

# Create your first controller

Replace the default endpoint with our meal pairing functionality and understand how contracts and controllers work together.

:::info[The concept behind this step]
[Web applications](../concepts/web.md#rest-apis-contracts) explains what a contract is and what you get from it.
:::

## Remove the default endpoint

Start by removing the generated example files:

```bash
rm src/controllers/__tests__/main.test.ts
rm src/controllers/main.ts
rm src/contracts/hello.ts
```

## Declare the contract of the endpoint

Before writing any logic, describe the endpoint: its route, what it expects and what it returns.

```typescript title="src/contracts/meal-pairing.ts"
import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const getMealPairing = defineContract({
  method: "GET",
  path: "/api/meal-pairing",
  summary: "Suggests a cocktail to pair with a meal",
  // The query parameters our endpoint expects
  query: z.object({
    ingredient: z.string(),
  }),
  // The structure of our API response
  response: z.object({
    meal: z.string(),
    cocktail: z.string(),
  }),
});
```

## Create the meal pairing controller

Create a new controller that implements this contract:

```typescript title="src/controllers/meal-pairing.controller.ts"
import { implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { getMealPairing } from "../contracts/meal-pairing.js";

@Service("meal_pairing_controller")
export default class MealPairingController extends AbstractController {
  getMealPairing = implement(this, getMealPairing, async ({ query }) => {
    // `query.ingredient` is available and validated, but for now we'll return static data
    // Real meal data integration comes in the next section
    return {
      meal: "Pizza",
      cocktail: "Mojito",
    };
  });
}
```

## Understanding the contract

Let's break down the key components:

### Route

```typescript
method: "GET",
path: "/api/meal-pairing",
```

The endpoint answers HTTP GET requests to `/api/meal-pairing`. A contract supports all HTTP verbs: `"GET"`, `"POST"`, `"PUT"`, `"PATCH"`, `"DELETE"`…

### Input

```typescript
query: z.object({
  ingredient: z.string(),
}),
```

A contract can describe three parts of a request, each with a [Zod](https://zod.dev) schema:
- **`params`**: Route parameters (e.g., `/users/:id` → `{ id: string }`)
- **`query`**: Query parameters (e.g., `?ingredient=chicken` → `{ ingredient: string }`)
- **`body`**: Request body (for POST/PUT requests)

We only declare `query`, since we don't have route parameters nor a body (yet).

### Output

```typescript
response: z.object({
  meal: z.string(),
  cocktail: z.string(),
}),
```

`response` describes the body of the response. It is used three times: TypeScript checks that your controller returns it, Alliage validates what is actually sent, and the OpenAPI documentation is generated from it.

## Understanding the controller structure

### Service registration

```typescript
@Service("meal_pairing_controller")
```

This decorator registers the controller in Alliage's dependency injection container. The string identifier `"meal_pairing_controller"` is unique and will be used if you need to inject this controller elsewhere.

### Contract implementation

```typescript
getMealPairing = implement(this, getMealPairing, async ({ query }) => { /* ... */ });
```

`implement` makes a function the **implementation** of the contract, as a property of the controller: requests matching the route of the contract are handled by it. It is given the controller (`this`), the contract and the function. There is no route to repeat here — it lives in the contract.

### Type-safe request handling

```typescript
async ({ query }) => { /* ... */ }
```

The function receives the **input** declared by the contract: an object with the `params`, the `query` and the `body` of the request, already validated. Its type comes from the contract, without you writing it: `query.ingredient` is known to be a `string`.

### Checked return value

The returned value becomes the body of the response, serialized to JSON. If it doesn't match the `response` of the contract — a missing `cocktail`, a number instead of a string — TypeScript refuses to compile.

## Test your controller

Start the development server:

```bash
yarn alliage:run:dev web
```

Test your new endpoint:

```bash
# Visit in browser or use curl
curl "http://localhost:8080/api/meal-pairing?ingredient=pepperoni"
```

Expected response:
```json
{
  "meal": "Pizza",
  "cocktail": "Mojito"
}
```

## Check the OpenAPI documentation

Visit http://localhost:8080/api/specs to see the automatically generated API documentation. Notice how:

- The `/api/meal-pairing` endpoint is documented
- The `ingredient` query parameter is specified as required
- The response schema matches the `response` of your contract
- The documentation updates automatically as you modify your contracts

## Understanding query parameters

The ingredient is read from the query parameters of the input:

```typescript
const { ingredient } = query;
```

Try different ingredients in your requests:
```bash
curl "http://localhost:8080/api/meal-pairing?ingredient=chicken"
curl "http://localhost:8080/api/meal-pairing?ingredient=beef"
curl "http://localhost:8080/api/meal-pairing?ingredient=vegetables"
```

All requests currently return the same static response. In the next section, we'll integrate with real external APIs to fetch dynamic meal data.

## What we've accomplished

✅ **Declared the contract** of the meal pairing endpoint  
✅ **Created a dedicated controller** implementing it  
✅ **Implemented type-safe request handling** with query parameters  
✅ **Generated automatic API documentation** from the contract  

## Next steps

Our controller currently returns static data. Let's integrate with TheMealDB API to fetch real meal information based on the ingredient parameter.

**[Integrate external APIs →](/docs/tutorial-rest-api/meal-service)**
