import { _camelCaseToHumanText } from 'ag-stack';

import type { NamedBean } from '../context/bean';
import { BeanStub } from '../context/beanStub';
import type { AgColumn } from '../entities/agColumn';
import type { AgColumnGroup } from '../entities/agColumnGroup';
import type { AgProvidedColumnGroup } from '../entities/agProvidedColumnGroup';
import type { AbstractColDef, ColDef, ColGroupDef, HeaderLocation, HeaderValueGetterParams } from '../entities/colDef';
import { _addGridCommonParams } from '../gridOptionsUtils';
import type { IDeferredColumnStaging } from '../interfaces/iColumnStateUpdateStrategy';

/** @internal AG_GRID_INTERNAL - Not for public use. Can change / be removed at any time. */
export class ColumnNameService extends BeanStub implements NamedBean {
    beanName = 'colNames' as const;

    /** `staging`, a deferred Columns Tool Panel's, gives the name the column shows until Apply. */
    public getDisplayNameForColumn(
        column: AgColumn | null | undefined,
        location: HeaderLocation,
        includeAggFunc = false,
        staging?: IDeferredColumnStaging
    ): string | null {
        if (!column) {
            return null;
        }
        const headerName: string | null = this.getHeaderName(
            staging?.getStagedColDef(column) ?? column.colDef,
            column,
            null,
            null,
            location,
            this.getColumnHeaderNameOverride(column, staging)
        );
        const aggColNameSvc = this.beans.aggColNameSvc;
        if (includeAggFunc && aggColNameSvc) {
            return aggColNameSvc.getHeaderName(column, headerName);
        }
        return headerName;
    }

    /** `colGroupDef` defaults to the group's own; tool panels pass their layout's, a deferred one its `staging`. */
    public getDisplayNameForProvidedColumnGroup(
        columnGroup: AgColumnGroup | null,
        providedColumnGroup: AgProvidedColumnGroup | null,
        location: HeaderLocation,
        colGroupDef: ColGroupDef | null | undefined = providedColumnGroup?.colGroupDef,
        staging?: IDeferredColumnStaging
    ): string | null {
        if (colGroupDef) {
            // provided groups are rebuilt and multi-instance, so their override lives in a groupId-keyed store
            const headerNameOverride = providedColumnGroup
                ? this.getGroupHeaderNameOverride(providedColumnGroup, staging)
                : undefined;
            return this.getHeaderName(
                colGroupDef,
                null,
                columnGroup,
                providedColumnGroup,
                location,
                headerNameOverride
            );
        }

        return null;
    }

    /** The name set over the colDef's, a deferred panel's staged one first. */
    public getColumnHeaderNameOverride(column: AgColumn, staging?: IDeferredColumnStaging): string | null {
        return staging?.getStagedHeaderName(column) ?? column.headerNameOverride;
    }

    /** The name set over the colGroupDef's, a deferred panel's staged one first. */
    public getGroupHeaderNameOverride(
        providedColumnGroup: AgProvidedColumnGroup,
        staging?: IDeferredColumnStaging
    ): string | null {
        return (
            staging?.getStagedHeaderName(providedColumnGroup) ??
            this.beans.colModel.groupHeaderNameOverrides.get(providedColumnGroup.groupId) ??
            null
        );
    }

    public getDisplayNameForColumnGroup(columnGroup: AgColumnGroup, location: HeaderLocation): string | null {
        return this.getDisplayNameForProvidedColumnGroup(columnGroup, columnGroup.providedColumnGroup, location);
    }

    // location is where the column is going to appear, ie who is calling us
    private getHeaderName(
        colDef: AbstractColDef,
        column: AgColumn | null,
        columnGroup: AgColumnGroup | null,
        providedColumnGroup: AgProvidedColumnGroup | null,
        location: HeaderLocation,
        headerNameOverride: string | null | undefined
    ): string | null {
        // A UI-edited name wins outright: the header value getter is not consulted once the user has renamed.
        if (headerNameOverride != null) {
            return headerNameOverride;
        }

        const headerValueGetter = colDef.headerValueGetter;

        if (headerValueGetter) {
            const params: HeaderValueGetterParams = _addGridCommonParams(this.gos, {
                colDef: colDef,
                column: column,
                columnGroup: columnGroup,
                providedColumnGroup: providedColumnGroup,
                location: location,
            });

            if (typeof headerValueGetter === 'function') {
                // valueGetter is a function, so just call it
                return headerValueGetter(params);
            } else if (typeof headerValueGetter === 'string') {
                // valueGetter is an expression, so execute the expression
                return this.beans.expressionSvc?.evaluate(headerValueGetter, params) ?? null;
            }
            return '';
        } else if (colDef.headerName != null) {
            return colDef.headerName;
        } else if ((colDef as ColDef).field) {
            return _camelCaseToHumanText((colDef as ColDef).field);
        }

        return '';
    }
}
