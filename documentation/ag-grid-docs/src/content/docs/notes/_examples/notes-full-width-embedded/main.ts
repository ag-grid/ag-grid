import type {
    ColDef,
    FullWidthNotesDataSource,
    FullWidthNotesDataSourceGetNoteParams,
    FullWidthNotesDataSourceSetNoteParams,
    GetRowIdParams,
    GridOptions,
    ICellRendererComp,
    ICellRendererParams,
    IsFullWidthRowParams,
    Note,
    RowHeightParams,
} from 'ag-grid-community';
import { ClientSideRowModelModule, ModuleRegistry, createGrid, enableDevValidations } from 'ag-grid-community';
import { ContextMenuModule, NotesModule } from 'ag-grid-enterprise';

if (process.env.NODE_ENV !== 'production') {
    // Enable extended validations only for development
    enableDevValidations();
}

ModuleRegistry.registerModules([ClientSideRowModelModule, ContextMenuModule, NotesModule]);

interface OlympicWinner extends Partial<IOlympicData> {
    id: string;
    featured?: boolean;
}

const getSection = (pinned: 'left' | 'right' | null | undefined) => pinned ?? 'center';
const getFullWidthNoteKey = (rowId: string, pinned: 'left' | 'right' | null | undefined) =>
    `${rowId}::${getSection(pinned)}`;

const noteStore = new Map<string, Note>([
    [
        getFullWidthNoteKey('2', 'left'),
        {
            text: 'This note belongs to the left embedded full width section.',
        },
    ],
    [
        getFullWidthNoteKey('2', undefined),
        {
            text: 'This note belongs to the centre embedded full width section.',
        },
    ],
    [
        getFullWidthNoteKey('2', 'right'),
        {
            text: 'This note belongs to the right embedded full width section.',
        },
    ],
]);

const notesDataSource: FullWidthNotesDataSource = {
    supportsFullWidthRows: true,
    getNote: (params: FullWidthNotesDataSourceGetNoteParams) =>
        params.location === 'fullWidthRow'
            ? noteStore.get(getFullWidthNoteKey(params.rowNode.id!, params.pinned))
            : undefined,
    setNote: (params: FullWidthNotesDataSourceSetNoteParams) => {
        if (params.location !== 'fullWidthRow') {
            return;
        }

        const key = getFullWidthNoteKey(params.rowNode.id!, params.pinned);
        if (params.note === undefined) {
            noteStore.delete(key);
        } else {
            noteStore.set(key, params.note);
        }
    },
};

class FullWidthCellRenderer implements ICellRendererComp {
    private eGui!: HTMLElement;

    public init(params: ICellRendererParams<OlympicWinner>): void {
        const data = params.data!;
        const section = getSection(params.pinned);

        const eGui = document.createElement('div');
        eGui.className = `notes-full-width-row notes-full-width-row--${section}`;
        eGui.innerHTML = `
            <div class="notes-full-width-row__badge">${section}</div>
            <div data-ref="eAthlete" class="notes-full-width-row__title"></div>
            <div class="notes-full-width-row__details">
                <span data-ref="eCountry"></span>
                <span data-ref="eYear"></span>
                <span data-ref="eSport"></span>
            </div>
        `;

        eGui.querySelector('[data-ref="eAthlete"]')!.textContent = data.athlete ?? '';
        eGui.querySelector('[data-ref="eCountry"]')!.textContent = data.country ?? '';
        eGui.querySelector('[data-ref="eYear"]')!.textContent = String(data.year ?? '');
        eGui.querySelector('[data-ref="eSport"]')!.textContent = data.sport ?? '';
        this.eGui = eGui;
    }

    public getGui(): HTMLElement {
        return this.eGui;
    }

    public refresh(): boolean {
        return false;
    }
}

const columnDefs: ColDef<OlympicWinner>[] = [
    { field: 'athlete', pinned: 'left', width: 235 },
    { field: 'age', maxWidth: 110 },
    { field: 'country' },
    { field: 'year', maxWidth: 110 },
    { field: 'sport', pinned: 'right', width: 235 },
];

const rowData: OlympicWinner[] = [
    {
        id: '1',
        athlete: 'Michael Phelps',
        age: 23,
        country: 'United States',
        year: 2008,
        sport: 'Swimming',
    },
    {
        id: '2',
        athlete: 'Usain Bolt',
        age: 22,
        country: 'Jamaica',
        year: 2008,
        sport: 'Athletics',
        featured: true,
    },
    {
        id: '3',
        athlete: 'Simone Biles',
        age: 19,
        country: 'United States',
        year: 2016,
        sport: 'Gymnastics',
    },
    {
        id: '4',
        athlete: 'Katie Ledecky',
        age: 19,
        country: 'United States',
        year: 2016,
        sport: 'Swimming',
    },
    {
        id: '5',
        athlete: 'Allyson Felix',
        age: 30,
        country: 'United States',
        year: 2016,
        sport: 'Athletics',
        featured: true,
    },
    {
        id: '6',
        athlete: 'Mo Farah',
        age: 33,
        country: 'Great Britain',
        year: 2016,
        sport: 'Athletics',
    },
];

const gridOptions: GridOptions<OlympicWinner> = {
    columnDefs,
    rowData,
    embedFullWidthRows: true,
    getRowId: ({ data }: GetRowIdParams<OlympicWinner>) => data.id,
    defaultColDef: {
        flex: 1,
        minWidth: 120,
    },
    notesDataSource,
    getRowHeight: (params: RowHeightParams<OlympicWinner>) => {
        if (params.data?.featured) {
            return 96;
        }
    },
    isFullWidthRow: (params: IsFullWidthRowParams<OlympicWinner>) => !!params.rowNode.data?.featured,
    fullWidthCellRenderer: FullWidthCellRenderer,
};

document.addEventListener('DOMContentLoaded', () => {
    const gridDiv = document.querySelector<HTMLElement>('#myGrid')!;
    createGrid(gridDiv, gridOptions);
});
