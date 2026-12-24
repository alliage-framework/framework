import { AbstractProcess } from '@alliage/process-manager';
import { Service } from '@alliage/service-loader';

// ProcessEventsListener replaces it with SubstituteProcess before it runs
@Service('replaced_process')
export default class ReplacedProcess extends AbstractProcess {
  getName() {
    return 'replaced';
  }

  async execute() {
    process.stdout.write('replaced process executed\n');
    return true;
  }
}
