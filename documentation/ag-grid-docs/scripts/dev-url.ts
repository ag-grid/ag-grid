#!/usr/bin/env tsx
/* eslint-disable no-console */
import { request } from 'https';

import { resolveDevPort } from './devPort';

/**
 * Prints this checkout's docs dev server URL (stdout) and whether it is answering (stderr).
 * The port is not always 4610: a worktree or second server sets its own `PORT` in `.env.dev.local`.
 * Use this URL, never a hard-coded port, when running tests against or linking to localhost.
 */
const url = `https://localhost:${resolveDevPort()}/`;
console.log(url);

const probe = request(url, { method: 'HEAD', rejectUnauthorized: false, timeout: 2000 }, (res) => {
    console.error(`serving (HTTP ${res.statusCode})`);
    res.resume();
});
probe.on('error', () => {
    console.error('NOT serving: start it with `yarn nx dev`, or check no other checkout holds this port');
    process.exitCode = 1;
});
probe.on('timeout', () => probe.destroy());
probe.end();
