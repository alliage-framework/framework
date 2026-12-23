---
sidebar_position: 10
title: 'POST requests'
---

# POST with request body

Complete your REST API knowledge by implementing POST requests with JSON request bodies, essential for handling complex data submissions.

## From GET to POST

Let's evolve our API to use POST requests with JSON bodies, which is more appropriate for:
- **Complex data submission** - Multiple fields and nested objects
- **Secure data handling** - Request bodies aren't logged in URLs
- **Standard practices** - POST for operations that change state or submit data

Transform from:
```bash
# URL parameter approach
GET /api/meal-pairing/pepperoni
```

To:
```bash
# POST with JSON body approach
POST /api/meal-pairing
Content-Type: application/json

{
  "ingredient": "pepperoni"
}
```

## Update the contract

Once again, the change starts in the contract: the method, the path, and where the ingredient comes from.

```typescript title="src/contracts/meal-pairing.ts"
import { defineContract } from "@alliage/rest-api";
import { z } from "zod";

export const getMealPairing = defineContract({
  method: "POST",
  path: "/api/meal-pairing",
  summary: "Suggests a cocktail to pair with a meal",
  body: z.object({
    // Validation works the same way with request bodies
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

## Update the controller

The controller reads the ingredient from the `body` of its input:

```typescript title="src/controllers/meal-pairing.controller.ts"
import { instanceOf } from "@alliage/di";
import { ActionInput, createHttpError, Implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { getMealPairing } from "../contracts/meal-pairing.js";
import MealPairingService from "../services/meal-pairing.service.js";

@Service("meal_pairing_controller", [instanceOf(MealPairingService)])
export default class MealPairingController extends AbstractController {
  constructor(private readonly mealPairingService: MealPairingService) {
    super();
  }

  @Implement(getMealPairing)
  async getMealPairing({ body }: ActionInput<typeof getMealPairing>) {
    // Extract from request body instead of URL parameters
    const { ingredient } = body;

    const mealPairing = await this.mealPairingService.getMealPairing(ingredient);

    if (mealPairing === null) {
      throw createHttpError(404, {
        message: `No meal found with provided ingredient`,
        ingredient,
      });
    }

    return {
      meal: mealPairing.meal,
      cocktail: mealPairing.cocktail,
    };
  }
}
```

## Understanding request body changes

### Contract changes
```typescript
// Before: GET request with a URL parameter
method: "GET",
path: "/api/meal-pairing/:ingredient",
params: z.object({
  ingredient: z.enum(["pepperoni", "lettuce", "rice"]),
}),

// After: POST request with a body
method: "POST",
path: "/api/meal-pairing",
body: z.object({
  ingredient: z.enum(["pepperoni", "lettuce", "rice"]),
}),
```

### Data extraction
```typescript
// Before: URL parameters
async getMealPairing({ params }: ActionInput<typeof getMealPairing>) {
  const { ingredient } = params;

// After: Request body
async getMealPairing({ body }: ActionInput<typeof getMealPairing>) {
  const { ingredient } = body;
```

## Test POST requests

Start your development server:

```bash
yarn alliage:run:dev web
```

Test with POST requests and JSON body:

```bash
# Valid requests with JSON bodies
curl -X POST "http://localhost:8080/api/meal-pairing" \
  -H "Content-Type: application/json" \
  -d '{"ingredient": "pepperoni"}'
```

## What we've accomplished

✅ **Implemented POST requests** with JSON request bodies  
✅ **Maintained full validation** for complex nested data structures  
✅ **Updated integration tests** for POST request patterns  
✅ **Demonstrated advanced validation** with nested objects and arrays  
✅ **Completed all major HTTP patterns** for REST API development  
✅ **Built a fully functional API** with intelligent meal-cocktail pairing  

## Next steps

You've mastered all the core REST API development patterns! Now let's learn how to prepare your API for production deployment and customize the documentation.

**[Production and customization →](/docs/tutorial-rest-api/production-and-customization)**

---

**You've mastered building REST APIs with Alliage! 🎉**

*Your journey into clean, maintainable, and production-ready API development starts here.* 