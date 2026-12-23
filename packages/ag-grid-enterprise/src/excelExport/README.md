# Excel Export Internals

## Public and Private

Community's `interfaces/iExcelCreator.ts` owns the types used by Grid options, callbacks and export APIs. The workbook implementation lives in Enterprise, so Community never needs to import the exporter.

Community also preserves existing imports of the worksheet, table, column, relationship, content type and template interfaces in `interfaces/excelExportCompatibility.ts`. Its `interfaces/iXmlFactory.ts` contains the previously published internal XML types. Neither file defines the writer's model. Do not import them into the exporter.

## Internal Organisation

The feature root wires the module and Grid APIs. Dependencies run from `grid-adapter/` to `core/`, never in reverse. The core can only import its own files and `ag-stack/core`, including type imports.

| Location                                                                  | Responsibility                                                                                |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `grid-adapter/excelCreator.ts`                                            | Export defaults, worksheet registration, diagnostics, events and browser downloads.           |
| `grid-adapter/gridAdapterTypes.ts`                                        | Shared conversion and lifecycle contracts for adapters and sessions.                          |
| `grid-adapter/sessions/excelSerializingSession.ts`                        | One Grid traversal: headers, rows, grouping, notes and frozen panes.                          |
| `grid-adapter/sessions/sharedWorkbookSession.ts`                          | Shared workbook ownership and export mode for the multi-sheet APIs.                           |
| `grid-adapter/adapters/worksheetSelectionAdapter.ts`                      | Match caller-supplied worksheet XML to prepared sheet handles.                                |
| `grid-adapter/adapters/excelWorksheetAdapter.ts`                          | Grid columns, sheet options, table and filter policy.                                         |
| `grid-adapter/adapters/excelCellAdapter.ts`                               | Value types, conversions, escaping and formula text.                                          |
| `grid-adapter/adapters/utils/excelDate.ts`                                | Local date and time conversion for regular cells and native PivotTables.                      |
| `grid-adapter/adapters/excelStyleAdapter.ts`                              | Header and cell classes mapped to ordered Excel style IDs.                                    |
| `grid-adapter/adapters/utils/excelSheetStyles.ts`                         | Generated style IDs and mixed-style cache for regular and pivot exports.                      |
| `grid-adapter/adapters/excelImageAdapter.ts`                              | Image snapshots, positions and legacy span measurements.                                      |
| `grid-adapter/adapters/excelPivotTableAdapter.ts`                         | Applied pivot fields, eligible leaf records, Grid options and fallback policy.                |
| `grid-adapter/adapters/utils/excelPivotCells.ts`, `excelPivotStyles.ts`   | Map source and report cells to Grid columns and nodes for styles and images.                  |
| `core/pivotTable.ts`                                                      | Typed source data, cache dictionaries, aggregation and the populated report.                  |
| `core/ooxml/pivotTable.ts`, `pivotCache.ts`                               | Native PivotTable definition, cache definition and records.                                   |
| `core/workbook.ts`                                                        | Headless entry point. Owns the workbook lifecycle, worksheet handles and resource registries. |
| `core/workbookTypes.ts`, `core/worksheetStyle.ts`, `core/drawingTypes.ts` | Document input, generated records, style inputs and drawing geometry.                         |
| `core/excelWorkbookWriter.ts`, `core/worksheetXml.ts`                     | Package assembly, validation of edited XML and shared-string remapping for subsets.           |
| `core/excelXlsxFactory.ts`, `core/ooxml/`, `core/assets/`                 | XML parts, OOXML templates, mapping and geometry.                                             |
| `core/zipContainer/`                                                      | ZIP encoding, compression and Blob output.                                                    |

## Grid Worksheet Preparation

Import `ExcelAdapter` and `ExcelSession` with `import type` from `grid-adapter/gridAdapterTypes.ts`. Reserve this file for shared contracts. Keep implementation-specific types alongside the code that uses them.

An **adapter** implements `ExcelAdapter<TInput, TOutput>` with one operation: `adapt(input)`. Use a typed object for a standalone conversion, or a class when configuration is shared across calls. For example, `excelColumnAdapter.adapt(input)` converts one column, while `ExcelStyleAdapter` builds its style order once per sheet. Adapters do not accumulate traversal state, depend on sessions or register workbook resources.

A **session** implements `ExcelSession<TInput, TResult, THandle>`. It owns state between `prepare` and `finish`. The handle defaults to `void` for a session with a single owner.

- `ExcelSerializingSession.prepare(columns)` starts one Grid traversal. After the row callbacks, `finish()` transfers the collected data as a `PreparedExcelWorksheet` once. The Grid serializer calls `parse()` instead: it delegates to `finish()`, then invokes the registration callback supplied by `ExcelCreator` to return worksheet XML.
- `sharedWorkbookSession.prepare()` returns the workbook shared across Grid calls. `finish(workbook)` releases the session only if that workbook still owns it. This lets an older compression job finish without resetting a newer export.

Only the creator transfers prepared rows and cells to `Workbook.addOwnedWorksheet`. Treat them as consumed after registration. A failure before registration cannot partially update workbook resources.

## Headless Workbooks

`Workbook` is internal, not a package export. Each instance accepts independently resolved worksheets. See `core/test/workbookFixture.ts` for a complete plain-data example.

