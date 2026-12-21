import type { _ThemeHooks } from './themeHooks';

/** The theme implementation in use when theme='legacy' */
export class LegacyTheme implements _ThemeHooks {
    public readonly _type = 'legacy';
    private readonly mutationObserver: MutationObserver;

    constructor(
        private readonly eRootDiv: HTMLElement,
        onClassesChanged: () => void
    ) {
        this.mutationObserver = new MutationObserver(onClassesChanged);
    }

    public _getCssClasses(): [inheritClass: string, applyClass: string] {
        const themeClasses = new Set<string>();
        // rebuild the observer set every time we call this function, to handle
        // edge cases where the grid is initialised outside the DOM or moved
        this.mutationObserver.disconnect();
        let node = this.eRootDiv.parentElement;
        while (node) {
            if (!node.classList.contains('ag-styled-root')) {
                let isThemeEl = false;
                for (const cls of node.classList) {
                    if (cls.startsWith('ag-theme-')) {
                        isThemeEl = true;
                        themeClasses.add(cls);
                    }
                }
                if (isThemeEl) {
                    this.mutationObserver.observe(node, {
                        attributes: true,
                        attributeFilter: ['class'],
                    });
                }
            }
            node = node.parentElement;
        }
        return ['', [...themeClasses].join(' ')];
    }

    public _stopUse(): void {
        this.mutationObserver.disconnect();
    }
}
