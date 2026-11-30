#!/usr/bin/env node
'use strict';

// test-goldEvalCarriedBlocks.js — the gates for -goldEvalCheck's CARRIED-BLOCK GATE (guardFixes Build 19; deep review F-10,
// narrowed; pass2/T1). The verb's wiring is gated in test-goldEvalBridgeSibling.js SECTION 7.
//
// PROVES, on fixture stores in a temporary directory (the three tables lib/block-compare.js reads, under their real column
// names), with no container, no build and no spend:
//   (a) the expected-movers declaration is read strictly: absent flag → none declared; a blank value, a path not on disk, a file
//       that does not parse, a field beyond expectedMoverList, an entry with a missing, extra or blank field, a manifest refId
//       prefix (no patterns), and a member declared twice are each REFUSED BY NAME;
//   (b) the comparison: carried members that kept their ids → no refusal; a member only the candidate holds is reported, never
//       refused; one only the predecessor holds is reported; an UNDECLARED move refuses naming the subject and both ids; a
//       DECLARED move passes and carries its reason; a declared mover that kept its id, or is not carried, refuses (stale);
//       a manifest naming one (kind, subject) twice, an empty predecessor, and a candidate sharing no subject each refuse;
//   (c) runCarriedBlockGate: the predecessor store flag is REQUIRED and every value must be a file; a predecessor whose
//       passport names zero or two manifests, or whose inventory file carries none, refuses as UNMEASURED; a manifest in none
//       of the named stores refuses; two stores holding it are read and must agree; a declaration against a manifest no
//       predecessor names refuses (stale); every refusal is collected, and the refusal states what the gate does not cover;
//   (d) THREE-STATE: each refusal conjunct above, cut in a module double compiled in memory, lets its fault through (RED).
//
// Run: node apps/graph-builder/test/test-goldEvalCarriedBlocks.js

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const helpText = () => `
NAME
     ${moduleName} -- gates for -goldEvalCheck's carried-block gate (carried members keep their schema block id)

SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]

DESCRIPTION
     Proves, on fixture stores, that a member a candidate carries from a --supersedes predecessor must keep its schema block
     id unless an expected-movers file declares it; that undeclared moves and stale declarations refuse by name; and that
     every refusal conjunct is observed RED when cut. Touches no container and no real store.

EXIT STATUS
     0 all assertions passed;  1 at least one failed, or the suite did not reach its report.
`;

require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const Database = require('better-sqlite3');

const gateModulePath = path.join(__dirname, '..', 'lib', 'gold-eval-carried-blocks.js');
const carriedGate = require(gateModulePath);

// a suite whose last step never runs must not exit 0 (COMMON section 4)
let reportReached = false;
process.on('exit', () => {
	if (!reportReached) {
		process.stderr.write(`${moduleName}: FAILED — the suite never reached its report\n`);
		process.exitCode = 1;
	}
});

const scratchDirectoryPath = fs.mkdtempSync(path.join(os.tmpdir(), 'testGoldEvalCarriedBlocks-'));
const scratchPath = (fileName) => path.join(scratchDirectoryPath, fileName);

// ---------------------------------------------------------------------------------------------------------------- fixtures
const writeStandardsStore = (filePath, manifestList) => {
	const database = new Database(filePath);
	database.exec('create table blocks (refId text primary key, kind text, subject text, text text); create table manifests (refId text primary key, recipeHash text); create table manifestBlocks (manifestRefId text, schemaBlockRefId text);');
	manifestList.forEach((oneManifest) => {
		database.prepare('insert into manifests (refId, recipeHash) values (?, ?)').run(oneManifest.manifestRefId, 'r');
		oneManifest.memberList.forEach((oneMember) => {
			database.prepare('insert or ignore into blocks (refId, kind, subject, text) values (?, ?, ?, ?)').run(oneMember.refId, oneMember.kind, oneMember.subject, 'x');
			database.prepare('insert into manifestBlocks (manifestRefId, schemaBlockRefId) values (?, ?)').run(oneManifest.manifestRefId, oneMember.refId);
		});
	});
	database.close();
};
const memberOf = (kind, subject, refIdCharacter) => ({ kind, subject, refId: refIdCharacter.repeat(64) });
const PESC_BASE = memberOf('standardBase', 'pesctestscorereport1v1v0@1_1_0_base', '1');
const PESC_BASE_MOVED = memberOf('standardBase', 'pesctestscorereport1v1v0@1_1_0_base', '9');
const CEDS_BASE = memberOf('standardBase', 'ceds@14_0_0_0_base', '2');
const RELATIONSHIP = memberOf('relationship', 'ceds@14_0_0_0_rel_pesctestscorereport1v1v0@1_1_0_close', '3');
const USECASE_BASE = memberOf('standardBase', 'usecase@1_0_base', '4');
const DROPPED = memberOf('layer', 'oldLayer@1_0', '5');

