import { getMenuItemFromPageName, getNavItemFrameworks } from './getMenuItemFromPageName';

describe('getMenuItemFromPageName', () => {
    test.each([
        {
            menuItems: [],
            pageName: 'something',
            expected: undefined,
        },
        {
            menuItems: [
                {
                    title: 'Overview',
                    path: 'grid-interface',
                },
            ],
            pageName: 'grid-interface',
            expected: {
                title: 'Overview',
                path: 'grid-interface',
            },
        },
        {
            menuItems: [
                {
                    title: 'Other',
                    path: 'other',
                },
                {
                    title: 'Grid Interface',
                    path: 'grid-interface',
                },
            ],
            pageName: 'grid-interface',
            expected: {
                title: 'Grid Interface',
                path: 'grid-interface',
            },
        },
        {
            menuItems: [
                {
                    title: 'Other',
                    path: 'other',
                },
                {
                    title: 'Overview',
                    children: [
                        {
                            title: 'Grid Interface',
                            path: 'grid-interface',
                        },
                    ],
                },
            ],
            pageName: 'grid-interface',
            expected: { title: 'Grid Interface', path: 'grid-interface' },
        },
        {
            menuItems: [
                {
                    title: 'Other',
                    path: 'other',
                },
                {
                    title: 'Overview',
                    children: [
                        {
                            title: 'Grid Interface',
                            path: 'grid-interface',
                        },
                    ],
                },
            ],
            pageName: 'other',
            expected: {
                title: 'Other',
                path: 'other',
            },
        },
        {
            menuItems: [
                {
                    title: 'Other',
                    path: 'other',
                },
                {
                    title: 'Overview',
                    children: [
                        {
                            title: 'Grid Interface',
                            path: 'grid-interface',
                        },
                    ],
                },
            ],
            pageName: 'something-else',
            expected: undefined,
        },
        {
            menuItems: [
                {
                    title: 'Other',
                    path: 'other',
                },
                {
                    title: 'Overview',
                    path: 'overview',
                    children: [
                        {
                            title: 'Grid Interface',
                            path: 'grid-interface',
                        },
                    ],
                },
            ],
            pageName: 'overview',
            expected: {
                title: 'Overview',
                path: 'overview',
                children: [
                    {
                        title: 'Grid Interface',
                        path: 'grid-interface',
                    },
                ],
            },
        },
    ])('returns "$expected" for $pageName in $menuItems', ({ menuItems, pageName, expected }) => {
        expect(getMenuItemFromPageName({ menuItems, pageName })).toEqual(expected);
    });
});

describe('getNavItemFrameworks', () => {
    const menuItems = [
        {
            title: 'Frameworks',
            children: [
                { title: 'React Only', path: 'react-only', frameworks: ['react' as const] },
                { title: 'Everywhere', path: 'everywhere' },
            ],
        },
    ];

    test.each([
        { path: '/react-data-grid/react-only/', expected: ['react'] },
        { path: '/angular-data-grid/everywhere/', expected: undefined },
        { path: '/react-data-grid/not-in-nav/', expected: undefined },
        { path: '/react-data-grid/errors/2/', expected: undefined },
    ])('returns $expected for $path', ({ path, expected }) => {
        expect(getNavItemFrameworks({ menuItems, path })).toEqual(expected);
    });
});
