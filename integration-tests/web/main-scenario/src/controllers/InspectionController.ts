import { AbstractController, AbstractRequest, AbstractResponse, Get } from '@alliage/webserver';
import { instanceOf } from '@alliage/di';
import { Service } from '@alliage/service-loader';

import AdapterEventsListener from '../listeners/AdapterEventsListener.js';

/**
 * Shows what the request holds, what the response can do and what the adapter does around an action
 */
@Service('inspection-controller', [instanceOf(AdapterEventsListener)])
export default class InspectionController extends AbstractController {
  constructor(private eventsListener: AdapterEventsListener) {
    super();
  }

  @Get('/request')
  request(request: AbstractRequest, response: AbstractResponse, adapter: string) {
    response.setBody({
      method: request.getMethod(),
      path: request.getPath(),
      query: request.getQuery(),
      header: request.getHeader('X-Test'),
      secure: request.isSecure(),
      // Set by a middleware of the PRE_CONTROLLER phase
      requestId: request.getExtraPayload('request_id'),
      adapter,
    });
  }

  @Get('/response')
  response(_request: AbstractRequest, response: AbstractResponse) {
    response
      .setStatus(201)
      .setHeader('X-Custom', 'custom')
      .setCookie('flavor', 'chocolate', { httpOnly: true })
      .setBody({ created: true });
  }

  @Get('/redirect')
  redirect(_request: AbstractRequest, response: AbstractResponse) {
    response.redirect('/', 302);
  }

  @Get('/error')
  error() {
    throw new Error('Something went wrong');
  }

  // The last argument is added by a listener of the PRE_CONTROLLER event
  @Get('/arguments')
  arguments(_request: AbstractRequest, response: AbstractResponse, _adapter: string, extra: string) {
    response.setBody({ extra });
  }

  // The adapter does nothing of what an action returns, but give it to the POST_CONTROLLER event
  @Get('/returned')
  returned() {
    return { returned: true };
  }

  @Get('/events')
  events(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody({ events: this.eventsListener.flush() });
  }
}
