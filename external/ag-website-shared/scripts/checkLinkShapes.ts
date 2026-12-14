#!/usr/bin/env tsx
/**
 * Usage: tsx checkLinkShapes.ts <dir>... [--ignore <dir>]... [--slash-before-suffix]
 * `--ignore` skips content whose hrefs resolve against another host. `--slash-before-suffix` is for a site whose
 * markdoc links get the trailing slash before a query or fragment. Exits 1 on a bad link, 2 on a usage error.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { type SourceLinkOptions, getSourceLinkShapeIssues, isCheckedSourceFile } from '../src/utils/sourceLinkShape';

const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.astro']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function parseArgs(argv: string[]) {
    const dirs: string[] = [];
    const ignored: string[] = [];
    const options: SourceLinkOptions = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--ignore') {
            const value = argv[++i];
            if (value == null || value.startsWith('--')) {
                throw new Error('--ignore needs a directory');
            }
            ignored.push(value);
        } else if (arg === '--slash-before-suffix') {
            options.slashBeforeSuffix = true;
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
    return { dirs, ignored: new Set(ignored.map((dir) => path.resolve(dir))), options };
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
            const issues = getSourceLinkShapeIssues(readFileSync(file, 'utf8'), file, args.options);
            for (const { line, column, message } of issues) {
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
