// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { reloadIfLicenseStateIsStale } from './reloadIfLicenseStateIsStale';

function fakeWindow(pathname = '/javascript-data-grid/license-install/') {
    const store = new Map<string, string>();
    const reload = vi.fn();
    const win = {
        location: { pathname, reload },
        sessionStorage: {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => store.set(key, value),
            removeItem: (key: string) => store.delete(key),
        },
    } as unknown as Window;
    return { win, reload, store };
}

describe('reloadIfLicenseStateIsStale', () => {
    it('does nothing when no charts licence manager is registered', () => {
        const { win, reload } = fakeWindow();

        expect(reloadIfLicenseStateIsStale('GRID', win)).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    });

    it('reloads once when an earlier page left AG Charts Enterprise registered', () => {
        const { win, reload } = fakeWindow();

        expect(reloadIfLicenseStateIsStale('BOTH', win)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload again for the same path, so it cannot loop', () => {
        const { win, reload } = fakeWindow();

        reloadIfLicenseStateIsStale('BOTH', win);
        expect(reloadIfLicenseStateIsStale('BOTH', win)).toBe(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('clears the marker once the reloaded page is clean, so a later visit can reload again', () => {
        const { win, reload, store } = fakeWindow();

        reloadIfLicenseStateIsStale('BOTH', win);
        reloadIfLicenseStateIsStale('GRID', win);
        expect(store.size).toBe(0);

        expect(reloadIfLicenseStateIsStale('BOTH', win)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('does not reload when sessionStorage is unavailable', () => {
        const { win, reload } = fakeWindow();
        Object.assign(win, {
            sessionStorage: {
                getItem: () => {
                    throw new Error('blocked');
                },
            },
        });

        expect(reloadIfLicenseStateIsStale('BOTH', win)).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    });

    it('does not reload, or throw, when sessionStorage can be read but not written', () => {
        const { win, reload } = fakeWindow();
        Object.assign(win, {
            sessionStorage: {
                getItem: () => null,
                setItem: () => {
                    throw new DOMException('Storage full', 'QuotaExceededError');
                },
                removeItem: () => {},
            },
        });

        expect(reloadIfLicenseStateIsStale('BOTH', win)).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    });

    it('does not throw when clearing the marker fails', () => {
        const { win } = fakeWindow();
        Object.assign(win, {
            sessionStorage: {
                getItem: () => '/javascript-data-grid/license-install/',
                setItem: () => {},
                removeItem: () => {
                    throw new DOMException('Blocked', 'SecurityError');
                },
            },
        });

        expect(reloadIfLicenseStateIsStale('GRID', win)).toBe(false);
    });
});
