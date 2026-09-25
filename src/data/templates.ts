/**
 * Starter templates. Plain data in the same shape as an exported layout, so
 * community templates could later be fetched from a server and fed through
 * the same import validation.
 */
import { createBin, createLayout } from '@/lib/layout/factory';
import type { Bin, BinColorId, Layout } from '@/types/layout';

export interface TemplateDefinition {
  id: string;
  name: string;
  description: string;
  build: () => Layout;
}

type BinSeed = [
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  name: string,
  contents: string,
  category: string,
  tags?: string[],
  color?: BinColorId,
];

function bins(seeds: BinSeed[]): Bin[] {
  return seeds.map(([x, y, w, d, h, name, contents, category, tags = [], color = 'neutral']) =>
    createBin({ x, y, w, d, h, name, contents, category, tags, color }),
  );
}

export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: 'electronics',
    name: 'Electronics Workbench',
    description: 'Fasteners, passives and microcontroller parts for a 420 × 294 mm drawer.',
    build: () =>
      createLayout('Electronics Workbench', {
        description: 'Example layout — fasteners, passives and dev boards.',
        grid: { cols: 10, rows: 7 },
        settings: { drawer: { widthMm: 430, depthMm: 300, heightMm: 60 } },
        bins: bins([
          [
            0,
            0,
            1,
            1,
            3,
            'M3 Screws',
            'M3 × 8 mm socket head',
            'Fasteners',
            ['m3', 'screws'],
            'blue',
          ],
          [1, 0, 1, 1, 3, 'M3 Nuts', 'M3 hex nuts', 'Fasteners', ['m3', 'nuts'], 'blue'],
          [2, 0, 1, 1, 3, 'M3 Washers', 'M3 flat washers', 'Fasteners', ['m3', 'washers'], 'blue'],
          [
            3,
            0,
            1,
            1,
            3,
            'M3 Heat-set Inserts',
            'M3 × 5.7 mm brass inserts',
            'Fasteners',
            ['m3', 'inserts'],
            'blue',
          ],
          [
            4,
            0,
            2,
            1,
            3,
            'M2 / M2.5 Screws',
            'Assorted small screws',
            'Fasteners',
            ['m2', 'screws'],
            'blue',
          ],
          [6, 0, 2, 2, 3, 'Resistors', 'E12 kit, 1/4 W', 'Passives', ['smd', 'tht'], 'amber'],
          [8, 0, 2, 2, 3, 'Capacitors', 'Ceramic + electrolytic', 'Passives', [], 'amber'],
          [
            0,
            1,
            2,
            2,
            3,
            'Arduino Parts',
            'Nano, Pro Micro, shields',
            'Dev boards',
            ['arduino'],
            'teal',
          ],
          [
            2,
            1,
            2,
            2,
            3,
            'ESP32 Boards',
            'DevKitC, C3 mini',
            'Dev boards',
            ['esp32', 'wifi'],
            'teal',
          ],
          [4, 1, 2, 3, 6, 'Jumper Wires', 'M-M, M-F, F-F', 'Wiring', [], 'green'],
          [
            0,
            3,
            1,
            2,
            3,
            'Soldering Tips',
            'T12 tips, chisel + conical',
            'Soldering',
            ['t12'],
            'orange',
          ],
          [1, 3, 1, 2, 3, 'Flux & Wick', 'Flux pen, 2 mm wick', 'Soldering', [], 'orange'],
          [2, 3, 2, 1, 3, 'Heat Shrink', 'Assorted 2:1 tubing', 'Wiring', [], 'green'],
          [2, 4, 2, 1, 3, 'Connectors', 'JST-XH, Dupont housings', 'Wiring', ['jst'], 'green'],
          [6, 2, 2, 2, 3, 'LEDs', '3 mm / 5 mm, WS2812', 'Passives', ['led'], 'amber'],
          [8, 2, 2, 2, 3, 'Sensors', 'Temp, IMU, distance', 'Dev boards', [], 'teal'],
          [0, 5, 3, 2, 6, 'Multimeter Probes', 'Probes, clips, spare fuses', 'Tools', [], 'slate'],
          [3, 5, 3, 2, 6, 'Hand Tools', 'Flush cutters, tweezers', 'Tools', [], 'slate'],
          [6, 4, 4, 3, 6, 'Project Box', 'Work in progress', 'Projects', [], 'violet'],
        ]),
      }),
  },
  {
    id: 'printer',
    name: '3D Printer Toolkit',
    description: 'Nozzles, hex keys and maintenance parts for a printer side cart.',
    build: () =>
      createLayout('3D Printer Toolkit', {
        description: 'Example layout — printer maintenance and spares.',
        grid: { cols: 8, rows: 5 },
        bins: bins([
          [
            0,
            0,
            1,
            1,
            3,
            'Nozzles 0.4',
            'Brass + hardened 0.4 mm',
            'Hotend',
            ['nozzles'],
            'orange',
          ],
          [1, 0, 1, 1, 3, 'Nozzles 0.6', 'Hardened steel 0.6 mm', 'Hotend', ['nozzles'], 'orange'],
          [2, 0, 1, 1, 3, 'Thermistors', '100k NTC, spare', 'Hotend', [], 'orange'],
          [3, 0, 1, 1, 3, 'Heater Cartridges', '24 V 40 W', 'Hotend', [], 'orange'],
          [4, 0, 2, 1, 3, 'PTFE & Couplers', 'Capricorn tube, PC4-M10', 'Extruder', [], 'red'],
          [6, 0, 2, 2, 6, 'Hex Keys', 'Metric set 1.5–5 mm', 'Tools', ['hex'], 'slate'],
          [0, 1, 2, 2, 6, 'Scrapers', 'Spatula, deburring tool', 'Tools', [], 'slate'],
          [2, 1, 2, 1, 3, 'Belts & Pulleys', 'GT2 6 mm, 20T pulleys', 'Motion', ['gt2'], 'blue'],
          [4, 1, 2, 1, 3, 'Bearings', '608ZZ, LM8UU', 'Motion', [], 'blue'],
          [2, 2, 2, 1, 3, 'Magnets', '6 × 2 mm neodymium', 'Gridfinity', ['magnets'], 'violet'],
          [4, 2, 2, 1, 3, 'Screws M3', 'Assorted M3', 'Fasteners', ['m3'], 'blue'],
          [0, 3, 4, 2, 6, 'Glue & Cleaning', 'IPA, glue stick, wipes', 'Bed', [], 'green'],
          [4, 3, 4, 2, 6, 'Spare Parts', 'Fans, belts, hotend spares', 'Spares', [], 'neutral'],
        ]),
      }),
  },
];
