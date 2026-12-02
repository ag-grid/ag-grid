import { AgTabGuardCtrl } from './tabGuardCtrl';

describe('AgTabGuardCtrl', () => {
    let ctrl: AgTabGuardCtrl<any, any, any, any, any>;
    let root: HTMLElement;
    let topGuard: HTMLElement;
    let bottomGuard: HTMLElement;
    let input: HTMLInputElement;
    let setTabIndex: ReturnType<typeof vi.fn<(value?: string) => void>>;

    beforeEach(() => {
        vi.useFakeTimers();
        root = document.createElement('div');
        topGuard = document.createElement('div');
        bottomGuard = document.createElement('div');
        input = document.createElement('input');
        root.append(topGuard, input, bottomGuard);
        document.body.appendChild(root);
        setTabIndex = vi.fn((value?: string) => {
            for (const guard of [topGuard, bottomGuard]) {
                if (value == null) {
                    guard.removeAttribute('tabindex');
                } else {
                    guard.setAttribute('tabindex', value);
                }
            }
        });
        ctrl = new AgTabGuardCtrl({
            comp: { setTabIndex },
            eTopGuard: topGuard,
            eBottomGuard: bottomGuard,
            eFocusableElement: root,
        });
        ctrl.preWireBeans({ eRootDiv: root, gos: { get: () => 0 } });
    });

    afterEach(() => {
        ctrl.destroy();
        root.remove();
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    test('allows a new exit before the previous exit timer runs, without recursively moving between guards', () => {
        topGuard.addEventListener('focus', () => ctrl.forceFocusOutOfContainer());
        bottomGuard.addEventListener('focus', () => ctrl.forceFocusOutOfContainer(true));

        input.focus();
        ctrl.forceFocusOutOfContainer(true);
        expect(document.activeElement).toBe(topGuard);

        input.focus();
        ctrl.forceFocusOutOfContainer();
        expect(document.activeElement).toBe(bottomGuard);

        vi.runAllTimers();
        expect(document.activeElement).toBe(bottomGuard);
    });

    test('does not reactivate guards after destruction', () => {
        ctrl.forceFocusOutOfContainer();
        ctrl.destroy();
        setTabIndex.mockClear();

        vi.runAllTimers();

        expect(setTabIndex).not.toHaveBeenCalled();
    });
});
