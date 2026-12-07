import {
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade
} from 'ts-fsrs';
import {
  getMasteryLevel,
  getMasteryStage,
  type FSRSState,
  type MasteryLevel,
  type MasteryStage,
  type VocabularyCard
} from '@langai/contracts';

export {
  createInitialFsrsState,
  createInitialFSRSState,
  createVocabularyCard,
  createNewCard,
  type CreateCardInput
} from './cardFactory';

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: true,
    enable_short_term: true
  })
);

export function toFsrsCard(state: FSRSState): Card {
  return {
    due: new Date(state.due),
    stability: state.stability,
    difficulty: state.difficulty,
    elapsed_days: state.elapsed_days,
    scheduled_days: state.scheduled_days,
    learning_steps: state.learning_steps,
    reps: state.reps,
    lapses: state.lapses,
    state: state.state as State,
    last_review: state.last_review ? new Date(state.last_review) : undefined
  };
}

export function fromFsrsCard(card: Card): FSRSState {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : undefined
  };
}

export function reviewCard(
  card: VocabularyCard,
  grade: Grade,
  now: Date = new Date()
): VocabularyCard {
  const fsrsCard = toFsrsCard(card.fsrsState);
  const recordLog = scheduler.repeat(fsrsCard, now);
  const updated = recordLog[grade].card;

  return {
    ...card,
    fsrsState: fromFsrsCard(updated)
  };
}

export function isCardDue(card: VocabularyCard, now: Date = new Date()): boolean {
  return new Date(card.fsrsState.due).getTime() <= now.getTime();
}

export function getDueCards(
  cards: VocabularyCard[],
  now: Date = new Date()
): VocabularyCard[] {
  const nowMs = now.getTime();
  return cards
    .filter((card) => new Date(card.fsrsState.due).getTime() <= nowMs)
    .sort(
      (a, b) =>
        new Date(a.fsrsState.due).getTime() - new Date(b.fsrsState.due).getTime()
    );
}

export function formatIntervalLabel(dueDate: Date, now: Date): string {
  const diffMs = Math.max(0, dueDate.getTime() - now.getTime());
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo`;
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years}y`;
}

export interface GradePreview {
  grade: Grade;
  label: 'Again' | 'Hard' | 'Good' | 'Easy';
  interval: string;
}

export function getSchedulingPreview(
  card: VocabularyCard,
  now: Date = new Date()
): GradePreview[] {
  const fsrsCard = toFsrsCard(card.fsrsState);
  const record = scheduler.repeat(fsrsCard, now);

  return [
    {
      grade: Rating.Again,
      label: 'Again',
      interval: formatIntervalLabel(record[Rating.Again].card.due, now)
    },
    {
      grade: Rating.Hard,
      label: 'Hard',
      interval: formatIntervalLabel(record[Rating.Hard].card.due, now)
    },
    {
      grade: Rating.Good,
      label: 'Good',
      interval: formatIntervalLabel(record[Rating.Good].card.due, now)
    },
    {
      grade: Rating.Easy,
      label: 'Easy',
      interval: formatIntervalLabel(record[Rating.Easy].card.due, now)
    }
  ];
}

/** Legacy alias preserved for compatibility. */
export const previewCardGrades = getSchedulingPreview;

export function getCardStateLabel(state: number): string {
  switch (state) {
    case State.New:
      return 'New';
    case State.Learning:
      return 'Learning';
    case State.Review:
      return 'Review';
    case State.Relearning:
      return 'Relearning';
    default:
      return 'New';
  }
}

export interface TrainerGradeRecommendationInput {
  level: 1 | 2 | 3;
  hadTypo?: boolean;
  usedHint?: boolean;
  responseTimeMs?: number;
}

/**
 * Recommends an FSRS grade after a successful trainer response:
 * - Hard if the learner used a letter hint or made a 1-char typo
 * - Easy if Level 3 full recall was completed cleanly and quickly (<= 5s)
 * - Good otherwise
 */
export function recommendTrainerGrade(input: TrainerGradeRecommendationInput): Grade {
  if (input.hadTypo || input.usedHint) {
    return Rating.Hard;
  }
  if (
    input.level === 3 &&
    typeof input.responseTimeMs === 'number' &&
    input.responseTimeMs > 0 &&
    input.responseTimeMs <= 5000
  ) {
    return Rating.Easy;
  }
  return Rating.Good;
}

export {
  Rating,
  State,
  getMasteryLevel,
  getMasteryStage,
  type Grade,
  type MasteryLevel,
  type MasteryStage
};
