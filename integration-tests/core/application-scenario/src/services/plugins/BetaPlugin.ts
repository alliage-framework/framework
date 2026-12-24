import { Service } from '@alliage/service-loader';

import { AbstractPlugin } from '../../lib/AbstractPlugin.js';

@Service('beta_plugin')
export default class BetaPlugin extends AbstractPlugin {
  getName() {
    return 'beta';
  }
}
