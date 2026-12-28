import {
  ActionInput,
  createHttpError,
  fromORPCContract,
  Implement,
} from "@alliage/rest-api";
import { AbstractController } from "@alliage/webserver";
import { Service } from "@alliage/service-loader";

import { renamePlanet as renamePlanetContract } from "../contracts/planets.js";

const renamePlanet = fromORPCContract(renamePlanetContract);

@Service("planets_controller")
export default class PlanetsController extends AbstractController {
  @Implement(renamePlanet)
  async renamePlanet({ params, query, body }: ActionInput<typeof renamePlanet>) {
    if (params.id !== 3) {
      throw createHttpError(404, { id: params.id });
    }
    return {
      id: params.id,
      name: query.uppercase ? body.name.toUpperCase() : body.name,
    };
  }
}
