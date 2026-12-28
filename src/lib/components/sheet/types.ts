import type { CharacterDraft } from '#lib/core/character.ts';
import type { RollMode, RollResult } from '#lib/core/dice.ts';

/** What the sheet page hands to each section. */
export interface SheetActions {
	/** Save a new draft. Returns false, changing nothing, when storage fails. */
	save: (next: CharacterDraft, message?: string) => boolean;
	/** Show a roll and add it to the dice history. */
	showRoll: (label: string, result: RollResult, note?: string) => void;
	/** Normal, advantage or disadvantage, from the control on the sheet. */
	mode: () => RollMode;
}
