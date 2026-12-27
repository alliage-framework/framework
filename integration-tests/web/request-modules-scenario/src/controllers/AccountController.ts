import { instanceOf } from '@alliage/di';
import { Guard } from '@alliage/guard';
import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  Delete,
  Get,
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import AuthenticatedGuard from '../guards/AuthenticatedGuard.js';
import RoleGuard from '../guards/RoleGuard.js';
import { User } from '../middlewares/AuthenticationMiddleware.js';
import { Role } from '../roles.js';
import Calls from '../services/Calls.js';

// Every action needs a user; some need more
@Guard(AuthenticatedGuard)
@Service('account-controller', [instanceOf(Calls)])
export default class AccountController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  @Get('/account')
  show(request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('show');
    response.setBody({ name: request.getExtraPayload<User>('user').name });
  }

  @Delete('/account/:id')
  @Guard(RoleGuard)
  @Role('admin')
  @Role('owner')
  delete(_request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('delete');
    response.setStatus(204);
  }
}
