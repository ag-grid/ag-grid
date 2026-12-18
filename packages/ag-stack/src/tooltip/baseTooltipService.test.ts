import { BaseEventService } from '../events/baseEventService';
import { BaseTooltipService } from './baseTooltipService';
import type { TooltipSourceEntry } from './baseTooltipService';

class TestTooltipService extends BaseTooltipService<any, any, any, any, any, any, any, any> {
    protected createTooltipComp(): void {}

    public override findShowableSource(node: Node): TooltipSourceEntry | undefined {
        return super.findShowableSource(node);
    }

    public getOwnerLocation(): string | undefined {
        return this.owner?.ctrl.getLocation?.();
    }

    public isUnchanged(entry: TooltipSourceEntry, tooltip: any, shownParams: any, shownSourceParams?: any): boolean {
        this.shownSourceParams = shownSourceParams;
        return this.isTooltipUnchanged(entry.ctrl, tooltip, shownParams);
    }

    public readonly read: Node[] = [];

    protected override readSources(node: Node): TooltipSourceEntry | undefined {
        this.read.push(node);
        return super.readSources(node);
    }
}

function source(canShow = true, focusElement?: HTMLElement, location?: string): TooltipSourceEntry {
    const gui = document.createElement('span');
    return {
        nextTooltipSource: undefined,
        nextFocusSource: undefined,
        focused: false,
        focusDescription: undefined,
        dismissed: false,
        refreshing: false,
        ctrl: {
            getGui: () => gui,
            getFocusElement: focusElement ? () => focusElement : undefined,
            getLocation: location ? () => location : undefined,
        },
        getLatestTooltip: () => ({ value: canShow ? 'Tip' : undefined }),
        isAlive: () => true,
    };
}

function focusSourcesOn(element: Node): TooltipSourceEntry[] {
    const sources: TooltipSourceEntry[] = [];
    for (const key of Object.getOwnPropertySymbols(element)) {
        if (key.description !== 'agTooltipFocusSource') {
            continue;
        }
        let entry: TooltipSourceEntry | undefined = Reflect.get(element, key);
        for (; entry; entry = entry.nextFocusSource) {
            sources.push(entry);
        }
    }
    return sources;
}

function sourcesOn(element: Node): TooltipSourceEntry[] {
    const sources: TooltipSourceEntry[] = [];
    for (const key of Object.getOwnPropertySymbols(element)) {
        if (key.description !== 'agTooltipSource') {
            continue;
        }
        let entry: TooltipSourceEntry | undefined = Reflect.get(element, key);
        for (; entry; entry = entry.nextTooltipSource) {
            sources.push(entry);
        }
    }
    return sources;
}

describe('tooltip sources on an element', () => {
    test('are listed latest first, and any of them unregisters without disturbing the rest', () => {
        const service = new TestTooltipService();
        const element = document.createElement('div');
        const [first, second, third, stranger] = [source(), source(), source(), source()];
        service.registerSource(element, first);
        service.registerSource(element, second);
        service.registerSource(element, third);
        expect(sourcesOn(element)).toEqual([third, second, first]);

        service.unregisterSource(element, second);
        expect({ sources: sourcesOn(element), next: second.nextTooltipSource }).toEqual({
            sources: [third, first],
            next: undefined,
        });

        service.unregisterSource(element, first);
        service.unregisterSource(element, stranger);
        expect(sourcesOn(element)).toEqual([third]);

        service.unregisterSource(element, third);
        expect(sourcesOn(element)).toEqual([]);
    });

    test('one destroyed by resolving its tooltip is not showable, and is never asked whether to display it', () => {
        const service = new TestTooltipService();
        const element = document.createElement('div');
        const entry = source();
        let alive = true;
        entry.isAlive = () => alive;
        entry.getLatestTooltip = () => {
            alive = false;
            return { value: 'Tip' };
        };
        const shouldDisplayTooltip = vi.fn(() => true);
        entry.ctrl.shouldDisplayTooltip = shouldDisplayTooltip;
        service.registerSource(element, entry);

        expect({
            showable: service.findShowableSource(element),
            asked: shouldDisplayTooltip.mock.calls.length,
        }).toEqual({
            showable: undefined,
            asked: 0,
        });
    });

    test('the showable one is the latest that can show its tooltip, per instance', () => {
        const [serviceA, serviceB] = [new TestTooltipService(), new TestTooltipService()];
        const element = document.createElement('div');
        const [shown, hidden, other] = [source(true), source(false), source(true)];
        serviceA.registerSource(element, shown);
        serviceA.registerSource(element, hidden);
        serviceB.registerSource(element, other);
        expect([serviceA.findShowableSource(element), serviceB.findShowableSource(element)]).toEqual([shown, other]);

        serviceA.unregisterSource(element, shown);
        expect([serviceA.findShowableSource(element), serviceB.findShowableSource(element)]).toEqual([
            undefined,
            other,
        ]);
    });

    test('sharing a separate focus element, they are linked latest first, and any of them unlinks without disturbing the rest', () => {
        const service = new TestTooltipService();
        const header = document.createElement('div');
        const [first, second, third] = [source(true, header), source(true, header), source(true, header)];
        const elements = [first, second, third].map((entry) => entry.ctrl.getGui());
        service.registerSource(elements[0], first);
        service.registerSource(elements[1], second);
        service.registerSource(elements[2], third);
        expect(focusSourcesOn(header)).toEqual([third, second, first]);

        service.unregisterSource(elements[1], second);
        expect({ sources: focusSourcesOn(header), next: second.nextFocusSource }).toEqual({
            sources: [third, first],
            next: undefined,
        });

        service.unregisterSource(elements[2], third);
        expect(focusSourcesOn(header)).toEqual([first]);

        service.unregisterSource(elements[0], first);
        expect(focusSourcesOn(header)).toEqual([]);
    });
});

