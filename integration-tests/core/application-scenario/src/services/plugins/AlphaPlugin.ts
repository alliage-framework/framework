import { Service } from '@alliage/service-loader';

import { AbstractPlugin } from '../../lib/AbstractPlugin.js';

@Service('alpha_plugin')
export default class AlphaPlugin extends AbstractPlugin {
  getName() {
    return 'alpha';
  }
}
