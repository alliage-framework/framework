import { AbstractGuard, GuardContext } from '@alliage/guard';
import { Service } from '@alliage/service-loader';

import { User } from '../middlewares/AuthenticationMiddleware.js';
import { roles } from '../roles.js';

/**
 * Refuses the users that have none of the roles the action is decorated with
 */
@Service('role-guard')
export default class RoleGuard extends AbstractGuard {
  canActivate({ request, controller, handler }: GuardContext) {
    return roles.get(controller, handler).includes(request.getExtraPayload<User>('user').role);
  }
}
