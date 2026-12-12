'use strict';

// manifest-order-rule.js — the judge of manifestOrderRules.json (educoreOntologyForge Phase 4, MODEST_TRINKET for
// NIMBLE_MANTEL, 2026-12-12). Work order D11: "first" is POSITION. Where a manifest holds a ruled standard's BASE block,
// that block holds the lowest position; a manifest that does not hold it is admitted (completeness is a deploy choice).
//
// PURE AND SYNCHRONOUS: no store, no graph, no globals. A verdict is '' (admitted) or a refusal text naming the rule, the
// standard key, the offending position and the member holding the lowest. NOTHING IS EVER REORDERED to satisfy a rule.
//
// WHERE A MANIFEST'S ORDER IS MADE, AND SO WHERE THIS IS CALLED (one call each):
//   recipe.js          validateRecipe's referential layer: standards[] index IS the base block's order (-validate and
//                      -build both read it)
//   build.js           the real member list, just before the manifest is saved (build() is reachable without
//                      validateRecipe, the test seam)
//   compose-manifest.js planComposition, after positions are assigned (the dry run and --apply refuse alike)
//
// WHAT COUNTS AS "THE STANDARD": its standardBase member only. A layer or a relationship block naming the standard is not
// the standard's base and never counts; a standardBase member whose subject does not parse is refused by name rather than
// guessed at.
//
//   makeManifestOrderJudge({ manifestOrderRules }) -> judge    THROWS on a malformed rules document (a config fault)
//   judge.orderRefusalOf({ rankedMemberList, judgedText })     rankedMemberList: [{ memberName, standardKey|null, position }]
//   judge.recipeOrderRefusalOf({ recipe })                     standards[i] at position i
//   judge.manifestOrderRefusalOf({ memberList, judgedText })   memberList: [{ subject, kind, position }] (manifest rows)
//   module.exports = the judge of the shipped manifestOrderRules.json; .makeManifestOrderJudge for fixtures
//
// Style: camelCase only; no async/await, no try/catch for control flow.

const path = require('path');

const vocabulary = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const RULE_FIELD_LIST = ['ruleName', 'standardKey', 'reasonText'];

const isNonBlankString = (candidate) => typeof candidate === 'string' && candidate.trim() !== '';
const isPosition = (candidate) => Number.isInteger(candidate) && candidate >= 0;

// rulesDocumentFault — '' when the document is usable, else what is wrong with it
const rulesDocumentFault = (manifestOrderRules) => {
	if (!manifestOrderRules || typeof manifestOrderRules !== 'object' || !Array.isArray(manifestOrderRules.lowestPositionRuleList)) {
		return 'the rules document must be an object carrying lowestPositionRuleList, a list';
	}
	const rowFaultList = manifestOrderRules.lowestPositionRuleList
		.map((oneRule, ruleIndex) => {
			const ruleFieldNameList = oneRule && typeof oneRule === 'object' ? Object.keys(oneRule) : [];
			const strangerList = ruleFieldNameList.filter((fieldName) => !RULE_FIELD_LIST.includes(fieldName));
			const blankList = RULE_FIELD_LIST.filter((fieldName) => !oneRule || !isNonBlankString(oneRule[fieldName]));
			if (strangerList.length || blankList.length) {
				return `lowestPositionRuleList[${ruleIndex}]${strangerList.length ? ` carries undeclared field(s) ${strangerList.join(', ')}` : ''}${blankList.length ? ` lacks non-blank ${blankList.join(', ')}` : ''}`;
			}
			if (oneRule.standardKey !== oneRule.standardKey.toLowerCase()) {
				return `lowestPositionRuleList[${ruleIndex}].standardKey '${oneRule.standardKey}' is not a lower-case standard token`;
			}
			return '';
		})
		.filter(Boolean);
	if (rowFaultList.length) {
		return rowFaultList.join('; ');
	}
	const standardKeyList = manifestOrderRules.lowestPositionRuleList.map((oneRule) => oneRule.standardKey);
	const repeatedList = standardKeyList.filter((oneStandardKey, ruleIndex) => standardKeyList.indexOf(oneStandardKey) !== ruleIndex);
	return repeatedList.length ? `standardKey(s) ruled twice: ${repeatedList.join(', ')}` : '';
};

// START OF moduleFunction() ============================================================

