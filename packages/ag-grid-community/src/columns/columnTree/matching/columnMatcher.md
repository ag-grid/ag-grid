# Column matching

When `columnDefs` is set again, a column keeps its state when its definition shows which column it is (its values,
`headerName` and groups), wherever it moved. Where definitions cannot tell columns apart, they keep their state in
order.

Each new column or group definition is matched to at most one column or group the previous definitions built, and each
of those to at most one definition. A matched column keeps its state (width, sort, filter, pinning, and its place with
`maintainColumnOrder`) apart from the stateful attributes the new definition sets; a matched group keeps its open state.
Only what the definitions themselves set counts, never what `defaultColDef`, `defaultColGroupDef` or a column type
gives. A `headerName` of `null` or `''` is none.

## Columns

### 1. A definition with a `colId`

It takes the column with that id, whatever built it, unless another definition took it, a column outside the
definitions (a pivot result column, say) now has the id, or it is a pivot result column whose value column is gone. A
`colId` an earlier column definition declares, an earlier group declares as its `groupId` when no column has it, or a
column outside the definitions has (warning 273), is matched by rule 2 instead.

### 2. Every other definition

It keeps the column built from the same definition object, also when that object was edited in place.

Else it takes a column of its own **key**: its `colId` (a repeat of rule 1), else its `field`, else none (**keyless**).
A `colId` and a `field` with the same text are different keys, unless they are on one definition. A column has the key
of the definition that built it, as it now reads, when its id was made from that key: the key, the key with a `_1`,
`_2`… suffix, or a number for no key.

The definitions and columns of a key left pair by these steps, each in definition order and previous column order:

1. **Alike**: those with the same values in the same groups, then the same values, then the same `headerName` in the
   same groups, then the same `headerName`, pair in order within each class.
2. **In order**: where as many definitions as columns of a key are left, they pair in order. Without a key, only a
   rename pairs: a definition setting other values than its column's, `headerName` aside, is another column. A key one
   of whose ids a column outside the definitions holds skips this step.

Every definition left gets a new column.

- **Values**: every property the definition sets, a function or object only as set.
- **Groups**: the groups above it, outermost first, padding skipped; a group is the same by `groupId`, else by
  `headerName`.

A column is not available to rule 2 when a new definition of another key declares its id as its `colId`, or makes it
from its `field` when the grid generated it, or a new group declares it as its `groupId`: that definition gets the id,
as in a new grid. A column given its id by a `colId` and kept as the same definition object keeps it: the `field` gets a
suffix.

## Groups

### 1. A group with a `groupId`

It takes the group with that `groupId`, unless another column or group now has the id. A new group takes the open state
of an old one declaring the same `groupId`, whatever id it got (warning 273): of several, in definition order.

### 2. A group without `groupId`

It takes a group without `groupId` by the first of these that has one:

1. the same definition object;
2. the same `headerName` (or both none): the one holding most of its matched columns, else the first left in the
   previous definitions' order;
3. the one holding most of its matched columns, a rename;
4. its position among those left, when as many groups without `groupId` are left on each side.

Of old groups holding as many, the innermost, then the first in the new definitions' order; inner new groups choose
first.

### Kept or recreated

A matched group whose definition is the same but `children` and `headerName` stays the same group, renamed when its
`headerName` changed (a property set to `null` or `undefined` counts as not set); else it is a new group with the matched group's open state. A matched group whose id a new
definition declares, or another column or group now has, gives only its open state.

## Examples

With `field: 'price'` on every definition (`X p`: headerName `X`, another value `p`):

| Before                  | After                      | Result                                                      |
| ----------------------- | -------------------------- | ----------------------------------------------------------- |
| `[Bid, Ask]`            | `[Ask, Bid]`               | each keeps its column                                       |
| `[Bid, Ask, Mid]`       | `[Mid, Quote]`             | Mid keeps its column                                        |
| `[X p, X q]`            | `[X q, X p]`               | each keeps its column                                       |
| `[X, X, X]`             | `[X, X]`                   | the first two columns, in order                             |
| `[X, X, X]`             | `[X, Y, X]`                | the X take the first two columns in order, Y the third      |
| `[G[X p], H[X q]]`      | `[G[X q], H[X r]]`         | X q keeps its column (values), X r takes X p's (headerName) |
| `[Y[X], Z[X]]`          | `[Z[X], Y[X]]`             | each X keeps the column of its group                        |
| `[A, B, C]`             | `[A, B2, C]`               | B2 keeps B's column (in order)                              |
| `[A, B, C]`             | `[B, C, N]`                | N takes A's column, the one left                            |
| `[Total]` (valueGetter) | `[Actions]` (cellRenderer) | without a key, Actions is new: not a rename                 |