const PREDECESSOR_MANIFEST_REF_ID = 'a1'.repeat(32);
const SECOND_PREDECESSOR_MANIFEST_REF_ID = 'a2'.repeat(32);
const CANDIDATE_MANIFEST_REF_ID = 'c1'.repeat(32);
const MOVED_CANDIDATE_MANIFEST_REF_ID = 'c2'.repeat(32);
const EMPTY_MANIFEST_REF_ID = 'e0'.repeat(32);
const DISJOINT_MANIFEST_REF_ID = 'd0'.repeat(32);

writeStandardsStore(scratchPath('predecessor.sqlite3'), [
	{ manifestRefId: PREDECESSOR_MANIFEST_REF_ID, memberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, DROPPED] },
	{ manifestRefId: SECOND_PREDECESSOR_MANIFEST_REF_ID, memberList: [CEDS_BASE] },
	{ manifestRefId: EMPTY_MANIFEST_REF_ID, memberList: [] },
]);
// a second store holding the first predecessor manifest too (a clone): the two must agree
writeStandardsStore(scratchPath('predecessorClone.sqlite3'), [{ manifestRefId: PREDECESSOR_MANIFEST_REF_ID, memberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, DROPPED] }]);
// a damaged store: the same manifest refId over other members
writeStandardsStore(scratchPath('predecessorDamaged.sqlite3'), [{ manifestRefId: PREDECESSOR_MANIFEST_REF_ID, memberList: [PESC_BASE, CEDS_BASE] }]);
writeStandardsStore(scratchPath('candidate.sqlite3'), [
	{ manifestRefId: CANDIDATE_MANIFEST_REF_ID, memberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, USECASE_BASE] },
	{ manifestRefId: MOVED_CANDIDATE_MANIFEST_REF_ID, memberList: [PESC_BASE_MOVED, CEDS_BASE, RELATIONSHIP, USECASE_BASE] },
	{ manifestRefId: DISJOINT_MANIFEST_REF_ID, memberList: [USECASE_BASE] },
]);

const writeMoverFile = (fileName, fileContent) => {
	const filePath = scratchPath(fileName);
	fs.writeFileSync(filePath, typeof fileContent === 'string' ? fileContent : JSON.stringify(fileContent));
	return filePath;
};
const moverEntryOf = (overrideMap) => ({ predecessorManifestRefId: PREDECESSOR_MANIFEST_REF_ID, kind: PESC_BASE.kind, subject: PESC_BASE.subject, reason: 'fixture: a deliberate PESC forge revision', ...overrideMap });

