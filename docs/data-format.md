# Export file format (version 1)

Gridfinity Organizer exports layouts as UTF-8 JSON. The file is readable by people,
stable and versioned, so other tools can consume it or produce it.

- JSON Schema: [`public/schema/gridfinity-organizer.v1.schema.json`](../public/schema/gridfinity-organizer.v1.schema.json)
- TypeScript model: [`src/types/layout.ts`](../src/types/layout.ts)
- Serialiser and importer: [`src/lib/persistence/serialize.ts`](../src/lib/persistence/serialize.ts),
  [`src/lib/persistence/validate.ts`](../src/lib/persistence/validate.ts)

## Envelope

```json
{
  "format": "gridfinity-organizer",
  "version": 1,
  "exportedAt": "2026-09-25T12:00:00.000Z",
  "app": { "name": "Gridfinity Organizer", "version": "1.0.0" },
  "spec": { "gridPitchMm": 42, "heightUnitMm": 7, "binGapMm": 0.5, "stackingLipMm": 4.4 },
  "layouts": [/* Layout objects */]
}
```

| Field        | Meaning                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| `format`     | Always `"gridfinity-organizer"`. Files with any other value are rejected.      |
| `version`    | Schema version. The app refuses files from newer versions instead of guessing. |
| `exportedAt` | When the file was written.                                                     |
| `spec`       | The Gridfinity constants used for derived measurements (informational).        |
| `layouts`    | One or more layouts.                                                           |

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
  "color": "blue"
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

Millimetre values are never stored. Derive them from the formulas in the README, or with
`binPhysicalSize()` in `src/lib/gridfinity/dimensions.ts`.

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

## Versioning

Changes that keep the format compatible, such as new optional fields, keep version `1`.
Breaking changes increment `version`. The importer will then migrate older files and
continue to refuse newer ones.
