'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// promptIdentifierScan.js — the IN-RUN blinding scan (SPEC-sifStructuralBridge-replacement §9 A14/A19; PLAN
// small phases §3 B1). Before a judged subject's question reaches the judge, every text the judge would be shown
// is scanned for an identifier of the bridge's target hub, and ONE hit refuses the whole run by name, naming the subject and the pattern.
//
//   TOOL_TEXT_RENDERER_BY_PREDICATE_RULE             predicateRule → ({ choiceEnum, toolCandidateNoun }) → the tool text for that rule
//   declarationReason(value)                         the contract row's shape check → '' | reason
//   identifierListFilePathFor({ identifierListPath, forgesDirPath, standardKey }) → absolute path
//   readIdentifierList({ filePath })                 → identifierList
//   compileScanOrRefusal({ scanDeclaration, identifierList }) → { compiledScan } | { error }  (a list entry that is not one token)
//   compileScan({ scanDeclaration, identifierList }) → { compiledScan }, the refusal thrown
//   questionSurfaceTextByName({ predicateRule, question }) → { systemPrompt, userPrompt, toolText[, choiceQuestionText] }
//   scanSurfaces({ compiledScan, surfaceTextByName })  → { hit: null } | { hit: { surfaceName, patternName, matchedText } }
//
// THE RE-ASK PROMPT IS SCANNED TOO (EBONY_DREAM, B1). The one bounded rationale re-ask (judgeComponent) sends the
// original user prompt plus a canned instruction plus the judge's own previous rationale; the caller scans that text
// as the surface 'reaskUserPrompt' before it is sent. Every prompt the judge is sent passes through scanSurfaces.
//
// WHAT IT BANS, AND WHAT IT DELIBERATELY DOES NOT. Identifiers only (TQ, 2026-09-28, A19): the plugin's declared
// patterns (a CEDS-hub plugin declares P\d{6} and C\d{6}) and the ids in its declared list file (the CEDS hub derives its list from
// its own forged graph, in its bundle). There is no word list. The word "CEDS" reveals nothing about which card
// is the answer, and the CEDS hub's declared tool noun (R4) uses it legitimately.
//
// WHY THE TOOL TEXT IS RENDERED HERE RATHER THAN READ FROM THE CLIENT. The debug judge never builds a schema at all,
// so a scan that read "what the client sent" would scan nothing under the debug judge and something else under the
// real one: a debug run could be green and the paid run refused (front-gate review #6). The tool text is therefore
// taken from selectCandidateSchema's rendering for the run's DECLARED predicate rule, in EVERY
// dialect the schema module knows, so what is scanned does not depend on which provider is active.
//
// HOW A HIT IS MATCHED: WHOLE TOKENS, ANY CASE (guardFixes Build 4, F-9; R14-B8). A token is a maximal run of ASCII letters and
// digits. A declared pattern hits only where it spans whole tokens, case-insensitively, so p000505 is refused as P000505 is, and a
// P id glued inside a longer token (XP000505Y, P0005051) names nothing and is not. A list id hits only as a whole token, compared
// case-folded, so a bare 000505 does not fire inside P000505 or a longer run of digits. The declared regexSource strings are not
// rewritten to say this: they sit inside every composed plugin's declarationDigest, which replay compares, so the rule lives here
// and moves only the framework fingerprint of NEW decision blocks. The scan never rewrites a prompt: it only finds.
//
// PURE and synchronous. It returns a hit or none; the orchestration side builds the refusal and hands it to its callback.

const path = require('path');
const fs = require('fs');
const refuse = require(path.join(__dirname, '..', 'forge-framework', 'refuse'));
const { renderSelectCandidateSchema, renderSelectCandidateSchemaForPredicateRule, SCHEMA_DIALECT_NAME_LIST } = require(path.join(__dirname, '..', '..', 'apps', 'graph-builder', 'apps', 'bridge-maker', 'lib', 'selectCandidateSchema'));

const IDENTIFIER_LIST_PATTERN_NAME = 'identifierList';
const SCAN_DECLARATION_MEMBER_LIST = Object.freeze(['identifierPatternList', 'identifierListPath']);
const PATTERN_ROW_MEMBER_LIST = Object.freeze(['patternName', 'regexSource']);
// a token is a maximal run of ASCII letters and digits: an underscore, a colon, a slash or any other character ends one
const ALPHANUMERIC_TOKEN_SOURCE = '[A-Za-z0-9]+';
const TOKEN_START_BOUNDARY_SOURCE = '(?<![A-Za-z0-9])';
const TOKEN_END_BOUNDARY_SOURCE = '(?![A-Za-z0-9])';

