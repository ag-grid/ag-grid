import { Workbook } from '../workbook';

export function createReport(): Workbook {
    const book = new Workbook();
    book.addWorksheet(
        [{ id: 'amount', numberFormat: { format: '#,##0.00' } }],
        {
            name: 'Sales',
            table: {
                columns: [{ width: 120 }, { width: 90 }],
                rows: [
                    { cells: [{ data: { type: 's', value: 'Name' } }, { data: { type: 's', value: 'Total' } }] },
                    {
                        cells: [
                            { data: { type: 's', value: 'North & West' }, note: { text: 'Quarterly sales' } },
                            { data: { type: 'n', value: '42' }, styleId: 'amount' },
                        ],
                    },
                ],
            },
        },
        {
            table: {
                displayName: 'SalesData',
                columns: ['Name', 'Total'],
                showFilterButtons: [true, false],
                rowRange: [1, 2],
                showRowStripes: true,
                showColumnStripes: false,
                highlightFirstColumn: false,
                highlightLastColumn: false,
            },
            images: [
                {
                    id: 'logo',
                    imageType: 'png',
                    base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZsAAAAASUVORK5CYII=',
                    position: { row: 1, column: 3 },
                },
            ],
        }
    );
    book.addWorksheet([{ id: 'amount', font: { bold: true } }], {
        name: 'Summary',
        table: { columns: [{}], rows: [{ cells: [{ data: { type: 'f', value: 'Sales!B2' }, styleId: 'amount' }] }] },
    });
    return book;
}
