import { diffHunks } from './lineDiff';

const lines = (count: number) => Array.from({ length: count }, (_, i) => `line ${i}`);

describe('diffHunks', () => {
    it('merges changes whose context overlaps and splits changes further apart', () => {
        const oldLines = lines(30);
        const newLines = oldLines.map((line, i) => ([5, 11, 25].includes(i) ? `${line} changed` : line));

        const hunks = diffHunks(oldLines.join('\n'), newLines.join('\n'));

        expect(hunks.map((hunk) => hunk.split('\n').filter((line) => line.startsWith('+')))).toEqual([
            ['+line 5 changed', '+line 11 changed'],
            ['+line 25 changed'],
        ]);
        expect(hunks[0].split('\n')[0]).toBe(' line 2');
        expect(hunks[1].split('\n').at(-1)).toBe(' line 28');
    });

    it('diffs an absent file as entirely added', () => {
        expect(diffHunks(undefined, 'a\nb')).toEqual(['+a\n+b']);
    });
});
