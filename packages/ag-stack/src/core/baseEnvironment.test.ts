import { BaseEnvironment } from './baseEnvironment';

class Environment extends BaseEnvironment<any, any, any, any, any> {
    protected initVariables(): void {}
    protected getAdditionalCss(): Map<string, string[]> {
        return new Map();
    }
    protected postProcessThemeChange(): void {}
    protected getDefaultTheme(): any {
        return undefined;
    }
    protected themeError(): void {}
    protected shadowRootError(): void {}
    protected varError(): void {}
}

describe('BaseEnvironment instance tagging', () => {
    test.each([undefined, 'open', 'closed'] as const)(
        'claims only its nearest tagged ancestor (shadow root: %s)',
        (shadow) => {
            const outer = new Environment();
            const inner = new Environment();
            const outerRoot = document.createElement('div');
            const innerRoot = document.createElement('div');
            const outerChild = document.createElement('span');
            const innerChild = document.createElement('span');
            (shadow ? outerRoot.attachShadow({ mode: shadow }) : outerRoot).append(outerChild, innerRoot);
            (shadow ? innerRoot.attachShadow({ mode: shadow }) : innerRoot).append(innerChild);

            outer.setInstanceDomData(outerRoot);
            inner.setInstanceDomData(innerRoot);

            expect(outer.isElementInThisInstance(outerChild)).toBe(true);
            expect(outer.isElementInThisInstance(innerChild), 'element of a nested instance').toBe(false);
            expect(inner.isElementInThisInstance(innerChild)).toBe(true);
            expect(outer.isElementInThisInstance(document.createElement('div')), 'untagged element').toBe(false);
        }
    );

    test.each([false, true])('does not claim a detached link (child target: %s)', (childTarget) => {
        const environment = new Environment();
        const root = document.createElement('div');
        const link = document.createElement('a');
        link.href = 'https://www.example.com/items/1';
        const child = document.createElement('span');
        link.append(child);
        root.append(link);
        environment.setInstanceDomData(root);
        const target = childTarget ? child : link;

        expect(environment.isElementInThisInstance(target)).toBe(true);
        link.remove();
        expect(environment.isElementInThisInstance(target)).toBe(false);
    });

    test('does not claim an element in an ordinary document fragment', () => {
        const environment = new Environment();
        const fragment = document.createDocumentFragment();
        const child = document.createElement('span');
        fragment.append(child);

        expect(environment.isElementInThisInstance(child)).toBe(false);
    });
});
