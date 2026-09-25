import { Dialog } from '@/components/ui/Dialog';
import { BASEPLATE_STYLES, GRIDFINITY_SPEC as S } from '@/config/gridfinity';
import { binOuterMm, heightUnitsToMm } from '@/lib/gridfinity/dimensions';
import { formatNumber } from '@/lib/gridfinity/measurement';
import { useUiStore } from '@/state/uiStore';

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <tr className="border-b border-line last:border-b-0">
      <th
        scope="row"
        className="py-1.5 pr-3 text-left align-top text-[12.5px] font-normal text-fg-2"
      >
        {label}
      </th>
      <td className="py-1.5 pr-3 text-right align-top text-[12.5px] font-medium whitespace-nowrap text-fg tabular">
        {value}
      </td>
      <td className="py-1.5 align-top text-[11.5px] text-fg-3">{note}</td>
    </tr>
  );
}

/** Documents every dimension and assumption the app uses. */
export function AboutMeasurementsDialog() {
  const open = useUiStore((s) => s.dialog === 'about');
  const close = useUiStore((s) => s.closeDialog);
  const mm = (v: number) => `${formatNumber(v)} mm`;
  return (
    <Dialog
      open={open}
      onClose={close}
      title="How measurements work"
      description="Every dimension in the app is derived from these Gridfinity specification values."
      width={660}
    >
      <table className="w-full">
        <tbody>
          <Row
            label="Grid unit (1U) pitch"
            value={mm(S.gridPitchMm)}
            note="Centre-to-centre spacing in X and Y."
          />
          <Row
            label="Height unit"
            value={mm(S.heightUnitMm)}
            note="Bin heights are whole multiples of this."
          />
          <Row
            label="Bin outer size"
            value={`42·N − ${formatNumber(S.binGapMm)}`}
            note={`${formatNumber(S.binClearancePerSideMm)} mm clearance per side, constant for any size: 1U = ${mm(binOuterMm(1))}, 2U = ${mm(binOuterMm(2))}, 3U = ${mm(binOuterMm(3))}.`}
          />
          <Row
            label="Bin height"
            value="7·h"
            note={`Measured from the underside of the base to the top of the walls, including the ${mm(S.baseHeightMm)} base and excluding the lip. 3U = ${mm(heightUnitsToMm(3))}.`}
          />
          <Row
            label="Stacking lip"
            value={`+${mm(S.stackingLip.heightMm)}`}
            note="Optional, per bin (0.7 + 1.8 + 1.9 mm profile)."
          />
          <Row label="Bin corner radius" value={mm(S.binCornerRadiusMm)} />
          <Row
            label="Base profile"
            value={mm(S.baseProfile.heightMm)}
            note={`${formatNumber(S.baseProfile.bottomChamferMm)} / ${formatNumber(S.baseProfile.verticalMm)} / ${formatNumber(S.baseProfile.topChamferMm)} mm (45° / vertical / 45°).`}
          />
          <Row
            label="Baseplate cell"
            value={`${S.gridPitchMm} × ${S.gridPitchMm} mm`}
            note="A W × D baseplate measures exactly 42·W × 42·D mm."
          />
          <Row
            label="Baseplate socket profile"
            value={mm(S.baseplateProfile.heightMm)}
            note={`${formatNumber(S.baseplateProfile.bottomChamferMm)} / ${formatNumber(S.baseplateProfile.verticalMm)} / ${formatNumber(S.baseplateProfile.topChamferMm)} mm; minimum baseplate height ${mm(S.baseplateMinHeightMm)}.`}
          />
          <Row
            label="Magnets"
            value={`${S.hardware.magnetDiameterMm} × ${S.hardware.magnetThicknessMm} mm`}
            note={`Holes ${formatNumber(S.hardware.magnetHoleDiameterMm)} mm, ${formatNumber(S.hardware.holeSpacingMm)} mm apart.`}
          />
        </tbody>
      </table>

      <h3 className="mt-4 mb-1 text-[12.5px] font-semibold text-fg">Assumptions</h3>
      <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-fg-2">
        <li>
          Bin positions are whole grid cells: bins seat in baseplate sockets, so there is no free
          positioning. Position (0, 0) is the back-left cell.
        </li>
        <li>
          “Top above drawer floor” assumes the bin's underside sits level with the bottom of the
          socket (the 45° chamfers of base and socket mate there), plus any material the chosen
          baseplate style adds underneath:{' '}
          {BASEPLATE_STYLES.filter((s) => s.id !== 'none')
            .map((s) => `${s.label.toLowerCase()} +${formatNumber(s.extraThicknessMm)} mm`)
            .join(', ')}
          .
        </li>
        <li>
          Wall thickness, dividers and label tabs vary between bin generators, so the app does not
          report interior dimensions.
        </li>
        <li>
          Printers and filament shrink differently; check a test print before committing to a tight
          drawer fit.
        </li>
      </ul>
      <p className="mt-3 text-[11.5px] leading-relaxed text-fg-3">
        Sources: the community Gridfinity specification (gridfinity.xyz) and the Gridfinity Rebuilt
        OpenSCAD reference implementation. Gridfinity was created by Zack Freedman.
      </p>
    </Dialog>
  );
}
