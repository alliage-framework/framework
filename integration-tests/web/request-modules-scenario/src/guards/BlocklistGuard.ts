import { AbstractGuard, GuardContext } from '@alliage/guard';
import { Service } from '@alliage/service-loader';

/**
 * Applies to every action without being asked for
 */
@Service('blocklist-guard')
export default class BlocklistGuard extends AbstractGuard {
  isGlobal = () => true;

  canActivate({ request }: GuardContext) {
    return request.getHeader('X-Client') !== 'blocked';
  }
}
