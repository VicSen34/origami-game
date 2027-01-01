import type { FoldAction, Vec2 } from '../fold';
import type { MessageKey } from '../i18n';

/**
 * Figure definitions (architecture §5.1). Plain data: no Three, no DOM. The
 * target state of every step and the path keys are generated from the
 * solution by the loader, never written by hand.
 */
export type Level = 'principiante' | 'intermedio' | 'experto';

export interface FigureStep {
  /** Stable within the figure; results are stored per step id. */
  readonly id: string;
  /** The solution action. Lines are in the view frame of the solution's own route. */
  readonly action: FoldAction;
  /** Steps sharing a group are independent: any order is on the path (GDD §4.5). */
  readonly group?: string;
  /** Contrarreloj · Intermedio confirms at checkpoints (GDD §4.5). */
  readonly checkpoint?: boolean;
  /** Instruction and Pista 1 texts. */
  readonly text: MessageKey;
  readonly hint: MessageKey;
  /** Overrides of the hint delays for this step, seconds (Pista 1, 2, 3). */
  readonly hintDelaysS?: readonly [number, number, number];
  /** Time budget for par, seconds; default by kind (GDD §8). */
  readonly budgetS?: number;
  /** Manoeuvres: the paper point the player grabs (it is dragged to where it lands). */
  readonly grab?: Vec2;
}

export interface FinalPoseSpec {
  readonly creases: readonly { readonly line: readonly [Vec2, Vec2]; readonly angle: number }[];
  readonly ground: readonly [Vec2, Vec2, Vec2];
  readonly facing: readonly [Vec2, Vec2];
}

export interface FigureDef {
  readonly id: string;
  /** Raised whenever steps or par change; results are stored against it. */
  readonly version: number;
  readonly name: MessageKey;
  readonly level: Level;
  readonly paper: { readonly front: number };
  readonly steps: readonly FigureStep[];
  /**
   * The display pose at the end (architecture §4.3). Everything is in paper
   * space, as in manoeuvres, so it can be carried over to a paper folded in
   * another orientation: the folded creases on each line open to `angle`
   * degrees (180 = still folded flat, 0 = open; the rest stay folded); the
   * figure stands with the three `ground` points on the table, looking from
   * `facing[0]` to `facing[1]`.
   */
  readonly finalPose?: FinalPoseSpec;
  /** Tiempo objetivo for Contrarreloj; default from the step budgets (GDD §8). */
  readonly parMs?: number;
}
