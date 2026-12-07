import { _setChildOrderKeepingFocus } from './element';

/** A container holding a child per id, in the order given, each child focusable. */
const containerOf = (ids: string[]) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const byId: Record<string, HTMLElement> = {};
    for (const id of ids) {
        const child = document.createElement('div');
        child.id = id;
        child.tabIndex = -1;
        byId[id] = child;
        container.appendChild(child);
    }
    return { container, byId };
};

/** Orders `container` as `target`, returning the ids of the children moved and the order left. */
const order = (current: string[], target: string[], focusId?: string) => {
    const { container, byId } = containerOf(current);
    if (focusId) {
        byId[focusId].focus();
    }
    const observer = new MutationObserver(() => {});
    observer.observe(container, { childList: true });
    _setChildOrderKeepingFocus(
        container,
        target.map((id) => byId[id]),
        document.activeElement
    );
    const moved = new Set(
        observer.takeRecords().flatMap((record) => Array.from(record.addedNodes, (n) => (n as HTMLElement).id))
    );
    observer.disconnect();
    const result = {
        moved: Array.from(moved).sort(),
        order: Array.from(container.children, (child) => child.id),
        focused: (document.activeElement as HTMLElement | null)?.id ?? '',
    };
    container.remove();
    return result;
};

describe('_setChildOrderKeepingFocus', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test.each([
        { name: 'one moved far right', current: 'a x b c d e', target: 'a b c d x e', moved: ['x'] },
        { name: 'one moved far left', current: 'a b c d x e', target: 'x a b c d e', moved: ['x'] },
        { name: 'two swapped ends', current: 'e b c d a', target: 'a b c d e', moved: ['a', 'e'] },
        { name: 'already in order', current: 'a b c', target: 'a b c', moved: [] },
    ])('$name: only the children out of place move', ({ current, target, moved }) => {
        expect(order(current.split(' '), target.split(' '))).toEqual({
            moved,
            order: target.split(' '),
            focused: '',
        });
    });

    test('a reversed list goes in order without moving the focused child', () => {
        const result = order(['e', 'd', 'c', 'b', 'a'], ['a', 'b', 'c', 'd', 'e'], 'e');
        expect(result).toEqual({ moved: ['a', 'b', 'c', 'd'], order: ['a', 'b', 'c', 'd', 'e'], focused: 'e' });
    });

    test('children not in the list stay after the ones put in order', () => {
        const { container, byId } = containerOf(['b', 'a', 'overlay']);
        _setChildOrderKeepingFocus(container, [byId.a, byId.b], null);
        expect(Array.from(container.children, (child) => child.id)).toEqual(['a', 'b', 'overlay']);
    });
});
