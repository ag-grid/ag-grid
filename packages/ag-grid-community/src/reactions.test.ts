import type { ReactionDeclaration } from './reactions';
import { Reactions, namedBitsClass } from './reactions';

const FILTER = { text: ['x'], columns: ['y'] } satisfies ReactionDeclaration<string>;
const SORT = { order: ['z'] } satisfies ReactionDeclaration<string>;
const FIND = { search: ['z'], refresh: ['x'] } satisfies ReactionDeclaration<string>;
const GROUPS = ['first', 'second'] as const;

const newReactions = () => {
    const reactions = new Reactions<string, (typeof GROUPS)[number]>(GROUPS);
    const filter = reactions.add(FILTER, ['first']);
    const sort = reactions.add(SORT, ['second']);
    const find = reactions.add(FIND);
    return { reactions, filter, sort, find };
};

describe('Reactions', () => {
    test('a call fires only the owners its keys reach, each with the reactions its keys fire', () => {
        const { reactions, filter, sort, find } = newReactions();
        const frame = reactions.open();
        reactions.collect(frame, ['w', 'x']);
        const sortFired = sort.take();
        const filterFired = filter.take();
        const findFired = find.take();
        expect(sortFired.order).toBe(false);
        expect({ text: filterFired.text, columns: filterFired.columns }).toEqual({ text: true, columns: false });
        expect({ search: findFired.search, refresh: findFired.refresh }).toEqual({ search: false, refresh: true });
        reactions.close(frame);
    });

    test('collect says whether the frame holds a fired reaction, wherever its key stands among the keys', () => {
        const reactions = newReactions().reactions;
        const collected = [[], ['w'], ['x'], ['w', 'v', 'z']].map((keys) => {
            const frame = reactions.open();
            const fired = reactions.collect(frame, keys);
            reactions.close(frame);
            return fired;
        });
        expect(collected).toEqual([false, false, true, true]);
    });

    test('a changed key named on Object.prototype fires no owner', () => {
        const { reactions, filter, sort, find } = newReactions();
        const frame = reactions.open();
        const fired = reactions.collect(frame, ['constructor', 'toString', 'hasOwnProperty', '__proto__']);
        expect({ fired, filter: filter.fired, sort: sort.fired, find: find.fired }).toEqual({
            fired: false,
            filter: 0,
            sort: 0,
            find: 0,
        });
        reactions.close(frame);
    });

    test('a call fires each owner its keys reach, its first key included, and the groups those owners joined', () => {
        const { reactions, filter, sort, find } = newReactions();
        const frame = reactions.open();
        reactions.collect(frame, ['x', 'y', 'w']);
        expect({
            filter: filter.fired !== 0,
            sort: sort.fired !== 0,
            find: find.fired !== 0,
            first: frame.groups.first,
            second: frame.groups.second,
        }).toEqual({ filter: true, sort: false, find: true, first: true, second: false });
        reactions.close(frame);
    });

    test('an owner whose reactions share a key is told each of them', () => {
        const reactions = new Reactions<string>([]);
        const declaration = { first: ['k'], second: ['k'], other: ['j'] } satisfies ReactionDeclaration<string>;
        const slot = reactions.add(declaration);
        const frame = reactions.open();
        reactions.collect(frame, ['k']);
        const fired = slot.take();
        expect({ first: fired.first, second: fired.second, other: fired.other }).toEqual({
            first: true,
            second: true,
            other: false,
        });
        reactions.close(frame);
    });

    test('a reaction declared null never fires, while the names after it still do', () => {
        const reactions = new Reactions<string>([]);
        const declaration = { absent: null, present: ['x'] } satisfies ReactionDeclaration<string>;
        const slot = reactions.add(declaration);
        const frame = reactions.open();
        reactions.collect(frame, ['x']);
        const fired = slot.take();
        expect({ absent: fired.absent, present: fired.present }).toEqual({ absent: false, present: true });
        reactions.close(frame);
    });

    test('a nested call sees only its own reactions, and gives the outer call its own back as it closes', () => {
        const { reactions, filter, find } = newReactions();
        const outer = reactions.open();
        reactions.collect(outer, ['x']);
        const outerView = filter.take();
        const inner = reactions.open();
        reactions.collect(inner, ['y']);
        const innerFind = find.fired !== 0;
        const innerGroups = { first: inner.groups.first, second: inner.groups.second };
        const innerView = filter.take();
        const innerValues = { text: innerView.text, columns: innerView.columns };
        reactions.close(inner);
        const findAfter = () => {
            const view = find.take();
            return { search: view.search, refresh: view.refresh };
        };
        expect({
            innerFind,
            innerGroups,
            innerValues,
            outerAfter: { text: outerView.text, columns: outerView.columns },
            outerFind: findAfter(),
            outerFirst: outer.groups.first,
        }).toEqual({
            innerFind: false,
            innerGroups: { first: true, second: false },
            innerValues: { text: false, columns: true },
            outerAfter: { text: true, columns: false },
            outerFind: { search: false, refresh: true },
            outerFirst: true,
        });
        reactions.close(outer);
        expect(reactions.open()).toBe(outer);
        reactions.close(outer);
    });

    test('an owner reached again in the same call, taken, taken as bits or not, keeps its reactions through a nested call', () => {
        const { reactions, filter } = newReactions();
        const read = () => {
            const view = filter.take();
            return { text: view.text, columns: view.columns };
        };
        const nestedCall = () => reactions.close(reactions.open());
        const untaken = reactions.open();
        reactions.collect(untaken, ['x']);
        reactions.collect(untaken, ['y']);
        nestedCall();
        const untakenRead = read();
        reactions.close(untaken);
        const taken = reactions.open();
        reactions.collect(taken, ['x']);
        const firstRead = read();
        reactions.collect(taken, ['y']);
        nestedCall();
        const secondRead = read();
        reactions.close(taken);
        const masked = reactions.open();
        reactions.collect(masked, ['x']);
        const maskRead = filter.takeMask();
        reactions.collect(masked, ['y']);
        nestedCall();
        const afterMaskRead = read();
        reactions.close(masked);
        expect({ untakenRead, firstRead, secondRead, maskRead, afterMaskRead }).toEqual({
            untakenRead: { text: true, columns: true },
            firstRead: { text: true, columns: false },
            secondRead: { text: false, columns: true },
            maskRead: 1,
            afterMaskRead: { text: false, columns: true },
        });
    });

    test('an owner taken in full is listed once through nested calls, and afresh by the next call', () => {
        const { reactions, filter, find } = newReactions();
        const nestedCall = () => reactions.close(reactions.open());
        const outer = reactions.open();
        reactions.collect(outer, ['x']);
        filter.take();
        find.takeMask();
        nestedCall();
        reactions.collect(outer, ['y', 'z']);
        nestedCall();
        const filterView = filter.take();
        const later = {
            filter: { text: filterView.text, columns: filterView.columns },
            find: find.takeMask(),
        };
        reactions.close(outer);
        const taken = reactions.open();
        reactions.collect(taken, ['x']);
        filter.take();
        reactions.close(taken);
        const next = reactions.open();
        reactions.collect(next, ['x']);
        const nextFirst = next.groups.first;
        reactions.close(next);
        expect({ ...later, nextFirst }).toEqual({
            filter: { text: false, columns: true },
            find: 0b01,
            nextFirst: true,
        });
    });

    test("a call's groups are those of the owners it fired, an owner in no group adding none", () => {
        const reactions = newReactions().reactions;
        const groupsOf = (keys: string[]) => {
            const frame = reactions.open();
            reactions.collect(frame, keys);
            const groups = { first: frame.groups.first, second: frame.groups.second };
            reactions.close(frame);
            return groups;
        };
        const ungrouped = new Reactions<string, (typeof GROUPS)[number]>(GROUPS);
        ungrouped.add({ alone: ['k'] });
        const frame = ungrouped.open();
        ungrouped.collect(frame, ['k']);
        const alone = { first: frame.groups.first, second: frame.groups.second };
        ungrouped.close(frame);
        expect({ sortAndFind: groupsOf(['z']), alone }).toEqual({
            sortAndFind: { first: false, second: true },
            alone: { first: false, second: false },
        });
    });

    test('a nested call gives each outer owner back both what it took and what it has not', () => {
        const { reactions, filter, sort, find } = newReactions();
        const outer = reactions.open();
        reactions.collect(outer, ['x']);
        const findTaken = find.take();
        reactions.collect(outer, ['z']);
        reactions.close(reactions.open());
        const findTakenValues = { search: findTaken.search, refresh: findTaken.refresh };
        const findLater = find.take();
        const filterLater = filter.take();
        const sortLater = sort.take();
        expect({
            findTaken: findTakenValues,
            findLater: { search: findLater.search, refresh: findLater.refresh },
            filterLater: { text: filterLater.text, columns: filterLater.columns },
            sortLater: sortLater.order,
        }).toEqual({
            findTaken: { search: false, refresh: true },
            findLater: { search: true, refresh: false },
            filterLater: { text: true, columns: false },
            sortLater: true,
        });
        reactions.close(outer);
    });

    test('close clears the call and its groups for the next one, which reuses its frame and views', () => {
        const { reactions, filter, find } = newReactions();
        const first = reactions.open();
        reactions.collect(first, ['x', 'y']);
        const firstView = filter.take();
        reactions.close(first);
        const cleared = {
            filter: filter.fired !== 0,
            find: find.fired !== 0,
            text: firstView.text,
            first: first.groups.first,
        };
        const second = reactions.open();
        reactions.collect(second, ['y']);
        const secondView = filter.take();
        const findView = find.take();
        expect({
            same: second === first,
            cleared,
            sameView: secondView === firstView,
            text: secondView.text,
            columns: secondView.columns,
            find: { search: findView.search, refresh: findView.refresh },
        }).toEqual({
            same: true,
            cleared: { filter: false, find: false, text: false, first: false },
            sameView: true,
            text: false,
            columns: true,
            find: { search: false, refresh: false },
        });
        reactions.close(second);
    });

    test('take tells the owner once, a second take gives none; takeMask gives bit i for name i', () => {
        const { reactions, filter, find } = newReactions();
        const frame = reactions.open();
        reactions.collect(frame, ['x', 'y']);
        const taken = filter.take();
        const values = { text: taken.text, columns: taken.columns, fired: filter.fired !== 0 };
        const again = filter.take();
        expect({
            values,
            again: { text: again.text, columns: again.columns },
            bits: find.takeMask(),
            againBits: find.takeMask(),
        }).toEqual({
            values: { text: true, columns: true, fired: false },
            again: { text: false, columns: false },
            bits: 0b10,
            againBits: 0,
        });
        reactions.close(frame);
    });

    test('grids sharing a declaration share its views prototype, another declaration of the same names gets its own', () => {
        const prototypes = [newReactions(), newReactions()].map(({ reactions, filter }) => {
            const frame = reactions.open();
            reactions.collect(frame, ['x']);
            const view = filter.take();
            reactions.close(frame);
            return Object.getPrototypeOf(view);
        });
        const other = new Reactions<string>([]);
        const slot = other.add({ text: ['x'], columns: ['y'] });
        const frame = other.open();
        other.collect(frame, ['x']);
        const otherView = slot.take();
        other.close(frame);
        expect({
            shared: prototypes[0] === prototypes[1],
            other: Object.getPrototypeOf(otherView) === prototypes[0],
        }).toEqual({
            shared: true,
            other: false,
        });
    });

    test('named bits set and clear each name alone, and read back through _bits as name i at bit i', () => {
        const Changes = namedBitsClass<{ first: unknown; second: unknown; third: unknown }>([
            'first',
            'second',
            'third',
        ]);
        const changes = new Changes();
        const steps = [{ ...changes, first: changes.first, second: changes.second, third: changes.third }];
        changes.third = true;
        changes.first = true;
        changes.first = true;
        steps.push({ ...changes, first: changes.first, second: changes.second, third: changes.third });
        changes.third = false;
        steps.push({ ...changes, first: changes.first, second: changes.second, third: changes.third });
        expect(steps).toEqual([
            { _bits: 0, first: false, second: false, third: false },
            { _bits: 0b101, first: true, second: false, third: true },
            { _bits: 0b001, first: true, second: false, third: false },
        ]);
    });
});