- `addWorksheet(styles, worksheet, options)` leaves the caller's input untouched. `addOwnedWorksheet` transfers fresh rows, cells and columns to the writer, which mutates layout and shared-string values. The Grid adapter uses this path to avoid a second copy of the dataset.
- The writer accepts only OOXML cell types and a single style ID per cell. The adapter resolves named data types, class combinations, callback results and formula policy. Input widths and image dimensions are pixels, row heights are points, and image positions are one-based. Final drawing anchors are zero-based and use EMUs.
- Each sheet returns a frozen `WorksheetHandle` with its name and XML. Pass `{ sheets, xmlOverrides }` as the second argument to either write method for ordering, subsets or edited XML. The override map is keyed by the original handles. Resources stay private to the workbook.
- `write()` returns an uncompressed Blob synchronously. `writeCompressed()` prepares the package synchronously and returns a promise for the compressed Blob. Both consume the workbook. Use `dispose()` to discard a workbook without writing, for example after reading its worksheet XML.
- The runtime needs `Blob`, `TextEncoder` and, for images, `atob`. Compression also needs Web Streams and `CompressionStream('deflate-raw')`. Unsupported compression rejects the promise. Use `write()` from the start on hosts without those capabilities.

## Boundaries

Keep single-consumer helpers beside their implementation. Import private types directly from their defining modules. Do not give them public Grid type names or import Grid contracts into the core. `build:test` checks the entire core and the plain-data fixture against Node and Web Worker types without `lib.dom`. `e2e/excel-worker.spec.ts` runs the fixture in a Chromium worker.

`excelTypeBoundaries.test.ts` guards the core's imports, declaration names and package exports. Documentation generation is also part of verification: its declaration lookup is name-based, so different private and public declarations must not share a name.

The declaration scan is limited to `excelExport` and the three Community contract files above. The package-export check follows re-export paths from the entry points, including imported bindings that are re-exported, but skips ordinary implementation imports. Each candidate path is read at most once per export graph. Do not limit export traversal to the Excel directory: a barrel elsewhere can also leak an Excel implementation symbol.

## PivotTable Refresh Checks

The worksheet contains the initial report, but Excel rebuilds it from the PivotTable definition and source table on refresh. A workbook reader that only checks cell values cannot validate that second layout.

1. Export with only `pivotRowTotals: 'after'`, then only `grandTotalRow: 'bottom'`. Open each workbook in Excel, refresh the PivotTable and save a copy. The first must retain its totals column and the second its totals row. Check the field captions as well as the numbers.
2. Expand three row groups. Compare compact layout with subtotals on and off, and outline and tabular layouts with bottom subtotals. After refreshing, check that parent labels appear once and only separate subtotal rows use `t="default"` in `rowItems` in the saved PivotTable XML.
3. Export Count without column groups. Add a row to the source table, check that Excel fills `RecordCount` with `=1`, and refresh. The count must increase by one even if the counted field is blank.

## Multi-Sheet Export Mode

`IExcelCreator.setFactoryMode` changes the shared export guard flag, not workbook ownership. Setting `SINGLE_SHEET` retains prepared worksheets for later multi-sheet packaging. Independent single-sheet exports do not consume those worksheets. Completing or failing the owning workbook clears its session and resets the mode; a detached older job cannot reset a newer session's mode.

Grid preparation collects rows and images locally until `Workbook.addOwnedWorksheet` registers them. A preparation error retains completed sheets and resets the export guard, or closes the session if it has no sheets. Registration and packaging errors still fail the workbook because its resources may be partially updated. Recovery only changes the guard for the owning session.

The multi-sheet API accepts a flat array of worksheet strings. For backwards compatibility, it also unwraps a single string per array entry before matching. It does not flatten arbitrary arrays.

`worksheetSelectionAdapter` reserves exact XML matches first, then pairs edits with the remaining sheets in preparation order. A `WorksheetSelection` carries XML overrides separately so the writer validates the original handles. The worksheet template records the relationship IDs used for drawings, notes and tables. The writer uses these IDs for the relationships file and checks each reference in edited XML. Matching IDs and resource types cannot distinguish otherwise ambiguous edits.

For a subset, the writer remaps shared-string references from the selected XML into a compact table. This excludes values from unselected sheets, including sheets retained after a preparation error. Only edited sheets and subsets need an XML scan. Full exports use the original table directly. Style names are local to worksheet serialisation; the workbook retains the deduplicated format records.

The writer packages only media referenced by the selected sheets. Images with the same ID share a file when their format and base64 data match. Drawing and header/footer relationship IDs are local to their respective parts.

## Image Geometry

Image geometry follows the stored OOXML column width, not the character count shown by Excel's UI. The [OOXML width-to-pixel formula](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.column) includes padding in the stored width. With our integer widths and seven-pixel digit-width assumption, stored width 14 gives 98 pixels, not 103. Adding five pixels in the image resolver would disagree with the emitted column XML. The existing column writer's approximation of a requested Grid pixel width is a separate concern.

Trailing columns use `sheetFormatPr@baseColWidth`, shared with the image resolver through `DEFAULT_BASE_COLUMN_WIDTH`. [This attribute excludes padding](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.sheetformatproperties), so the current base width of 10 gives `10 * 7 + 5 = 75` pixels. Font-metric-aware geometry remains separate work; these calculations retain the writer's seven-pixel assumption.
