import type { GridOptions } from './entities/gridOptions';

/** An owner's reactions by name, each fired by a change to any of its keys; at most 32, the bits of a number. */
export type ReactionDeclaration<K> = { readonly [name: string]: readonly K[] | null | undefined } & {
    readonly _bits?: never;
};

/** An owner's reactions by name, told to it as {@link FiredReactions}; one declared null never fires.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type GridOptionReactions = ReactionDeclaration<keyof GridOptions>;

/** An owner's reactions one call fired, by name; valid only during that call.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export type FiredReactions<D> = { readonly [N in keyof D]: boolean };

/** A boolean per name of `D`, held as the bits of one number, name i being bit i: `_bits` reads or clears them all. */
export type NamedBits<D> = { [N in keyof D]: boolean } & { _bits: number };

/** An owner's place in the calls: what the open call fired of its reactions, taken by name.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class ReactionSlot<D = unknown> {
    /** The reactions the open call fired that the owner has not taken, bit i its i-th name; 0 for none. */
    public fired = 0;
    /** The reactions the owner took from the open call, as bits; on the slot, so `collect` reads one shape. */
    public taken = 0;
    /** The reactions the owner took from the open call, by name. */
    public readonly view: NamedBits<Record<string, unknown>>;

    /** `groups`: the bits of the groups the owner is in. */
    constructor(
        declaration: ReactionDeclaration<string>,
        public readonly groups: number
    ) {
        this.view = new (sharedNamedBitsClass<Record<string, unknown>>(declaration, Object.keys(declaration)))();
    }

    /** The reactions the open call fired, all false for none, marking the owner told; the view is the slot's one. */
    public take(): FiredReactions<D> {
        const view = this.view;
        view._bits = this.takeMask();
        // the view's names are the declaration's
        return view as FiredReactions<D>;
    }

    /** The reactions the open call fired as bits, bit i the declaration's i-th name, marking the owner told. */
    public takeMask(): number {
        const fired = this.fired;
        this.fired = 0;
        this.taken |= fired;
        return fired;
    }
}

/** One call: the slots it fired, the first `firedCount` of `firedSlots`, and the groups of their owners. */
export class ReactionFrame<G extends string = string> {
    public readonly firedSlots: ReactionSlot[] = [];
    public firedCount = 0;
    /** While a call nested in this one runs: the fired and taken reactions of each slot this one fired. */
    public readonly saved: number[] = [];
    /** The groups of the owners it fired, by name. */
    public readonly groups: NamedBits<Record<G, unknown>>;

    /** `depth`: its nesting depth, the index of its call among those open. */
    constructor(
        public readonly depth: number,
        groupsClass: new () => NamedBits<Record<G, unknown>>
    ) {
        this.groups = new groupsClass();
    }
}

/** The owners a key fires, as pairs of a slot and the reactions the key fires there, in one array. */
type KeyOwners = (ReactionSlot | number)[];

/** Tells each owner which of its named reactions a call's changed keys fired, allocating nothing per call once warm. */
export class Reactions<K extends string, G extends string = never> {
    /** Each key's owners. */
    private readonly owners: Partial<Record<K, KeyOwners>> = Object.create(null);
    private readonly frames: ReactionFrame<G>[] = [];
    private readonly groupsClass: new () => NamedBits<Record<G, unknown>>;
    private depth = 0;

    /** `groupNames`: the groups owners join, at most 32, shared by every grid as one array. */
    constructor(private readonly groupNames: readonly G[]) {
        this.groupsClass = sharedNamedBitsClass<Record<G, unknown>>(groupNames, groupNames);
    }

    /** Adds an owner's reactions and the groups it joins, before the first call, and returns its slot. */
    public add<D extends ReactionDeclaration<K>>(declaration: D, groups?: readonly G[]): ReactionSlot<D> {
        let groupBits = 0;
        if (groups) {
            const groupNames = this.groupNames;
            for (let i = 0, len = groups.length; i < len; ++i) {
                groupBits |= 1 << groupNames.indexOf(groups[i]);
            }
        }
        const slot = new ReactionSlot<D>(declaration, groupBits);
        const owners = this.owners;
        const names = Object.keys(declaration);
        for (let i = 0, len = names.length; i < len; ++i) {
            const keys = declaration[names[i]];
            if (!keys) {
                continue;
            }
            const bit = 1 << i;
            for (let j = 0, keysLen = keys.length; j < keysLen; ++j) {
                const key: K = keys[j];
                const keyOwners: KeyOwners | undefined = owners[key];
                if (keyOwners === undefined) {
                    owners[key] = [slot, bit];
                } else if (keyOwners.at(-2) === slot) {
                    const last = keyOwners.length - 1; // a pair's second item is its reactions
                    keyOwners[last] = (keyOwners[last] as number) | bit;
                } else {
                    keyOwners.push(slot, bit);
                }
            }
        }
        return slot;
    }

