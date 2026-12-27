import { AbstractGuard, GuardContext } from '@alliage/guard';
import { Service } from '@alliage/service-loader';

/**
 * Refuses the requests the authentication middleware could not name a user for
 */
@Service('authenticated-guard')
export default class AuthenticatedGuard extends AbstractGuard {
  canActivate({ request, response }: GuardContext) {
    if (request.getExtraPayload('user')) {
      return true;
    }
    response.setHeader('WWW-Authenticate', 'Bearer');
    return { status: 401 };
  }
}
