import { Service } from '@alliage/service-loader';

/**
 * What the processors did, in order: what the process waits for and prints
 */
@Service('outbox')
export default class Outbox {
  private lines: string[] = [];

  add(line: string) {
    this.lines.push(line);
  }

  getLines() {
    return this.lines;
  }
}