describe('an earlier source on the owner element', () => {
    test('takes over only once the later owner has nothing left to show', () => {
        const service = new TestTooltipService();
        const eventSvc = new BaseEventService<any, any, any, any, any>();
        const beans = { gos: { get: () => undefined }, eventSvc, eRootDiv: document.createElement('div') };
        eventSvc.preWireBeans(beans);
        service.preWireBeans(beans);
        const element = document.createElement('div');
        let laterValue: string | undefined = 'Later';
        const earlier = source(true, undefined, 'earlier');
        const later: TooltipSourceEntry = {
            ...source(true, undefined, 'later'),
            getLatestTooltip: () => ({ value: laterValue }),
        };
        service.registerSource(element, earlier);
        service.registerSource(element, later);
        service.prepareToShowTooltip(later, undefined, 10000);
        service.prepareToShowTooltip(earlier, undefined, 10000);
        const keptWhileShowable = service.getOwnerLocation();

        laterValue = undefined;
        service.prepareToShowTooltip(earlier, undefined, 10000);
        expect({ keptWhileShowable, owner: service.getOwnerLocation() }).toEqual({
            keptWhileShowable: 'later',
            owner: 'earlier',
        });
        service.destroy();
    });
});

describe('a container routed by listenIn', () => {
    test('stops reaching the service once its remover runs', () => {
        const service = new TestTooltipService();
        const container = document.createElement('div');
        const handleEvent = vi.spyOn(service, 'handleEvent').mockImplementation(() => {});
        const types = ['mouseenter', 'mouseleave', 'mousemove', 'mousedown', 'keydown', 'click', 'focusin', 'focusout'];
        const dispatchAll = () => {
            for (const type of types) {
                container.dispatchEvent(new Event(type));
            }
        };
        const remove = service.listenIn(container);
        dispatchAll();
        remove();
        dispatchAll();
        expect(handleEvent.mock.calls.map(([event]) => event.type)).toEqual(types);
    });
});

