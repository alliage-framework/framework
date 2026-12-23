import { describe, it, expect } from 'vitest';

import { config } from '../config';
import ParametersLoaderModule from '..';

describe('parameters-loader', () => {
  describe('ParametersLoaderModule', () => {
    const module = new ParametersLoaderModule();

    describe('#provides', () => {
      it('should provide the parameters configuration', () => {
        expect(module.provides).toEqual([config]);
      });
    });
  });
}); 