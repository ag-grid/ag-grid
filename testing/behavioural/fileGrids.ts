import type { GridApi, GridCoreCreator } from 'ag-grid-community';

// A grid never destroyed whose root left the document escapes the document sweep: its timers outlive the window.

const fileGrids = new Set<GridApi>();
let tracked = false;

/** Records every grid created from now on (createGrid and the framework wrappers go through `create`). */
export function trackFileGrids(creatorClass: typeof GridCoreCreator): void {
    if (tracked) {
        return;
    }
    tracked = true;
    const create = creatorClass.prototype.create;
    creatorClass.prototype.create = function (this: GridCoreCreator, ...args: Parameters<typeof create>): GridApi {
        const api = create.apply(this, args);
        // Let go of the destroyed ones now, not at the file's end: each holds its beans and DOM.
        for (const other of fileGrids) {
            if (other.isDestroyed()) {
                fileGrids.delete(other);
            }
        }
        // Undefined when creation aborts.
        if (api) {
            fileGrids.add(api);
        }
        return api;
    };
}

/** Destroys every grid created since the last call and still alive: called at each file's end. */
export function destroyFileGrids(): void {
    // cleared first, so a destroy that throws leaves no grid for the next file to destroy again
    const apis = Array.from(fileGrids);
    fileGrids.clear();
    // each grid in its own try, so one throwing destroy leaves none of the others alive
    let failed = false;
    let firstError: unknown;
    for (const api of apis) {
        try {
            if (!api.isDestroyed()) {
                api.destroy();
            }
        } catch (error) {
            if (!failed) {
                failed = true;
                firstError = error;
            }
        }
    }
    if (failed) {
        throw firstError;
    }
}