describe('routing', () => {
    test.each(['mousedown', 'focusin'])(
        'a %s reaches each node on its path once, up to the outermost listening container',
        (type) => {
            const service = new TestTooltipService();
            const outer = document.createElement('div');
            const container = document.createElement('div');
            const target = document.createElement('span');
            outer.append(container);
            container.append(target);
            document.body.append(outer);
            const removers = [service.listenIn(container)];
            const route = () => {
                service.read.length = 0;
                target.dispatchEvent(
                    type === 'focusin'
                        ? new FocusEvent(type, { bubbles: true })
                        : new MouseEvent(type, { bubbles: true })
                );
                return [...service.read];
            };

            const alone = route();
            removers.push(service.listenIn(outer));
            const nested = route();
            for (const remove of removers) {
                remove();
            }
            outer.remove();
            expect({ alone, nested }).toEqual({ alone: [target, container], nested: [target, container, outer] });
        }
    );

    test('a container listened to outside the root and later placed inside it routes each node on its path once', () => {
        const service = new TestTooltipService();
        const root = document.createElement('div');
        service.preWireBeans({ eRootDiv: root });
        const container = document.createElement('div');
        const target = document.createElement('span');
        container.append(target);
        const removers = [service.listenOutsideRoot(container)!, service.listenIn(root)];
        root.append(container);
        document.body.append(root);

        target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        for (const remove of removers) {
            remove();
        }
        root.remove();
        expect(service.read).toEqual([target, container, root]);
    });

    test('a focusin heard at a shadow host by an outer container, then at its target by a container in the shadow root, focuses the source on each path once', () => {
        const service = new TestTooltipService();
        const eventSvc = new BaseEventService<any, any, any, any, any>();
        const gos = { get: (key: string) => (key === 'tooltipTrigger' ? 'hoverOrFocus' : undefined) };
        const beans = { gos, eventSvc, eRootDiv: document.createElement('div') };
        eventSvc.preWireBeans(beans);
        service.preWireBeans(beans);
        const outer = document.createElement('div');
        const host = document.createElement('div');
        const inner = document.createElement('div');
        const input = document.createElement('input');
        outer.append(host);
        inner.append(input);
        host.attachShadow({ mode: 'open' }).append(inner);
        document.body.append(outer);
        const [hostSource, inputSource] = [source(), source()];
        service.registerSource(host, hostSource);
        service.registerSource(input, inputSource);
        const setFocused = vi.spyOn(service, 'setFocused');
        // One event object, retargeted to the host for the listener outside the shadow root, as browsers do.
        const event = new FocusEvent('focusin');
        const hear = (target: Node, currentTarget: Node) => {
            Object.defineProperties(event, {
                target: { value: target, configurable: true },
                currentTarget: { value: currentTarget, configurable: true },
            });
            service.handleEvent(event);
        };

        hear(host, outer);
        hear(input, inner);
        hear(input, inner);
        const focusedSources = setFocused.mock.calls.filter(([, focused]) => focused).map(([entry]) => entry);
        outer.remove();
        service.destroy();
        expect(focusedSources).toEqual([hostSource, inputSource]);
    });

    test('a focusin focuses a source whose focus element is the listening container, not one whose focus element is above it', () => {
        const service = new TestTooltipService();
        const eventSvc = new BaseEventService<any, any, any, any, any>();
        const gos = { get: (key: string) => (key === 'tooltipTrigger' ? 'hoverOrFocus' : undefined) };
        const beans = { gos, eventSvc, eRootDiv: document.createElement('div') };
        eventSvc.preWireBeans(beans);
        service.preWireBeans(beans);
        const outer = document.createElement('div');
        const container = document.createElement('div');
        const target = document.createElement('span');
        outer.append(container);
        container.append(target);
        document.body.append(outer);
        const [focusedAtContainer, focusedAbove] = [source(true, container), source(true, outer)];
        service.registerSource(focusedAtContainer.ctrl.getGui(), focusedAtContainer);
        service.registerSource(focusedAbove.ctrl.getGui(), focusedAbove);
        const removeListeners = service.listenIn(container);

        target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        const focused = [focusedAtContainer.focused, focusedAbove.focused];
        removeListeners();
        outer.remove();
        service.destroy();
        expect(focused).toEqual([true, false]);
    });
});
describe('a refreshed tooltip', () => {
    test('is unchanged only while it shows the same value at the same location', () => {
        const service = new TestTooltipService();
        const entry = source(true, undefined, 'cell');
        const shown = { value: 'Tip', location: 'cell' };
        expect([
            service.isUnchanged(entry, { value: 'Tip' }, shown),
            service.isUnchanged(entry, { value: 'Tip', location: 'cellEditor' }, shown),
            service.isUnchanged(entry, { value: 'Other' }, shown),
        ]).toEqual([true, false, false]);
    });

    test('is unchanged only while its source holds exactly the params it was shown with', () => {
        const entry = source(true, undefined, 'cell');
        const service = new TestTooltipService();
        const shown = { value: 'Tip', location: 'cell' };
        const read = (params: Record<string, unknown>, shownSource: Record<string, unknown> = { rowIndex: 1 }) => {
            entry.ctrl.getTooltipParams = () => params;
            return service.isUnchanged(entry, { value: 'Tip' }, shown, shownSource);
        };
        expect([
            read({ rowIndex: 1 }),
            read({ rowIndex: 2 }),
            read({ rowIndex: 1, value: 'Added' }),
            // as many params, all undefined, under other keys
            read({ colId: undefined }, { rowIndex: undefined }),
        ]).toEqual([true, false, false, false]);
    });
});
