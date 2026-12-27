import { instanceOf } from '@alliage/di';
import { AbstractController, AbstractRequest, AbstractResponse, Get } from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

import Calls from '../services/Calls.js';

@Service('public-controller', [instanceOf(Calls)])
export default class PublicController extends AbstractController {
  constructor(private calls: Calls) {
    super();
  }

  @Get('/public')
  index(_request: AbstractRequest, response: AbstractResponse) {
    this.calls.add('public');
    response.setBody('public');
  }

  @Get('/calls')
  getCalls(_request: AbstractRequest, response: AbstractResponse) {
    response.setBody(this.calls.getCounts());
  }
}
