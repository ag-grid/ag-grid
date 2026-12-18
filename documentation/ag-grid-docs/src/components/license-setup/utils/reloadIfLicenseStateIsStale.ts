const RELOADED_PATH_KEY = 'ag-license-setup-reloaded';

/**
 * Reload the page once if an earlier page left AG Charts Enterprise registered with the grid's
 * licence manager.
 *
 * The licence check reads static state: once any page registers
 * `IntegratedChartsModule.with(AgChartsEnterpriseModule)` (the homepage demo does), every key is
 * checked as if Integrated Charts were in use, so a Grid-only key fails. A full page load starts
 * that state afresh, but the site's ClientRouter keeps the same JavaScript across in-site
 * navigation, so the state from the previous page carries over to the licence validator.
 *
 * `currentLicenseType` is what the grid's licence manager reports for the page as it stands,
 * `LicenseManager.getLicenseDetails('').currentLicenseType`: 'BOTH' once charts are registered.
 *
 * Reloads at most once per path (tracked in sessionStorage), so a page that registers charts
 * itself can't loop. Returns true when it has started a reload.
 */
export function reloadIfLicenseStateIsStale(currentLicenseType: string | undefined, win: Window = window): boolean {
    const path = win.location.pathname;

    let reloadedPath: string | null;
    try {
        reloadedPath = win.sessionStorage.getItem(RELOADED_PATH_KEY);
    } catch {
        // No sessionStorage (e.g. blocked): without a loop guard, don't reload.
        return false;
    }

    if (currentLicenseType !== 'BOTH') {
        if (reloadedPath === path) {
            win.sessionStorage.removeItem(RELOADED_PATH_KEY);
        }
        return false;
    }

    if (reloadedPath === path) {
        // Already reloaded once and the state is still there, so this page registers charts itself.
        return false;
    }

    win.sessionStorage.setItem(RELOADED_PATH_KEY, path);
    win.location.reload();
    return true;
}
