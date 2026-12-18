/**
 * Minimal ZIP writer (STORE method, no compression).
 *
 * Used for 3MF packages and for downloading several print files at once.
 * Mesh data compresses poorly enough that storing keeps this tiny and fast,
 * and every ZIP reader (and every slicer reading 3MF) supports it.
 */

export interface ZipEntry {
  /** Path inside the archive, using forward slashes. */
  name: string;
  data: Uint8Array | string;
  /** Modification time (defaults to now). */
  date?: Date;
}

let crcTable: Uint32Array | null = null;

function table(): Uint32Array {
  if (crcTable) return crcTable;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  crcTable = t;
  return t;
}

export function crc32(data: Uint8Array): number {
  const t = table();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = t[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** MS-DOS date and time (local time, 2 s resolution). DOS dates cover 1980–2107. */
function dosDateTime(input: Date): { time: number; date: number } {
  const valid = Number.isFinite(input.getTime());
  const year = valid ? input.getFullYear() : 1980;
  // Out of range (or invalid) dates are pinned to the nearest representable one.
  const d =
    !valid || year < 1980
      ? new Date(1980, 0, 1)
      : year > 2107
        ? new Date(2107, 11, 31, 23, 59, 58)
        : input;
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const encoder = new TextEncoder();

/** Build a ZIP archive. Names must be unique. */
export function createZip(entries: readonly ZipEntry[]): Uint8Array<ArrayBuffer> {
  // Without the ZIP64 extension an archive holds at most 65 535 entries.
  if (entries.length > 0xffff) throw new Error('Too many files for one archive');
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.name)) throw new Error(`Duplicate file name in archive: ${e.name}`);
    seen.add(e.name);
  }
  const files = entries.map((e) => {
    const data = typeof e.data === 'string' ? encoder.encode(e.data) : e.data;
    const name = encoder.encode(e.name);
    return { name, data, crc: crc32(data), ...dosDateTime(e.date ?? new Date()) };
  });

  let size = 22; // end of central directory
  for (const f of files) size += 30 + f.name.length + f.data.length + 46 + f.name.length;
  if (size > 0xffffffff) throw new Error('Archive too large');
  const buffer = new ArrayBuffer(size);
  const out = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const offsets: number[] = [];
  let o = 0;
  const FLAG_UTF8 = 0x0800;

  for (const f of files) {
    offsets.push(o);
    view.setUint32(o, 0x04034b50, true);
    view.setUint16(o + 4, 20, true); // version needed
    view.setUint16(o + 6, FLAG_UTF8, true);
    view.setUint16(o + 8, 0, true); // STORE
    view.setUint16(o + 10, f.time, true);
    view.setUint16(o + 12, f.date, true);
    view.setUint32(o + 14, f.crc, true);
    view.setUint32(o + 18, f.data.length, true);
    view.setUint32(o + 22, f.data.length, true);
    view.setUint16(o + 26, f.name.length, true);
    view.setUint16(o + 28, 0, true);
    out.set(f.name, o + 30);
    out.set(f.data, o + 30 + f.name.length);
    o += 30 + f.name.length + f.data.length;
  }

  const cdStart = o;
  files.forEach((f, i) => {
    view.setUint32(o, 0x02014b50, true);
    view.setUint16(o + 4, 20, true); // version made by
    view.setUint16(o + 6, 20, true); // version needed
    view.setUint16(o + 8, FLAG_UTF8, true);
    view.setUint16(o + 10, 0, true);
    view.setUint16(o + 12, f.time, true);
    view.setUint16(o + 14, f.date, true);
    view.setUint32(o + 16, f.crc, true);
    view.setUint32(o + 20, f.data.length, true);
    view.setUint32(o + 24, f.data.length, true);
    view.setUint16(o + 28, f.name.length, true);
    view.setUint16(o + 30, 0, true); // extra
    view.setUint16(o + 32, 0, true); // comment
    view.setUint16(o + 34, 0, true); // disk
    view.setUint16(o + 36, 0, true); // internal attrs
    view.setUint32(o + 38, 0, true); // external attrs
    view.setUint32(o + 42, offsets[i]!, true);
    out.set(f.name, o + 46);
    o += 46 + f.name.length;
  });

  const cdSize = o - cdStart;
  view.setUint32(o, 0x06054b50, true);
  view.setUint16(o + 8, files.length, true);
  view.setUint16(o + 10, files.length, true);
  view.setUint32(o + 12, cdSize, true);
  view.setUint32(o + 16, cdStart, true);
  return out;
}

/** Make `name` unique among `used` by adding " (2)", " (3)"… before the extension. */
export function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
}
