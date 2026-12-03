import { UNKNOWN, type DraftFacelet } from '../../core/cube'

export const PALETTE = {
  U: { name: 'White', paint: '#f5f2e9', ink: '#222829' },
  R: { name: 'Red', paint: '#eb5757', ink: '#260708' },
  F: { name: 'Green', paint: '#47bf82', ink: '#082216' },
  D: { name: 'Yellow', paint: '#f3d354', ink: '#2d2605' },
  L: { name: 'Orange', paint: '#ff994c', ink: '#301a06' },
  B: { name: 'Blue', paint: '#638cf3', ink: '#0a142b' },
  [UNKNOWN]: { name: 'Unknown', paint: '#414e55', ink: '#f5f2e9' },
} as const satisfies Record<
  DraftFacelet,
  { name: string; paint: string; ink: string }
>

export function stickerStyle(color: DraftFacelet) {
  return { backgroundColor: PALETTE[color].paint, color: PALETTE[color].ink }
}
