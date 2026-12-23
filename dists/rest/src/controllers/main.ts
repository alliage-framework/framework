import { ActionInput, Implement } from "@alliage/rest-api";
import { Service } from "@alliage/service-loader";
import { AbstractController } from "@alliage/webserver";

import { sayHello } from "../contracts/hello.js";

const translations = {
  en: {
    message: (name: string) => `Hello, ${name}!`,
  },
  fr: {
    message: (name: string) => `Salut ${name} !`,
  },
} as const;

@Service("main_controller")
export default class MainController extends AbstractController {
  @Implement(sayHello)
  async main({ params, query }: ActionInput<typeof sayHello>) {
    const { lang = "en" } = query;

    return {
      message: translations[lang].message(params.name),
    };
  }
}
