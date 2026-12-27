import { AbstractMiddleware, REQUEST_PHASE, Context } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

export interface User {
  name: string;
  role: string;
}

/**
 * Says who sent the request, and refuses nothing: that is what the guards are for
 */
@Service('authentication-middleware')
export default class AuthenticationMiddleware extends AbstractMiddleware {
  getRequestPhase = () => REQUEST_PHASE.PRE_CONTROLLER;

  apply(context: Context) {
    const [, name, role] =
      /^Bearer (\w+):(\w+)$/.exec(context.getRequest().getHeader('Authorization') ?? '') ?? [];

    if (name) {
      context.getRequest().setExtraPayload<User>('user', { name, role });
    }
  }
}
