#!/usr/bin/env tsx
/**
 * Usage: tsx checkLinkShapes.ts <dir>... [--ignore <dir>]...
 * `--ignore` skips content whose hrefs resolve against another host. Exits 1 on a bad link, 2 on a usage error.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { getSourceLinkShapeIssues, isCheckedSourceFile } from '../src/utils/sourceLinkShape';

const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.astro']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function parseArgs(argv: string[]) {
    const dirs: string[] = [];
    const ignored: string[] = [];
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--ignore') {
            const value = argv[++i];
            if (value == null || value.startsWith('--')) {
                throw new Error('--ignore needs a directory');
            }
            ignored.push(value);
        } else if (arg.startsWith('--')) {
            throw new Error(`unknown option ${arg}`);
        } else {
            dirs.push(arg);
        }
    }
    if (dirs.length === 0) {
        throw new Error('name at least one directory to check');
    }
    // A missing directory, or a stale ignore, would otherwise pass silently.
    for (const dir of [...dirs, ...ignored]) {
        if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
            throw new Error(`no such directory: ${dir}`);
        }
    }
    return { dirs, ignored: new Set(ignored.map((dir) => path.resolve(dir))) };
}

function* sourceFiles(dir: string, ignored: Set<string>): Generator<string> {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const entryPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (!SKIPPED_DIRS.has(entry.name) && !ignored.has(path.resolve(entryPath))) {
                yield* sourceFiles(entryPath, ignored);
            }
        } else if (entry.isFile() && isCheckedSourceFile(entryPath) && statSync(entryPath).size <= MAX_FILE_BYTES) {
            yield entryPath;
        }
    }
}

function main() {
    let args: ReturnType<typeof parseArgs>;
    try {
        args = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(`checkLinkShapes: ${(error as Error).message}`);
        process.exit(2);
    }

    let fileCount = 0;
    let issueCount = 0;
    for (const dir of args.dirs) {
        for (const file of sourceFiles(dir, args.ignored)) {
            fileCount++;
            for (const { line, column, message } of getSourceLinkShapeIssues(readFileSync(file, 'utf8'), file)) {
                issueCount++;
                console.log(`${file}:${line}:${column}  ${message}`);
            }
        }
    }

    if (issueCount > 0) {
        console.log(
            `\n${issueCount} internal link(s) would redirect or carry UTM parameters. The built-site link checker fails on the same rules.`
        );
        process.exit(1);
    }
    console.log(`Checked the internal links in ${fileCount} source files; all are in their final form.`);
}

main();
