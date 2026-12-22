import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { getFrameworkEventName, kebabCase } from './getFrameworkEventName';

const repoRoot = path.resolve(__dirname, '../../../../../..');
const readRepoFile = (file: string) => readFileSync(path.join(repoRoot, file), 'utf8');
const capitalise = (str: string) => `${str[0].toUpperCase()}${str.slice(1)}`;

function getDocumentedEvents(): string[] {
    const sections = JSON.parse(
        readRepoFile('documentation/ag-grid-docs/src/content/api-documentation/grid-events/events.json')
    );
    return Object.entries<Record<string, unknown>>(sections)
        .filter(([key]) => key !== '_config_')
        .flatMap(([, section]) => Object.keys(section).filter((key) => key !== 'meta'));
}

describe('getFrameworkEventName', () => {
    it('gives each framework its own binding for an event', () => {
        const name = 'cellClicked';
        expect(getFrameworkEventName({ name, framework: 'react', isEvent: true })).toBe('onCellClicked');
        expect(getFrameworkEventName({ name, framework: 'javascript', isEvent: true })).toBe('onCellClicked');
        expect(getFrameworkEventName({ name, framework: 'angular', isEvent: true })).toBe('(cellClicked)');
        expect(getFrameworkEventName({ name, framework: 'vue', isEvent: true })).toBe('@cell-clicked');
    });

    it('gives nothing for events the framework has no binding for', () => {
        expect(getFrameworkEventName({ name: 'componentStateChanged', framework: 'javascript', isEvent: true })).toBe(
            undefined
        );
        expect(getFrameworkEventName({ name: 'gridPreDestroyed', framework: 'angular', isEvent: true })).toBe(
            undefined
        );
    });

    it('gives nothing for properties and for the prefixed handler form', () => {
        expect(getFrameworkEventName({ name: 'rowHeight', framework: 'react' })).toBe(undefined);
        expect(getFrameworkEventName({ name: 'onCellClicked', framework: 'vue', isEvent: true })).toBe(undefined);
    });

    describe('matches the bindings the framework packages provide', () => {
        const events = getDocumentedEvents();

        it('matches the Angular component outputs', () => {
            const outputs = new Set(
                [
                    ...readRepoFile(
                        'packages/ag-grid-angular/projects/ag-grid-angular/src/lib/ag-grid-angular.component.ts'
                    ).matchAll(/@Output\(\) public (\w+)/g),
                ].map(([, name]) => name)
            );
            expect(outputs).toContain('cellClicked');
            const mismatches = events.filter(
                (name) =>
                    (getFrameworkEventName({ name, framework: 'angular', isEvent: true }) !== undefined) !==
                    outputs.has(name)
            );
            expect(mismatches).toEqual([]);
        });

        it('matches the Vue component events', () => {
            const vueEvents = new Set(
                [
                    ...readRepoFile('packages/ag-grid-vue3/src/components/utils.ts').matchAll(/'on([A-Z][\w-]*)'\?:/g),
                ].map(([, name]) => name)
            );
            const mismatches = events.filter((name) => {
                const binding = getFrameworkEventName({ name, framework: 'vue', isEvent: true });
                return binding !== `@${kebabCase(name)}` || !vueEvents.has(capitalise(kebabCase(name)));
            });
            expect(mismatches).toEqual([]);
        });

        it('names grid option callbacks for React and JavaScript', () => {
            const callbacks = new Set(
                [
                    ...readRepoFile('packages/ag-grid-community/src/entities/gridOptions.ts').matchAll(
                        /^\s+(on[A-Z]\w*)\?\(/gm
                    ),
                ].map(([, name]) => name)
            );
            const mismatches = events.filter((name) =>
                (['react', 'javascript'] as const).some((framework) => {
                    const binding = getFrameworkEventName({ name, framework, isEvent: true });
                    return binding !== undefined && !callbacks.has(binding);
                })
            );
            expect(mismatches).toEqual([]);
        });
    });
});
