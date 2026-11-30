'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// gold-eval-carried-blocks.js — the -goldEvalCheck CARRIED-BLOCK GATE (guardFixes Build 19; deep review F-10, narrowed; pass2/T1).
//
// WHY IT EXISTS. Most members of a new gold are carried from the gold it replaces. A carried member whose source and forge did not
// change must keep its schema block id (a content address of the forged text): if it moved, something moved that nobody intended.
// The review's planted faults (re-pointed ownership edges; an invented node) both moved a schema block id and passed every gate.
// The comparison existed as a hand-run tool (tools/blockCompare.js -manifests); nothing in promotion required it.
//
// WHAT IT COMPARES. For each --supersedes predecessor, the predecessor's manifest (the one its passport names, read by the
// inventory gate) against the manifest under certification, member by member as (kind, subject), with lib/block-compare.js's own
// comparison. A member in both must carry the same schema block id, unless the expected-movers file declares that exact member
// against that exact predecessor manifest, with a reason. An undeclared move refuses, naming the subject and both ids. A declared
// mover that did not move refuses too: a stale declaration would hide the next real move. Members only the candidate holds are new
// and reported; members only the predecessor holds are reported (the inventory gate refuses a dropped standard or hub by name).
//
// WHAT IT CANNOT SEE: goldEvalCarriedBlockRules.json notCoveredList, printed in every refusal and carried in every certificate.
//
// READ-ONLY. Stores are opened by lib/block-compare.js { readonly: true, fileMustExist: true }.
//
//   expectedMoverDeclarationFor({ expectedMoverFilePath }) → { expectedMoverDeclaration } | { error }
//   carriedComparisonFor({ predecessorManifestRefId, predecessorMemberList, candidateMemberList, expectedMoverList })
//                                                     → { predecessorReport, refusalTextList }        (pure)
//   runCarriedBlockGate({ candidateStandardsDatabaseFilePath, candidateManifestRefId, predecessorList,
//                         predecessorStandardsDatabaseFilePathList, expectedMoverFilePath }, callback(refusalText, gateReport))
//       predecessorList: [{ predecessorGraphName, passportManifestRefIdList, inventoryOrigin }]

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const blockCompare = require(path.join(__dirname, 'block-compare'));
const CARRIED_BLOCK_RULES = require(path.join(__dirname, 'goldEvalCarriedBlockRules.json'));

const FULL_MANIFEST_REF_ID_PATTERN = new RegExp(CARRIED_BLOCK_RULES.fullManifestRefIdPattern);
const NOT_COVERED_TEXT = `this gate does not cover: ${CARRIED_BLOCK_RULES.notCoveredList.join('; ')}`;

const memberSubjectOf = (oneMember) => `${oneMember.kind} ${oneMember.subject}`;
const moverIdentityOf = (oneEntry) => `${oneEntry.predecessorManifestRefId} ${oneEntry.kind} ${oneEntry.subject}`;
const isNonBlankString = (candidateText) => typeof candidateText === 'string' && candidateText.trim() !== '';

