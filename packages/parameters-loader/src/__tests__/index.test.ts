import { CONFIG_EVENTS } from '@alliage/config-loader';
import { describe, it, expect } from 'vitest';

import { config } from '../config';
import ParametersLoaderModule from '..';

describe('parameters-loader', () => {
  describe('ParametersLoaderModule', () => {
    const module = new ParametersLoaderModule();

    describe('#getEventHandlers', () => {
      it('should listen to CONFIG_EVENTS.LOAD events', () => {
        expect(module.getEventHandlers()).toEqual({
          [CONFIG_EVENTS.LOAD]: config.eventHandlers[CONFIG_EVENTS.LOAD],
        });
      });
    });
  });
}); 