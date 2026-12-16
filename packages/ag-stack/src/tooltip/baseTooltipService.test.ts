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
        'a %s reaches the sources on its path up to the listening container, not above it',
        (type) => {
            const service = new TestTooltipService();
            const outer = document.createElement('div');
            const container = document.createElement('div');
            const target = document.createElement('span');
            outer.append(container);
            container.append(target);
            document.body.append(outer);
            const removeListeners = service.listenIn(container);

            target.dispatchEvent(
                type === 'focusin' ? new FocusEvent(type, { bubbles: true }) : new MouseEvent(type, { bubbles: true })
            );
            removeListeners();
            outer.remove();
            expect(service.read).toEqual([target, container]);
        }
    );
});