// ---------------------------------------------------------------------------------------------------------------------
// the expected-movers declaration
// ---------------------------------------------------------------------------------------------------------------------
const expectedMoverDeclarationFor = ({ expectedMoverFilePath }) => {
	if (expectedMoverFilePath === undefined) {
		return { expectedMoverDeclaration: { filePath: null, sha256: null, expectedMoverList: [] } };
	}
	const refusalOf = (refusalText) => ({ error: `${moduleName}: REFUSED — --expectedBlockMoversFilePath: ${refusalText}` });
	if (!isNonBlankString(expectedMoverFilePath)) {
		return refusalOf(`a blank value names no file and is refused rather than read as 'no movers declared'; leave the flag out to declare none`);
	}
	if (!fs.existsSync(expectedMoverFilePath)) {
		return refusalOf(`${expectedMoverFilePath} is not a file on disk`);
	}
	const fileBuffer = fs.readFileSync(expectedMoverFilePath);
	let parsedFile;
	// boundary translation: the declaration is evidence entering from disk; a parse fault is named, never thrown
	try {
		parsedFile = JSON.parse(fileBuffer.toString('utf8'));
	} catch (parseError) {
		return refusalOf(`${expectedMoverFilePath} does not parse (${parseError.message})`);
	}
	if (parsedFile === null || typeof parsedFile !== 'object' || Array.isArray(parsedFile)) {
		return refusalOf(`${expectedMoverFilePath} is not a JSON object`);
	}
	const fileFieldList = Object.keys(parsedFile).sort();
	if (JSON.stringify(fileFieldList) !== JSON.stringify(CARRIED_BLOCK_RULES.expectedMoverFileFieldList.slice().sort()) || !Array.isArray(parsedFile.expectedMoverList)) {
		return refusalOf(`${expectedMoverFilePath} must hold exactly ${JSON.stringify(CARRIED_BLOCK_RULES.expectedMoverFileFieldList)} (a list); it holds ${JSON.stringify(fileFieldList)}`);
	}
	const entryFaultList = [];
	parsedFile.expectedMoverList.forEach((oneEntry, entryIndex) => {
		if (oneEntry === null || typeof oneEntry !== 'object' || Array.isArray(oneEntry)) {
			entryFaultList.push(`entry ${entryIndex} is not an object`);
			return;
		}
		const entryFieldList = Object.keys(oneEntry).sort();
		if (JSON.stringify(entryFieldList) !== JSON.stringify(CARRIED_BLOCK_RULES.expectedMoverEntryFieldList.slice().sort())) {
			entryFaultList.push(`entry ${entryIndex} must hold exactly ${JSON.stringify(CARRIED_BLOCK_RULES.expectedMoverEntryFieldList)}; it holds ${JSON.stringify(entryFieldList)}`);
			return;
		}
		const blankFieldList = CARRIED_BLOCK_RULES.expectedMoverEntryFieldList.filter((fieldName) => !isNonBlankString(oneEntry[fieldName]));
		if (blankFieldList.length) {
			entryFaultList.push(`entry ${entryIndex} has blank or non-string ${blankFieldList.join(', ')}`);
			return;
		}
		if (!FULL_MANIFEST_REF_ID_PATTERN.test(oneEntry.predecessorManifestRefId)) {
			entryFaultList.push(`entry ${entryIndex} predecessorManifestRefId '${oneEntry.predecessorManifestRefId}' is not a full manifest refId (${CARRIED_BLOCK_RULES.fullManifestRefIdPattern}); a mover is declared against one exact predecessor, never a prefix or a pattern`);
		}
	});
	if (entryFaultList.length) {
		return refusalOf(`${expectedMoverFilePath}:\n      ${entryFaultList.join('\n      ')}`);
	}
	const identityList = parsedFile.expectedMoverList.map(moverIdentityOf);
	const repeatedIdentityList = identityList.filter((oneIdentity, identityIndex) => identityList.indexOf(oneIdentity) !== identityIndex);
	if (repeatedIdentityList.length) {
		return refusalOf(`${expectedMoverFilePath} declares a member more than once: ${repeatedIdentityList.join('; ')}`);
	}
	return {
		expectedMoverDeclaration: {
			filePath: expectedMoverFilePath,
			sha256: crypto.createHash('sha256').update(fileBuffer).digest('hex'),
			expectedMoverList: parsedFile.expectedMoverList.map((oneEntry) => ({ ...oneEntry })),
		},
	};
};

// ---------------------------------------------------------------------------------------------------------------------
// the comparison (pure)
// ---------------------------------------------------------------------------------------------------------------------
const repeatedSubjectListOf = (memberList) => {
	const subjectList = memberList.map(memberSubjectOf);
	return subjectList.filter((oneSubject, subjectIndex) => subjectList.indexOf(oneSubject) !== subjectIndex);
};

