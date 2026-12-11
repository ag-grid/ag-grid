# Excel Export Internals

## Public and Private

Customer-facing types are declared in Community's `interfaces/iExcelCreator.ts` and explicitly exported by its `main.ts`. Preserve their names and shapes, including older implementation-oriented contracts such as `ExcelOOXMLTemplate`, `ExcelWorksheet` and `ExcelFactoryMode`.

The XML helper types in Community's `interfaces/iXmlFactory.ts` are published internals, marked `AG_GRID_INTERNAL`. This is different from the package-private types below: exporting a declaration from a source file does not make it part of the package API.

## Internal Organisation

| Location                           | Responsibility                                                                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `excelSerializingSession.ts`       | Grid projection, `ExcelGridSessionConfig` and `ExcelStyleLinkerParams`; Grid objects and callbacks stay here and in the adapter.                 |
| `workbookTypes.ts`                 | Workbook options, worksheet resources and `SerializedWorksheet` identity; the private cell/style extensions and generated table/comment records. |
| `drawingTypes.ts`                  | Image placements, anchors and resource IDs. Cell coordinates are zero-based; drawing geometry uses EMUs.                                         |
| `files/ooxml/styles/styleTypes.ts` | `Ooxml*` font, fill, border, number-format and cell-format records after style conversion.                                                       |
| `assets/xmlFactory.ts`             | The XML writer's iterable child-node contract.                                                                                                   |

`SerializedWorksheet` is an already-written sheet plus its resources, not customer worksheet input. `OoxmlTable` is a structured Excel table, not the public `ExcelTable` row/column container. `WorksheetStyle` adds exporter-generated fields without extending the public style API.

Reuse public leaf types where their meaning is unchanged. Introduce a private type only for a different role or shape; do not create a second declaration with a public type's name. Keep single-consumer helpers beside their implementation and import moved types from their canonical module, without compatibility barrels for private paths.

## Boundaries

Internal template methods retain concrete argument types instead of the public `ExcelOOXMLTemplate` contract's `any` parameters. Public contracts remain unchanged.

The existing cell model still accepts legacy and OOXML data-type spellings, and shared-string registration updates values in place. These types do not promise an immutable or fully normalised document model.

`excelTypeBoundaries.test.ts` guards declaration names and package exports. Documentation generation is also part of verification: its declaration lookup is name-based, so different private and public declarations must not share a name.

The declaration scan is limited to `excelExport` and the two Community contract files above. The package-export check follows re-export paths from the entry points, including imported bindings that are re-exported, but skips ordinary implementation imports. Each candidate path is read at most once per export graph. Do not limit export traversal to the Excel directory: a barrel elsewhere can also leak an Excel implementation symbol.

## Legacy Export Mode

`IExcelCreator.setFactoryMode` changes the shared export guard flag, not workbook ownership. Setting `SINGLE_SHEET` retains prepared worksheets for later multi-sheet packaging. Independent single-sheet exports do not consume those worksheets. Completing or failing the owning workbook clears its session and resets the mode; a detached older job cannot reset a newer session's mode.

Grid preparation collects rows and images locally until `Workbook.addWorksheet` registers them. A preparation error retains completed sheets and resets the export guard, or closes the session if it has no sheets. Registration and packaging errors still fail the workbook because its resources may be partially updated. Recovery only changes the guard for the owning session.

Legacy worksheet strings use content matching with positional fallback for edited XML, bounded by the number of prepared sheets. An edited string can equal another worksheet's XML, so repeated strings cannot always be rejected. The document writer's sheet handles retain strict ownership and duplicate checks.

## Image Geometry

Image geometry follows the stored OOXML column width, not the character count shown by Excel's UI. The [OOXML width-to-pixel formula](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.column) includes padding in the stored width. With our integer widths and seven-pixel digit-width assumption, stored width 14 gives 98 pixels, not 103. Adding five pixels in the image resolver would disagree with the emitted column XML. The existing column writer's approximation of a requested Grid pixel width is a separate concern.

Trailing columns use `sheetFormatPr@baseColWidth`, shared with the image resolver through `DEFAULT_BASE_COLUMN_WIDTH`. [This attribute excludes padding](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.sheetformatproperties), so the current base width of 10 gives `10 * 7 + 5 = 75` pixels. Font-metric-aware geometry remains separate work; these calculations retain the writer's seven-pixel assumption.

## Image Extensions

Body-image `xdr:cNvPr` retains the legacy `adec:decorative val="0"` extension for Grayscale, Sepia and Washout images, alongside the escaped `descr` from `altText`. This is explicit accessibility metadata, not part of the recolour effect. [MS-ODRAWXML's decorative flag](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/1c5cfa5e-0042-48e3-ba41-2cc88fcc0266) defines no default establishing equivalence between omission and an explicit false value. Preserve the existing marker rather than assuming every accessibility consumer treats them identically. Images without recolouring retain their previous omission of this marker.

The former `a16:creationId` is deliberately omitted: every picture reused the same hard-coded GUID. The exporter does not need that Office creation identifier to render pictures; do not reinstate a shared identifier when adding other extensions.

AG-5857's LibreOffice investigation identified ZIP directory entries missing trailing slashes. Correcting only those entries fixed extraction without changing the drawing XML. The historical reader failure was not reproduced, and removal of Office extensions was not established as its remedy. LibreOffice is an investigation tool, not a supported export target: reader-specific compatibility must not silently discard Excel accessibility metadata.
