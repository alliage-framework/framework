import { logger, Logger } from '@alliage/logger';
import { Service } from '@alliage/service-loader';
import { AbstractController, AbstractRequest, AbstractResponse, Get } from '@alliage/webserver';

/**
 * Logs with a logger of its own: the adapter adds the id of the request by itself
 */
@Service('logging-controller', [logger('app.web')])
export default class LoggingController extends AbstractController {
  constructor(private log: Logger) {
    super();
  }

  @Get('/logged/:name')
  logged(request: AbstractRequest, response: AbstractResponse) {
    this.log.info('In the action', { name: request.getParams().name });
    response.setBody({ logged: true }).end();
  }
}