const carriedComparisonFor = ({ predecessorManifestRefId, predecessorMemberList, candidateMemberList, expectedMoverList }) => {
	const refusalTextList = [];
	// lib/block-compare.js matches a subject through a map, so a manifest naming one (kind, subject) twice would be compared
	// against whichever member came last: refused rather than compared
	[
		{ sideName: `predecessor manifest ${predecessorManifestRefId}`, memberList: predecessorMemberList },
		{ sideName: 'the candidate manifest', memberList: candidateMemberList },
	].forEach((oneSide) => {
		const repeatedSubjectList = repeatedSubjectListOf(oneSide.memberList);
		if (repeatedSubjectList.length) {
			refusalTextList.push(`${oneSide.sideName} names the same (kind, subject) more than once: ${repeatedSubjectList.join(', ')}; a carried member cannot be compared`);
		}
	});
	if (predecessorMemberList.length === 0) {
		refusalTextList.push(`predecessor manifest ${predecessorManifestRefId} has NO members; an empty predecessor proves nothing was kept`);
	}
	const candidateSubjectSet = new Set(candidateMemberList.map(memberSubjectOf));
	const predecessorSubjectSet = new Set(predecessorMemberList.map(memberSubjectOf));
	const carriedSubjectList = predecessorMemberList.map(memberSubjectOf).filter((oneSubject) => candidateSubjectSet.has(oneSubject));
	if (predecessorMemberList.length !== 0 && carriedSubjectList.length === 0) {
		refusalTextList.push(`the candidate carries NO member (kind, subject) of predecessor manifest ${predecessorManifestRefId}; nothing was compared, and nothing compared is not a pass`);
	}
	const compared = blockCompare.compareMemberLists({ baselineMemberList: predecessorMemberList, candidateMemberList });
	const moverList = expectedMoverList.filter((oneEntry) => oneEntry.predecessorManifestRefId === predecessorManifestRefId);
	const moverBySubject = moverList.reduce((soFar, oneEntry) => ({ ...soFar, [memberSubjectOf(oneEntry)]: oneEntry }), {});
	const movedList = compared.comparison.subjectMovedList.map((oneMember) => ({
		kind: oneMember.kind,
		subject: oneMember.subject,
		predecessorSchemaBlockRefId: oneMember.refId,
		candidateSchemaBlockRefId: oneMember.candidateRefId,
		declaredReason: moverBySubject[memberSubjectOf(oneMember)] ? moverBySubject[memberSubjectOf(oneMember)].reason : null,
	}));
	movedList
		.filter((oneMoved) => oneMoved.declaredReason === null)
		.forEach((oneMoved) => {
			refusalTextList.push(`${oneMoved.kind} ${oneMoved.subject} MOVED undeclared: ${oneMoved.predecessorSchemaBlockRefId} in predecessor manifest ${predecessorManifestRefId}, ${oneMoved.candidateSchemaBlockRefId} in the candidate`);
		});
	const movedSubjectSet = new Set(movedList.map(memberSubjectOf));
	moverList
		.filter((oneEntry) => !movedSubjectSet.has(memberSubjectOf(oneEntry)))
		.forEach((oneEntry) => {
			const whyText = predecessorSubjectSet.has(memberSubjectOf(oneEntry)) && candidateSubjectSet.has(memberSubjectOf(oneEntry)) ? 'it kept its schema block id' : 'it is not carried (absent from the predecessor or the candidate)';
			refusalTextList.push(`${oneEntry.kind} ${oneEntry.subject} is DECLARED to move against ${predecessorManifestRefId} ('${oneEntry.reason}') and did not: ${whyText}; a stale declaration would hide the next real move — remove the entry`);
		});
	const predecessorReport = {
		predecessorManifestRefId,
		predecessorMemberCount: predecessorMemberList.length,
		candidateMemberCount: candidateMemberList.length,
		carriedCount: carriedSubjectList.length,
		identicalCount: compared.comparison.identicalCount,
		movedList,
		candidateOnlyList: candidateMemberList.filter((oneMember) => !predecessorSubjectSet.has(memberSubjectOf(oneMember))),
		predecessorOnlyList: predecessorMemberList.filter((oneMember) => !candidateSubjectSet.has(memberSubjectOf(oneMember))),
	};
	return { predecessorReport, refusalTextList };
};

