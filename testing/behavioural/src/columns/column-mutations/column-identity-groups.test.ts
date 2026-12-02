import { waitFor } from '@testing-library/dom';
import { TestGridsManager, asyncSetTimeout } from 'ag-test-utils';
import { vi } from 'vitest';

import { ClientSideRowModelModule, getGridElement } from 'ag-grid-community';
import type { ColDef, ColGroupDef, GridApi, ProvidedColumnGroup } from 'ag-grid-community';

describe('Column identity & id allocation', () => {
    const gridsManager = new TestGridsManager({
        modules: [ClientSideRowModelModule],
    });

    afterEach(() => {
        gridsManager.reset();
        vi.restoreAllMocks();
    });
    describe('column groups without groupId across a columnDefs update', () => {
        // Each call builds fresh definition objects, as a framework wrapper or a re-render does.
        const leaf = (field: string, extra: Partial<ColDef> = {}): ColDef => ({ field, ...extra });
        const plainDefs = (): (ColDef | ColGroupDef)[] => [
            leaf('a'),
            { headerName: 'G', children: [leaf('c'), leaf('d')] },
        ];
        const groupDefs = (groupExtra: Partial<ColGroupDef>, ...children: ColDef[]): (ColDef | ColGroupDef)[] => [
            leaf('a'),
            { headerName: 'G', children, ...groupExtra },
        ];
        const expandableDefs = (name = 'G') =>
            groupDefs({ headerName: name }, leaf('c'), leaf('d', { columnGroupShow: 'open' }));
        const provided = (api: GridApi, colId: string) => api.getColumn(colId)!.getOriginalParent()!;
        const displayed = (api: GridApi, colId: string) => api.getColumn(colId)!.getParent()!;
        const leafIds = (group: ProvidedColumnGroup) => group.getLeafColumns().map((col) => col.getColId());
        const headerGroupCells = (api: GridApi) =>
            Array.from(
                getGridElement(api)!.querySelectorAll<HTMLElement>(
                    '.ag-header-group-cell:not(.ag-header-group-cell-no-group)'
                )
            );
        const update = async (api: GridApi, columnDefs: (ColDef | ColGroupDef)[]) => {
            api.setGridOption('columnDefs', columnDefs);
            await asyncSetTimeout(0);
        };
        const createAndRender = async (columnDefs: (ColDef | ColGroupDef)[], groupCells = 1) => {
            const api = gridsManager.createGrid('myGrid', { columnDefs });
            await waitFor(() => expect(headerGroupCells(api).length).toBe(groupCells), { timeout: 1000 });
            return api;
        };
        const everyGroup = (api: GridApi) => {
            const groups = new Set<ProvidedColumnGroup>();
            for (const col of api.getColumns()!) {
                for (let parent = col.getOriginalParent(); parent !== null; parent = parent.getOriginalParent()) {
                    groups.add(parent);
                }
            }
            return [...groups];
        };

        test('a group keeps its instance, display group, id and header group cell through an equal update, and holds a child added next', async () => {
            const api = await createAndRender(plainDefs());
            const providedBefore = provided(api, 'c');
            const displayedBefore = displayed(api, 'c');
            const idBefore = providedBefore.getGroupId();
            const cellBefore = headerGroupCells(api)[0];

            await update(api, plainDefs());

            expect([provided(api, 'c') === providedBefore, provided(api, 'd') === providedBefore]).toEqual([
                true,
                true,
            ]);
            expect(displayed(api, 'c') === displayedBefore).toBe(true);
            expect(provided(api, 'c').getGroupId()).toBe(idBefore);
            expect(headerGroupCells(api).map((cell) => cell === cellBefore)).toEqual([true]);

            await update(api, groupDefs({}, leaf('c'), leaf('d'), leaf('e')));

            expect(provided(api, 'c') === providedBefore).toBe(true);
            expect(displayed(api, 'c') === displayedBefore).toBe(true);
            expect(leafIds(provided(api, 'c'))).toEqual(['c', 'd', 'e']);
        });

        test('an open group stays the same group and expanded through an equal update, raising no columnGroupOpened, then through a rename, its header cell renamed', async () => {
            const api = await createAndRender(expandableDefs());
            const groupBefore = provided(api, 'c');
            api.setColumnGroupOpened(groupBefore.getGroupId(), true);
            await asyncSetTimeout(0);
            expect(groupBefore.isExpanded()).toBe(true);
            const opened = vi.fn();
            api.addEventListener('columnGroupOpened', opened);

            await update(api, expandableDefs());

            expect(provided(api, 'c') === groupBefore).toBe(true);
            expect(provided(api, 'c').isExpanded()).toBe(true);
            expect(opened).not.toHaveBeenCalled();

            await update(api, expandableDefs('H'));

            expect({
                same: provided(api, 'c') === groupBefore,
                open: provided(api, 'c').isExpanded(),
                cells: headerGroupCells(api).map((cell) => cell.textContent?.trim()),
            }).toEqual({ same: true, open: true, cells: ['H'] });
        });

        test('a group with or without groupId stays the same group when its definition sets a property to undefined or null, or drops one', async () => {
            const kept: boolean[][] = [];
            for (const groupId of [undefined, 'g']) {
                const defs = (extra: Partial<ColGroupDef>): (ColDef | ColGroupDef)[] => [
                    leaf('a'),
                    { groupId, children: [leaf('c'), leaf('d')], ...extra },
                ];
                const api = await createAndRender(defs({}));
                const groupBefore = provided(api, 'c');
                const keptHere: boolean[] = [];
                for (const extra of [
                    { headerName: undefined },
                    { marryChildren: undefined },
                    JSON.parse('{ "marryChildren": null }'),
                    {},
                ]) {
                    await update(api, defs(extra));
                    keptHere.push(provided(api, 'c') === groupBefore);
                }
                kept.push(keptHere);
                api.destroy();
            }

            expect(kept).toEqual([
                [true, true, true, true],
                [true, true, true, true],
            ]);
        });

        test('a group given marryChildren is a new group, and so is one that drops it', async () => {
            const api = await createAndRender(plainDefs());
            const groupBefore = provided(api, 'c');

            await update(api, groupDefs({ marryChildren: true }, leaf('c'), leaf('d')));
            const married = provided(api, 'c');
            await update(api, groupDefs({}, leaf('c'), leaf('d')));

            expect([married === groupBefore, provided(api, 'c') === married]).toEqual([false, false]);
        });

        test('two groups swapped each keep their instance with their header', async () => {
            const defs = (swapped: boolean): (ColDef | ColGroupDef)[] => {
                const first: ColGroupDef = { headerName: 'G1', children: [leaf('c')] };
                const second: ColGroupDef = { headerName: 'G2', children: [leaf('d')] };
                return swapped ? [second, first] : [first, second];
            };
            const api = await createAndRender(defs(false), 2);
            const g1 = provided(api, 'c');
            const g2 = provided(api, 'd');
            const g1Displayed = displayed(api, 'c');
            const g2Displayed = displayed(api, 'd');
            expect(g1 === g2).toBe(false);

            await update(api, defs(true));

            expect([provided(api, 'c') === g1, provided(api, 'd') === g2]).toEqual([true, true]);
            expect([displayed(api, 'c') === g1Displayed, displayed(api, 'd') === g2Displayed]).toEqual([true, true]);
            expect(api.getColumns()!.map((col) => col.getColId())).toEqual(['d', 'c']);
        });

        test('a group inserted before a kept group leaves it kept, and no two groups share an id', async () => {
            const api = await createAndRender(plainDefs());
            const providedBefore = provided(api, 'c');
            const displayedBefore = displayed(api, 'c');

            await update(api, [
                leaf('a'),
                { headerName: 'N', children: [leaf('e')] },
                { headerName: 'G', children: [leaf('c'), leaf('d')] },
            ]);

            expect(provided(api, 'c') === providedBefore).toBe(true);
            expect(displayed(api, 'c') === displayedBefore).toBe(true);
            const groups = everyGroup(api).filter((group) => !group.isPadding()); // padding has no lookup by id
            const ids = groups.map((group) => group.getGroupId());
            expect(ids).toEqual([...new Set(ids)]);
            expect(groups.map((group) => api.getProvidedColumnGroup(group.getGroupId()) === group)).toEqual(
                groups.map(() => true)
            );
            expect(
                groups.map((group) => {
                    const shown = api.getColumn(group.getLeafColumns()[0].getColId())!.getParent();
                    for (let up = shown; up !== null; up = up.getParent()) {
                        if (up.getProvidedColumnGroup() === group) {
                            return api.getColumnGroup(group.getGroupId(), up.getPartId()) === up;
                        }
                    }
                    return false;
                })
            ).toEqual(groups.map(() => true));
        });

        test('nested groups without groupId both keep their instances', async () => {
            const defs = (): (ColDef | ColGroupDef)[] => [
                { headerName: 'Outer', children: [{ headerName: 'Inner', children: [leaf('c')] }] },
            ];
            const api = await createAndRender(defs(), 2);
            const inner = provided(api, 'c');
            const outer = inner.getOriginalParent()!;
            const innerDisplayed = displayed(api, 'c');
            const outerDisplayed = innerDisplayed.getParent()!;

            await update(api, defs());

            const innerAfter = provided(api, 'c');
            expect([innerAfter === inner, innerAfter.getOriginalParent() === outer]).toEqual([true, true]);
            expect([
                displayed(api, 'c') === innerDisplayed,
                displayed(api, 'c').getParent() === outerDisplayed,
            ]).toEqual([true, true]);
        });

        test('a renamed group takes the open state of the old group holding most of its columns', async () => {
            const api = await createAndRender(
                [
                    { headerName: 'G', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] },
                    { headerName: 'H', children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })] },
                ],
                2
            );
            api.setColumnGroupOpened(provided(api, 'e').getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [
                { headerName: 'K', children: [leaf('c'), leaf('e'), leaf('f', { columnGroupShow: 'open' })] },
            ]);

            expect(provided(api, 'c').isExpanded()).toBe(true);
        });

        test('a renamed group takes the open state of the innermost old group holding as many of its columns', async () => {
            const api = await createAndRender(
                [
                    {
                        headerName: 'P',
                        children: [{ headerName: 'G', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] }],
                    },
                ],
                2
            );
            api.setColumnGroupOpened(provided(api, 'c').getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [{ headerName: 'K', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] }]);

            expect(provided(api, 'c').isExpanded()).toBe(true);
        });

        test('groups whose columns swap keep their open state with their header', async () => {
            const api = await createAndRender(
                [
                    { headerName: 'G', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] },
                    { headerName: 'H', children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })] },
                ],
                2
            );
            const g = provided(api, 'c');
            const h = provided(api, 'e');
            api.setColumnGroupOpened(g.getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [
                { headerName: 'G', children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })] },
                { headerName: 'H', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] },
            ]);

            expect([provided(api, 'e') === g, provided(api, 'c') === h]).toEqual([true, true]);
            expect([provided(api, 'e').isExpanded(), provided(api, 'c').isExpanded()]).toEqual([true, false]);
        });

        test('a group definition object given twice keeps each of its groups', async () => {
            const g: ColGroupDef = { headerName: 'G', children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] };
            const api = await createAndRender([g, g], 2);
            const groups = api.getColumns()!.map((col) => col.getOriginalParent());
            api.setColumnGroupOpened(groups[0]!.getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [g, g]);

            expect(api.getColumns()!.map((col, i) => col.getOriginalParent() === groups[i])).toEqual([
                true,
                true,
                true,
                true,
            ]);
            expect([groups[0]!.isExpanded(), groups[2]!.isExpanded()]).toEqual([true, false]);
        });

        test('a group takes the open state of the same-header group holding most of its columns', async () => {
            const api = await createAndRender(
                [
                    { headerName: 'G', children: [leaf('a'), leaf('a2', { columnGroupShow: 'open' })] },
                    { headerName: 'G', children: [leaf('b'), leaf('b2', { columnGroupShow: 'open' })] },
                    { headerName: 'H', children: [leaf('c'), leaf('d'), leaf('e')] },
                ],
                3
            );
            api.setColumnGroupOpened(provided(api, 'b').getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [
                {
                    headerName: 'G',
                    children: [leaf('b'), leaf('b2', { columnGroupShow: 'open' }), leaf('c'), leaf('d'), leaf('e')],
                },
                leaf('a'),
            ]);

            expect(provided(api, 'b').isExpanded()).toBe(true);
        });

        test('a group given again as the same object keeps its group among groups of the same headerName', async () => {
            const first: ColGroupDef = {
                headerName: 'X',
                children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })],
            };
            const second: ColGroupDef = {
                headerName: 'X',
                children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })],
            };
            const api = await createAndRender([first, second], 2);
            const secondBefore = provided(api, 'e');
            api.setColumnGroupOpened(secondBefore.getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [second, first]);

            expect(provided(api, 'e') === secondBefore).toBe(true);
            expect([provided(api, 'e').isExpanded(), provided(api, 'c').isExpanded()]).toEqual([true, false]);
        });

        test('a group definition object edited in place keeps its group and open state, whatever headerName and columns it now has, also beside one of the same headerName', async () => {
            const open = { columnGroupShow: 'open' } as const;
            const first: ColGroupDef = { headerName: 'P', children: [leaf('a'), leaf('a2', open)] };
            const second: ColGroupDef = { headerName: 'Q', children: [leaf('b'), leaf('b2', open)] };
            // Same headerName before and after: only the definition object tells these two groups apart.
            const third: ColGroupDef = { headerName: 'A', children: [leaf('c'), leaf('c2', open)] };
            const fourth: ColGroupDef = { headerName: 'A', children: [leaf('d'), leaf('d2', open)] };
            const api = await createAndRender([first, second, third, fourth], 4);
            const firstBefore = provided(api, 'a');
            const secondBefore = provided(api, 'b');
            const thirdBefore = provided(api, 'c');
            const fourthBefore = provided(api, 'd');
            api.setColumnGroupOpened(firstBefore.getGroupId(), true);
            api.setColumnGroupOpened(thirdBefore.getGroupId(), true);
            await asyncSetTimeout(0);

            first.headerName = 'Q';
            first.children = [leaf('b'), leaf('b2', open)];
            second.headerName = 'P';
            second.children = [leaf('a'), leaf('a2', open)];
            third.children = [leaf('d'), leaf('d2', open)];
            fourth.children = [leaf('c'), leaf('c2', open)];
            await update(api, [first, second, third, fourth]);

            expect({
                firstKept: provided(api, 'b') === firstBefore,
                secondKept: provided(api, 'a') === secondBefore,
                thirdKept: provided(api, 'd') === thirdBefore,
                fourthKept: provided(api, 'c') === fourthBefore,
                open: ['b', 'a', 'd', 'c'].map((colId) => provided(api, colId).isExpanded()),
            }).toEqual({
                firstKept: true,
                secondKept: true,
                thirdKept: true,
                fourthKept: true,
                open: [true, false, true, false],
            });
        });

        test('a group whose headerName comes from defaultColGroupDef is kept by an equal update and matches no group by that headerName', async () => {
            const unnamed = (): ColGroupDef => ({ children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] });
            const named = (): ColGroupDef => ({
                headerName: 'D',
                children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })],
            });
            const api = gridsManager.createGrid('myGrid', {
                defaultColGroupDef: { headerName: 'D' },
                columnDefs: [unnamed(), named()],
            });
            const unnamedBefore = provided(api, 'c');
            const namedBefore = provided(api, 'e');
            expect(unnamedBefore.getColGroupDef()!.headerName).toBe('D');
            api.setColumnGroupOpened(namedBefore.getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [unnamed(), named()]);

            expect([provided(api, 'c') === unnamedBefore, provided(api, 'e') === namedBefore]).toEqual([true, true]);

            await update(api, [named()]);

            expect(provided(api, 'e') === namedBefore).toBe(true);
            expect(provided(api, 'e').isExpanded()).toBe(true);
        });

        test('a group kept by an equal update is kept with a defaultColGroupDef setting what its definition does not', async () => {
            const defs = () => groupDefs({}, leaf('c'), leaf('d', { columnGroupShow: 'open' }));
            const api = gridsManager.createGrid('myGrid', {
                defaultColGroupDef: { headerClass: 'from-default' },
                columnDefs: defs(),
            });
            const groupBefore = provided(api, 'c');
            expect(groupBefore.getColGroupDef()!.headerClass).toBe('from-default');

            await update(api, defs());

            expect(provided(api, 'c') === groupBefore).toBe(true);
        });

        test('a new group of the headerName defaultColGroupDef gives takes the old group of that headerName, not one given it by default', async () => {
            const unnamed = (): ColGroupDef => ({ children: [leaf('c'), leaf('d', { columnGroupShow: 'open' })] });
            const named = (): ColGroupDef => ({
                headerName: 'D',
                children: [leaf('e'), leaf('f', { columnGroupShow: 'open' })],
            });
            const api = gridsManager.createGrid('myGrid', {
                defaultColGroupDef: { headerName: 'D' },
                columnDefs: [unnamed(), named()],
            });
            const unnamedBefore = provided(api, 'c');
            const namedBefore = provided(api, 'e');
            api.setColumnGroupOpened(namedBefore.getGroupId(), true);
            await asyncSetTimeout(0);

            // none of the old columns: only the headerName pairs the new group
            await update(api, [{ headerName: 'D', children: [leaf('g'), leaf('h', { columnGroupShow: 'open' })] }]);

            const group = provided(api, 'g');
            expect([group === namedBefore, group === unnamedBefore, group.isExpanded()]).toEqual([true, false, true]);
        });

        test('new groups of one headerName holding none of the old columns take the old groups of that headerName in definition order', async () => {
            const sameHeader = (first: string, second: string): ColGroupDef => ({
                headerName: 'H',
                children: [leaf(first), leaf(second, { columnGroupShow: 'open' })],
            });
            const api = gridsManager.createGrid('myGrid', { columnDefs: [sameHeader('a', 'b'), sameHeader('c', 'd')] });
            const firstBefore = provided(api, 'a');
            const secondBefore = provided(api, 'c');
            api.setColumnGroupOpened(firstBefore.getGroupId(), true);
            await asyncSetTimeout(0);

            await update(api, [sameHeader('e', 'f'), sameHeader('g', 'h')]);

            const first = provided(api, 'e');
            const second = provided(api, 'g');
            expect([first === firstBefore, second === secondBefore, first.isExpanded(), second.isExpanded()]).toEqual([
                true,
                true,
                true,
                false,
            ]);
        });

        test('a group wrapped in a new group keeps its group', async () => {
            const inner = (): ColGroupDef => ({ headerName: 'G', children: [leaf('c'), leaf('d')] });
            const api = await createAndRender([inner()]);
            const groupBefore = provided(api, 'c');

            await update(api, [{ headerName: 'P', children: [inner()] }]);

            expect(provided(api, 'c') === groupBefore).toBe(true);
            expect(provided(api, 'c').getOriginalParent() === groupBefore).toBe(false);
        });

        test('a group is kept when the group beside it, which has a groupId, changes its headerName', async () => {
            const defs = (name: string): (ColDef | ColGroupDef)[] => [
                { headerName: 'G', children: [leaf('c'), leaf('d')] },
                { groupId: 'x', headerName: name, children: [leaf('e')] },
            ];
            const api = await createAndRender(defs('X'), 2);
            const groupBefore = provided(api, 'c');
            const displayedBefore = displayed(api, 'c');

            await update(api, defs('Y'));

            expect(provided(api, 'c') === groupBefore).toBe(true);
            expect(displayed(api, 'c') === displayedBefore).toBe(true);
        });
        describe('which old group a group without groupId takes', () => {
            // the nearest group above a column that is not padding
            const groupAbove = (api: GridApi, colId: string) => {
                let group = api.getColumn(colId)!.getOriginalParent();
                while (group?.isPadding()) {
                    group = group.getOriginalParent();
                }
                return group!;
            };
            const group = (headerName: string, ...children: (ColDef | ColGroupDef)[]): ColGroupDef => ({
                headerName,
                children,
            });

            test('a renamed group takes the old group holding its one matched column, also through padding', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [group('O', group('I', leaf('c'))), group('G', leaf('a')), group('H', leaf('b'))],
                });
                const h = groupAbove(api, 'b');

                await update(api, [group('O', group('I', leaf('c'))), group('K', leaf('b'))]);

                expect(groupAbove(api, 'b') === h).toBe(true);
            });

            test('a renamed group takes the old group of its own columns, not one of the column after it, and of old groups holding as many the innermost', async () => {
                const defs = () => [group('G', leaf('a')), group('O', group('K', leaf('b')))];
                const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
                const g = groupAbove(api, 'a');

                await update(api, [group('H', leaf('a')), leaf('b')]);

                expect(groupAbove(api, 'a') === g).toBe(true);

                await update(api, defs());
                const k = groupAbove(api, 'b');
                await update(api, [group('N', leaf('a'), leaf('b'))]);

                expect(groupAbove(api, 'a') === k).toBe(true);
            });

            test("a renamed group takes the old group holding most of its columns, not a deeper one holding fewer, and of old groups as deep holding as many the first in the definitions' order", async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [group('G', leaf('a'), leaf('b')), group('P', group('K', leaf('c')))],
                });
                const g = groupAbove(api, 'a');

                await update(api, [group('N', leaf('a'), leaf('b'), leaf('c'))]);

                expect(groupAbove(api, 'a') === g).toBe(true);

                await update(api, [group('G', leaf('a')), group('H', leaf('b'))]);
                const first = groupAbove(api, 'a');
                const second = groupAbove(api, 'b');
                await update(api, [group('M', leaf('a'), leaf('b'))]);

                expect([groupAbove(api, 'a') === first, groupAbove(api, 'a') === second]).toEqual([true, false]);
            });

            test('a renamed outer group takes the old group of its other columns, the old group of its inner group being taken by it', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [group('I', leaf('a'), leaf('b')), group('O', leaf('c')), group('K', leaf('d'))],
                });
                const i = groupAbove(api, 'a');
                const o = groupAbove(api, 'c');

                await update(api, [group('X', group('Y', leaf('a'), leaf('b')), leaf('c'))]);

                expect([groupAbove(api, 'a') === i, groupAbove(api, 'c') === o]).toEqual([true, true]);
            });

            test('a group of a headerName holding no old column takes the first old group of that headerName left after the others chose', async () => {
                const api = gridsManager.createGrid('myGrid', {
                    columnDefs: [
                        group('G', leaf('a')),
                        group('G', leaf('b')),
                        group('H', leaf('x')),
                        group('G', leaf('d')),
                    ],
                });
                const secondG = groupAbove(api, 'b');

                await update(api, [group('G', leaf('a')), group('G', leaf('c')), group('G', leaf('d'))]);

                expect(groupAbove(api, 'c') === secondG).toBe(true);
            });

            test('groups matching none by headerName or columns take the old groups left by position, when as many are left on each side', async () => {
                const defs = () => [group('G', leaf('a')), group('H', leaf('b'))];
                const api = gridsManager.createGrid('myGrid', { columnDefs: defs() });
                const [g, h] = [groupAbove(api, 'a'), groupAbove(api, 'b')];

                await update(api, [group('G', leaf('a')), group('K', leaf('c'))]);

                expect([groupAbove(api, 'a') === g, groupAbove(api, 'c') === h]).toEqual([true, true]);

                await update(api, defs());
                await update(api, [group('K', leaf('c')), group('L', leaf('e'))]);

                expect([groupAbove(api, 'c') === g, groupAbove(api, 'e') === h]).toEqual([true, true]);

                await update(api, defs());
                await update(api, [group('K', leaf('c'))]);

                expect([groupAbove(api, 'c') === g, groupAbove(api, 'c') === h]).toEqual([false, false]);
            });
        });
    });
});
