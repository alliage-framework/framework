import { instanceOf } from '@alliage/di';
import { AbstractEventsListener } from '@alliage/events-listener-loader';
import { on } from '@alliage/lifecycle';
import { RestAPIPreValidateRequestEvent } from '@alliage/rest-api';
import { Service } from '@alliage/service-loader';

import Calls from '../services/Calls.js';

/**
 * Counts the requests the REST API validates: how a test knows which ones it never saw
 */
@Service('validation-listener', [instanceOf(Calls)])
export default class ValidationListener extends AbstractEventsListener {
  constructor(private calls: Calls) {
    super();
  }

  getEventHandlers() {
    return [on(RestAPIPreValidateRequestEvent, this.handlePreValidateRequest)];
  }

  handlePreValidateRequest = () => {
    this.calls.add('validation');
  };
}
