import { _isExpressionString, _isValidDate, _serialiseDate } from 'ag-stack';

import type {
    ExcelData,
    ExcelExportParams,
    ExcelOOXMLDataType,
    ExcelStyle,
    GridSerializingParams,
} from 'ag-grid-community';

import type { ExcelAdapter } from '../gridAdapterTypes';

type ExcelCellConfig = Pick<ExcelExportParams, 'autoConvertFormulas'> & Pick<GridSerializingParams, 'log'>;

type GridCellValue =
    | { source: 'custom'; value: string; declaredType?: ExcelData['type'] }
    | {
          source: 'grid';
          value: string | null;
          rawValue?: unknown;
          valueFormatted?: string | null;
          /** Text for a Date written to a string cell; kept apart from `valueFormatted`, which merged cells drop. */
          dateText?: string | null;
          type?: 's' | 'f';
      };

interface AdaptedCellValue {
    type: ExcelOOXMLDataType;
    value: string | null;
    escaped: boolean;
}

export type ExcelCellInput = GridCellValue & { style: ExcelStyle | null };

const EXCEL_ERRORS = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A', '#GETTING_DATA']);

/** Resolves Grid values and explicitly typed custom cells to the value and type written to Excel. */
export class ExcelCellAdapter implements ExcelAdapter<ExcelCellInput, AdaptedCellValue> {
    constructor(private readonly config: ExcelCellConfig) {}

    public adapt(input: ExcelCellInput): AdaptedCellValue {
        const { style } = input;
        let { value } = input;
        const type =
            input.source === 'custom'
                ? getCustomCellType(this.config, input.declaredType, input.value, style)
                : (input.type ?? getDataTypeForValue(input.rawValue));

        if (input.source === 'grid' && !style?.dataType && type === 's' && input.valueFormatted != null) {
            value = input.valueFormatted;
        }

        const finalType = getTypeFromStyle(this.config, style, value) ?? type;
        const date: unknown = value;
        if (input.source === 'grid' && date instanceof Date && (finalType === 'd' || finalType === 's')) {
            return convertDateCellValue(finalType, date, input.dateText);
        }
        return convertCellValue(finalType, value);
    }
}

function convertDateCellValue(type: 'd' | 's', date: Date, dateText?: string | null): AdaptedCellValue {
    if (type === 's') {
        return convertCellValue(type, dateText ?? String(date));
    }
    if (Number.isNaN(date.getTime())) {
        return { type: 'empty', value: null, escaped: false };
    }
    return { type, value: _serialiseDate(date), escaped: false };
}

function getCustomCellType(
    config: ExcelCellConfig,
    declaredType: ExcelData['type'] | undefined,
    value: string,
    style: ExcelStyle | null
): ExcelOOXMLDataType {
    if (value === '') {
        return 'empty';
    }

    if (declaredType == null) {
        return getDataTypeForValue(value);
    }
    const type = getNamedDataType(declaredType) ?? declaredType;
    switch (type) {
        case 's':
        case 'str':
        case 'inlineStr':
        case 'f':
            return type;
        case 'n':
            if (isNumerical(value)) {
                return type;
            }
            break;
        case 'b':
            if (/^(?:0|1|true|false)$/i.test(value)) {
                return type;
            }
            break;
        case 'd':
            if (isExcelDate(value)) {
                return type;
            }
            break;
        case 'e':
            if (EXCEL_ERRORS.has(value)) {
                return type;
            }
            break;
        case 'empty':
            break;
        default:
            return getDataTypeForValue(value);
    }

    // a style or automatic formula conversion can supersede an incompatible declaration.
    if (!isFormula(config, value) && !getNamedDataType(style?.dataType)) {
        config.log.warn(364, { dataType: declaredType });
    }
    return 's';
}

function getDataTypeForValue(valueForCell?: any): ExcelOOXMLDataType {
    if (valueForCell === undefined) {
        return 'empty';
    }
    if (typeof valueForCell === 'number') {
        return Number.isFinite(valueForCell) ? 'n' : 's';
    }

    let dataType: ExcelOOXMLDataType = 's';
    try {
        if (isNumerical(valueForCell)) {
            dataType = 'n';
        }
    } catch {
        // no need to handle - error thrown to avoid type conversion
    }
    return dataType;
}