const makeManifestOrderJudge = ({ manifestOrderRules } = {}) => {
	const documentFault = rulesDocumentFault(manifestOrderRules);
	if (documentFault) {
		throw new Error(`${moduleName}: manifestOrderRules is malformed: ${documentFault}. There is no default rule set`);
	}
	const ruleList = manifestOrderRules.lowestPositionRuleList;

	// -----
	// orderRefusalOf — the one judgement every adapter below comes to
	const orderRefusalOf = ({ rankedMemberList, judgedText } = {}) => {
		if (!isNonBlankString(judgedText)) {
			return `${moduleName}: judgedText (what is being judged, for the refusal to name) is REQUIRED and has no default`;
		}
		if (!Array.isArray(rankedMemberList)) {
			return `${moduleName}: ${judgedText}: rankedMemberList must be a list`;
		}
		const malformedIndex = rankedMemberList.findIndex(
			(oneMember) => !oneMember || !isNonBlankString(oneMember.memberName) || !isPosition(oneMember.position) || !(oneMember.standardKey === null || isNonBlankString(oneMember.standardKey)),
		);
		if (malformedIndex !== -1) {
			return `${moduleName}: ${judgedText}: rankedMemberList[${malformedIndex}] is not { memberName, standardKey (text or null), position (integer >= 0) }: ${JSON.stringify(rankedMemberList[malformedIndex]).slice(0, 160)}`;
		}
		if (rankedMemberList.length === 0) {
			return '';
		}
		const lowestMember = rankedMemberList.reduce((lowestSoFar, oneMember) => (oneMember.position < lowestSoFar.position ? oneMember : lowestSoFar));
		const refusalList = ruleList
			.map((oneRule) => {
				const ruledMemberList = rankedMemberList.filter((oneMember) => oneMember.standardKey === oneRule.standardKey);
				const misplacedList = ruledMemberList.filter((oneMember) => oneMember !== lowestMember);
				if (misplacedList.length === 0) {
					return '';
				}
				return misplacedList
					.map(
						(oneMember) =>
							`rule '${oneRule.ruleName}' (manifestOrderRules.json): standard '${oneRule.standardKey}' must hold the lowest position when it is a member, and ${oneMember.memberName} is at position ${oneMember.position}; the lowest position, ${lowestMember.position}, is held by ${lowestMember.memberName}. Nothing was reordered: list '${oneRule.standardKey}' first. (${oneRule.reasonText})`,
					)
					.join('; ');
			})
			.filter(Boolean);
		return refusalList.length ? `${moduleName}: ${judgedText} REFUSED: ${refusalList.join('; ')}` : '';
	};

	// -----
	// recipeOrderRefusalOf — a recipe's standards[] index is the order its base blocks are added in (build.js phase A)
	const recipeOrderRefusalOf = ({ recipe } = {}) => {
		if (!recipe || typeof recipe !== 'object' || !Array.isArray(recipe.standards)) {
			return `${moduleName}: a recipe with a standards list is REQUIRED`;
		}
		const rankedMemberList = recipe.standards.map((oneStandard, standardIndex) => {
			const standardToken = oneStandard && typeof oneStandard.token === 'string' ? oneStandard.token.toLowerCase() : null;
			return { memberName: `standards[${standardIndex}] '${standardToken}'`, standardKey: isNonBlankString(standardToken) ? standardToken : null, position: standardIndex };
		});
		return orderRefusalOf({ rankedMemberList, judgedText: `recipe '${recipe.recipeName}'` });
	};

	// -----
	// manifestOrderRefusalOf — manifest member rows ({ subject, kind, position }), as manifestEditor and getManifest hold them
	const manifestOrderRefusalOf = ({ memberList, judgedText } = {}) => {
		if (!Array.isArray(memberList)) {
			return `${moduleName}: ${judgedText}: memberList must be a list of manifest members`;
		}
		const unparsedList = [];
		const rankedMemberList = memberList.map((oneMember, memberIndex) => {
			const memberRow = oneMember || {};
			if (memberRow.kind !== vocabulary.SCHEMA_BLOCK_KIND.STANDARD_BASE) {
				return { memberName: `member '${memberRow.subject}' (${memberRow.kind})`, standardKey: null, position: memberRow.position };
			}
			const parsedSubject = vocabulary.parseBlockSubject(memberRow.subject);
			if (parsedSubject.error || parsedSubject.kind !== vocabulary.SCHEMA_BLOCK_KIND.STANDARD_BASE) {
				unparsedList.push(`memberList[${memberIndex}] '${memberRow.subject}' is a standardBase whose subject does not parse as one${parsedSubject.error ? `: ${parsedSubject.error}` : ''}`);
				return null;
			}
			return { memberName: `base block '${memberRow.subject}'`, standardKey: parsedSubject.standardKey, position: memberRow.position };
		});
		if (unparsedList.length) {
			return `${moduleName}: ${judgedText}: cannot tell which standard a member is, so cannot judge the order: ${unparsedList.join('; ')}`;
		}
		return orderRefusalOf({ rankedMemberList, judgedText });
	};

	return { orderRefusalOf, recipeOrderRefusalOf, manifestOrderRefusalOf, ruleList };
};

// END OF moduleFunction() ============================================================

module.exports = makeManifestOrderJudge({ manifestOrderRules: require('./manifestOrderRules.json') });
module.exports.makeManifestOrderJudge = makeManifestOrderJudge;
