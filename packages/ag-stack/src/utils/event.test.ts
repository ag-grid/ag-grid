import { AgAbstractBean } from '../core/agAbstractBean';
import { _addManagedElementListeners, _isElementOnListenerPath } from './event';

class Bean extends AgAbstractBean<any, any, any, any> {}

describe('_addManagedElementListeners', () => {
    test('marks touch listeners on an element passive, wheel listeners active, and leaves other events alone', () => {
        const element = document.createElement('div');
        const addEventListener = vi.spyOn(element, 'addEventListener');

        _addManagedElementListeners(new Bean(), element, { touchstart: vi.fn(), wheel: vi.fn(), click: vi.fn() });

        expect(addEventListener).toHaveBeenCalledWith('touchstart', expect.any(Function), { passive: true });
        expect(addEventListener).toHaveBeenCalledWith('wheel', expect.any(Function), { passive: false });
        expect(addEventListener).toHaveBeenCalledWith('click', expect.any(Function));
    });

    test('removes the listener from the element when the bean is destroyed', () => {
        const element = document.createElement('div');
        const listener = vi.fn();
        const bean = new Bean();

        _addManagedElementListeners(bean, element, { touchstart: listener });
        bean.destroy();
        element.dispatchEvent(new Event('touchstart'));

        expect(listener).not.toHaveBeenCalled();
    });
});

describe('_isElementOnListenerPath', () => {
    test('a listener inside a closed shadow root sees a press on a sibling as not on the element', () => {
        const host = document.body.appendChild(document.createElement('div'));
        const container = host.attachShadow({ mode: 'closed' }).appendChild(document.createElement('div'));
        const element = container.appendChild(document.createElement('button'));
        const sibling = container.appendChild(document.createElement('button'));
        const onElement: boolean[] = [];
        container.addEventListener('pointerdown', (event) => onElement.push(_isElementOnListenerPath(element, event)));

        sibling.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
        element.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));

        expect(onElement).toEqual([false, true]);
        host.remove();
    });

    test('a document listener given no point sees an event from inside a closed host on the element, but not its light child', () => {
        const host = document.body.appendChild(document.createElement('div'));
        const element = host.attachShadow({ mode: 'closed' }).appendChild(document.createElement('button'));
        const lightChild = host.appendChild(document.createElement('span'));
        const onElement: boolean[] = [];
        const listener = (event: Event) => onElement.push(_isElementOnListenerPath(element, event));
        document.addEventListener('pointerdown', listener);
        for (const [target, seen] of [
            [element, [host]],
            [lightChild, [lightChild, host]],
        ] as const) {
            const event = new Event('pointerdown', { bubbles: true, composed: true });
            // a document listener sees a closed root's host in place of the nodes the root holds
            Object.defineProperty(event, 'composedPath', {
                value: () => [...seen, document.body, document.documentElement, document, window],
            });
            target.dispatchEvent(event);
        }
        document.removeEventListener('pointerdown', listener);

        expect(onElement).toEqual([true, false]);
        host.remove();
    });

    test('a window listener sees an event from the element on it, and one from elsewhere not', () => {
        const element = document.body.appendChild(document.createElement('button'));
        const other = document.body.appendChild(document.createElement('button'));
        const onElement: boolean[] = [];
        const listener = (event: Event) => onElement.push(_isElementOnListenerPath(element, event));
        window.addEventListener('pointerdown', listener);
        element.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
        other.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
        window.removeEventListener('pointerdown', listener);

        expect(onElement).toEqual([true, false]);
        element.remove();
        other.remove();
    });

    test('called after its dispatch, it sees the event pass no element, hidden by a closed root or not', () => {
        const host = document.body.appendChild(document.createElement('div'));
        const hidden = host.attachShadow({ mode: 'closed' }).appendChild(document.createElement('button'));
        const element = document.body.appendChild(document.createElement('button'));
        const event = new Event('pointerdown', { bubbles: true, composed: true });
        hidden.dispatchEvent(event);

        expect([hidden, element].map((target) => _isElementOnListenerPath(target, event))).toEqual([false, false]);
        host.remove();
        element.remove();
    });
});
