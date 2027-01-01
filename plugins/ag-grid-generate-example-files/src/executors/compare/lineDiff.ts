type DiffLine = [' ' | '-' | '+', string];

const MAX_LCS_CELLS = 16_000_000;

function diffLines(oldLines: string[], newLines: string[]): DiffLine[] {
    let start = 0;
    while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
        start++;
    }
    let oldEnd = oldLines.length;
    let newEnd = newLines.length;
    while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
        oldEnd--;
        newEnd--;
    }

    const result: DiffLine[] = oldLines.slice(0, start).map((line): DiffLine => [' ', line]);
    const a = oldLines.slice(start, oldEnd);
    const b = newLines.slice(start, newEnd);
    const n = a.length;
    const m = b.length;
    const width = m + 1;

    // Bounds memory: beyond this size the changed middle is reported as one replacement rather than a minimal diff.
    if (n * m > MAX_LCS_CELLS) {
        result.push(...a.map((line): DiffLine => ['-', line]), ...b.map((line): DiffLine => ['+', line]));
    } else {
        const lcs = new Uint32Array((n + 1) * width);
        for (let i = n - 1; i >= 0; i--) {
            for (let j = m - 1; j >= 0; j--) {
                lcs[i * width + j] =
                    a[i] === b[j]
                        ? lcs[(i + 1) * width + j + 1] + 1
                        : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
            }
        }
        let i = 0;
        let j = 0;
        while (i < n || j < m) {
            if (i < n && j < m && a[i] === b[j]) {
                result.push([' ', a[i++]]);
                j++;
            } else if (j >= m || (i < n && lcs[(i + 1) * width + j] >= lcs[i * width + j + 1])) {
                result.push(['-', a[i++]]);
            } else {
                result.push(['+', b[j++]]);
            }
        }
    }

    result.push(...oldLines.slice(oldEnd).map((line): DiffLine => [' ', line]));
    return result;
}

function toLines(text: string | undefined): string[] {
    return text == null ? [] : text.split('\n');
}

/** Unified-diff hunk bodies (no `@@` line numbers) between two texts; `undefined` stands for an absent file. */
export function diffHunks(oldText: string | undefined, newText: string | undefined, context = 3): string[] {
    const lines = diffLines(toLines(oldText), toLines(newText));
    const changed = lines.flatMap(([op], index) => (op === ' ' ? [] : [index]));

    const ranges: [number, number][] = [];
    for (const index of changed) {
        const from = Math.max(0, index - context);
        const to = Math.min(lines.length, index + context + 1);
        const last = ranges[ranges.length - 1];
        if (last && from <= last[1]) {
            last[1] = to;
        } else {
            ranges.push([from, to]);
        }
    }

    return ranges.map(([from, to]) =>
        lines
            .slice(from, to)
            .map(([op, line]) => op + line)
            .join('\n')
    );
}
