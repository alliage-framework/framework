---
sidebar_position: 8
title: 'Input validation'
---

# Implement validation

Add input validation to ensure your API only accepts valid data with clear, structured error messages.

:::info[The concept behind this step]
Validation comes from the **contract** of the endpoint: see [Web applications](../concepts/web.md#rest-apis-contracts).
:::

## Understanding Alliage validation

Alliage REST API **validates every request against the contract** of its endpoint. This means:

- **One declaration** - The schemas of the contract are the validation rules
- **Automatic error responses** - Invalid requests return structured error messages
- **OpenAPI integration** - Validation rules appear in your API documentation
- **Type-safe by design** - The types your controller receives come from the same schemas

You have been using it since the first controller: a request without `ingredient` is already rejected. Let's make the rule stricter.

## Add validation to query parameters

Update your contract to restrict ingredient values:

```typescript title="src/contracts/meal-pairing.ts"
import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const getMealPairing = defineContract({
  method: "GET",
  path: "/api/meal-pairing",
  summary: "Suggests a cocktail to pair with a meal",
  query: z.object({
    // Restrict ingredient to specific values
    // This creates automatic validation with clear error messages
    ingredient: z.enum(["pepperoni", "lettuce", "rice"]),
  }),
  response: z.object({
    meal: z.string(),
    cocktail: z.string(),
  }),
  errors: {
    404: {
      description: "No meal contains the given ingredient",
      schema: z.object({
        message: z.string(),
        ingredient: z.string(),
      }),
    },
  },
});
```

The controller does not change — but `query.ingredient` is now typed `"pepperoni" | "lettuce" | "rice"` instead of `string`.

## How the contract creates validation

The `z.enum(["pepperoni", "lettuce", "rice"])` schema is everything Alliage needs:

### Valid requests
```bash
curl "http://localhost:8080/api/meal-pairing?ingredient=pepperoni"  # ✅ Valid
curl "http://localhost:8080/api/meal-pairing?ingredient=lettuce"    # ✅ Valid  
curl "http://localhost:8080/api/meal-pairing?ingredient=rice"       # ✅ Valid
```

### Invalid requests
```bash
curl "http://localhost:8080/api/meal-pairing?ingredient=invalidvalue"  # ❌ Invalid
```

Invalid requests return structured error responses, with a `400` status code:
```json
[
  {
    "source": "query",
    "errors": [
      {
        "code": "invalid_value",
        "values": ["pepperoni", "lettuce", "rice"],
        "path": ["ingredient"],
        "message": "Invalid option: expected one of \"pepperoni\"|\"lettuce\"|\"rice\""
      }
    ]
  }
]
```

## Understanding validation error structure

### Error response format
```json
[
  {
    "source": "query",           // Where the error occurred (query, body, params)
    "errors": [                  // Array of validation errors
      {
        "code": "invalid_value",                    // Validation rule that failed
        "values": ["pepperoni", "lettuce", "rice"], // Additional validation info
        "path": ["ingredient"],                     // Path to the invalid field
        "message": "Invalid option: expected one of \"pepperoni\"|\"lettuce\"|\"rice\""
      }
    ]
  }
]
```

### Error response fields
- **`source`**: Indicates where validation failed (`query`, `body`, `params`)
- **`path`**: Path to the field that failed validation, inside its source
- **`code`**: Type of validation rule (`invalid_value`, `invalid_type`, `too_small`, etc.)
- **`message`**: Human-readable error description
- Other fields give additional context about the rule (`values`, `expected`, `minimum`…)

## Update integration tests

Add validation testing to your integration test suite:

```typescript title="integration-tests/main-scenario/index.test.ts"
// ... existing imports and setup ...

describe("Main scenario", () => {
  // ... existing beforeAll, afterAll, and other tests ...

  describe("Webserver", () => {
    describe("GET /api/meal-pairing", () => {
      // ... existing tests ...

      it("should return validation error for invalid ingredient", async () => {
        const res = await webserverSandbox
          .getClient()
          .get("/api/meal-pairing?ingredient=invalidingredient", {
            validateStatus: () => true,
          });

        expect(res.status).toBe(400);
        expect(res.data).toEqual([
          {
            source: "query",
            errors: [
              {
                code: "invalid_value",
                values: ["pepperoni", "lettuce", "rice"],
                path: ["ingredient"],
                message:
                  'Invalid option: expected one of "pepperoni"|"lettuce"|"rice"',
              },
            ],
          },
        ]);
      });
    });
  });
});
```

## Advanced validation patterns

Anything a [Zod](https://zod.dev) schema can express is validated and documented.

### Pattern validation
```typescript
query: z.object({
  ingredient: z.enum(["pepperoni", "lettuce", "rice"]),

  // Optional field with pattern validation
  userId: z.string().regex(/^[a-zA-Z0-9]{3,20}$/).optional(),
}),
```

### Number validation
```typescript
query: z.object({
  ingredient: z.enum(["pepperoni", "lettuce", "rice"]),

  // Optional numeric constraints
  // Query parameters are text: "?limit=5" is converted to a number before being validated
  limit: z.number().min(1).max(10).optional(),
}),
```

### Array validation
```typescript
query: z.object({
  // Multiple ingredients: ?ingredients[]=rice&ingredients[]=lettuce
  ingredients: z.array(z.enum(["pepperoni", "lettuce", "rice"])),
}),
```

## OpenAPI documentation impact

Your validation rules automatically appear in the OpenAPI documentation:

Visit http://localhost:8080/api/specs to see:
- **Enum values** listed in the parameter description
- **Required fields** marked as required
- **Pattern constraints** documented
- **Type information** clearly specified

## Test validation

Start your development server:

```bash
yarn alliage:run:dev web
```

Test validation with different requests:

```bash
# Valid requests
curl "http://localhost:8080/api/meal-pairing?ingredient=pepperoni"
curl "http://localhost:8080/api/meal-pairing?ingredient=lettuce"
curl "http://localhost:8080/api/meal-pairing?ingredient=rice"

# Invalid requests - should return 400 errors
curl "http://localhost:8080/api/meal-pairing?ingredient=chicken"
curl "http://localhost:8080/api/meal-pairing?ingredient=beef"
curl "http://localhost:8080/api/meal-pairing"  # Missing ingredient
```

## Validation benefits

### Type safety
- **Compile-time checking** - The types of your controller are inferred from the contract
- **Runtime validation** - Alliage validates incoming requests against the same contract
- **IDE support** - Autocomplete and error highlighting in your editor

### Automatic documentation
- **OpenAPI generation** - Validation rules appear in API documentation
- **Self-documenting** - Contracts serve as both validation and documentation
- **Always up-to-date** - Documentation updates automatically with contract changes

### Clear error messages
- **Structured responses** - Consistent error format across all endpoints
- **Specific error details** - Precise information about what went wrong
- **Client-friendly** - Easy for frontend applications to parse and display

### Zero maintenance
- **No separate validation layer** - Validation rules come from your contracts
- **No schema drift** - Types, validation and documentation share one declaration
- **Automatic updates** - Change the contract, everything else follows

## What we've accomplished

✅ **Added automatic validation** by restricting the contract  
✅ **Implemented structured error responses** with detailed validation information  
✅ **Updated integration tests** to verify validation behavior  
✅ **Generated automatic documentation** with validation rules  
✅ **Ensured type safety** throughout the request/response cycle  
✅ **Created client-friendly error messages** for invalid requests  

## Next steps

Our API now validates input and provides clear error messages! Let's explore different ways to structure API endpoints by moving from query parameters to URL parameters for more RESTful design.

**[RESTful URL parameters →](/docs/tutorial-rest-api/url-parameters)** 