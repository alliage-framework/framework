/**
 * The lines of `before` and `after`, prefixed with `-` (only in `before`), `+` (only in `after`)
 * or two spaces (in both).
 *
 * ponytail: a plain longest-common-subsequence table, quadratic in the number of lines. Fine for
 * the configuration files a module installs; a dedicated library if it ever compares large files.
 */
export function diffLines(before: string, after: string) {
  // Without the end of the last line, which would be an empty line of its own
  const [a, b] = [before, after].map((content) => content.replace(/\n$/, '').split('\n'));
  // common[i][j]: length of the longest common subsequence of a[i..] and b[j..]
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] =
        a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }

  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push(`  ${a[i++]}`);
      j++;
    } else if (j === b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) {
      lines.push(`- ${a[i++]}`);
    } else {
      lines.push(`+ ${b[j++]}`);
    }
  }
  return lines.join('\n');
}
