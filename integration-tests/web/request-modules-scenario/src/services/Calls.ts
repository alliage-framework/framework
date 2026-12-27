import { Service } from '@alliage/service-loader';

/**
 * The actions that ran, by name: how a test knows that a refused request did not reach one
 */
@Service('calls')
export default class Calls {
  private counts: Record<string, number> = {};

  add(action: string) {
    this.counts[action] = (this.counts[action] ?? 0) + 1;
    return this.counts[action];
  }

  getCounts() {
    return this.counts;
  }
}
