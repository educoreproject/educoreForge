'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// promotion-evidence.js — reads a promoted graph's post-build verdicts FROM THEIR EVIDENCE FILES, for the promotion stamp
// (graphBuilder -stampPromotion; lane P, mappingProvenance 2026-10-04). A verdict is never typed by hand: each gate's
// reader parses the file its own run wrote, and every verdict is held to the graph it is stamped into by the manifest id
// the graph's passport carries. Evidence about a different manifest is REFUSED, not recorded as a failure, because it is
// not evidence about this graph at all.
//
//   EVIDENCE_READER_BY_NAME[evidenceReaderName] = { gate, read({ evidenceText, manifestRefId }) → { verdict, detail } | { error } }
//   gateVerdictFor({ evidenceReaderName, evidencePath, manifestRefId, graphNameList }) → { gate, verdict, detail, evidencePath, evidenceSha256[, gateAttestationRows] } | { error }
// A reader is named for the EVIDENCE it reads, and says which gate's row it fills: ⟪lane FIX, 2026-10-09⟫ the replay row is
// filled from either of two evidence kinds, a replay BUILD log (replayBuild) or a true -replay run log (replayRun).
// Pure but for reading the named file.

const fs = require('fs');
const crypto = require('crypto');

// goldEvalCheck's stdout: one status line 'graphBuilder: [goldEvalCheck] PASS — …', then its certificate as JSON
// ({ certification, … manifestRefId … }).
const GOLD_EVAL_STATUS_LINE_RE = /^graphBuilder: \[goldEvalCheck\] (PASS|FAIL|REFUSED)\b.*$/m;
const GOLD_EVAL_MANIFEST_RE = /"manifestRefId":\s*"([0-9a-f]{64})"/;
// ⟪guardFixes Build 1b, R04-B2 / F-1⟫ the certificate names the container its round trip ran against (the stage summary's
// containerName) and the build's gate rows it read (path and sha256, appended to the PASS payload by Build 1b)
const GOLD_EVAL_CONTAINER_RE = /"containerName":\s*"([^"]+)"/g;
const GOLD_EVAL_GATE_ROWS_RE = /"gateAttestationRows":\s*\{\s*"filePath":\s*"([^"]+)",\s*"sha256":\s*"([0-9a-f]{64})"/;
// a build log: the manifest the replay composed, and every bridge line that called a judge
const BUILD_MANIFEST_LINE_RE = /\[compose\] manifest ([0-9a-f]{64}) -- \d+ members/g;
// ⟪guardFixes Build 1b, R02-B14⟫ a judge CALL is a 'judged: N' line with N above zero; 'judged: 0' says no judge was asked
const JUDGED_LINE_RE = /\bjudged: [1-9]\d*/g;
// ⟪lane FIX⟫ a -replay run log: the manifest the run opened (build.replay prints it once), the restore conservation verdict
// (replayManager.restore), and the run's result (the -replay action prints it as JSON only when the run completed)
const REPLAY_RUN_MANIFEST_LINE_RE = /\[replay\] manifest ([0-9a-f]{64}) -- (\d+) member\(s\)/g;
const RESTORE_CONSERVATION_PASS_LINE_RE = /\[replayManager\] restore conservation PASS: .*$/gm;
const RESTORE_CONSERVATION_FAILED_LINE_RE = /RESTORE CONSERVATION FAILED: .*$/m;
const REPLAY_FAILED_LINE_RE = /graphBuilder -replay failed: .*$/m;
const REPLAY_RESULT_MANIFEST_RE = /"manifestId":\s*"([0-9a-f]{64})"/;
const REPLAY_RESULT_FINISHED_RE = /"finishXorVerified":\s*true/;
// ⟪lane REFORGE, forgeClean R3⟫ the reforgeCompare -summarize evidence: JSON, its format named by the tool's own library
const reforgeEvidenceFormat = require('./reforge-compare').REFORGE_EVIDENCE_FORMAT;
const reforgeEvidenceRules = require('./reforge-compare').REFORGE_EVIDENCE_RULES;
const parsedSummaryOf = (evidenceText) => {
	try {
		return JSON.parse(evidenceText);
	} catch (parseError) {
		return null;
	}
};

