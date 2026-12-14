import type { ExcelStyle } from 'ag-grid-community';
import { _mergeDeep } from 'ag-grid-community';

import type { WorksheetStyle } from '../../../core/worksheetStyle';

/** Mixed and generated style IDs are local to one export's style collection. */
export class ExcelSheetStyles {
    public readonly styles: WorksheetStyle[];
    private readonly stylesByIds: Record<string, ExcelStyle> = Object.create(null);
    private readonly mixedStyleIds = new Map<string, string>();
    private mixedStyleCounter = 0;
    private readonly quotePrefixStyleId: string;
    private readonly spanningHeaderStyleId: string;
    private spanningHeaderStyleRegistered = false;

    constructor(baseExcelStyles: ExcelStyle[]) {
        for (const style of baseExcelStyles) {
            this.stylesByIds[style.id] = style;
        }

        this.quotePrefixStyleId = this.getUniqueStyleId('_quotePrefix');
        const quotePrefixStyle = { id: this.quotePrefixStyleId, quotePrefix: 1 } as const;
        this.stylesByIds[quotePrefixStyle.id] = quotePrefixStyle;
        this.spanningHeaderStyleId = this.getUniqueStyleId('_agSpanningHeader');
        const spanningHeaderStyle: ExcelStyle = {
            id: this.spanningHeaderStyleId,
            alignment: { vertical: 'Center' },
        };
        this.stylesByIds[spanningHeaderStyle.id] = spanningHeaderStyle;
        // Register the spanning style only when a header spans multiple rows.
        this.styles = [...baseExcelStyles, quotePrefixStyle];
    }

    public getHeaderStyleId(styleIds: string[], rowSpan: number): string | undefined {
        if (rowSpan > 1) {
            if (!this.spanningHeaderStyleRegistered) {
                this.styles.push(this.stylesByIds[this.spanningHeaderStyleId]);
                this.spanningHeaderStyleRegistered = true;
            }
            return this.getStyleId([this.spanningHeaderStyleId, ...styleIds]) ?? undefined;
        }
        return this.getStyleId(styleIds) ?? undefined;
    }

    public withQuotePrefix(styleId?: string | null): string | null {
        return styleId == null ? this.quotePrefixStyleId : this.getStyleId([styleId, this.quotePrefixStyleId]);
    }

    public getStyleById(styleId?: string | null): ExcelStyle | null {
        if (styleId == null) {
            return null;
        }
        return this.stylesByIds[styleId] || null;
    }

    private getUniqueStyleId(prefix: string): string {
        let id = prefix;
        let suffix = 0;
        while (this.stylesByIds[id] != null) {
            id = `${prefix}_${++suffix}`;
        }
        return id;
    }

    public getStyleId(styleIds?: string[] | null): string | null {
        if (!styleIds?.length) {
            return null;
        }

        let firstStyleId: string | null = null;
        let filteredStyleIds: string[] | undefined;
        const stylesByIds = this.stylesByIds;
        for (let i = 0, len = styleIds.length; i < len; ++i) {
            const styleId = styleIds[i];
            if (stylesByIds[styleId] == null) {
                continue;
            }
            if (firstStyleId === null) {
                firstStyleId = styleId;
            } else {
                filteredStyleIds ??= [firstStyleId];
                filteredStyleIds.push(styleId);
            }
        }
        if (!filteredStyleIds) {
            return firstStyleId;
        }

        const key = JSON.stringify(filteredStyleIds);
        return this.mixedStyleIds.get(key) ?? this.addNewMixedStyle(filteredStyleIds, key);
    }

    private addNewMixedStyle(styleIds: string[], key: string): string {
        let excelId: string;
        do {
            excelId = `mixedStyle${++this.mixedStyleCounter}`;
        } while (this.stylesByIds[excelId] != null);
        const resultantStyle: ExcelStyle = {} as ExcelStyle;

        for (const styleId of styleIds) {
            const excelStyle = this.stylesByIds[styleId];
            if (excelStyle) {
                _mergeDeep(resultantStyle, excelStyle, true, true);
            }
        }

        resultantStyle.id = excelId;
        this.mixedStyleIds.set(key, excelId);
        this.styles.push(resultantStyle);
        this.stylesByIds[excelId] = resultantStyle;
        return excelId;
    }
}