// ---------------------------------------------------------------------------------------------------------------- (a)
harness.section('(a) the expected-movers declaration is read strictly');
const noneDeclared = carriedGate.expectedMoverDeclarationFor({ expectedMoverFilePath: undefined });
harness.equal('(a) the flag absent → none declared (stated in help), the strict direction', JSON.stringify(noneDeclared.expectedMoverDeclaration), JSON.stringify({ filePath: null, sha256: null, expectedMoverList: [] }));
const refusalOfFile = (fileName, fileContent) => carriedGate.expectedMoverDeclarationFor({ expectedMoverFilePath: writeMoverFile(fileName, fileContent) }).error || '';
harness.match('(a) a BLANK value → REFUSED, never read as none declared', carriedGate.expectedMoverDeclarationFor({ expectedMoverFilePath: '' }).error || '', /blank value names no file/);
harness.match('(a) a path NOT ON DISK → REFUSED', carriedGate.expectedMoverDeclarationFor({ expectedMoverFilePath: scratchPath('noSuchMovers.json') }).error || '', /noSuchMovers\.json is not a file on disk/);
harness.match('(a) a file that does NOT PARSE → REFUSED', refusalOfFile('broken.json', '{ not json'), /does not parse/);
harness.match('(a) a field BEYOND expectedMoverList → REFUSED', refusalOfFile('extraField.json', { expectedMoverList: [], allowPatterns: true }), /must hold exactly \["expectedMoverList"\]/);
harness.match('(a) expectedMoverList not a list → REFUSED', refusalOfFile('notList.json', { expectedMoverList: {} }), /must hold exactly/);
harness.match('(a) an entry MISSING its reason → REFUSED', refusalOfFile('noReason.json', { expectedMoverList: [{ predecessorManifestRefId: PREDECESSOR_MANIFEST_REF_ID, kind: 'standardBase', subject: 'x' }] }), /entry 0 must hold exactly/);
harness.match('(a) an entry with an EXTRA field → REFUSED', refusalOfFile('extraEntryField.json', { expectedMoverList: [moverEntryOf({ subjectPattern: '.*' })] }), /entry 0 must hold exactly/);
harness.match('(a) an entry with a BLANK reason → REFUSED', refusalOfFile('blankReason.json', { expectedMoverList: [moverEntryOf({ reason: '  ' })] }), /entry 0 has blank or non-string reason/);
harness.match('(a) a manifest refId PREFIX → REFUSED (one exact predecessor, never a pattern)', refusalOfFile('prefix.json', { expectedMoverList: [moverEntryOf({ predecessorManifestRefId: 'a1a1a1' })] }), /is not a full manifest refId/);
harness.match('(a) a member declared TWICE → REFUSED', refusalOfFile('twice.json', { expectedMoverList: [moverEntryOf({}), moverEntryOf({ reason: 'again' })] }), /declares a member more than once/);
const goodDeclaration = carriedGate.expectedMoverDeclarationFor({ expectedMoverFilePath: writeMoverFile('good.json', { expectedMoverList: [moverEntryOf({})] }) });
harness.ok('(a) a well-formed file is read', !goodDeclaration.error, goodDeclaration.error);
harness.match('(a) … with its sha256, so the certificate names the declaration it read', (goodDeclaration.expectedMoverDeclaration || {}).sha256 || '', /^[0-9a-f]{64}$/);

// ---------------------------------------------------------------------------------------------------------------- (b)
harness.section('(b) the comparison');
const compareWith = ({ predecessorMemberList, candidateMemberList, expectedMoverList = [], comparisonModule = carriedGate }) =>
	comparisonModule.carriedComparisonFor({ predecessorManifestRefId: PREDECESSOR_MANIFEST_REF_ID, predecessorMemberList, candidateMemberList, expectedMoverList });
const predecessorMemberList = [PESC_BASE, CEDS_BASE, RELATIONSHIP, DROPPED];
const keptComparison = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, USECASE_BASE] });
harness.equal('(b) every carried member kept its id → no refusal', keptComparison.refusalTextList.length, 0);
harness.equal('(b) … 3 carried, 3 identical', `${keptComparison.predecessorReport.carriedCount} ${keptComparison.predecessorReport.identicalCount}`, '3 3');
harness.equal('(b) … the NEW member is reported, never refused', keptComparison.predecessorReport.candidateOnlyList.map((oneMember) => oneMember.subject).join(','), USECASE_BASE.subject);
harness.equal('(b) … the member only the PREDECESSOR holds is reported', keptComparison.predecessorReport.predecessorOnlyList.map((oneMember) => oneMember.subject).join(','), DROPPED.subject);

const movedComparison = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE_MOVED, CEDS_BASE, RELATIONSHIP, USECASE_BASE] });
harness.equal('(b) an UNDECLARED move → exactly one refusal', movedComparison.refusalTextList.length, 1);
harness.match('(b) … naming the subject', movedComparison.refusalTextList.join('\n'), /standardBase pesctestscorereport1v1v0@1_1_0_base MOVED undeclared/);
harness.match("(b) … the predecessor's id and the candidate's", movedComparison.refusalTextList.join('\n'), /1{64} in predecessor manifest a1a1.*9{64} in the candidate/);

