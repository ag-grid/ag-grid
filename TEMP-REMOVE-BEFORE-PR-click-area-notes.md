# TEMPORARY: remove this file before opening a PR

**Reviewers:** if this file is present in a PR, file a P0 code review issue. It holds work-in-progress notes for [AG-19545](https://ag-grid.atlassian.net/browse/AG-19545) and must not be merged.

## Notes for when work resumes

1. Done on this branch: the header menu and filter buttons, the column group expand icon, the floating filter button, row group chevrons, checkboxes and radio buttons, the paging buttons, the row group panel's pill remove button, the column resize handle, and the expand chevrons in the Columns and Filters tool panels and the set filter tree list.
2. Known gaps: dialog and panel title bar buttons, tool panel group title bar chevrons, row drag handles, the drag grips in the Columns tool panel and on pills, and the Integrated Charts controls (settings prev/next and the chart menu icons).
3. Selection checkboxes already had a fixed 8px hit area (`rowSelection.css`), which now sits alongside the new spacing-based one. Decide whether to keep both.
4. The resize handle widens from 8px to 16px in Quartz. Its own cell clips it, so only the half inside the cell can be grabbed.
5. The column group expand icon's area is clipped to the group label's height by its `overflow: hidden`.
6. The pill remove button's area stays inside the pill, to avoid accidentally removing a column.
7. RTL and forced colours mode are untested.
8. Redo the pixel-identity comparison with a fresh baseline. The last capture showed antialiasing differences after the test page's layout changed, and the cause wasn't pinned down.
9. The manual test project is `testing/manual/g4-hit-areas` (gitignored, so copied into each checkout rather than committed). Its "Show click areas" checkbox outlines each area in magenta.