// TOOL_TEXT_RENDERER_BY_PREDICATE_RULE — one row per predicate rule whose judge answers through a tool schema. The
// rule is the key because the schema is the rule's: judgeSlot-v1's schema carries the predicate slot. The text is
// every dialect's rendering, each on its own line under its dialect name. A rule with no row here fails at the first
// judged subject with a TypeError (B1 back-gate ruling: no guard), so a new rule adds its row with its schema.
// ⟪R4⟫ toolCandidateNoun is the bridge's hub noun (bridgeTarget.judgeWording); the schema module refuses it absent, by name.
const TOOL_TEXT_RENDERER_BY_PREDICATE_RULE = Object.freeze({
	'categoryTable-v1': ({ choiceEnum, toolCandidateNoun }) => SCHEMA_DIALECT_NAME_LIST.map((oneDialectName) => `${oneDialectName}: ${JSON.stringify(renderSelectCandidateSchema(oneDialectName, { choiceEnum, toolCandidateNoun }))}`).join('\n'),
	'judgeSlot-v1': ({ choiceEnum, toolCandidateNoun }) => SCHEMA_DIALECT_NAME_LIST.map((oneDialectName) => `${oneDialectName}: ${JSON.stringify(renderSelectCandidateSchemaForPredicateRule(oneDialectName, { choiceEnum, predicateRule: 'judgeSlot-v1', toolCandidateNoun }))}`).join('\n'),
});

const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;

const isPatternRow = (patternRow) =>
	isPlainObject(patternRow) && Object.keys(patternRow).length === PATTERN_ROW_MEMBER_LIST.length && PATTERN_ROW_MEMBER_LIST.every((oneName) => isNonEmptyString(patternRow[oneName]));

// declarationReason — the contract row's SHAPE check, the same as any other optional key's (absent = no scan, behaviour
// unchanged). It does not second-guess the values: this is our own declaration, and a pattern that does not compile or a
// list file that is not there fails loudly on its own the first time the run reaches it (EBONY_DREAM, B1 back-gate).
const declarationReason = (value) => {
	if (!isPlainObject(value) || Object.keys(value).length !== SCAN_DECLARATION_MEMBER_LIST.length || !SCAN_DECLARATION_MEMBER_LIST.every((oneName) => Object.prototype.hasOwnProperty.call(value, oneName))) {
		return `must be exactly { identifierPatternList, identifierListPath } (got ${JSON.stringify(value)})`;
	}
	if (!Array.isArray(value.identifierPatternList) || !value.identifierPatternList.every(isPatternRow)) {
		return `identifierPatternList must be a list of { patternName, regexSource }, both non-empty strings (got ${JSON.stringify(value.identifierPatternList)})`;
	}
	if (value.identifierListPath !== null && !isNonEmptyString(value.identifierListPath)) {
		return `identifierListPath must be a path to a JSON list of identifiers, or null to declare none (got ${JSON.stringify(value.identifierListPath)})`;
	}
	return '';
};

// identifierListFilePathFor — RELATIVE TO THE PLUGIN'S OWN FORGE BUNDLE, exactly as subjectSource.scopeStableIdListPath
// is: the list travels with the plugin, and a machine-specific absolute path would make its declaration digest
// machine-specific. An absolute path is honoured for a list that genuinely lives outside the bundle.
const identifierListFilePathFor = ({ identifierListPath, forgesDirPath, standardKey }) =>
	path.isAbsolute(identifierListPath) ? identifierListPath : path.join(forgesDirPath, standardKey, identifierListPath);

// readIdentifierList — the list file is a JSON array of identifier strings, read once per run
const readIdentifierList = ({ filePath }) => JSON.parse(fs.readFileSync(filePath, 'utf8'));

// tokenBoundedRegexFor — a declared pattern as the scan applies it: case-insensitive, and only where it stands as a whole
// alphanumeric token (see the header). The declared regexSource itself is not rewritten: it sits inside every composed
// plugin's declarationDigest, so the matching rule lives here, where it moves only the framework fingerprint of new blocks.
const tokenBoundedRegexFor = (regexSource) => new RegExp(`${TOKEN_START_BOUNDARY_SOURCE}(?:${regexSource})${TOKEN_END_BOUNDARY_SOURCE}`, 'i');

