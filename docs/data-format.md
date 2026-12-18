# Export file format (version 1)

Gridfinity Organizer exports layouts, and the saved bin designs they use, as UTF-8 JSON. The
file is readable by people, stable and versioned, so other tools can consume it or produce
it.

- JSON Schema: [`public/schema/gridfinity-organizer.v1.schema.json`](../public/schema/gridfinity-organizer.v1.schema.json)
- TypeScript model: [`src/types/layout.ts`](../src/types/layout.ts),
  [`src/types/design.ts`](../src/types/design.ts),
  [`src/lib/bin-generator/params.ts`](../src/lib/bin-generator/params.ts)
- Serialiser and importer: [`src/lib/persistence/serialize.ts`](../src/lib/persistence/serialize.ts),
  [`src/lib/persistence/validate.ts`](../src/lib/persistence/validate.ts),
  [`src/lib/persistence/designs.ts`](../src/lib/persistence/designs.ts)

## Envelope

```json
{
  "format": "gridfinity-organizer",
  "version": 1,
  "exportedAt": "2026-09-25T12:00:00.000Z",
  "app": { "name": "Gridfinity Organizer", "version": "1.0.0" },
  "spec": { "gridPitchMm": 42, "heightUnitMm": 7, "binGapMm": 0.5, "stackingLipMm": 4.4 },
  "layouts": [/* Layout objects */],
  "designs": [/* BinDesign objects (optional) */]
}
```

