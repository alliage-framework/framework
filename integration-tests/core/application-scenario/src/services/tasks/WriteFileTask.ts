import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { AbstractTask } from '@alliage/builder';
import { Service } from '@alliage/service-loader';

const schema = z.strictObject({
  path: z.string(),
  content: z.string(),
});

/**
 * A build task of the application: being a service extending AbstractTask is all it takes
 */
@Service('write_file_task')
export default class WriteFileTask extends AbstractTask<typeof schema> {
  getName() {
    return 'write-file';
  }

  getParamsSchema() {
    return schema;
  }

  run(params: z.infer<typeof schema>) {
    fs.mkdirSync(path.dirname(params.path), { recursive: true });
    fs.writeFileSync(params.path, params.content);
  }
}
