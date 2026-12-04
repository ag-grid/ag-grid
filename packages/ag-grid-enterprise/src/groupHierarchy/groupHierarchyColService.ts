import type { LocaleTextFunc } from 'ag-stack';

import type {
    ColDef,
    ColumnIdAllocator,
    ColumnTreeBuild,
    GroupHierarchyConfig,
    GroupHierarchyParts,
    IGroupHierarchyColService,
    KeptHierarchyLevel,
    KeptHierarchyLevels,
    NamedBean,
} from 'ag-grid-community';
import {
    AgColumn,
    BeanStub,
    GROUP_HIERARCHY_COLUMN_ID_PREFIX,
    _addColumnDefaultAndTypes,
    _toColumnId,
} from 'ag-grid-community';

import { prependWrappedColumnsToTree } from '../columns/columnTreeEdit';
import { getDatePartValueGetter, getHeaderValueGetter, numericalMonthToNamedMonth } from './groupHierarchyUtils';

/** A canonical date part: header label (+ optional distinct locale key), the date-part index its value
 *  getter reads, and an optional value mapper (quarter derives from month; formattedMonth localises it). */
interface DatePartSpec {
    label: string;
    localeKey?: string;
    index: number;
    map?: (value: string, translate: LocaleTextFunc) => string;
}

const DATE_PART_SPECS = {
    year: { label: 'Year', index: 0 },
    // `index: 1` is the 1-based month (1-12); quarter = ceil(month / 3): Q1=1-3, Q2=4-6, Q3=7-9, Q4=10-12.
    quarter: { label: 'Quarter', index: 1, map: (m) => Math.ceil(Number(m) / 3).toString() },
    month: { label: 'Month', index: 1 },
    formattedMonth: {
        label: 'Month',
        localeKey: 'month',
        index: 1,
        map: (m, translate) => {
            const named = numericalMonthToNamedMonth(m);
            return translate(named.localeKey, named.month);
        },
    },
    day: { label: 'Day', index: 2 },
    hour: { label: 'Hour', index: 3 },
    minute: { label: 'Minute', index: 4 },
    second: { label: 'Second', index: 5 },
} satisfies Record<string, DatePartSpec>;

type HierarchyDatePart = keyof typeof DATE_PART_SPECS;

/** A source col's generated cols and the part id each was made for, as a def's `colId` is the application's to edit. */
interface HierarchyLevels {
    readonly cols: AgColumn[];
    readonly partIds: string[];
}

export class GroupHierarchyColService extends BeanStub implements NamedBean, IGroupHierarchyColService {
    beanName = 'groupHierarchyColSvc' as const;

    /** Generated hierarchy cols (year, quarter, month, …). `contributeTo` prepends these into the builder's
     *  tree; the builder owns their padding wrappers via ColumnModel's wrapper cache. */
    public columns: AgColumn[] = [];

    /** Source col → its generated virtuals. */
    private readonly sourceColumnMap = new Map<AgColumn, HierarchyLevels>();
    /** The `groupHierarchyConfig` the cols' defs were built from: a part's getters are reused unless it had one. */
    private builtConfig: GroupHierarchyConfig | undefined;
    /** While a build runs: the cols before it, and the part id of each col in `columns`. */
    private previousColumns: AgColumn[] = [];
    private readonly levelPartIds: string[] = [];

    /** The definitions' columns' levels, each kept col its source kept for it refreshed; the rest are created. */
    public contributeTo(
        build: ColumnTreeBuild,
        ids: ColumnIdAllocator,
        keptBySource: KeptHierarchyLevels | null
    ): void {
        this.previousColumns = this.columns;
        const cols: AgColumn[] = [];
        this.columns = cols;
        this.levelPartIds.length = 0;
        this.addLevels(build, build.columns, ids, keptBySource, false);
        prependWrappedColumnsToTree(build, cols);
    }

