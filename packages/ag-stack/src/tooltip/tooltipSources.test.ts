import type { TooltipSourceEntry } from './tooltipSources';
import { _getTooltipSources, _registerTooltipSource, _unregisterTooltipSource } from './tooltipSources';

function source(): TooltipSourceEntry {
    return { nextTooltipSource: undefined, canShowTooltip: () => true, showTooltipForTouch: () => {} };
}

function sourcesOn(key: symbol, element: Node): TooltipSourceEntry[] {
    const sources: TooltipSourceEntry[] = [];
    for (let entry = _getTooltipSources(key, element); entry; entry = entry.nextTooltipSource) {
        sources.push(entry);
    }
    return sources;
}

describe('tooltip sources on an element', () => {
    test('are listed latest first, and any of them unregisters without holding its neighbours', () => {
        const key = Symbol('test');
        const element = document.createElement('div');
        const [first, second, third, stranger] = [source(), source(), source(), source()];
        _registerTooltipSource(key, element, first);
        _registerTooltipSource(key, element, second);
        _registerTooltipSource(key, element, third);
        expect(sourcesOn(key, element)).toEqual([third, second, first]);

        _unregisterTooltipSource(key, element, second);
        expect({ sources: sourcesOn(key, element), next: second.nextTooltipSource }).toEqual({
            sources: [third, first],
            next: undefined,
        });

        _unregisterTooltipSource(key, element, first);
        _unregisterTooltipSource(key, element, stranger);
        expect(sourcesOn(key, element)).toEqual([third]);

        _unregisterTooltipSource(key, element, third);
        expect(sourcesOn(key, element)).toEqual([]);
    });

    test('are kept apart per instance key', () => {
        const element = document.createElement('div');
        const [keyA, keyB] = [Symbol('a'), Symbol('b')];
        const [a, b] = [source(), source()];
        _registerTooltipSource(keyA, element, a);
        _registerTooltipSource(keyB, element, b);
        expect([sourcesOn(keyA, element), sourcesOn(keyB, element)]).toEqual([[a], [b]]);
    });
});