const declaredComparison = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE_MOVED, CEDS_BASE, RELATIONSHIP, USECASE_BASE], expectedMoverList: [moverEntryOf({})] });
harness.equal('(b) the SAME move DECLARED → no refusal', declaredComparison.refusalTextList.length, 0);
harness.equal('(b) … the moved member carries its declared reason', (declaredComparison.predecessorReport.movedList[0] || {}).declaredReason, 'fixture: a deliberate PESC forge revision');

const declaredOtherPredecessor = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE_MOVED, CEDS_BASE, RELATIONSHIP, USECASE_BASE], expectedMoverList: [moverEntryOf({ predecessorManifestRefId: SECOND_PREDECESSOR_MANIFEST_REF_ID })] });
harness.equal('(b) a declaration against ANOTHER predecessor does not excuse this one', declaredOtherPredecessor.refusalTextList.length, 1);

const staleKept = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, USECASE_BASE], expectedMoverList: [moverEntryOf({})] });
harness.match('(b) a declared mover that KEPT its id → REFUSED (stale)', staleKept.refusalTextList.join('\n'), /DECLARED to move .* and did not: it kept its schema block id/);
const staleAbsent = compareWith({ predecessorMemberList, candidateMemberList: [PESC_BASE, CEDS_BASE, RELATIONSHIP, USECASE_BASE], expectedMoverList: [moverEntryOf({ kind: 'layer', subject: 'neverThere@1_0' })] });
harness.match('(b) a declared mover that is NOT CARRIED → REFUSED (stale)', staleAbsent.refusalTextList.join('\n'), /neverThere@1_0 is DECLARED to move .* it is not carried/);

// the HIDING case: block-compare matches a subject through a map, so the LAST of two same-subject members (store order: by
// refId) is the one compared; here it equals the predecessor's, and the other member would ride through unseen
const duplicateComparison = compareWith({ predecessorMemberList: [PESC_BASE_MOVED, CEDS_BASE], candidateMemberList: [PESC_BASE, PESC_BASE_MOVED, CEDS_BASE] });
harness.equal('(b) … (the map alone sees no move in this case: the refusal below is the only thing between it and a pass)', duplicateComparison.predecessorReport.movedList.length, 0);
harness.match('(b) a manifest naming one (kind, subject) TWICE → REFUSED', duplicateComparison.refusalTextList.join('\n'), /the candidate manifest names the same \(kind, subject\) more than once: standardBase pesctestscorereport1v1v0@1_1_0_base/);
const emptyComparison = compareWith({ predecessorMemberList: [], candidateMemberList: [PESC_BASE] });
harness.match('(b) an EMPTY predecessor → REFUSED (it proves nothing was kept)', emptyComparison.refusalTextList.join('\n'), /has NO members/);
const disjointComparison = compareWith({ predecessorMemberList, candidateMemberList: [USECASE_BASE] });
harness.match('(b) a candidate sharing NO subject → REFUSED (nothing compared is not a pass)', disjointComparison.refusalTextList.join('\n'), /carries NO member/);