    /** After the created columns: the levels of `copies`, after the definitions' ones; keeps the build's by source. */
    public contributeCreated(
        build: ColumnTreeBuild,
        ids: ColumnIdAllocator,
        copies: readonly AgColumn[] | null | undefined
    ): void {
        const cols = this.columns;
        const declaredCount = cols.length;
        if (copies) {
            this.addLevels(build, copies, ids, null, true);
            if (cols.length > declaredCount) {
                prependWrappedColumnsToTree(build, cols.slice(declaredCount));
            }
        }
        this.builtConfig = this.gos.get('groupHierarchyConfig');
        const { previousColumns: previous, sourceColumnMap, levelPartIds } = this;
        const len = cols.length;
        let same = len === previous.length;
        for (let i = 0; same && i < len; ++i) {
            same = cols[i] === previous[i];
        }
        if (same) {
            this.columns = previous; // the list and the source map stay as they are
        } else {
            sourceColumnMap.clear();
            for (let i = 0; i < len; ++i) {
                const col = cols[i];
                const sourceCol = col.derivedFromCol!; // a hierarchy col has its source
                const levels = sourceColumnMap.get(sourceCol);
                if (levels) {
                    levels.cols.push(col);
                    levels.partIds.push(levelPartIds[i]);
                } else {
                    sourceColumnMap.set(sourceCol, { cols: [col], partIds: [levelPartIds[i]] });
                }
            }
        }
        this.previousColumns = this.columns; // not the columns the build destroyed
        levelPartIds.length = 0;
    }

    /** A copy's parts: it drops its source's grouping roles, so those count too, and it keeps the levels it had. */
    private copyHierarchyParts(
        copy: AgColumn,
        build: ColumnTreeBuild
    ): (GroupHierarchyParts | string | ColDef)[] | null {
        const colDef = copy.colDef;
        const parts = colDef.groupHierarchy;
        if (parts == null) {
            return null; // cost only: no lookup for a copy without levels
        }
        if (takesPartInGrouping(colDef) || this.sourceColumnMap.has(copy)) {
            return parts;
        }
        const sourceColId = this.beans.userColsSvc!.getSourceColId(copy.colId)!; // a copy has its source id
        const source = build.colsById.get(sourceColId);
        return source !== undefined && takesPartInGrouping(source.colDef) ? parts : null;
    }

    /** Pushes the levels of `sources` onto `columns`; a copy's, as the copy, outlive a `columnDefs` update. */
    private addLevels(
        build: ColumnTreeBuild,
        sources: readonly AgColumn[],
        ids: ColumnIdAllocator,
        keptBySource: KeptHierarchyLevels | null,
        copies: boolean
    ): void {
        const { beans, gos, sourceColumnMap, builtConfig, columns, levelPartIds } = this;
        const config = gos.get('groupHierarchyConfig');
        for (let i = 0, len = sources.length; i < len; ++i) {
            const sourceCol = sources[i];
            const parts = copies ? this.copyHierarchyParts(sourceCol, build) : hierarchyPartsForCol(sourceCol.colDef);
            if (parts == null) {
                continue;
            }
            let keptLevels = keptBySource?.get(sourceCol);
            if (keptLevels === undefined) {
                const levels = sourceColumnMap.get(sourceCol); // a created column's: its def is this build's
                keptLevels = levels && keepLevels(levels, sourceCol, sourceCol.colDef, parts, config, ids);
            }
            const partIds =
                keptLevels?.partIds ?? parts.map((part) => makeHierarchyColId(sourceCol.colId, part, config));
            for (let j = 0, m = parts.length; j < m; ++j) {
                const part = parts[j];
                const partId = partIds[j];
                if (partId === null) {
                    continue;
                }
                let col = keptLevels?.kept[j];
                if (col) {
                    const colId = col.colId;
                    const colDef = this.createColDefForPart(
                        part,
                        sourceCol,
                        colId,
                        partId,
                        config,
                        typeof part === 'string' && builtConfig != null && part in builtConfig ? undefined : col.colDef
                    );
                    if (col.setColDef(colDef, null, build.source)) {
                        gos.validateColDef(colDef, colId, true);
                    }
                    if (build.newColDefs && !copies) {
                        col.setHideKept(typeof part === 'string'); // a named part's `hide` is the level's own default
                        build.stateAtCommit.push(col);
                    }
                } else {
                    // no suffix is a sibling level's part id, which keptLevel leaves to that level
                    const colId = ids.allocate(partId, true, partIds);
                    const colDef = this.createColDefForPart(part, sourceCol, colId, partId, config);
                    if (colId !== partId && typeof part !== 'string' && !copies) {
                        beans.log.warn(273, { providedId: partId, usedId: colId });
                    }
                    gos.validateColDef(colDef, colId, true);
                    col = new AgColumn(colDef, null, colId, true, 'hierarchy');
                    col.derivedFromCol = sourceCol;
                    col.createdBuildToken = build.buildToken;
                    beans.context.createBean(col);
                }
                columns.push(col);
                levelPartIds.push(partId);
            }
        }
    }