function getTypeFromStyle(
    config: ExcelCellConfig,
    style: ExcelStyle | null,
    value: string | null
): ExcelOOXMLDataType | null {
    if (isFormula(config, value)) {
        return 'f';
    }

    if (style?.dataType) {
        const type = getNamedDataType(style.dataType);
        if (type) {
            return type;
        }
        config.log.warn(162, { id: style.id, dataType: style.dataType });
    }

    return null;
}

function getNamedDataType(type?: string): ExcelOOXMLDataType | undefined {
    if (typeof type !== 'string') {
        return;
    }
    switch (type.toLowerCase()) {
        case 'formula':
            return 'f';
        case 'string':
            return 's';
        case 'number':
            return 'n';
        case 'datetime':
            return 'd';
        case 'error':
            return 'e';
        case 'boolean':
            return 'b';
    }
}

function isNumerical(value: any): boolean {
    if (typeof value === 'bigint') {
        return false;
    }
    return Number.isFinite(Number(value)) && value !== '' && !Number.isNaN(Number.parseFloat(value));
}

function isExcelDate(value: string): boolean {
    if (typeof value !== 'string' || (value.length !== 10 && value[10] !== 'T')) {
        return false;
    }
    if (!_isValidDate(value, value.length > 10)) {
        return false;
    }
    // the Grid date parser checks local time, but does not validate the UTC offset.
    const offset = /[+-](\d{2})(?::?(\d{2}))?$/.exec(value.slice(10));
    if (!offset) {
        return true;
    }
    const hours = Number(offset[1]);
    const minutes = Number(offset[2] ?? 0);
    return (hours < 14 && minutes < 60) || (hours === 14 && minutes === 0);
}

function isFormula(config: ExcelCellConfig, value: string | null) {
    if (!config.autoConvertFormulas || value == null) {
        return false;
    }
    return _isExpressionString(String(value));
}

function convertCellValue(type: ExcelOOXMLDataType, value: string | null): AdaptedCellValue {
    let escaped = false;

    if (value == null || value === '' || type === 'empty') {
        return { type: 'empty', value: null, escaped: false };
    }

    if (type === 's') {
        value = String(value);

        if (value[0] === "'") {
            escaped = true;
            value = value.slice(1);

            if (value === '') {
                return { type: 'empty', value: null, escaped: false };
            }
        }
    } else if (type === 'f') {
        const formula = String(value);
        value = addXlfnPrefix(formula.startsWith('=') ? formula.slice(1) : formula);
    } else if (type === 'b') {
        const booleanValue = String(value).toLowerCase();
        if (booleanValue === 'true') {
            value = '1';
        } else if (booleanValue === 'false') {
            value = '0';
        }
    } else if (type === 'n') {
        const numberValue = Number(value);

        if (Number.isNaN(numberValue)) {
            return { type: 'empty', value: null, escaped: false };
        } else {
            value = numberValue.toString();
        }
    }

    return { type, value, escaped };
}

function addXlfnPrefix(value: string): string {
    if (!value || !/CONCAT\s*\(/i.test(value)) {
        return value;
    }

    // only prefix function calls, not matching text inside literals, sheet names or structured references.
    let quote = '';
    let brackets = 0;
    let escaped = -1;
    const tokens = /['"[\]]|(?<![A-Z0-9._])CONCAT(?=\s*\()/gi;
    return value.replace(tokens, (token, offset: number) => {
        if (offset === escaped) {
            return token;
        }
        if (quote) {
            if (token === quote) {
                quote = '';
            }
        } else if (token === '[') {
            brackets++;
        } else if (brackets) {
            // inside a structured reference, an apostrophe escapes the next character.
            if (token === "'") {
                escaped = offset + 1;
            } else if (token === ']') {
                brackets--;
            }
        } else if (token === '"' || token === "'") {
            quote = token;
        } else if (token !== ']') {
            return '_xlfn.' + token;
        }
        return token;
    });
}
