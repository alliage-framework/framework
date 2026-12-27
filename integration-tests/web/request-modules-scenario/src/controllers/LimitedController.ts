import { instanceOf } from '@alliage/di';
import { Guard } from '@alliage/guard';
import { SkipThrottle, Throttle } from '@alliage/throttler';
import { AbstractController, AbstractRequest, AbstractResponse, Get } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import AuthenticatedGuard from '../guards/AuthenticatedGuard.js';
import Calls from '../services/Calls.js';

const twice = { default: { limit: 2, ttl: 60000 } };

@Service('limited-controller', [instanceOf(Calls)])
export default class LimitedController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  @Get('/limited')
  @Throttle(twice)
  limited(_request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('limited');
    response.setBody('limited');
  }

  @Get('/unlimited')
  @SkipThrottle()
  unlimited(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody('unlimited');
  }

  // Limited and guarded: the requests the guard refuses are counted too
  @Get('/vault')
  @Guard(AuthenticatedGuard)
  @Throttle(twice)
  vault(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody('vault');
  }
}
