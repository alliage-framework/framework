import { describe, it, expect } from 'vitest';

import { diffLines } from '../diff';

describe('module-installer/diff', () => {
  describe('#diffLines', () => {
    it('should mark the lines of each side and leave the common ones', () => {
      expect(diffLines('a\nb\nc\nd', 'a\nc\ne\nd\nf')).toEqual(
        ['  a', '- b', '  c', '+ e', '  d', '+ f'].join('\n'),
      );
    });

    it('should handle a side with nothing in common with the other', () => {
      expect(diffLines('a\nb', 'c')).toEqual(['- a', '- b', '+ c'].join('\n'));
      expect(diffLines('a', 'a')).toEqual('  a');
    });

    it('should not take the end of the last line for a line', () => {
      expect(diffLines('a\nb\n', 'a\nc')).toEqual(['  a', '- b', '+ c'].join('\n'));
    });
  });
});