// ---------------------------------------------------------------------------------------------------------------------
// reading a predecessor's manifest from the stores the operator named
// ---------------------------------------------------------------------------------------------------------------------
const predecessorMemberListFor = ({ predecessorManifestRefId, predecessorStandardsDatabaseFilePathList }) => {
	const holdingReadList = [];
	const readFaultList = [];
	predecessorStandardsDatabaseFilePathList.forEach((databaseFilePath) => {
		const memberRead = blockCompare.manifestMemberListFor({ standardsDatabaseFilePath: databaseFilePath, manifestRefId: predecessorManifestRefId });
		if (memberRead.error && memberRead.matchCount === 0) {
			return;
		}
		if (memberRead.error) {
			readFaultList.push(memberRead.error);
			return;
		}
		holdingReadList.push({ databaseFilePath, memberList: memberRead.memberList });
	});
	if (readFaultList.length) {
		return { error: readFaultList.join('; ') };
	}
	if (holdingReadList.length === 0) {
		return { error: `predecessor manifest ${predecessorManifestRefId} is in none of the stores named by --supersedesStandardsDatabaseFilePath (${predecessorStandardsDatabaseFilePathList.join(', ')})` };
	}
	// a manifest refId is the hash of its membership (standards-database.js saveManifest), so every store holding it must agree
	const disagreeingReadList = holdingReadList.filter((oneRead) => JSON.stringify(oneRead.memberList) !== JSON.stringify(holdingReadList[0].memberList));
	if (disagreeingReadList.length) {
		return { error: `predecessor manifest ${predecessorManifestRefId} has different members in ${holdingReadList[0].databaseFilePath} and ${disagreeingReadList[0].databaseFilePath}; one store is damaged` };
	}
	return { memberList: holdingReadList[0].memberList, databaseFilePathList: holdingReadList.map((oneRead) => oneRead.databaseFilePath) };
};