    /** Starts a call, nested in any open one; end each with {@link close}, in a `finally`. */
    public open(): ReactionFrame<G> {
        const depth = this.depth;
        const frames = this.frames;
        if (depth !== 0) {
            setAside(frames[depth - 1]);
        }
        let frame = frames[depth];
        if (frame === undefined) {
            frame = new ReactionFrame<G>(depth, this.groupsClass);
            frames[depth] = frame;
        }
        this.depth = depth + 1;
        return frame;
    }

    /** Adds the reactions each of `keys` fires to the frame; returns whether the frame holds any fired reaction. */
    public collect(frame: ReactionFrame<G>, keys: readonly K[]): boolean {
        const owners = this.owners;
        const firedSlots = frame.firedSlots;
        let firedCount = frame.firedCount;
        const groups = frame.groups;
        let groupBits = groups._bits;
        for (let k = 0, keysLen = keys.length; k < keysLen; ++k) {
            const keyOwners = owners[keys[k]];
            if (keyOwners === undefined) {
                continue;
            }
            for (let i = 0, len = keyOwners.length; i < len; i += 2) {
                // each pair: a slot, then the reactions the key fires there
                const slot = keyOwners[i] as ReactionSlot;
                const fired = slot.fired;
                if (fired === 0 && slot.taken === 0) {
                    // the call's first reaction at the slot
                    firedSlots[firedCount++] = slot;
                    groupBits |= slot.groups;
                }
                slot.fired = fired | (keyOwners[i + 1] as number);
            }
        }
        frame.firedCount = firedCount;
        groups._bits = groupBits;
        return firedCount !== 0;
    }

    /** Ends the call, clearing the slots it fired, told or not, and giving back the open one's. */
    public close(frame: ReactionFrame<G>): void {
        const firedSlots = frame.firedSlots;
        for (let i = 0, len = frame.firedCount; i < len; ++i) {
            const slot = firedSlots[i];
            slot.fired = 0;
            if (slot.taken !== 0) {
                slot.taken = 0;
                slot.view._bits = 0;
            }
        }
        frame.firedCount = 0;
        frame.groups._bits = 0;
        const depth = frame.depth;
        this.depth = depth;
        if (depth !== 0) {
            restore(this.frames[depth - 1]);
        }
    }
}

/** Saves and clears the slots an open call fired, while a call nested in it runs. */
function setAside(frame: ReactionFrame<string>): void {
    const { firedSlots, saved } = frame;
    for (let i = 0, len = frame.firedCount; i < len; ++i) {
        const slot = firedSlots[i];
        const view = slot.view;
        saved[3 * i] = slot.fired;
        saved[3 * i + 1] = slot.taken;
        saved[3 * i + 2] = view._bits;
        slot.fired = 0;
        slot.taken = 0;
    }
}

/** Gives the slots an open call fired back their reactions, as the call nested in it ends. */
function restore(frame: ReactionFrame<string>): void {
    const { firedSlots, saved } = frame;
    for (let i = 0, len = frame.firedCount; i < len; ++i) {
        const slot = firedSlots[i];
        slot.fired = saved[3 * i];
        slot.taken = saved[3 * i + 1];
        slot.view._bits = saved[3 * i + 2];
    }
}

/** A class of named bits: a getter and a setter per name on its prototype, its instances starting with none set. */
export function namedBitsClass<D>(names: readonly string[]): new () => NamedBits<D> {
    const NamedBitsClass = class {
        public _bits = 0;
    };
    const prototype = NamedBitsClass.prototype;
    for (let i = 0, len = names.length; i < len; ++i) {
        const mask = 1 << i;
        Object.defineProperty(prototype, names[i], {
            get(this: { _bits: number }): boolean {
                return (this._bits & mask) !== 0;
            },
            set(this: { _bits: number }, value: boolean): void {
                this._bits = value ? this._bits | mask : this._bits & ~mask;
            },
        });
    }
    // the loop above defined an accessor per name, `names` being the names of `D`
    return NamedBitsClass as new () => NamedBits<D>;
}

/** Each list of names' class, by the declaration or array holding them: shared by every grid. */
let namedBitsClasses: WeakMap<object, new () => NamedBits<Record<string, unknown>>> | undefined;

/** The named bits class of `names`, made once for `owner`, the object holding them. */
function sharedNamedBitsClass<D>(owner: object, names: readonly string[]): new () => NamedBits<D> {
    namedBitsClasses ??= new WeakMap();
    let shared = namedBitsClasses.get(owner);
    if (!shared) {
        shared = namedBitsClass(names);
        namedBitsClasses.set(owner, shared);
    }
    // made from `names` once, the first time `owner` was asked
    return shared as new () => NamedBits<D>;
}
