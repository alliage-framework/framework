import path from 'path';
import { z } from 'zod';

// What a package declares must stay in its own directory and in the project's
export const relativePath = z
  .string()
  .refine(
    (filePath) => !path.isAbsolute(filePath) && !filePath.split(/[\\/]/).includes('..'),
    'Must be a relative path without ".."',
  );
