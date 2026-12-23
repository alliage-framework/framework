import { ActionInput, Implement } from "@alliage/rest-api";
import { AbstractController } from "@alliage/webserver";
import { Service } from "@alliage/service-loader";

import { sayHello } from "../contracts/hello.js";

@Service("main_controller")
export default class MainController extends AbstractController {
  @Implement(sayHello)
  async sayHello({ params, query, body }: ActionInput<typeof sayHello>) {
    return {
      message:
        query.language === "fr"
          ? `Bonjour ${params.name}, tu as ${body.age} ans`
          : `Hello ${params.name}, you are ${body.age}`,
    };
  }
}