    public reserveKeptLevels(
        leafDefs: readonly (ColDef | null)[],
        leafClaims: readonly (AgColumn | undefined)[],
        ids: ColumnIdAllocator
    ): KeptHierarchyLevels {
        const { beans, sourceColumnMap } = this;
        const config = this.gos.get('groupHierarchyConfig');
        const bySource = new Map<AgColumn, KeptHierarchyLevel>();
        for (let i = 0, leafCount = leafClaims.length; i < leafCount; ++i) {
            const sourceCol = leafClaims[i];
            if (sourceCol === undefined) {
                continue;
            }
            const levels = sourceColumnMap.get(sourceCol);
            if (levels === undefined) {
                continue;
            }
            const merged = _addColumnDefaultAndTypes(beans, leafDefs[i]!, sourceCol.colId); // a claim has its def
            const parts = hierarchyPartsForCol(merged);
            bySource.set(
                sourceCol,
                parts == null
                    ? { mergedDef: merged, partIds: [], kept: [] } // its column takes the merge
                    : keepLevels(levels, sourceCol, merged, parts, config, ids)
            );
        }
        return bySource;
    }

    public override destroy(): void {
        this.clearColumns();
        super.destroy();
    }

    private clearColumns(): void {
        this.columns = [];
        this.sourceColumnMap.clear();
    }

    /** This source col's generated virtuals, in order (seated immediately before it); undefined if none. */
    public getVirtualCols(sourceCol: AgColumn): AgColumn[] | undefined {
        return this.sourceColumnMap.get(sourceCol)?.cols;
    }

    /** Build the ColDef for one part. Inline parts merge directly; configured parts overlay the config; a
     *  canonical date part takes its header/value getters from {@link DATE_PART_SPECS}. `reuse` (a same-col
     *  refresh) supplies the prior getters, so they aren't re-minted as fresh closures every refresh. */
    private createColDefForPart(
        part: string | ColDef,
        sourceCol: AgColumn,
        colId: string,
        partId: string,
        config: GroupHierarchyConfig | undefined,
        reuse?: ColDef
    ): ColDef {
        const beans = this.beans;

        if (typeof part !== 'string') {
            return _addColumnDefaultAndTypes(beans, part, colId, true);
        }

        // hierarchy cols inherit the source col's row-group + pivot affordances so their chips stay draggable
        // in the row-group / pivot drop zones
        const { enableRowGroup, enablePivot } = sourceCol.colDef;
        const defaults: Partial<ColDef> = { enableRowGroup, enablePivot, hide: true, editable: false };

        if (config != null && part in config) {
            // an entry is shared by every source column naming it, so its colId names none of their columns
            return _addColumnDefaultAndTypes(beans, { ...defaults, ...config[part], colId: partId }, colId, true);
        }

        const base = _addColumnDefaultAndTypes(beans, { colId: partId, ...defaults }, colId, true);
        if (reuse?.valueGetter) {
            return { ...base, headerValueGetter: reuse.headerValueGetter, valueGetter: reuse.valueGetter };
        }

        // `makeHierarchyColId` only admits configured (handled above) or canonical parts, so the spec exists.
        const spec: DatePartSpec = DATE_PART_SPECS[part as HierarchyDatePart];
        const translate = this.getLocaleTextFunc();
        const { map } = spec;
        return {
            ...base,
            headerValueGetter: getHeaderValueGetter(beans, sourceCol, translate(spec.localeKey ?? part, spec.label)),
            valueGetter: getDatePartValueGetter(beans, sourceCol, spec.index, map && ((v) => map(v, translate))),
        };
    }
}

