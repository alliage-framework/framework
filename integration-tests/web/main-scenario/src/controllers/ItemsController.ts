import {
  AbstractController,
  AbstractRequest,
  AbstractResponse,
  Delete,
  Head,
  Options,
  Put,
} from '@alliage/webserver';
import { Service } from '@alliage/service-loader';

@Service('items-controller')
export default class ItemsController extends AbstractController {
  @Put('/items/:id')
  replace(request: AbstractRequest, response: AbstractResponse) {
    response.setBody({
      method: request.getMethod(),
      id: request.getParams().id,
      item: request.getBody(),
    });
  }

  @Delete('/items/:id')
  remove(_request: AbstractRequest, response: AbstractResponse) {
    response.setStatus(204);
  }

  @Head('/items')
  count(_request: AbstractRequest, response: AbstractResponse) {
    response.setHeader('X-Items-Count', '2');
  }

  @Options('/items')
  describe(_request: AbstractRequest, response: AbstractResponse) {
    response.setStatus(204).setHeader('Allow', 'HEAD, OPTIONS');
  }
}
