import { describe, expect, it } from 'vitest';
import {
	archetypesOf,
	classFeatures,
	subclassFeatures,
	subclassLevel,
	weaponCritFrom
} from '#lib/core/features.ts';
import { parseRuns, parseSrdText, srdSections } from '#lib/core/srd-text.ts';
import { classDesc, classRecord, CLASSES, classTable } from './srd-fixtures.ts';

const features = (name: string, to = 20) => classFeatures(classTable(name), classDesc(name), 1, to);

describe('classFeatures', () => {
	it('lists features up to the level with their SRD text', () => {
		const list = features('Fighter', 2);
		expect(list.map((f) => [f.level, f.name])).toEqual([
			[1, 'Fighting Style'],
			[1, 'Second Wind'],
			[2, 'Action Surge (one use)']
		]);
		expect(list[1].text).toMatch(/bonus action to regain hit points/);
		expect(list[2].text).toMatch(/one additional action/);
	});

	it('copes with small differences between table and headings', () => {
		const text = (cls: string, name: string) => features(cls).find((f) => f.name === name)?.text;
		expect(text('Wizard', 'Signature Spell')).toMatch(/20th level/);
		expect(text('Barbarian', 'Relentless')).toMatch(/11th level/);
		expect(text('Barbarian', 'Path feature')).toBeNull();
		expect(text('Paladin', 'Aura improvements')).toBeNull();
		expect(text('Warlock', 'Eldritch Invocations')).toMatch(/Agonizing Blast/);
	});
});

describe('subclasses', () => {
	it('finds the level each class picks one', () => {
		const levels = Object.fromEntries(
			CLASSES.map((c) => [c.name, subclassLevel(classTable(c.name!), c.subtypes_name)])
		);
		expect(levels).toEqual({
			Barbarian: 3, Bard: 3, Cleric: 1, Druid: 2, Fighter: 3, Monk: 3,
			Paladin: 3, Ranger: 3, Rogue: 3, Sorcerer: 1, Warlock: 1, Wizard: 2
		});
	});

	it('is empty when the bundle has no archetypes', () => {
		expect(archetypesOf({})).toEqual([]);
		expect(archetypesOf(undefined)).toEqual([]);
		expect(archetypesOf({ archetypes: [null, { name: 'x' }] })).toEqual([]);
	});

	it('lists subclass features by level and reads the critical range', () => {
		const champion = archetypesOf(classRecord('Fighter')).find((a) => a.name === 'Champion')!;
		expect(subclassFeatures(champion, 3, 7).map((f) => [f.level, f.name])).toEqual([
			[3, 'Improved Critical'],
			[7, 'Remarkable Athlete']
		]);
		expect(weaponCritFrom([])).toBe(20);
		expect(weaponCritFrom(subclassFeatures(champion, 3, 3))).toBe(19);
		expect(weaponCritFrom(subclassFeatures(champion, 3, 15))).toBe(18);
	});
});

describe('SRD text', () => {
	it('splits bold and italic runs', () => {
		expect(parseRuns('**_Dodge._** Take *shield* now')).toEqual([
			{ text: 'Dodge.', strong: true, em: true },
			{ text: ' Take ', strong: false, em: false },
			{ text: 'shield', strong: false, em: true },
			{ text: ' now', strong: false, em: false }
		]);
	});

	it('reads headings, paragraphs, lists and tables', () => {
		const blocks = parseSrdText('## Title\n\nOne\ntwo\n\n* a\n* b\n\n| H | I |\n|---|---|\n| 1 | 2 |');
		expect(blocks.map((b) => b.kind)).toEqual(['heading', 'paragraph', 'list', 'table']);
		expect(blocks[3]).toMatchObject({ rows: [[[{ text: '1' }], [{ text: '2' }]]] });
	});

	it('keeps subheadings inside their parent section', () => {
		const [ki] = srdSections('### Ki\nPoints\n#### Flurry\nPunch\n### Next\nx');
		expect(ki.body).toBe('Points\n#### Flurry\nPunch');
	});
});
