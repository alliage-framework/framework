import { instanceOf } from '@alliage/di';
import { Guard } from '@alliage/guard';
import { CacheResponse } from '@alliage/response-cache';
import { ActionInput, Implement, defineContract } from '@alliage/rest-api';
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
 * An action of a REST API that every module has something to say about
 */
@Service('product-controller', [instanceOf(Calls)])
export default class ProductController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  @Implement(showProduct)
  @Guard(AuthenticatedGuard)
  @CacheResponse({ shared: true })
  show({ params }: ActionInput<typeof showProduct>) {
    return { id: params.id, run: this.calls.add('product') };
  }
}
