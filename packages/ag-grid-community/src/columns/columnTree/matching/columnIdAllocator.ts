import type { AgColumn } from '../../../entities/agColumn';
import { _firstFreeSuffix } from '../../columnUtils';

/** One column tree build's ids, which decides what may keep or take one: declared ids beat generated ones.
 *  @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class ColumnIdAllocator {
    /** Ids this build gave or claimed. */
    private readonly claimed = new Set<string>();
    /** The colIds and groupIds the definitions declare, learnt once they are walked. */
    private declared: ReadonlySet<string> | null = null;
    /** The fields that make the definitions' ids: positional and suffixed ids yield to them. */
    private fields: ReadonlySet<string> | null = null;
    private nextPositional = 0;
    /** The next padding group id to try: past the ids the definitions take by position. */
    private nextPadded = 0;
    /** Each suffixed base's lowest suffix that may be free: those below it are taken or user keys, which only grow. */
    private readonly nextSuffix = new Map<string, number>();
    /** Whether no new column or group may take `id` as a number or suffix. */
    private readonly isUnusable = (id: string): boolean => this.isTaken(id) || this.isUserKey(id);

    public constructor(
        /** Live columns by id, the last build's and those outside it (pivot results see the primary columns, and the reverse). */
        private readonly existingColsById: { readonly [id: string]: AgColumn },
        /** The last build's token, `undefined` for a first build: a live column carrying it belongs to the last build. */
        private readonly previousBuildToken: number | undefined,
        /** This build's token, stamped on what it creates. */
        public readonly buildToken: number
    ) {}

    /** What the walked definitions give: the ids they declare, the fields making their ids, how many take one by
     *  position (padding groups number after them). The allocator keeps the sets. */
    public learn(declared: ReadonlySet<string>, fields: ReadonlySet<string>, positional: number): void {
        this.declared = declared;
        this.fields = fields;
        this.nextPadded = positional;
    }

    /** Whether a definition declares `id` or makes it from its field: a padding group kept at it is rebuilt. */
    public isUserKey(id: string): boolean {
        return !!this.declared?.has(id) || !!this.fields?.has(id);
    }

    /** Whether this build claimed `id`. */
    public isClaimed(id: string): boolean {
        return this.claimed.has(id);
    }

    /** Whether this build claimed `id`, or a live column outside the last build has it. */
    public isTaken(id: string): boolean {
        if (this.claimed.has(id)) {
            return true;
        }
        const token = this.existingColsById[id]?.buildToken;
        return token !== undefined && token !== this.previousBuildToken && token !== this.buildToken;
    }

    /** Whether a group or hierarchy column at `id`, not declaring it, may keep it: nothing took it, no definition
     *  declares it, nor, when `generated`, makes it from its field. */
    public mayKeep(id: string, generated: boolean): boolean {
        return !this.isTaken(id) && !this.declared?.has(id) && !(generated && this.fields?.has(id));
    }

    /** As {@link mayKeep} for a column of the definitions, whose own definition's `ownField` may make its id. */
    public mayKeepColumn(col: AgColumn, ownField?: string): boolean {
        const id = col.colId;
        return (
            !this.isTaken(id) &&
            !this.declared?.has(id) &&
            !(id !== ownField && this.fields?.has(id) && col.isIdGenerated())
        );
    }

    /** `id` is this build's: no new column or group takes it. */
    public claim(id: string): void {
        this.claimed.add(id);
    }

    /** `col`, a column of the last build, is this build's, with its id. */
    public claimColumn(col: AgColumn): void {
        col.buildToken = this.buildToken;
        this.claimed.add(col.colId);
    }

    /** A new column's or group's id, claimed: by position, else `base` if free, else its first suffix nothing took and
     *  no definition or `siblingIds` has (a generated `base` also yields to a declared one). */
    public allocate(
        base: string | null | undefined,
        generated: boolean,
        siblingIds?: readonly (string | null)[]
    ): string {
        let id: string;
        if (base == null) {
            const n = this.firstFreeNumber(this.nextPositional);
            this.nextPositional = n + 1;
            id = String(n);
        } else if (!this.isTaken(base) && !(generated && this.declared?.has(base))) {
            id = base;
        } else {
            const nextSuffix = this.nextSuffix;
            const isUnusable = this.isUnusable;
            const from = nextSuffix.get(base) ?? 1;
            let n: number;
            if (siblingIds === undefined) {
                n = _firstFreeSuffix(base, from, isUnusable);
                nextSuffix.set(base, n + 1);
            } else {
                // a sibling's id is unusable to this column only: the counter stays for the others
                n = _firstFreeSuffix(base, from, (id) => isUnusable(id) || siblingIds.includes(id));
            }
            id = `${base}_${n}`;
        }
        this.claimed.add(id);
        return id;
    }

    /** A new padding group's id, after the positional ones. */
    public allocatePadded(): string {
        const n = this.firstFreeNumber(this.nextPadded);
        this.nextPadded = n + 1;
        const id = String(n);
        this.claimed.add(id);
        return id;
    }

    private firstFreeNumber(from: number): number {
        let n = from;
        let id = String(n);
        while (this.isUnusable(id)) {
            id = String(++n);
        }
        return n;
    }
}