// ---------------------------------------------------------------------------------------------------------------- (c)
harness.section('(c) runCarriedBlockGate over fixture stores');
const gateArgsOf = (overrideMap) => ({
	candidateStandardsDatabaseFilePath: scratchPath('candidate.sqlite3'),
	candidateManifestRefId: CANDIDATE_MANIFEST_REF_ID,
	predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_fixtureA', passportManifestRefIdList: [PREDECESSOR_MANIFEST_REF_ID], inventoryOrigin: 'liveGraph:GOLD_EVAL_fixtureA' }],
	predecessorStandardsDatabaseFilePathList: [scratchPath('predecessor.sqlite3')],
	expectedMoverFilePath: undefined,
	...overrideMap,
});
const runGate = (overrideMap, gateModule = carriedGate) => {
	let gateOutcome = null;
	gateModule.runCarriedBlockGate(gateArgsOf(overrideMap), (refusalText, gateReport) => {
		gateOutcome = { refusalText, gateReport };
	});
	// the gate's callback fires synchronously (better-sqlite3); a gate that never called back is a failure here, never a refusal
	if (gateOutcome === null) {
		harness.ok('the gate called back', false, JSON.stringify(Object.keys(overrideMap)));
		return { refusalText: '', gateReport: null };
	}
	return gateOutcome;
};
const cleanGate = runGate({});
harness.equal('(c) carried members kept → no refusal', cleanGate.refusalText, '');
harness.equal("(c) … the report names the predecessor's manifest and the store it was read from", JSON.stringify([cleanGate.gateReport.predecessorReportList[0].predecessorManifestRefId, cleanGate.gateReport.predecessorReportList[0].predecessorStandardsDatabaseFilePathList]), JSON.stringify([PREDECESSOR_MANIFEST_REF_ID, [scratchPath('predecessor.sqlite3')]]));
harness.equal('(c) … and carries what the gate does not cover', cleanGate.gateReport.notCoveredList.length, carriedGate.CARRIED_BLOCK_RULES.notCoveredList.length);
const movedGate = runGate({ candidateManifestRefId: MOVED_CANDIDATE_MANIFEST_REF_ID });
harness.match('(c) an undeclared move → REFUSED, naming the predecessor graph and the subject', movedGate.refusalText, /against 'GOLD_EVAL_fixtureA': standardBase pesctestscorereport1v1v0@1_1_0_base MOVED undeclared/);
harness.match('(c) … and the refusal states what the gate does NOT cover', movedGate.refusalText, /this gate does not cover: a standard's first forge/);
const declaredGate = runGate({ candidateManifestRefId: MOVED_CANDIDATE_MANIFEST_REF_ID, expectedMoverFilePath: writeMoverFile('gateGood.json', { expectedMoverList: [moverEntryOf({})] }) });
harness.equal('(c) the same move declared → no refusal', declaredGate.refusalText, '');
harness.equal('(c) … the declaration is named in the report (one entry)', declaredGate.gateReport.expectedMoverDeclaration.entryCount, 1);

harness.match('(c) the predecessor store flag ABSENT → REFUSED BY NAME', runGate({ predecessorStandardsDatabaseFilePathList: undefined }).refusalText, /--supersedesStandardsDatabaseFilePath=<sqlite>.*REQUIRED/);
harness.match('(c) a store value not on disk → REFUSED BY NAME', runGate({ predecessorStandardsDatabaseFilePathList: [scratchPath('noSuchStore.sqlite3')] }).refusalText, /noSuchStore\.sqlite3/);
harness.match('(c) a BLANK store value → REFUSED BY NAME', runGate({ predecessorStandardsDatabaseFilePathList: [''] }).refusalText, /blank or not a file on disk/);
harness.match('(c) a passport naming NO manifest → REFUSED as UNMEASURED', runGate({ predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_noPassport', passportManifestRefIdList: [], inventoryOrigin: 'liveGraph:GOLD_EVAL_noPassport' }] }).refusalText, /GOLD_EVAL_noPassport.*names 0 manifest\(s\).*UNMEASURED/);
harness.match('(c) a passport naming TWO manifests → REFUSED', runGate({ predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_twoPassports', passportManifestRefIdList: [PREDECESSOR_MANIFEST_REF_ID, SECOND_PREDECESSOR_MANIFEST_REF_ID], inventoryOrigin: 'liveGraph:GOLD_EVAL_twoPassports' }] }).refusalText, /names 2 manifest\(s\)/);
harness.match("(c) an inventory FILE without manifestRefId → REFUSED, saying the file must carry it", runGate({ predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_filed', passportManifestRefIdList: [], inventoryOrigin: 'file:/fixture/GOLD_EVAL_filed.inventory.json' }] }).refusalText, /an inventory file must carry 'manifestRefId'/);
harness.match('(c) a manifest in NONE of the named stores → REFUSED', runGate({ predecessorStandardsDatabaseFilePathList: [scratchPath('candidate.sqlite3')] }).refusalText, /is in none of the stores named by --supersedesStandardsDatabaseFilePath/);
const twoStoreGate = runGate({ predecessorStandardsDatabaseFilePathList: [scratchPath('candidate.sqlite3'), scratchPath('predecessor.sqlite3'), scratchPath('predecessorClone.sqlite3')] });
harness.equal('(c) TWO stores holding the manifest that agree → read, no refusal', twoStoreGate.refusalText, '');
harness.equal('(c) … and both are named in the report', (twoStoreGate.gateReport.predecessorReportList[0] || {}).predecessorStandardsDatabaseFilePathList.length, 2);
harness.match('(c) two stores that DISAGREE → REFUSED (one is damaged)', runGate({ predecessorStandardsDatabaseFilePathList: [scratchPath('predecessor.sqlite3'), scratchPath('predecessorDamaged.sqlite3')] }).refusalText, /has different members in .*one store is damaged/);
harness.match('(c) a declaration against a manifest NO predecessor names → REFUSED (stale)', runGate({ expectedMoverFilePath: writeMoverFile('gateStale.json', { expectedMoverList: [moverEntryOf({ predecessorManifestRefId: 'f0'.repeat(32) })] }) }).refusalText, /which no --supersedes predecessor of this run names/);
harness.match('(c) an empty predecessor manifest → REFUSED by the gate', runGate({ predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_empty', passportManifestRefIdList: [EMPTY_MANIFEST_REF_ID], inventoryOrigin: 'liveGraph:GOLD_EVAL_empty' }] }).refusalText, /has NO members/);
const twoPredecessorGate = runGate({
	candidateManifestRefId: MOVED_CANDIDATE_MANIFEST_REF_ID,
	predecessorList: [
		{ predecessorGraphName: 'GOLD_EVAL_fixtureA', passportManifestRefIdList: [PREDECESSOR_MANIFEST_REF_ID], inventoryOrigin: 'liveGraph:GOLD_EVAL_fixtureA' },
		{ predecessorGraphName: 'GOLD_EVAL_noPassport', passportManifestRefIdList: [], inventoryOrigin: 'liveGraph:GOLD_EVAL_noPassport' },
	],
});
harness.ok('(c) EVERY refusal is collected: the move against one predecessor AND the unmeasured other', /MOVED undeclared/.test(twoPredecessorGate.refusalText) && /GOLD_EVAL_noPassport/.test(twoPredecessorGate.refusalText), twoPredecessorGate.refusalText);
harness.match('(c) the candidate manifest absent from its store → REFUSED', runGate({ candidateManifestRefId: 'cf'.repeat(32) }).refusalText, /candidate manifest's members could not be read/);

// ---------------------------------------------------------------------------------------------------------------- (d)
harness.section('(d) THREE-STATE: each refusal conjunct, cut, lets its fault through');
const gateModuleText = fs.readFileSync(gateModulePath, 'utf8');
const twinOf = ({ findText, replaceText }) => {
	const matchCount = gateModuleText.split(findText).length - 1;
	if (matchCount !== 1) {
		return { twinError: `the mutation find-text occurs ${matchCount} times, not once: ${findText.slice(0, 80)}` };
	}
	// compiled IN MEMORY under the real module's own path, so its requires resolve as the real module's do; no file is written
	const twinModule = new Module(gateModulePath, module);
	twinModule.filename = gateModulePath;
	twinModule.paths = Module._nodeModulePaths(path.dirname(gateModulePath));
	twinModule._compile(gateModuleText.replace(findText, replaceText), gateModulePath);
	return { twinGate: twinModule.exports };
};
const TWIN_LIST = [
	{
		twinName: 'the undeclared-move refusal',
		findText: '.filter((oneMoved) => oneMoved.declaredReason === null)',
		replaceText: '.filter(() => false)',
		faultOutcome: (twinGate) => runGate({ candidateManifestRefId: MOVED_CANDIDATE_MANIFEST_REF_ID }, twinGate).refusalText,
	},
	{
		twinName: 'the stale-declaration (did not move) refusal',
		findText: '.filter((oneEntry) => !movedSubjectSet.has(memberSubjectOf(oneEntry)))',
		replaceText: '.filter(() => false)',
		faultOutcome: (twinGate) => runGate({ expectedMoverFilePath: writeMoverFile('twinStale.json', { expectedMoverList: [moverEntryOf({})] }) }, twinGate).refusalText,
	},
	{
		twinName: 'the stale-declaration (no such predecessor) refusal',
		findText: '.filter((oneEntry) => comparedManifestRefIdList.indexOf(oneEntry.predecessorManifestRefId) === -1)',
		replaceText: '.filter(() => false)',
		faultOutcome: (twinGate) => runGate({ expectedMoverFilePath: writeMoverFile('twinNoPredecessor.json', { expectedMoverList: [moverEntryOf({ predecessorManifestRefId: 'f0'.repeat(32) })] }) }, twinGate).refusalText,
	},
	{
		twinName: 'the repeated-subject refusal',
		findText: 'if (repeatedSubjectList.length) {\n\t\t\trefusalTextList.push',
		replaceText: 'if (false) {\n\t\t\trefusalTextList.push',
		faultOutcome: (twinGate) => compareWith({ predecessorMemberList: [PESC_BASE_MOVED, CEDS_BASE], candidateMemberList: [PESC_BASE, PESC_BASE_MOVED, CEDS_BASE], comparisonModule: twinGate }).refusalTextList.join('\n'),
	},
	{
		twinName: 'the empty-predecessor refusal',
		findText: 'if (predecessorMemberList.length === 0) {',
		replaceText: 'if (false) {',
		faultOutcome: (twinGate) => compareWith({ predecessorMemberList: [], candidateMemberList: [PESC_BASE], comparisonModule: twinGate }).refusalTextList.join('\n'),
	},
	{
		twinName: 'the nothing-carried refusal',
		findText: 'if (predecessorMemberList.length !== 0 && carriedSubjectList.length === 0) {',
		replaceText: 'if (false) {',
		faultOutcome: (twinGate) => compareWith({ predecessorMemberList, candidateMemberList: [USECASE_BASE], comparisonModule: twinGate }).refusalTextList.join('\n'),
	},
	{
		twinName: 'the one-passport-manifest refusal',
		findText: 'if (passportManifestRefIdList.length !== 1 || !FULL_MANIFEST_REF_ID_PATTERN.test(passportManifestRefIdList[0])) {',
		replaceText: 'if (passportManifestRefIdList.length === 0) {',
		faultOutcome: (twinGate) => runGate({ predecessorList: [{ predecessorGraphName: 'GOLD_EVAL_twoPassports', passportManifestRefIdList: [PREDECESSOR_MANIFEST_REF_ID, SECOND_PREDECESSOR_MANIFEST_REF_ID], inventoryOrigin: 'liveGraph:GOLD_EVAL_twoPassports' }] }, twinGate).refusalText,
	},
	{
		twinName: 'the stores-must-agree refusal',
		findText: 'if (disagreeingReadList.length) {',
		replaceText: 'if (false) {',
		faultOutcome: (twinGate) => runGate({ predecessorStandardsDatabaseFilePathList: [scratchPath('predecessor.sqlite3'), scratchPath('predecessorDamaged.sqlite3')] }, twinGate).refusalText,
	},
	{
		twinName: 'the no-prefix rule in the declaration',
		findText: 'if (!FULL_MANIFEST_REF_ID_PATTERN.test(oneEntry.predecessorManifestRefId)) {',
		replaceText: 'if (false) {',
		faultOutcome: (twinGate) => twinGate.expectedMoverDeclarationFor({ expectedMoverFilePath: writeMoverFile('twinPrefix.json', { expectedMoverList: [moverEntryOf({ predecessorManifestRefId: 'a1a1a1' })] }) }).error || '',
	},
];
TWIN_LIST.forEach((oneTwin) => {
	const realOutcomeText = oneTwin.faultOutcome(carriedGate);
	harness.ok(`(d) the REAL gate refuses the fault for ${oneTwin.twinName}`, realOutcomeText !== '', 'the real gate did not refuse');
	const twinBuild = twinOf(oneTwin);
	if (twinBuild.twinError) {
		harness.ok(`(d) twin for ${oneTwin.twinName} applies`, false, twinBuild.twinError);
		return;
	}
	harness.equal(`(d) RED-OBSERVED — with ${oneTwin.twinName} cut, the SAME fault is NOT refused`, oneTwin.faultOutcome(twinBuild.twinGate), '');
});

// ---------------------------------------------------------------------------------------------------------------- report
fs.rmSync(scratchDirectoryPath, { recursive: true, force: true });
reportReached = true;
harness.report();
