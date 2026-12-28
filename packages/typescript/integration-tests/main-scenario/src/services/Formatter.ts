import { Service } from '@alliage/service-loader';

@Service('formatter')
export default class Formatter {
  format(parts: unknown[]) {
    return parts.join(' - ');
  }
}
