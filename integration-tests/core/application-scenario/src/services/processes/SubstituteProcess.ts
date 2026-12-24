import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

@Service('substitute_process')
export default class SubstituteProcess extends AbstractProcess {
  getName() {
    return 'substitute';
  }

  async execute() {
    process.stdout.write('substitute process executed\n');
    return true;
  }
}
