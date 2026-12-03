import { FACELETS, faceletLabel } from '../../core/geometry'
import type { ObservationInput } from '../../core/inference/observations'
import { PALETTE } from '../sandbox/palette'
import type { PlanningConfig, Predicate, ProofInput } from './types'

export const DEFAULT_PLANNING_CONFIG: PlanningConfig = {
  goal: 'white-cross',
  stickerIndex: 0,
  stickerColor: 'U',
  protect: 'none',
  protectEveryStep: true,
  frame: 'canonical',
  word: '',
}

const namedPredicates = {
  'white-face': {
    label: 'Solid white face',
    matches: ({ face }) => face === 'U',
  },
  'white-cross': {
    label: 'Aligned white cross',
    matches: ({ face, number }) =>
      face === 'U'
        ? [2, 4, 5, 6, 8].includes(number)
        : face !== 'D' && number === 2,
  },
  'white-layer': {
    label: 'Aligned white layer',
    matches: ({ face, number }) =>
      face === 'U' || (face !== 'D' && number <= 3),
  },
  solved: { label: 'Solved cube', matches: () => true },
} satisfies Record<
  Exclude<PlanningConfig['goal'], 'sticker'>,
  {
    label: string
    matches: (facelet: (typeof FACELETS)[number]) => boolean
  }
>

function named(id: keyof typeof namedPredicates): Predicate {
  const { label, matches } = namedPredicates[id]
  return {
    id,
    label,
    stickers: FACELETS.flatMap((facelet, index) =>
      matches(facelet) ? [{ index, color: facelet.face }] : [],
    ),
  }
}

export function proofInput(
  revision: string,
  observations: ObservationInput,
  config: PlanningConfig,
): ProofInput {
  const goal: Predicate =
    config.goal === 'sticker'
      ? {
          id: 'sticker',
          label: `${faceletLabel(config.stickerIndex)} is ${PALETTE[config.stickerColor].name}`,
          stickers: [
            { index: config.stickerIndex, color: config.stickerColor },
          ],
        }
      : named(config.goal)
  return {
    revision,
    observations,
    goal,
    protected: config.protect === 'none' ? [] : [named(config.protect)],
    protectEveryStep: config.protectEveryStep,
    frame: config.frame,
  }
}