const EVIDENCE_READER_BY_NAME = Object.freeze({
	// ⟪guardFixes Build 1b, R04-B2⟫ held to the graph by BOTH the manifest and the container: the certificate's containerName
	// must be one of the names this graph's passport carries (its build-time name, or the scratch name a stamp kept), and a
	// PASS must name the build's gate rows it read, which the stamp then holds against the graph's own rows
	goldEvalCheck: { gate: 'goldEvalCheck', read: ({ evidenceText, manifestRefId, graphNameList }) => {
		const statusMatch = GOLD_EVAL_STATUS_LINE_RE.exec(evidenceText);
		const manifestMatch = GOLD_EVAL_MANIFEST_RE.exec(evidenceText);
		if (!statusMatch || !manifestMatch) {
			return { error: `${moduleName}: the goldEvalCheck evidence carries no status line or no manifestRefId — it is not a goldEvalCheck output` };
		}
		if (manifestMatch[1] !== manifestRefId) {
			return { error: `${moduleName} REFUSED: the goldEvalCheck evidence certifies manifest ${manifestMatch[1]}, and this graph's passport names ${manifestRefId}` };
		}
		if (statusMatch[1] !== 'PASS') {
			return { verdict: 'fail', detail: statusMatch[0] };
		}
		const containerNameList = Array.from(new Set(Array.from(evidenceText.matchAll(GOLD_EVAL_CONTAINER_RE)).map((oneMatch) => oneMatch[1])));
		if (!Array.isArray(graphNameList) || graphNameList.length === 0) {
			return { error: `${moduleName} REFUSED: no graph name was given to hold the goldEvalCheck evidence to (the passport's graphName and scratchGraphName)` };
		}
		if (containerNameList.length !== 1 || graphNameList.indexOf(containerNameList[0]) === -1) {
			return { error: `${moduleName} REFUSED: the goldEvalCheck evidence names container(s) ${JSON.stringify(containerNameList)}, and this graph was built as ${JSON.stringify(graphNameList)} — it is not evidence about this graph` };
		}
		const gateRowsMatch = GOLD_EVAL_GATE_ROWS_RE.exec(evidenceText);
		if (!gateRowsMatch) {
			return { error: `${moduleName} REFUSED: the goldEvalCheck evidence names no gateAttestationRows — it predates gate rows (guardFixes Build 1a/1b); re-run -goldEvalCheck on a rebuilt run directory` };
		}
		return { verdict: 'pass', detail: statusMatch[0], gateAttestationRows: { filePath: gateRowsMatch[1], sha256: gateRowsMatch[2] } };
	} },
	replayBuild: { gate: 'replay', read: ({ evidenceText, manifestRefId }) => {
		const manifestIdList = Array.from(evidenceText.matchAll(BUILD_MANIFEST_LINE_RE)).map((oneMatch) => oneMatch[1]);
		if (manifestIdList.length === 0) {
			return { error: `${moduleName}: the replay evidence composes no manifest — it is not a completed build log` };
		}
		const composedManifestRefId = manifestIdList[manifestIdList.length - 1];
		const judgedLineCount = (evidenceText.match(JUDGED_LINE_RE) || []).length;
		const reproduced = composedManifestRefId === manifestRefId && judgedLineCount === 0;
		return {
			verdict: reproduced ? 'pass' : 'fail',
			detail: `zero-judge replay composed manifest ${composedManifestRefId} (the graph's passport names ${manifestRefId}); 'judged: N' lines with N above zero in the log: ${judgedLineCount}`,
		};
	} },
	// ⟪lane FIX, 2026-10-09⟫ a TRUE -replay of the graph's manifest (about ten minutes, against a replay build's twenty-five):
	// it regenerates the graph from the stored blocks alone, so it proves the manifest reproduces it. REFUSED by name, never
	// read as 'fail', when it is not that evidence: a -replay of ANOTHER manifest, a log that is not one -replay, and a replay
	// that did not complete or did not conserve (a failed run is not evidence of anything about the graph).
	replayRun: { gate: 'replay', read: ({ evidenceText, manifestRefId }) => {
		const openedList = Array.from(evidenceText.matchAll(REPLAY_RUN_MANIFEST_LINE_RE));
		if (openedList.length !== 1) {
			return { error: `${moduleName} REFUSED: the replay evidence holds ${openedList.length} '[replay] manifest' line(s); a -replay run log holds exactly one (a build log is --replayBuildLogPath's)` };
		}
		const [, openedManifestRefId, memberCountText] = openedList[0];
		if (openedManifestRefId !== manifestRefId) {
			return { error: `${moduleName} REFUSED: the -replay replayed manifest ${openedManifestRefId}, and this graph's passport names ${manifestRefId}` };
		}
		const failureMatch = RESTORE_CONSERVATION_FAILED_LINE_RE.exec(evidenceText) || REPLAY_FAILED_LINE_RE.exec(evidenceText);
		if (failureMatch) {
			return { error: `${moduleName} REFUSED: the -replay of ${manifestRefId.slice(0, 12)} FAILED: ${failureMatch[0].slice(0, 400)}` };
		}
		const conservationLineList = evidenceText.match(RESTORE_CONSERVATION_PASS_LINE_RE) || [];
		const resultManifestMatch = REPLAY_RESULT_MANIFEST_RE.exec(evidenceText);
		if (conservationLineList.length !== 1 || !resultManifestMatch || resultManifestMatch[1] !== manifestRefId || !REPLAY_RESULT_FINISHED_RE.test(evidenceText)) {
			return { error: `${moduleName} REFUSED: the -replay of ${manifestRefId.slice(0, 12)} did not complete: the log needs exactly one 'restore conservation PASS' line (it has ${conservationLineList.length}) and the run's result naming this manifest with finishXorVerified true (${resultManifestMatch ? `the result names ${resultManifestMatch[1].slice(0, 12)}` : 'no result'}${REPLAY_RESULT_FINISHED_RE.test(evidenceText) ? '' : ', no finishXorVerified true'}); a failed or interrupted replay is not evidence` };
		}
		return { verdict: 'pass', detail: `-replay of manifest ${manifestRefId} (${memberCountText} members) completed; ${conservationLineList[0].replace(/^.*\[replayManager\] /, '')}` };
	} },
	// THE ONE READER THAT DOES NOT REFUSE A FOREIGN MANIFEST, and why: the reforge run proves the FORGE CODE AT ITS HEAD is
	// repeatable (two from-scratch builds, identical). A gold built later from the same code inherits that claim without being
	// one of the two builds (work order R3: "the attestation may cite the reforgeCompare run by id and the head it ran on").
	// So the detail SAYS whether this graph's manifest is one the run composed, and the head, rather than refusing.
	reforgeDeterminism: { gate: 'reforgeDeterminism', read: ({ evidenceText, manifestRefId }) => {
		const summary = parsedSummaryOf(evidenceText);
		if (!summary || summary.summaryFormat !== reforgeEvidenceFormat || ['pass', 'fail'].indexOf(summary.verdict) === -1 || typeof summary.detail !== 'string' || !Array.isArray(summary.manifestRefIdList)) {
			return { error: `${moduleName}: the reforgeDeterminism evidence is not a ${reforgeEvidenceFormat} summary (apps/graph-builder/tools/reforgeCompare.js -summarize writes one)` };
		}
		// ⟪guardFixes Build 1b, R12-B3⟫ a pass stands on the reports it claims: at least one of each required kind, every one
		// passing (reforgeEvidenceRules.json), whatever the summary's own verdict field says
		const reportRowList = Array.isArray(summary.reportRowList) ? summary.reportRowList : [];
		const unsupportedKindList = reforgeEvidenceRules.requiredReportKindList.filter((reportKind) => !reportRowList.some((oneRow) => oneRow && oneRow.reportKind === reportKind));
		if (summary.verdict === 'pass' && (unsupportedKindList.length || reportRowList.some((oneRow) => !oneRow || oneRow.verdict !== 'pass'))) {
			return { error: `${moduleName} REFUSED: the reforgeDeterminism evidence says pass, but its reports ${unsupportedKindList.length ? `include no ${unsupportedKindList.join(' and no ')} report` : 'include one that did not pass'} — a pass stands on a graph AND a store comparison, every one identical` };
		}
		const composedByRun = summary.manifestRefIdList.indexOf(manifestRefId) !== -1;
		// ⟪guardFixes Build 1b, STAID_HYACINTH ruling⟫ ruleIdentity stays optional so existing evidence stands, but its absence is SAID
		const ruleIdentityText = summary.ruleIdentity && typeof summary.ruleIdentity === 'object' ? `rules ${JSON.stringify(summary.ruleIdentity)}` : 'ruleIdentity absent (evidence predates guardFixes)';
		return { verdict: summary.verdict, detail: `${summary.detail}; this graph's manifest ${manifestRefId.slice(0, 12)} ${composedByRun ? 'IS one the reforge run composed' : "is NOT one the reforge run composed: the run attests the forge code at its head, not this graph's blocks"}; ${ruleIdentityText}` };
	} },
});

