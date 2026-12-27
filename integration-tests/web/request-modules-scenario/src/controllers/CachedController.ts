import { instanceOf } from '@alliage/di';
import { Guard } from '@alliage/guard';
import { CacheResponse } from '@alliage/response-cache';
import { AbstractController, AbstractRequest, AbstractResponse, Get } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import AuthenticatedGuard from '../guards/AuthenticatedGuard.js';
import { User } from '../middlewares/AuthenticationMiddleware.js';
import Calls from '../services/Calls.js';

@Service('cached-controller', [instanceOf(Calls)])
export default class CachedController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  // Each run of the action answers something else: a response that repeats comes from the cache
  @Get('/cached/report')
  @CacheResponse({ ttl: 60000 })
  report(request: AbstractRequest, response: AbstractResponse) {
    response.setBody({ run: this.calls.add('report'), page: request.getQuery().page ?? null });
  }

  @Get('/cached/greeting')
  @CacheResponse({ vary: ['Accept-Language'] })
  greeting(request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('greeting');
    response.setBody(request.getHeader('Accept-Language') === 'fr' ? 'Bonjour' : 'Hello');
  }

  // One response per user: the credentials are part of what it depends on
  @Get('/cached/profile')
  @Guard(AuthenticatedGuard)
  @CacheResponse({ vary: ['Authorization'] })
  profile(request: AbstractRequest, response: AbstractResponse) {
    response.setBody({
      name: request.getExtraPayload<User>('user').name,
      run: this.calls.add('profile'),
    });
  }

  // Cached and guarded, the same for every user: it must only go to who may have it
  @Get('/cached/secret')
  @Guard(AuthenticatedGuard)
  @CacheResponse({ shared: true })
  secret(request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('secret');
    response.setBody({ secret: 42, readBy: request.getExtraPayload<User>('user').name });
  }
}
