import { Service } from '@alliage/service-loader';

@Service('lazy')
export default class LazyService {
  static instances = 0;

  constructor() {
    LazyService.instances += 1;
  }
}
