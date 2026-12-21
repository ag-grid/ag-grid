import { TouchListener } from './touchListener';

function createTouch(target: Element, identifier: number): Touch {
    return { identifier, target, clientX: 5, clientY: 5 } as unknown as Touch;
}

function dispatchTouchEvent(target: EventTarget, type: 'touchstart' | 'touchend', touch: Touch): void {
    const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
    const active = type === 'touchstart';
    Object.defineProperties(event, {
        touches: { value: active ? [touch] : [] },
        targetTouches: { value: active ? [touch] : [] },
        changedTouches: { value: [touch] },
    });
    target.dispatchEvent(event);
}

function tap(element: HTMLElement, identifier: number): void {
    const touch = createTouch(element, identifier);
    dispatchTouchEvent(element, 'touchstart', touch);
    dispatchTouchEvent(document, 'touchend', touch);
}

/** The shadow roots between the document and the touched element, outermost first. */
const SHADOW_ROOTS = {
    'the light DOM': [],
    'an open shadow root': ['open'],
    'a closed shadow root': ['closed'],
    'a closed root inside a closed root': ['closed', 'closed'],
    'a closed root inside an open root': ['open', 'closed'],
    'an open root inside a closed root': ['closed', 'open'],
} as const satisfies Record<string, readonly ShadowRootMode[]>;

/** Whether a closed shadow root hides `node` from a listener on the document. */
function isInClosedRoot(node: EventTarget): boolean {
    for (
        let root = node instanceof Node ? node.getRootNode() : null;
        root instanceof ShadowRoot;
        root = root.host.getRootNode()
    ) {
        if (root.mode === 'closed') {
            return true;
        }
    }
    return false;
}

