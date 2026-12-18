import { describe, expect, test } from 'vitest';

import type { IEnvironment } from '../interfaces/iEnvironment';
import { _initStyledRoot } from './styledRoot';

function createEnvironment() {
    const log: string[] = [];
    let routed = 0;
    let themed = 0;
    const env: IEnvironment = {
        beanName: 'environment',
        addGlobalCSS: () => {},
        getDefaultListItemHeight: () => 20,
        getStyledRootClasses: () => ['inherit', 'apply', 'ag-ltr'],
        onThemeChanged: () => {
            ++themed;
            return () => {
                --themed;
                log.push('theme listener removed');
            };
        },
        addDetachedRoot: (element) => {
            ++routed;
            log.push(element.isConnected ? 'routed attached' : 'routed detached');
            return () => {
                --routed;
                log.push('route removed');
            };
        },
        setInstanceDomData: () => {},
        isElementInThisInstance: () => true,
    };
    return { env, log, live: () => ({ routed, themed }) };
}

describe('a styled root mounted on a parent', () => {
    test('is routed once attached, and its destroy removes its route and theme listener', () => {
        const { env, log, live } = createEnvironment();
        const parent = document.createElement('div');
        document.body.appendChild(parent);
        const destroy = _initStyledRoot(env, parent, document.createElement('span'));
        const mounted = { log: [...log], live: live() };
        destroy();
        parent.remove();
        expect({ mounted, destroyed: live(), attached: parent.childElementCount }).toEqual({
            mounted: { log: ['routed attached'], live: { routed: 1, themed: 1 } },
            destroyed: { routed: 0, themed: 0 },
            attached: 0,
        });
    });

    test('without tooltip sources is never routed, and its destroy removes its theme listener', () => {
        const { env, log, live } = createEnvironment();
        const parent = document.createElement('div');
        const destroy = _initStyledRoot(env, parent, document.createElement('span'), true);
        destroy();
        expect({ log, live: live() }).toEqual({ log: ['theme listener removed'], live: { routed: 0, themed: 0 } });
    });
});
