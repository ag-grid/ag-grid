# Excel Export Internals

## Public and Private

Community's `interfaces/iExcelCreator.ts` owns the types used by Grid options, callbacks and export APIs. The workbook implementation lives in Enterprise, so Community never needs to import the exporter.

Community also preserves existing imports of the worksheet, table, column, relationship, content type and template interfaces in `interfaces/excelExportCompatibility.ts`. Its `interfaces/iXmlFactory.ts` contains the previously published internal XML types. Neither file defines the writer's model. Do not import them into the exporter.

## Internal Organisation

| Location                                           | Responsibility                                                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `excelSerializingSession.ts`                       | Grid projection, `ExcelGridSessionConfig` and `ExcelStyleLinkerParams`; Grid objects and callbacks stay here and in the adapter.                 |
| `worksheetXml.ts`                                  | Scans edited worksheets and subsets for the workbook writer, checking relationships and remapping shared-string indices.                         |
| `workbookTypes.ts`                                 | Workbook options, worksheet resources and `SerializedWorksheet` identity; the private cell/style extensions and generated table/comment records. |
| `drawingTypes.ts`                                  | Image placements, anchors and resource IDs. Cell coordinates are zero-based; drawing geometry uses EMUs.                                         |
| `files/ooxml/styles/styleTypes.ts`                 | `Ooxml*` font, fill, border, number-format and cell-format records after style conversion.                                                       |
| `files/ooxml/relationship.ts` and `contentType.ts` | Package relationships and content type declarations.                                                                                             |
| `assets/xmlFactory.ts`                             | `XmlFactoryElement` accepts iterable children; `XmlTreeElement` uses arrays for templates that assemble a tree.                                  |

`SerializedWorksheet` is an already-written sheet plus its resources, not customer worksheet input. `OoxmlTable` is a structured Excel table, not the public `ExcelTable` row/column container. `WorksheetStyle` adds exporter-generated fields without extending the public style API.

Reuse public leaf types where their meaning is unchanged. Introduce a private type only for a different role or shape; do not create a second declaration with a public type's name. Keep single-consumer helpers beside their implementation and import moved types from their canonical module, without compatibility barrels for private paths.

## Boundaries

Internal template methods retain concrete argument types instead of the public `ExcelOOXMLTemplate` contract's `any` parameters. Public contracts remain unchanged.

Public custom content accepts both named and OOXML data types. The Grid serialising session resolves cells and style combinations before passing a `ResolvedWorksheet` to the writer. The writer accepts only OOXML cell types and a single style ID per cell. Shared-string registration and layout update the resolved worksheet in place.

`excelTypeBoundaries.test.ts` guards declaration names and package exports. Documentation generation is also part of verification: its declaration lookup is name-based, so different private and public declarations must not share a name.

The declaration scan is limited to `excelExport` and the three Community contract files above. The package-export check follows re-export paths from the entry points, including imported bindings that are re-exported, but skips ordinary implementation imports. Each candidate path is read at most once per export graph. Do not limit export traversal to the Excel directory: a barrel elsewhere can also leak an Excel implementation symbol.

## Legacy Export Mode

`IExcelCreator.setFactoryMode` changes the shared export guard flag, not workbook ownership. Setting `SINGLE_SHEET` retains prepared worksheets for later multi-sheet packaging. Independent single-sheet exports do not consume those worksheets. Completing or failing the owning workbook clears its session and resets the mode; a detached older job cannot reset a newer session's mode.

Grid preparation collects rows and images locally until `Workbook.addWorksheet` registers them. A preparation error retains completed sheets and resets the export guard, or closes the session if it has no sheets. Registration and packaging errors still fail the workbook because its resources may be partially updated. Recovery only changes the guard for the owning session.

The legacy API accepts a flat array of worksheet strings. For backwards compatibility, it also unwraps a single string per array entry before matching (AG-13596). It does not flatten arbitrary arrays.

Legacy worksheet strings reserve exact matches first, then pair edits with the remaining sheets in preparation order. A `WorksheetSelection` carries XML overrides separately so the writer validates the original handles. The worksheet template records the relationship IDs used for drawings, notes and tables. The writer uses these IDs for the relationships file and checks each reference in edited XML. Matching IDs and resource types cannot distinguish otherwise ambiguous edits.

For a subset, the writer remaps shared-string references from the selected XML into a compact table. This excludes values from unselected sheets, including sheets retained after a preparation error. Only edited sheets and subsets need an XML scan. Full exports use the original table directly. Style names are local to worksheet serialisation; the workbook retains the deduplicated format records.

The writer packages only media referenced by the selected sheets. Images with the same ID share a file when their format and base64 data match. Drawing and header/footer relationship IDs are local to their respective parts.

## Image Geometry

Image geometry follows the stored OOXML column width, not the character count shown by Excel's UI. The [OOXML width-to-pixel formula](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.column) includes padding in the stored width. With our integer widths and seven-pixel digit-width assumption, stored width 14 gives 98 pixels, not 103. Adding five pixels in the image resolver would disagree with the emitted column XML. The existing column writer's approximation of a requested Grid pixel width is a separate concern.

Trailing columns use `sheetFormatPr@baseColWidth`, shared with the image resolver through `DEFAULT_BASE_COLUMN_WIDTH`. [This attribute excludes padding](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.sheetformatproperties), so the current base width of 10 gives `10 * 7 + 5 = 75` pixels. Font-metric-aware geometry remains separate work; these calculations retain the writer's seven-pixel assumption.
