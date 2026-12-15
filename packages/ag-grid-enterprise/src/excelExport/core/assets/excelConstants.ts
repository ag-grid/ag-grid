export const INCH_TO_EMU = 9525;
export const DEFAULT_ROW_HEIGHT = 16;
export const DEFAULT_BASE_COLUMN_WIDTH = 10;
export const SPREADSHEET_NAMESPACE = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const RELATIONSHIP_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// MS-OI29500 pageSetup paperSize identifiers, not positions in the supported-size list.
export const pageSizeMap = {
    Letter: 1,
    'Letter Small': 2,
    Tabloid: 3,
    Ledger: 4,
    Legal: 5,
    Statement: 6,
    Executive: 7,
    A3: 8,
    A4: 9,
    'A4 Small': 10,
    A5: 11,
    A6: 70,
    B4: 12,
    B5: 13,
    Folio: 14,
    Envelope: 36,
    'Envelope DL': 27,
    'Envelope C5': 28,
    'Envelope B5': 34,
    'Envelope C3': 29,
    'Envelope C4': 30,
    'Envelope C6': 31,
    'Envelope Monarch': 37,
    'Japanese Postcard': 43,
    'Japanese Double Postcard': 69,
};

export const numberFormatMap: { [key: string]: number } = {
    '0': 1,
    '0.00': 2,
    '#,##0': 3,
    '#,##0.00': 4,
    '0%': 9,
    '0.00%': 10,
    '0.00E+00': 11,
    '# ?/?': 12,
    '# ??/??': 13,
    'mm-dd-yy': 14,
    'd-mmm-yy': 15,
    'd-mmm': 16,
    'mmm-yy': 17,
    'h:mm AM/PM': 18,
    'h:mm:ss AM/PM': 19,
    'h:mm': 20,
    'h:mm:ss': 21,
    'm/d/yy h:mm': 22,
    '#,##0 ;(#,##0)': 37,
    '#,##0 ;[Red](#,##0)': 38,
    '#,##0.00;(#,##0.00)': 39,
    '#,##0.00;[Red](#,##0.00)': 40,
    'mm:ss': 45,
    '[h]:mm:ss': 46,
    'mmss.0': 47,
    '##0.0E+0': 48,
    '@': 49,
};