// ---------------------------------------------------------------------------------------------------------------------
// the gate
// ---------------------------------------------------------------------------------------------------------------------
const runCarriedBlockGate = ({ candidateStandardsDatabaseFilePath, candidateManifestRefId, predecessorList, predecessorStandardsDatabaseFilePathList, expectedMoverFilePath }, callback) => {
	const storeList = predecessorStandardsDatabaseFilePathList;
	if (!Array.isArray(storeList) || storeList.length === 0) {
		callback(
			`${moduleName}: REFUSED — --supersedesStandardsDatabaseFilePath=<sqlite>[,<sqlite>...] is REQUIRED when --supersedes names a predecessor: ` +
				`the store(s) holding each predecessor's manifest. It has no default; name the candidate's own store when that store holds them.`,
		);
		return;
	}
	const unreadableStoreList = storeList.filter((oneStore) => !isNonBlankString(oneStore) || !fs.existsSync(oneStore));
	if (unreadableStoreList.length) {
		callback(`${moduleName}: REFUSED — --supersedesStandardsDatabaseFilePath names ${unreadableStoreList.length} value(s) that are blank or not a file on disk: ${unreadableStoreList.map((oneStore) => JSON.stringify(oneStore)).join(', ')}`);
		return;
	}
	const declarationRead = expectedMoverDeclarationFor({ expectedMoverFilePath });
	if (declarationRead.error) {
		callback(declarationRead.error);
		return;
	}
	const { expectedMoverDeclaration } = declarationRead;
	const candidateRead = blockCompare.manifestMemberListFor({ standardsDatabaseFilePath: candidateStandardsDatabaseFilePath, manifestRefId: candidateManifestRefId });
	if (candidateRead.error) {
		callback(`${moduleName}: REFUSED — the candidate manifest's members could not be read: ${candidateRead.error}`);
		return;
	}
	const refusalTextList = [];
	const predecessorReportList = [];
	predecessorList.forEach((onePredecessor) => {
		const passportManifestRefIdList = onePredecessor.passportManifestRefIdList;
		if (passportManifestRefIdList.length !== 1 || !FULL_MANIFEST_REF_ID_PATTERN.test(passportManifestRefIdList[0])) {
			refusalTextList.push(
				`predecessor '${onePredecessor.predecessorGraphName}' (${onePredecessor.inventoryOrigin}) names ${passportManifestRefIdList.length} manifest(s) (${JSON.stringify(passportManifestRefIdList)}), ` +
					`not exactly one full refId: its carried members are UNMEASURED and cannot be shown to keep their schema block ids` +
					(onePredecessor.inventoryOrigin.indexOf('file:') === 0 ? ` (an inventory file must carry 'manifestRefId')` : ''),
			);
			return;
		}
		const predecessorManifestRefId = passportManifestRefIdList[0];
		const predecessorRead = predecessorMemberListFor({ predecessorManifestRefId, predecessorStandardsDatabaseFilePathList: storeList });
		if (predecessorRead.error) {
			refusalTextList.push(`predecessor '${onePredecessor.predecessorGraphName}': ${predecessorRead.error}`);
			return;
		}
		const comparison = carriedComparisonFor({ predecessorManifestRefId, predecessorMemberList: predecessorRead.memberList, candidateMemberList: candidateRead.memberList, expectedMoverList: expectedMoverDeclaration.expectedMoverList });
		comparison.refusalTextList.forEach((oneText) => refusalTextList.push(`against '${onePredecessor.predecessorGraphName}': ${oneText}`));
		predecessorReportList.push({ predecessorGraphName: onePredecessor.predecessorGraphName, predecessorStandardsDatabaseFilePathList: predecessorRead.databaseFilePathList, ...comparison.predecessorReport });
	});
	// a declaration against a manifest no predecessor of this run names is stale by construction
	const comparedManifestRefIdList = predecessorList.map((onePredecessor) => onePredecessor.passportManifestRefIdList[0]);
	expectedMoverDeclaration.expectedMoverList
		.filter((oneEntry) => comparedManifestRefIdList.indexOf(oneEntry.predecessorManifestRefId) === -1)
		.forEach((oneEntry) => refusalTextList.push(`${oneEntry.kind} ${oneEntry.subject} is DECLARED to move against ${oneEntry.predecessorManifestRefId}, which no --supersedes predecessor of this run names; remove the stale entry`));
	const gateReport = {
		candidateManifestRefId: candidateRead.manifestRefId,
		candidateStandardsDatabaseFilePath,
		expectedMoverDeclaration: { filePath: expectedMoverDeclaration.filePath, sha256: expectedMoverDeclaration.sha256, entryCount: expectedMoverDeclaration.expectedMoverList.length },
		predecessorReportList,
		notCoveredList: CARRIED_BLOCK_RULES.notCoveredList,
	};
	if (refusalTextList.length) {
		callback(`${moduleName}: REFUSED — a carried member must keep its schema block id unless --expectedBlockMoversFilePath declares it:\n    - ${refusalTextList.join('\n    - ')}\n    (${NOT_COVERED_TEXT})`, gateReport);
		return;
	}
	callback('', gateReport);
};

module.exports = {
	expectedMoverDeclarationFor,
	carriedComparisonFor,
	runCarriedBlockGate,
	CARRIED_BLOCK_RULES,
	NOT_COVERED_TEXT,
	moduleName,
};