/** The levels `sourceCol` keeps of its current `levels` for `parts`, their ids held in `ids`. */
const keepLevels = (
    levels: HierarchyLevels,
    sourceCol: AgColumn,
    mergedDef: ColDef,
    parts: (GroupHierarchyParts | string | ColDef)[],
    config: GroupHierarchyConfig | undefined,
    ids: ColumnIdAllocator
): KeptHierarchyLevel => {
    const len = parts.length;
    const partIds = parts.map((part) => makeHierarchyColId(sourceCol.colId, part, config));
    const kept: (AgColumn | undefined)[] = new Array(len);
    for (let j = 0; j < len; ++j) {
        const partId = partIds[j];
        const level = partId === null ? undefined : keptLevel(levels, partId, partIds, ids);
        if (level !== undefined) {
            ids.claim(level.colId);
        }
        kept[j] = level;
    }
    return { mergedDef, partIds, kept };
};

/** The current col of `levels` made for `partId` that the part keeps: at `partId`, else at a suffix of it that no
 *  part id or field now makes. */
const keptLevel = (
    levels: HierarchyLevels,
    partId: string,
    partIds: readonly (string | null)[],
    ids: ColumnIdAllocator
): AgColumn | undefined => {
    let suffixed: AgColumn | undefined;
    const { cols, partIds: levelPartIds } = levels;
    for (let i = 0, len = cols.length; i < len; ++i) {
        const col = cols[i];
        const colId = col.colId;
        if (levelPartIds[i] !== partId) {
            continue;
        }
        if (colId === partId) {
            if (ids.mayKeep(colId, false)) {
                return col;
            }
        } else if (suffixed === undefined && !partIds.includes(colId) && ids.mayKeep(colId, true)) {
            suffixed = col;
        }
    }
    return suffixed;
};

/** The part's own colId (inline, or its config entry's), else a generated one; null for an invalid part to skip:
 *  an unrecognised string part, or an inline ColDef without colId. */
const makeHierarchyColId = (
    sourceColId: string,
    part: string | ColDef,
    config: GroupHierarchyConfig | undefined
): string | null => {
    if (typeof part !== 'string') {
        return _toColumnId(part.colId) || null;
    }
    if (config?.[part] === undefined && !(part in DATE_PART_SPECS)) {
        return null;
    }
    return `${GROUP_HIERARCHY_COLUMN_ID_PREFIX}-${sourceColId}-${part}`;
};

/** Whether `def` takes part in row grouping or pivoting, so its `groupHierarchy` makes levels. */
const takesPartInGrouping = (def: ColDef): boolean =>
    !!def.rowGroup ||
    !!def.enableRowGroup ||
    def.rowGroupIndex != null ||
    !!def.initialRowGroup ||
    def.initialRowGroupIndex != null ||
    !!def.pivot ||
    !!def.enablePivot ||
    def.pivotIndex != null ||
    !!def.initialPivot ||
    def.initialPivotIndex != null;

/** The hierarchy parts iff the col is eligible for hierarchy generation, else null. */
const hierarchyPartsForCol = (def: ColDef): (GroupHierarchyParts | string | ColDef)[] | null => {
    const parts = def.groupHierarchy;
    // unset on nearly every column, so read first
    return parts == null || !takesPartInGrouping(def) ? null : parts;
};
