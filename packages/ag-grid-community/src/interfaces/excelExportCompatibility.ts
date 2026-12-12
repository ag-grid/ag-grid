import type { ExcelRow } from './iExcelCreator';
import type { XmlElement } from './iXmlFactory';

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelWorksheet {
    name: string;
    table: ExcelTable;
}

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelTable {
    columns: ExcelColumn[];
    rows: ExcelRow[];
}

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelColumn {
    min?: number;
    max?: number;
    outlineLevel?: number;
    width?: number;
    s?: number;
    hidden?: boolean;
    bestFit?: boolean;
    displayName?: string;
    filterAllowed?: boolean;
}

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelRelationship {
    Id: string;
    Type: string;
    Target: string;
}

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelContentType {
    name: 'Default' | 'Override';
    ContentType: string;
    Extension?: string;
    PartName?: string;
}

/** @deprecated v37.1 For type compatibility only. The Excel export API does not use this type. */
export interface ExcelOOXMLTemplate {
    getTemplate(config?: any, idx?: number, currentSheet?: number): XmlElement;
    convertType?(type: string): string;
}