describe('TouchListener', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    test('emits doubleTap only when consecutive taps are within 500ms', () => {
        const element = document.createElement('button');
        const listener = new TouchListener(element);
        const onDoubleTap = vi.fn();
        listener.addEventListener('doubleTap', onDoubleTap);

        let now = 1_000;
        vi.spyOn(Date, 'now').mockImplementation(() => now);

        tap(element, 1);
        now += 200;
        tap(element, 2);
        expect(onDoubleTap).toHaveBeenCalledTimes(1);

        now += 1_000;
        tap(element, 3);
        now += 501;
        tap(element, 4);
        expect(onDoubleTap).toHaveBeenCalledTimes(1);

        listener.destroy();
    });

    test('gives a nested long press to the deepest eligible listener', () => {
        vi.useFakeTimers();
        const outer = document.createElement('div');
        const inner = document.createElement('button');
        outer.appendChild(inner);
        document.body.appendChild(outer);

        const owners: string[] = [];
        const outerListener = new TouchListener(outer, { capture: true });
        const innerListener = new TouchListener(inner, { capture: true });
        outerListener.addEventListener('longTap', () => owners.push('outer'));
        innerListener.addEventListener('longTap', () => owners.push('inner'));

        const touch = createTouch(inner, 1);
        dispatchTouchEvent(inner, 'touchstart', touch);
        vi.advanceTimersByTime(550);

        expect(owners).toEqual(['inner']);

        dispatchTouchEvent(document, 'touchend', touch);
        outerListener.destroy();
        innerListener.destroy();
        outer.remove();
    });

    test('a yielding listener cedes the long press to any competing listener', () => {
        vi.useFakeTimers();
        const outer = document.createElement('div');
        const inner = document.createElement('button');
        outer.appendChild(inner);
        document.body.appendChild(outer);

        const owners: string[] = [];
        const yieldingListener = new TouchListener(inner, { capture: true, yieldsLongTap: true });
        const outerListener = new TouchListener(outer);
        yieldingListener.addEventListener('longTap', () => owners.push('yielding'));
        outerListener.addEventListener('longTap', () => owners.push('outer'));

        const touch = createTouch(inner, 1);
        dispatchTouchEvent(inner, 'touchstart', touch);
        vi.advanceTimersByTime(550);
        expect(owners).toEqual(['outer']);
        dispatchTouchEvent(document, 'touchend', touch);

        const secondTouch = createTouch(inner, 2);
        outerListener.destroy();
        dispatchTouchEvent(inner, 'touchstart', secondTouch);
        vi.advanceTimersByTime(550);
        expect(owners).toEqual(['outer', 'yielding']);
        dispatchTouchEvent(document, 'touchend', secondTouch);

        yieldingListener.destroy();
        outer.remove();
    });

    test('does not emit a nested tap after an ancestor handles the long press', () => {
        vi.useFakeTimers();
        const outer = document.createElement('div');
        const inner = document.createElement('button');
        outer.appendChild(inner);
        document.body.appendChild(outer);

        const outerListener = new TouchListener(outer, { capture: true });
        const innerListener = new TouchListener(inner);
        const onLongTap = vi.fn();
        const onTap = vi.fn();
        outerListener.addEventListener('longTap', onLongTap);
        innerListener.addEventListener('tap', onTap);

        const touch = createTouch(inner, 1);
        dispatchTouchEvent(inner, 'touchstart', touch);
        vi.advanceTimersByTime(550);
        dispatchTouchEvent(document, 'touchend', touch);

        expect(onLongTap).toHaveBeenCalledOnce();
        expect(onTap).not.toHaveBeenCalled();

        outerListener.destroy();
        innerListener.destroy();
        outer.remove();
    });

    test('a context menu once the touched element is removed during a long press is left alone', () => {
        vi.useFakeTimers();
        const host = document.body.appendChild(document.createElement('div'));
        const element = host.appendChild(document.createElement('button'));
        const listener = new TouchListener(element);
        listener.addEventListener('longTap', vi.fn());
        const touch = createTouch(element, 1);
        dispatchTouchEvent(element, 'touchstart', touch);
        element.remove();

        const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
        host.dispatchEvent(contextMenu);

        expect(contextMenu.defaultPrevented).toBe(false);
        dispatchTouchEvent(document, 'touchend', touch);
        listener.destroy();
        host.remove();
    });

    test.each([
        { tree: 'the light DOM', pressed: 'the touched element', when: 'during', outcome: 'suppressed' },
        {
            tree: 'the light DOM',
            pressed: 'a child overflowing the touched element',
            when: 'during',
            outcome: 'suppressed',
        },
        { tree: 'an open shadow root', pressed: 'another element in the root', when: 'during', outcome: 'left alone' },
        { tree: 'a closed shadow root', pressed: 'the touched element', when: 'during', outcome: 'suppressed' },
        { tree: 'a closed shadow root', pressed: 'another element in the root', when: 'during', outcome: 'left alone' },
        { tree: 'a closed shadow root', pressed: 'an element outside its host', when: 'during', outcome: 'left alone' },
        {
            tree: 'a closed shadow root',
            pressed: 'a light child of its host over the touched element',
            when: 'during',
            outcome: 'left alone',
        },
        {
            tree: 'a closed root inside a closed root',
            pressed: 'the touched element',
            when: 'during',
            outcome: 'suppressed',
        },
        {
            tree: 'a closed root inside an open root',
            pressed: 'the touched element',
            when: 'during',
            outcome: 'suppressed',
        },
        {
            tree: 'an open root inside a closed root',
            pressed: 'the touched element',
            when: 'during',
            outcome: 'suppressed',
        },
        { tree: 'the light DOM', pressed: 'the touched element', when: 'after', outcome: 'stopped' },
        { tree: 'a closed shadow root', pressed: 'the touched element', when: 'after', outcome: 'stopped' },
        { tree: 'a closed shadow root', pressed: 'another element in the root', when: 'after', outcome: 'left alone' },
        { tree: 'a closed shadow root', pressed: 'an element outside its host', when: 'after', outcome: 'left alone' },
        {
            tree: 'a closed root inside a closed root',
            pressed: 'the touched element',
            when: 'after',
            outcome: 'stopped',
        },
    ] as const)(
        'in $tree, a context menu on $pressed $when a long press is $outcome',
        ({ tree, pressed, when, outcome }) => {
            vi.useFakeTimers();
            const host = document.body.appendChild(document.createElement('div'));
            const outside = document.body.appendChild(document.createElement('div'));
            let container: Element | ShadowRoot = host;
            for (const mode of SHADOW_ROOTS[tree]) {
                const shadowHost: Element =
                    container === host ? host : container.appendChild(document.createElement('div'));
                container = shadowHost.attachShadow({ mode });
                container.appendChild(document.createElement('slot'));
            }
            const lightChild = host.appendChild(document.createElement('span'));
            const element = container.appendChild(document.createElement('button'));
            const sibling = container.appendChild(document.createElement('button'));
            const child = element.appendChild(document.createElement('span'));
            const listener = new TouchListener(element);
            listener.addEventListener('longTap', vi.fn());
            const touch = createTouch(element, 1);
            dispatchTouchEvent(element, 'touchstart', touch);
            if (when === 'after') {
                vi.advanceTimersByTime(550);
            }

            const pressable = {
                'the touched element': element,
                'another element in the root': sibling,
                'an element outside its host': outside,
                'a child overflowing the touched element': child,
                'a light child of its host over the touched element': lightChild,
            };
            // side by side, each centre alone in its box, (5, 5) in the touched element's, which the light child covers
            Object.values(pressable).forEach((node, i) => {
                const left = node === lightChild ? 0 : 20 * i;
                vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, 0, 10, 10));
            });
            const target = pressable[pressed];
            const reached = vi.fn();
            target.addEventListener('contextmenu', reached);
            const contextMenu = new MouseEvent('contextmenu', {
                bubbles: true,
                composed: true,
                cancelable: true,
                clientX: target.getBoundingClientRect().x + 5,
                clientY: 5,
            });
            const composedPath = contextMenu.composedPath.bind(contextMenu);
            // a document listener sees a closed root's host in place of the nodes the root holds
            Object.defineProperty(contextMenu, 'composedPath', {
                value: () => composedPath().filter((node) => !isInClosedRoot(node)),
            });
            target.dispatchEvent(contextMenu);

            expect({ prevented: contextMenu.defaultPrevented, reached: reached.mock.calls.length > 0 }).toEqual({
                prevented: outcome !== 'left alone',
                reached: outcome !== 'stopped',
            });

            dispatchTouchEvent(document, 'touchend', touch);
            listener.destroy();
            host.remove();
            outside.remove();
        }
    );
});
