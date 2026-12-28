import { instanceOf } from '@alliage/di';
import { Guard } from '@alliage/guard';
import { CacheResponse } from '@alliage/response-cache';
import { defineContract, implement } from '@alliage/rest-api';
import { Throttle } from '@alliage/throttler';
import { AbstractController } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';
import { z } from 'zod';

import AuthenticatedGuard from '../guards/AuthenticatedGuard.js';
import Calls from '../services/Calls.js';

const showProduct = defineContract({
  method: 'GET',
  path: '/api/products/:id',
  params: z.object({ id: z.coerce.number().int() }),
  response: z.object({ id: z.number(), run: z.number() }),
});

/**
 * An action of a REST API that every module has something to say about. It is a property of
 * its controller, not a method: the decorators of the three modules attach to it all the same
 */
@Service('product-controller', [instanceOf(Calls)])
export default class ProductController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  @Guard(AuthenticatedGuard)
  @Throttle({ default: { limit: 50, ttl: 60000 } })
  @CacheResponse({ shared: true })
  show = implement(this, showProduct, ({ params }) => ({
    id: params.id,
    run: this.calls.add('product'),
  }));
}
