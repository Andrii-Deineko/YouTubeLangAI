import {
  mergeWordEntry,
  type LegacyVocabularyCardInput,
  type VocabularyCard
} from '@langai/contracts';

export { mergeWordEntry };

export function mergeVocabularyCards(
  local: VocabularyCard | LegacyVocabularyCardInput,
  remote: VocabularyCard | LegacyVocabularyCardInput
): VocabularyCard {
  return mergeWordEntry(local, remote);
}