// firstListedTokenIn — the first whole alphanumeric token of the text that the list holds, compared case-folded; null when none
const firstListedTokenIn = ({ listedTokenSet, text }) => {
	const tokenRegex = new RegExp(ALPHANUMERIC_TOKEN_SOURCE, 'g');
	for (let tokenMatch = tokenRegex.exec(text); tokenMatch !== null; tokenMatch = tokenRegex.exec(text)) {
		if (listedTokenSet.has(tokenMatch[0].toLowerCase())) {
			return tokenMatch[0];
		}
	}
	return null;
};

// compileScanOrRefusal — { compiledScan } | { error }. The declared patterns, each token-bounded and case-insensitive, plus the
// list ids as ONE set of case-folded whole tokens. identifierList is null when no list is declared. A list entry that is not a
// single alphanumeric token could never equal a token of the text, so it is refused by name rather than silently never matching.
const compileScanOrRefusal = ({ scanDeclaration, identifierList }) => {
	const compiledPatternList = scanDeclaration.identifierPatternList.map((onePatternRow) => {
		const regex = tokenBoundedRegexFor(onePatternRow.regexSource);
		return { patternName: onePatternRow.patternName, firstMatchIn: (text) => { const match = regex.exec(text); return match === null ? null : match[0]; } };
	});
	if (identifierList !== null) {
		const wholeTokenRegex = new RegExp(`^${ALPHANUMERIC_TOKEN_SOURCE}$`);
		const malformedEntry = identifierList.find((oneIdentifier) => typeof oneIdentifier !== 'string' || !wholeTokenRegex.test(oneIdentifier));
		if (malformedEntry !== undefined) {
			return { error: refuse.byName({ moduleName, what: `identifier list entry ${JSON.stringify(malformedEntry)} is not one alphanumeric token`, where: 'a listed identifier is matched as a whole token of [A-Za-z0-9]; write each id bare (P000505, NI000361113285, 000505)' }) };
		}
		const listedTokenSet = new Set(identifierList.map((oneIdentifier) => oneIdentifier.toLowerCase()));
		compiledPatternList.push({ patternName: IDENTIFIER_LIST_PATTERN_NAME, firstMatchIn: (text) => firstListedTokenIn({ listedTokenSet, text }) });
	}
	return { compiledScan: { compiledPatternList } };
};

// compileScan — compileScanOrRefusal for the callers that hold a declaration already proven by the contract: a refusal is thrown,
// by name, the way a pattern that does not compile always was (see declarationReason)
const compileScan = (scanArgument) => {
	const compiled = compileScanOrRefusal(scanArgument);
	if (compiled.error) {
		throw compiled.error;
	}
	return compiled;
};

// questionSurfaceTextByName — the texts a rendered question shows the judge, in scan order. ⟪lane JEVQ, 2026-10-13⟫ The
// split question (choiceQuestion, what Jev reads) is a fourth surface when the variant builds one: its owning-definition
// form carries the owning construct's definition, which no text prompt shows, so scanning only the prompts would let an
// identifier in that text reach Jev unseen. For every other split question the surface repeats text the prompts already
// carry, so it can find nothing they did not.
const questionSurfaceTextByName = ({ predicateRule, question }) => ({
	systemPrompt: question.systemPrompt,
	userPrompt: question.userPrompt,
	toolText: TOOL_TEXT_RENDERER_BY_PREDICATE_RULE[predicateRule]({ choiceEnum: question.choiceEnum, toolCandidateNoun: question.toolCandidateNoun }),
	...(question.choiceQuestion === undefined ? {} : { choiceQuestionText: JSON.stringify(question.choiceQuestion) }),
});

// scanSurfaces — the first hit, walking the surfaces in the map's own order and the patterns in declared order
const scanSurfaces = ({ compiledScan, surfaceTextByName }) => {
	const surfaceNameList = Object.keys(surfaceTextByName);
	for (let surfaceIndex = 0; surfaceIndex < surfaceNameList.length; surfaceIndex++) {
		const surfaceName = surfaceNameList[surfaceIndex];
		for (let patternIndex = 0; patternIndex < compiledScan.compiledPatternList.length; patternIndex++) {
			const onePattern = compiledScan.compiledPatternList[patternIndex];
			const matchedText = onePattern.firstMatchIn(surfaceTextByName[surfaceName]);
			if (matchedText !== null) {
				return { hit: { surfaceName, patternName: onePattern.patternName, matchedText } };
			}
		}
	}
	return { hit: null };
};

module.exports = {
	IDENTIFIER_LIST_PATTERN_NAME,
	TOOL_TEXT_RENDERER_BY_PREDICATE_RULE,
	declarationReason,
	identifierListFilePathFor,
	readIdentifierList,
	compileScanOrRefusal,
	compileScan,
	questionSurfaceTextByName,
	scanSurfaces,
	moduleName,
};
