'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// gold-eval-gate-rows.js — what -goldEvalCheck reads strictly (guardFixes Build 1a; deep review F-1, F-3e, T4 new 7).
//
// Before this, -goldEvalCheck read the round-trip stage summary and nothing the build's other gates recorded: a build whose
// forge census or embedding coverage said fail certified PASS. It also read the summary loosely: an absent standards list read
// as no declared row, and `inventedTotal > 0` let an absent, null, non-numeric or negative value through.
//
//   gateRowsReadFor({ buildLogDirPath }) → { gateRowsDocument, gateRowsFilePath, gateRowsSha256 } | { refusal }
//       the build's gateAttestationRows.json (build.js GATE_ATTESTATION_ROWS_FILE_NAME); a run directory without one predates
//       gate rows and must be rebuilt to be evaluated (STAID_HYACINTH ruling, 2026-11-30)
//   gateRowsRefusalListFor({ gateRowsDocument, manifestRefId }) → [refusal text]
//       every gate of goldEvalGateRowRules.json requiredGateList present and pass (or its declared notRun case); the rows name
//       the manifest being certified
//   stageSummaryRefusalListFor({ summary }) → [refusal text]
//       a standards list, and for every declared row that ran: inventedTotal a non-negative integer, and statement counts
//       (round-trip-stage.js carries them from the verdict's census) with a source statement count above zero — a clean
//       verdict over no statements certifies nothing
//   recipeHashRefusalFor({ recipeText, recipePath, gateRowsDocument }) → '' | refusal text
//       the recipe -goldEvalCheck was given (or found) is the recipe THIS BUILD read: the gate rows carry the build's own
//       recipeHash (manifestEditor.js, contentAddress.blockIdForText(recipeText)), recomputed here by the same function. Not the
//       manifest row's: saveManifest keeps the row a membership already has (standards-database.js), so its recipeHash is that
//       of the FIRST recipe to compose those blocks, and an edited but equivalent recipe would be refused against it.
//
// Pure except gateRowsReadFor (reads one file). No async/await, no try/catch for control flow (a parse fault is translated
// at the boundary, as -goldEvalCheck does for the summary).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vocabulary = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const contentAddress = require(path.join(__dirname, '..', '..', '..', 'lib', 'content-address', 'content-address'))();
const GATE_ROW_RULES = require(path.join(__dirname, 'goldEvalGateRowRules.json'));
const GATE_ATTESTATION_ROWS_FILE_NAME = 'gateAttestationRows.json';
const STATEMENT_COUNT_FIELD_LIST = Object.freeze(['sourceStatementCount', 'graphStatementCount', 'matchedStatementCount']);

const gateRowsReadFor = ({ buildLogDirPath }) => {
	const gateRowsFilePath = path.join(buildLogDirPath, GATE_ATTESTATION_ROWS_FILE_NAME);
	if (!fs.existsSync(gateRowsFilePath)) {
		return { refusal: `no ${GATE_ATTESTATION_ROWS_FILE_NAME} in '${buildLogDirPath}': this run directory predates gate rows (guardFixes Build 1a), so its build gates cannot be evaluated — rebuild to evaluate it` };
	}
	const gateRowsBuffer = fs.readFileSync(gateRowsFilePath);
	let gateRowsDocument;
	// boundary translation of a parse fault into a refusal: unreadable evidence certifies nothing
	try {
		gateRowsDocument = JSON.parse(gateRowsBuffer.toString('utf8'));
	} catch (parseError) {
		return { refusal: `${gateRowsFilePath} does not parse (${parseError.message}) — unreadable evidence certifies nothing` };
	}
	// the sha256 rides the certificate, so -stampPromotion can prove it holds the graph to the very rows this check read
	return { gateRowsDocument, gateRowsFilePath, gateRowsSha256: crypto.createHash('sha256').update(gateRowsBuffer).digest('hex') };
};

const isNonNegativeInteger = (candidateValue) => Number.isInteger(candidateValue) && candidateValue >= 0;

