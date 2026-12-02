import type { Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import type { MountGridParams, MountedGrid } from './mountGrid';
import { mountGrid } from './mountGrid';

declare global {
    interface Window {
        /** Whether the grid is to use the legacy theme: spec `options` read it, as they cannot close over spec variables. */
        legacyTheme: boolean;
    }
}

const STYLES = path.join(__dirname, '../../../packages/ag-grid-community/styles');

/**
 * Mounts the grid in the Theming API, or with the legacy Quartz theme's CSS when `legacy` is set. Its `options` must
 * set `theme: window.legacyTheme ? 'legacy' : undefined`.
 */
export async function mountThemedGrid(page: Page, legacy: boolean, params: MountGridParams): Promise<MountedGrid> {
    await page.evaluate((value) => (window.legacyTheme = value), legacy);
    if (!legacy) {
        return mountGrid(page, params);
    }
    const css = ['ag-grid.css', 'ag-theme-quartz.css']
        .map((file) => fs.readFileSync(path.join(STYLES, file), 'utf8'))
        .join('\n');
    return mountGrid(page, { ...params, className: 'ag-theme-quartz', css });
}