const gateVerdictFor = ({ evidenceReaderName, evidencePath, manifestRefId, graphNameList } = {}) => {
	const reader = EVIDENCE_READER_BY_NAME[evidenceReaderName];
	if (reader === undefined) {
		return { error: `${moduleName} REFUSED: no evidence reader named ${JSON.stringify(evidenceReaderName)} (known: ${Object.keys(EVIDENCE_READER_BY_NAME).join(', ')})` };
	}
	const gate = reader.gate;
	if (typeof evidencePath !== 'string' || !fs.existsSync(evidencePath)) {
		return { error: `${moduleName} REFUSED: the ${gate} evidence file ${JSON.stringify(evidencePath)} does not exist` };
	}
	if (!/^[0-9a-f]{64}$/.test(String(manifestRefId))) {
		return { error: `${moduleName} REFUSED: manifestRefId ${JSON.stringify(manifestRefId)} is not a 64-hex id; evidence cannot be tied to the graph` };
	}
	const evidenceBuffer = fs.readFileSync(evidencePath);
	const read = reader.read({ evidenceText: evidenceBuffer.toString('utf8'), manifestRefId, graphNameList });
	if (read.error) {
		return { error: read.error };
	}
	return { gate, verdict: read.verdict, detail: read.detail, evidencePath, evidenceSha256: crypto.createHash('sha256').update(evidenceBuffer).digest('hex'), ...(read.gateAttestationRows ? { gateAttestationRows: read.gateAttestationRows } : {}) };
};

module.exports = { EVIDENCE_READER_BY_NAME, gateVerdictFor, moduleName };