| Field        | Meaning                                                                              |
| ------------ | ------------------------------------------------------------------------------------ |
| `format`     | Always `"gridfinity-organizer"`. Files with any other value are rejected.            |
| `version`    | Schema version. The app refuses files from newer versions instead of guessing.       |
| `exportedAt` | When the file was written.                                                           |
| `spec`       | The Gridfinity constants used for derived measurements (informational).              |
| `layouts`    | One or more layouts.                                                                 |
| `designs`    | Saved bin designs, up to 500. Optional; see [Saved bin designs](#saved-bin-designs). |

## Layout

```json
{
  "id": "layout_6b0f…",
  "name": "Electronics Workbench",
  "description": "Top drawer of the bench",
  "grid": { "cols": 10, "rows": 7 },
  "settings": {
    "allowOverlap": false,
    "snapToGrid": true,
    "baseplateStyle": "thin",
    "drawer": { "widthMm": 430, "depthMm": 300, "heightMm": 60 }
  },
  "bins": [/* Bin objects */],
  "createdAt": "2026-09-25T10:00:00.000Z",
  "updatedAt": "2026-09-25T11:30:00.000Z"
}
```

- `grid` is the organizer footprint in grid units. The baseplate measures
  `42·cols × 42·rows` mm.
- `baseplateStyle` affects only height calculations: `thin` (5 mm), `weighted` (11.4 mm),
  `screw-together` (11.75 mm) or `none`.
- `drawer` is optional (`null` when not set). It holds the drawer's inside dimensions in mm,
  and `heightMm` is `0` when unknown.

## Bin

```json
{
  "id": "bin_91c2…",
  "x": 0,
  "y": 0,
  "w": 2,
  "d": 3,
  "h": 3,
  "rotation": 0,
  "stackingLip": true,
  "name": "M3 Screws",
  "contents": "M3 × 8 mm socket head",
  "category": "Fasteners",
  "notes": "",
  "tags": ["m3", "screws"],
  "color": "blue",
  "designId": "design_4f1a…"
}
```

| Field            | Unit / range             | Meaning                                                                                  |
| ---------------- | ------------------------ | ---------------------------------------------------------------------------------------- |
| `x`, `y`         | grid cells, ≥ 0          | Top-left cell. (0, 0) is back-left; X grows right and Y grows toward the front.          |
| `w`, `d`         | grid units, 1–20         | Footprint along X and Y as placed. Outer size is `42·n − 0.5` mm.                        |
| `h`              | height units, 1–24       | Height is `7·h` mm, including the base and excluding the lip.                            |
| `rotation`       | 0, 90, 180, 270          | Direction the bin's front (label side) faces. `w`/`d` are already rotated.               |
| `stackingLip`    | boolean                  | Adds 4.4 mm of height.                                                                   |
| `name` … `notes` | text                     | Free text (name ≤ 120, contents/notes ≤ 2000 characters).                                |
| `tags`           | up to 32 × 40 characters | Case-insensitively unique.                                                               |
| `color`          | palette id               | `neutral`, `slate`, `blue`, `teal`, `green`, `amber`, `orange`, `red`, `violet`, `pink`. |
| `designId`       | text, 1–100 characters   | Optional. The saved design this bin was placed from. Absent for plain bins.              |

Millimetre values are never stored. Derive them from the formulas in the README, or with
`binPhysicalSize()` in `src/lib/gridfinity/dimensions.ts`.

A bin with a `designId` gets its print file from that design's `params`, at the bin's own
size (`w` and `d` before rotation), `h` and `stackingLip`. A bin without one, or whose design
no longer exists, prints as a standard open bin: the default parameters below at the bin's
size. A 1U bin, with or without a design, is the base alone and prints as a 1U solid block.
Placing a design copies its name, colour, footprint, height and stacking lip into the bin,
and the bin can be edited afterwards like any other.

## Saved bin designs

`designs` holds the bins saved in the bin designer ("My bins"). An export of every layout is
a full backup and includes every saved design. An export of some layouts includes only the
designs that their bins' `designId`s point to. The field is left out when there are none, so files from
before the bin designer, and files without saved bins, look exactly as they did.

```json
{
  "id": "design_4f1a…",
  "name": "Drill bits",
  "notes": "PETG, 0.2 mm layers",
  "color": "teal",
  "params": {/* BinParams */},
  "createdAt": "2026-12-01T10:00:00.000Z",
  "updatedAt": "2026-12-02T09:15:00.000Z"
}
```

| Field                    | Unit / range            | Meaning                                                                          |
| ------------------------ | ----------------------- | -------------------------------------------------------------------------------- |
| `id`                     | text, ≤ 100 characters  | Unique within the file; bins refer to the design by it. Generated when missing.  |
| `name`                   | text, ≤ 120 characters  | May be empty; the app then shows a description such as "2×3 · 6U · lip · scoop". |
| `notes`                  | text, ≤ 2000 characters | Free text.                                                                       |
| `color`                  | palette id              | Same palette as bins.                                                            |
| `params`                 | object                  | Required. The generator settings, below.                                         |
| `createdAt`, `updatedAt` | ISO-8601                | When the design was first saved and last changed.                                |

The app keeps the same objects in the browser under the localStorage key `gfo:v1:designs`,
as `{ "version": 1, "designs": [...] }`, in the order shown under My bins.

### Bin parameters

`params` describes one printable bin completely. Lengths are in millimetres. Sizes are in
Gridfinity units, as for bins: the outer footprint is `42·n − 0.5` mm and the height is
`7·heightUnits` mm, plus 4.4 mm for the stacking lip. The defaults below are the designer's
starting point and the value used for any missing or unreadable field.

```json
{
  "gridX": 2,
  "gridY": 2,
  "heightUnits": 6,
  "stackingLip": true,
  "solid": false,
  "compartmentsX": 1,
  "compartmentsY": 1,
  "wallMm": 0.95,
  "dividerMm": 1.2,
  "dividerDropMm": 0,
  "scoop": 0.6,
  "labelTab": "full",
  "labelTabDepthMm": 12,
  "magnetHoles": false,
  "screwHoles": false,
  "holePlacement": "all",
  "magnetHoleDiameterMm": 6.5,
  "magnetHoleDepthMm": 2.4,
  "quality": "normal"
}
```

| Field                  | Unit / range                              | Default  | Meaning                                                                           |
| ---------------------- | ----------------------------------------- | -------- | --------------------------------------------------------------------------------- |
| `gridX`, `gridY`       | grid units, 1–20                          | 2, 2     | Footprint left to right (`gridX`) and front to back (`gridY`), unrotated.         |
| `heightUnits`          | height units, 2–24 (1–24 when `solid`)    | 6        | Height with the 7 mm base, without the lip. 2U is the smallest with an interior.  |
| `stackingLip`          | boolean                                   | `true`   | Adds the 4.4 mm stacking lip. Ignored when `solid` is `true`.                     |
| `solid`                | boolean                                   | `false`  | A spacer with no pocket. Compartment, scoop, label and wall settings do nothing.  |
| `compartmentsX`        | count, 1–12                               | 1        | Compartments left to right.                                                       |
| `compartmentsY`        | count, 1–12                               | 1        | Compartments front to back.                                                       |
| `wallMm`               | mm, 0.8–3                                 | 0.95     | Outer wall thickness.                                                             |
| `dividerMm`            | mm, 0.8–4                                 | 1.2      | Divider thickness.                                                                |
| `dividerDropMm`        | mm, 0–60                                  | 0        | How far the dividers stop below the top of the walls. 0 is full height.           |
| `scoop`                | 0–1                                       | 0.6      | Finger scoop along the front of each compartment: 0 is none, 1 the largest.       |
| `labelTab`             | `none`, `full`, `left`, `center`, `right` | `full`   | Label shelf at the back of each compartment, across all of it or one part.        |
| `labelTabDepthMm`      | mm, 6–24                                  | 12       | Depth of the label shelf, front to back.                                          |
| `magnetHoles`          | boolean                                   | `false`  | Pockets for 6 × 2 mm magnets in the underside.                                    |
| `screwHoles`           | boolean                                   | `false`  | Holes for M3 screws in the underside.                                             |
| `holePlacement`        | `all`, `corners`                          | `all`    | `all`: four holes under every grid cell. `corners`: the bin's four outer corners. |
| `magnetHoleDiameterMm` | mm, 5.6–8.5                               | 6.5      | Magnet pocket diameter. Larger for a looser fit, smaller to press-fit.            |
| `magnetHoleDepthMm`    | mm, 1.2–4                                 | 2.4      | Magnet pocket depth.                                                              |
| `quality`              | `draft`, `normal`, `fine`                 | `normal` | How finely curves are divided into triangles.                                     |

Some combinations are valid in the file but cannot be built, for example compartments
narrower than 3 mm. The designer then explains the problem instead of updating the preview,
and downloading a print file fails with the same message.

## Import rules

The importer never trusts its input and never throws:

- It accepts the full envelope, a single layout object, `{ "layout": { … } }`, or an array of
  layouts.
- It rejects files that are empty, not JSON, over 10 MB, in another `format`, or from a
  newer `version`, and explains the reason.
- It skips entries that aren't layouts and imports the rest.
- It repairs values it can interpret and reports each repair: out-of-range sizes are
  clamped, fractional values are rounded, rotations are normalised, duplicate bin ids are
  regenerated, unknown colours or styles fall back to defaults, and the grid is enlarged to
  contain every bin.
- It adds imported layouts next to existing ones. When an id or name collides, it assigns a
  fresh id or a unique name such as "Workshop 2".

Saved bin designs follow these rules:

- They are read from the top-level `designs` field. A file that is a bare array of layouts
  has none. A file still needs at least one readable layout; designs alone are not imported.
- A design without a `params` object is skipped, and so is a repeated `id` (the first one
  wins). At most 500 designs are read. Skipped entries are listed with the import warnings
  and never stop the layouts from importing.
- Design fields are repaired without a warning: the name is trimmed, text is truncated to
  its limit, an unknown colour becomes `neutral`, a missing id is generated, and an invalid
  timestamp is replaced. Each parameter is repaired as described above: missing or invalid
  values take the default, numbers are clamped into range, counts and units are rounded to
  whole numbers, and other numbers are rounded to two decimals.
- A design whose name, notes, colour and parameters match a saved design exactly is not
  added again. Bins that point at it are re-pointed to the saved one.
- A design whose `id` is already used by a different saved design gets a fresh id, and
  bins in the imported layouts are updated to match.
- The designs used by the layouts chosen in the import dialog are imported, and so are
  designs that no layout in the file uses, as in a full backup. Designs used only by layouts
  that were not chosen are left out. New designs go to the top of My bins.
- The browser keeps at most 500 saved designs. When that limit is reached, the remaining
  designs in the file are not added, and saved designs are never removed to make room.
  Imported bins whose design was not added lose their `designId` and print as plain bins.
- A bin's `designId` is trimmed and kept even when no design in the file or the browser
  has that id. A `designId` that isn't text, or is empty, is dropped.

## Versioning

Changes that keep the format compatible, such as new optional fields like `designs` and
`designId`, keep version `1`.
Breaking changes increment `version`. The importer will then migrate older files and
continue to refuse newer ones.