const gateRowsRefusalListFor = ({ gateRowsDocument, manifestRefId }) => {
	if (!gateRowsDocument || typeof gateRowsDocument !== 'object' || !Array.isArray(gateRowsDocument.gateRowList)) {
		return [`the gate rows carry no gateRowList — the build's gates cannot be read`];
	}
	const refusalList = [];
	if (typeof manifestRefId === 'string' && gateRowsDocument.manifestRefId !== manifestRefId) {
		refusalList.push(`the gate rows were written for manifest ${JSON.stringify(gateRowsDocument.manifestRefId)}, not the manifest being certified (${manifestRefId})`);
	}
	GATE_ROW_RULES.requiredGateList.forEach((gateName) => {
		const matchingRowList = gateRowsDocument.gateRowList.filter((oneRow) => oneRow && oneRow.gate === gateName);
		if (matchingRowList.length !== 1) {
			refusalList.push(`gate '${gateName}': ${matchingRowList.length} row(s) in the gate rows, exactly one required`);
			return;
		}
		const gateRow = matchingRowList[0];
		if (gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.PASS) {
			return;
		}
		const notRunRule = GATE_ROW_RULES.notRunAcceptedWhenByGate[gateName];
		if (gateRow.verdict === vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN && notRunRule && gateRow[notRunRule.fieldName] === notRunRule.fieldValue) {
			return;
		}
		refusalList.push(`gate '${gateName}' reads ${JSON.stringify(gateRow.verdict)}, not pass — ${gateRow.detail}`);
	});
	return refusalList;
};

const stageSummaryRefusalListFor = ({ summary }) => {
	if (!Array.isArray(summary.standards)) {
		return [`the stage summary carries no standards list (${JSON.stringify(summary.standards)}) — which validators were declared cannot be read`];
	}
	const refusalList = [];
	summary.standards
		.filter((oneRow) => oneRow && oneRow.disposition === 'declared' && oneRow.ran === true)
		.forEach((oneRow) => {
			if (!isNonNegativeInteger(oneRow.inventedTotal)) {
				refusalList.push(`'${oneRow.token}' reports inventedTotal=${JSON.stringify(oneRow.inventedTotal)} — it must be a non-negative integer`);
			}
			const unreadCountList = STATEMENT_COUNT_FIELD_LIST.filter((fieldName) => !isNonNegativeInteger(oneRow[fieldName]));
			if (unreadCountList.length) {
				refusalList.push(`'${oneRow.token}' carries no statement count (${unreadCountList.join(', ')}) — the summary predates statement counts, or its writer dropped them; a clean verdict over an unknown number of statements certifies nothing`);
				return;
			}
			if (oneRow.sourceStatementCount === 0) {
				refusalList.push(`'${oneRow.token}' compared 0 source statements — a clean verdict over no statements certifies nothing`);
			}
		});
	return refusalList;
};

const recipeHashRefusalFor = ({ recipeText, recipePath, gateRowsDocument }) => {
	if (typeof recipeText !== 'string') {
		return `the recipe could not be located for the recipe-hash comparison (pass --recipePath=<the recipe this build read>)`;
	}
	if (typeof gateRowsDocument.recipeHash !== 'string' || gateRowsDocument.recipeHash === '') {
		return `the gate rows record no recipe hash, so which recipe this build read cannot be compared with ${recipePath}`;
	}
	const recipeHash = contentAddress.blockIdForText(recipeText);
	if (recipeHash !== gateRowsDocument.recipeHash) {
		return `the recipe ${recipePath} (hash ${recipeHash}) is not the recipe this build read (hash ${gateRowsDocument.recipeHash})`;
	}
	return '';
};

module.exports = { moduleName, GATE_ROW_RULES, GATE_ATTESTATION_ROWS_FILE_NAME, STATEMENT_COUNT_FIELD_LIST, gateRowsReadFor, gateRowsRefusalListFor, stageSummaryRefusalListFor, recipeHashRefusalFor };
