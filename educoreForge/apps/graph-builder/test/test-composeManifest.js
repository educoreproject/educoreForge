#!/usr/bin/env node
'use strict';

// test-composeManifest.js — gates for compose-manifest.js and graphBuilder -composeManifest (odite P6, 2026-12-05).
//
// HERMETIC: a real temp-file standardsDatabase seeded through the REAL manifestEditor (two manifests: a "gold double" and an
// "odite double" that carries a second block for one of gold's subjects, as the real p1c-gate store does). No docker, no
// voyage, no judge, never the canonical store.
//
// PROVES:
//   a_planOrderAndOrigin      base members in base order, then additions (bases before relationships), origins named
//   b_dryRunWritesNothing     planComposition leaves the manifests and blocks tables exactly as they were
//   c_applyRecordsIdentity    apply saves the PLANNED address; lineage (basedOnManifestRefId), recipeName, recipeHash
//                             (the composition text's content address) and recipeFileName are recorded
//   d_applyIdempotent         applying the same plan twice yields the same manifest, alreadyPresent the second time
//   e_composedIsReplayable    manifestEditor.open + schemaBlocks resolves every composed member (what -replay does)
//   f_absentBaseRefused       a base manifest the store lacks is refused by name
//   g_strangerSubjectRefused  a subject that is not a member of the named source manifest is refused by name
//   h_absentBlockRefused      FAULT INJECTION: a block address the store lacks, and a manifest member whose block was removed,
//                             are both refused by name and nothing is written
//   i_duplicateRefused        adding a subject the base already holds is refused; with it in removeSubjectList it replaces
//   j_strayRemovalRefused     removing a subject the base does not hold is refused
//   k_shapeRefused            an undeclared field, a blank description, an empty composition are refused by name
//   l_requiresRefused         a relationship added without its base is refused at PLAN time (the dry run tells the truth)
//   m_cliSurface              -composeManifest without --compositionPath is refused by name; a dry run through the real CLI
//                             prints the plan and writes nothing; --apply=true writes the planned manifest
// RED TWINS (compose-manifest.js compiled in memory with one named mutation each): see TWIN_LIST.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gates for compose-manifest.js and graphBuilder -composeManifest
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     Seeds a throwaway standardsDatabase with the real manifestEditor, then plans and applies compositions over it and
     drives the real CLI against it. Every refusal is watched firing; every gate has a twin observed red.
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const Database = require('better-sqlite3');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');
const contentAddress = require('../../../lib/content-address/content-address')();
const standardsDatabaseModule = require('../../../lib/standards-database/standards-database')();
const manifestEditorFactory = require('../apps/manifest-editor');

const COMPOSE_PATH = path.join(__dirname, '..', 'lib', 'compose-manifest.js');
const composeFactoryFor = (mutationList) => (mutationList.length === 0 ? require(COMPOSE_PATH) : loadBuildJsDouble({ buildJsPath: COMPOSE_PATH, mutationList }));
const executable = path.join(__dirname, '..', 'graphBuilder.js');
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'composeManifest-'));

// ---- fixture blocks: a header line naming the kind, one node line; text is the identity ----
const blockText = (blockType, nodeId) => `${JSON.stringify({ kind: 'header', blockType })}\n${JSON.stringify({ kind: 'node', id: nodeId })}\n`;
const fixtureBlock = ({ subject, kind, nodeId }) => {
	const text = blockText(kind, nodeId);
	return { subject, kind, version: '1', text, refId: contentAddress.blockIdForText(text) };
};
const ALPHA = fixtureBlock({ subject: 'alpha@1_base', kind: 'standardBase', nodeId: 'alpha' });
const BETA = fixtureBlock({ subject: 'beta@1_base', kind: 'standardBase', nodeId: 'beta' });
const GAMMA = fixtureBlock({ subject: 'gamma@1_base', kind: 'standardBase', nodeId: 'gamma' });
const sortedPair = (firstRefId, secondRefId) => [firstRefId, secondRefId].sort();
const REL_AB = { ...fixtureBlock({ subject: 'alpha@1_rel_beta@1_exact', kind: 'relationship', nodeId: 'ab-gold' }), requires: sortedPair(ALPHA.refId, BETA.refId) };
const REL_AB_TWIN = { ...fixtureBlock({ subject: 'alpha@1_rel_beta@1_exact', kind: 'relationship', nodeId: 'ab-odite' }), requires: sortedPair(ALPHA.refId, BETA.refId) };
const REL_AG = { ...fixtureBlock({ subject: 'alpha@1_rel_gamma@1_exact', kind: 'relationship', nodeId: 'ag' }), requires: sortedPair(ALPHA.refId, GAMMA.refId) };
const LOOSE = fixtureBlock({ subject: 'delta@1_base', kind: 'standardBase', nodeId: 'delta' }); // in the store, in no manifest

const seedManifest = ({ standardsDatabase, name, memberList }, done) => {
	const manifest = manifestEditorFactory({ standardsDatabase }).init({ name, description: `${name} fixture`, recipe: { recipeName: name } });
	const addNext = (memberIndex) => {
		if (memberIndex >= memberList.length) {
			manifest.save((err, report) => done(err, report && report.manifestRefId));
			return;
		}
		const oneBlock = memberList[memberIndex];
		manifest.add({ subject: oneBlock.subject, kind: oneBlock.kind, version: oneBlock.version, requires: oneBlock.requires, description: `${oneBlock.subject} in ${name}`, schemaBlock: { text: oneBlock.text, refId: oneBlock.refId } }, (err) => (err ? done(err) : addNext(memberIndex + 1)));
	};
	addNext(0);
};

// seedStore — a fresh store file: gold double (alpha, beta, alpha_rel_beta) and odite double (alpha, beta, gamma, the TWIN of
// alpha_rel_beta, alpha_rel_gamma), plus a loose block. Returns { databaseFilePath, standardsDatabase, goldRefId, oditeRefId }.
let storeSeq = 0;
const seedStore = (done) => {
	storeSeq += 1;
	const databaseFilePath = path.join(scratchDirPath, `store${storeSeq}.sqlite3`);
	standardsDatabaseModule.open({ databaseFilePath }, (openErr, standardsDatabase) => {
		if (openErr) {
			done(openErr);
			return;
		}
		seedManifest({ standardsDatabase, name: 'goldDouble', memberList: [ALPHA, BETA, REL_AB] }, (goldErr, goldRefId) => {
			if (goldErr) {
				done(goldErr);
				return;
			}
			seedManifest({ standardsDatabase, name: 'oditeDouble', memberList: [ALPHA, BETA, GAMMA, REL_AB_TWIN, REL_AG] }, (oditeErr, oditeRefId) => {
				if (oditeErr) {
					done(oditeErr);
					return;
				}
				standardsDatabase.saveBlock({ text: LOOSE.text, kind: LOOSE.kind, subject: LOOSE.subject, version: LOOSE.version, producedBy: moduleName }, (looseErr) =>
					done(looseErr || '', { databaseFilePath, standardsDatabase, goldRefId, oditeRefId }),
				);
			});
		});
	});
};

const tableCountsOf = (databaseFilePath) => {
	const connection = new Database(databaseFilePath, { readonly: true });
	const counts = ['manifests', 'manifestBlocks', 'blocks'].reduce((soFar, tableName) => ({ ...soFar, [tableName]: connection.prepare(`SELECT COUNT(*) AS rowCount FROM ${tableName}`).get().rowCount }), {});
	connection.close();
	return counts;
};
const manifestRowOf = (databaseFilePath, manifestRefId) => {
	const connection = new Database(databaseFilePath, { readonly: true });
	const row = connection.prepare('SELECT * FROM manifests WHERE refId = ?').get(manifestRefId);
	connection.close();
	return row;
};

const compositionFor = (seeded, overrides = {}) => ({
	compositionName: 'composeFixture',
	description: 'gold double plus gamma and its bridge from the odite double',
	basedOnManifestRefId: seeded.goldRefId,
	removeSubjectList: [],
	addList: [{ fromManifestRefId: seeded.oditeRefId, subjectList: ['alpha@1_rel_gamma@1_exact', 'gamma@1_base'] }],
	...overrides,
});
const composerFor = (mutationList, seeded) => composeFactoryFor(mutationList)({ standardsDatabase: seeded.standardsDatabase, manifestEditor: manifestEditorFactory({ standardsDatabase: seeded.standardsDatabase }) });

// ---- the conjuncts: each takes a mutation list and reports { pass, detail } ----
const conjunctJudgeByRefId = {
	a_planOrderAndOrigin: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded) }, (planErr, plan) => {
				const subjectList = plan ? plan.memberPlanList.map((oneMember) => oneMember.subject) : [];
				const expected = ['alpha@1_base', 'beta@1_base', 'alpha@1_rel_beta@1_exact', 'gamma@1_base', 'alpha@1_rel_gamma@1_exact'];
				const goldBlockKept = plan && plan.memberPlanList[2].schemaBlockRefId === REL_AB.refId;
				const originsNamed = plan && /carried from base/.test(plan.memberPlanList[0].origin) && /added from manifest/.test(plan.memberPlanList[4].origin);
				done({ pass: !planErr && JSON.stringify(subjectList) === JSON.stringify(expected) && goldBlockKept && originsNamed, detail: planErr || `${subjectList.join(', ')}; gold block kept ${goldBlockKept}` });
			});
		}),
	b_dryRunWritesNothing: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const before = tableCountsOf(seeded.databaseFilePath);
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded) }, (planErr) => {
				const after = tableCountsOf(seeded.databaseFilePath);
				done({ pass: !planErr && JSON.stringify(before) === JSON.stringify(after), detail: `${planErr || ''} before ${JSON.stringify(before)} after ${JSON.stringify(after)}` });
			});
		}),
	c_applyRecordsIdentity: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const compositionText = JSON.stringify(compositionFor(seeded), null, '\t');
			composer.planComposition({ compositionDocument: JSON.parse(compositionText) }, (planErr, plan) => {
				if (planErr) return done({ pass: false, detail: planErr });
				composer.applyComposition({ plan, compositionText, compositionFileName: 'composeFixture.compose.json' }, (applyErr, report) => {
					const row = report ? manifestRowOf(seeded.databaseFilePath, report.manifestRefId) : null;
					const pass = !applyErr && row && report.manifestRefId === plan.manifestRefId && row.basedOnManifestRefId === seeded.goldRefId && row.recipeName === 'composeFixture' && row.recipeHash === contentAddress.blockIdForText(compositionText) && row.recipeFileName === 'composeFixture.compose.json';
					done({ pass: !!pass, detail: applyErr || JSON.stringify(row && { refId: row.refId.slice(0, 12), basedOn: `${row.basedOnManifestRefId}`.slice(0, 12), recipeName: row.recipeName, recipeFileName: row.recipeFileName }) });
				});
			});
		}),
	d_applyIdempotent: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const compositionText = JSON.stringify(compositionFor(seeded));
			composer.planComposition({ compositionDocument: JSON.parse(compositionText) }, (planErr, plan) => {
				if (planErr) return done({ pass: false, detail: planErr });
				composer.applyComposition({ plan, compositionText, compositionFileName: 'x.compose.json' }, (firstErr, firstReport) => {
					composer.applyComposition({ plan, compositionText, compositionFileName: 'x.compose.json' }, (secondErr, secondReport) => {
						const pass = !firstErr && !secondErr && firstReport.manifestRefId === secondReport.manifestRefId && firstReport.alreadyPresent === false && secondReport.alreadyPresent === true;
						done({ pass, detail: firstErr || secondErr || `${firstReport.manifestRefId.slice(0, 12)} then ${secondReport.manifestRefId.slice(0, 12)} alreadyPresent ${secondReport.alreadyPresent}` });
					});
				});
			});
		}),
	e_composedIsReplayable: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const compositionText = JSON.stringify(compositionFor(seeded));
			composer.planComposition({ compositionDocument: JSON.parse(compositionText) }, (planErr, plan) => {
				if (planErr) return done({ pass: false, detail: planErr });
				composer.applyComposition({ plan, compositionText, compositionFileName: 'x.compose.json' }, (applyErr, report) => {
					if (applyErr) return done({ pass: false, detail: applyErr });
					manifestEditorFactory({ standardsDatabase: seeded.standardsDatabase }).open({ manifestRefId: report.manifestRefId }, (openErr, opened) => {
						if (openErr) return done({ pass: false, detail: openErr });
						opened.schemaBlocks((blocksErr, blockRowList) => {
							const refIdList = (blockRowList || []).map((oneRow) => oneRow.refId);
							const expected = [ALPHA, BETA, REL_AB, GAMMA, REL_AG].map((oneBlock) => oneBlock.refId);
							done({ pass: !blocksErr && JSON.stringify(refIdList) === JSON.stringify(expected), detail: blocksErr || `${refIdList.length} block(s) resolved` });
						});
					});
				});
			});
		}),
	f_absentBaseRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const absentRefId = 'f'.repeat(64);
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded, { basedOnManifestRefId: absentRefId }) }, (planErr) =>
				done({ pass: new RegExp(`the base manifest ${absentRefId} is not in the store`).test(`${planErr}`), detail: `${planErr}`.slice(0, 160) }),
			);
		}),
	g_strangerSubjectRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded, { addList: [{ fromManifestRefId: seeded.oditeRefId, subjectList: ['delta@1_base'] }] }) }, (planErr) =>
				done({ pass: /names subject\(s\) that are not members of manifest .*: delta@1_base/.test(`${planErr}`), detail: `${planErr}`.slice(0, 160) }),
			);
		}),
	h_absentBlockRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const absentBlockRefId = 'e'.repeat(64);
			const before = tableCountsOf(seeded.databaseFilePath);
			composer.planComposition({ compositionDocument: compositionFor(seeded, { addList: [{ schemaBlockRefId: absentBlockRefId, description: 'an address nothing holds' }] }) }, (firstErr) => {
				// the second fault: a source manifest member whose block row is gone (foreign keys off, as a delta runs)
				const connection = new Database(seeded.databaseFilePath);
				connection.pragma('foreign_keys = OFF');
				connection.prepare('DELETE FROM blocks WHERE refId = ?').run(GAMMA.refId);
				connection.close();
				composer.planComposition({ compositionDocument: compositionFor(seeded) }, (secondErr) => {
					const after = tableCountsOf(seeded.databaseFilePath);
					const pass = new RegExp(`names schema block ${absentBlockRefId}, which is not in the store`).test(`${firstErr}`) && new RegExp(`names schema block ${GAMMA.refId} at position \\d+, which is not in the store`).test(`${secondErr}`) && after.manifests === before.manifests;
					done({ pass, detail: `${`${firstErr}`.slice(0, 90)} | ${`${secondErr}`.slice(0, 90)}` });
				});
			});
		}),
	i_duplicateRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const twinAddList = [{ fromManifestRefId: seeded.oditeRefId, subjectList: ['alpha@1_rel_beta@1_exact'] }];
			composer.planComposition({ compositionDocument: compositionFor(seeded, { addList: twinAddList }) }, (duplicateErr) => {
				composer.planComposition({ compositionDocument: compositionFor(seeded, { addList: twinAddList, removeSubjectList: ['alpha@1_rel_beta@1_exact'] }) }, (replaceErr, replacePlan) => {
					const replaced = replacePlan && replacePlan.memberPlanList.find((oneMember) => oneMember.subject === 'alpha@1_rel_beta@1_exact');
					const pass = /'alpha@1_rel_beta@1_exact' \(added from manifest .*\) is already present at position 2/.test(`${duplicateErr}`) && !replaceErr && replaced && replaced.schemaBlockRefId === REL_AB_TWIN.refId;
					done({ pass: !!pass, detail: `${`${duplicateErr}`.slice(0, 110)} | replace: ${replaceErr || (replaced && replaced.schemaBlockRefId.slice(0, 12))}` });
				});
			});
		}),
	j_strayRemovalRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded, { removeSubjectList: ['gamma@1_base'] }) }, (planErr) =>
				done({ pass: /removeSubjectList names subject\(s\) the base manifest .* does not hold: gamma@1_base/.test(`${planErr}`), detail: `${planErr}`.slice(0, 160) }),
			);
		}),
	k_shapeRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			const composer = composerFor(mutationList, seeded);
			const caseList = [
				{ document: { ...compositionFor(seeded), recipePath: 'x' }, pattern: /does not declare: recipePath/ },
				{ document: compositionFor(seeded, { addList: [{ schemaBlockRefId: LOOSE.refId, description: '  ' }] }), pattern: /description is blank/ },
				{ document: compositionFor(seeded, { addList: [] }), pattern: /adds nothing and removes nothing/ },
				{ document: (() => { const { removeSubjectList, ...rest } = compositionFor(seeded); return rest; })(), pattern: /lacks required field\(s\): removeSubjectList/ },
			];
			const outcomeList = [];
			const runCase = (caseIndex) => {
				if (caseIndex >= caseList.length) {
					done({ pass: outcomeList.every((oneOutcome) => oneOutcome.pass), detail: outcomeList.map((oneOutcome) => `${oneOutcome.pass ? 'ok' : 'MISS'}: ${oneOutcome.text.slice(0, 70)}`).join(' | ') });
					return;
				}
				composer.planComposition({ compositionDocument: caseList[caseIndex].document }, (planErr) => {
					outcomeList.push({ pass: caseList[caseIndex].pattern.test(`${planErr}`), text: `${planErr}` });
					runCase(caseIndex + 1);
				});
			};
			runCase(0);
		}),
	l_requiresRefused: (mutationList, done) =>
		seedStore((err, seeded) => {
			if (err) return done({ pass: false, detail: `seed: ${err}` });
			composerFor(mutationList, seeded).planComposition({ compositionDocument: compositionFor(seeded, { addList: [{ fromManifestRefId: seeded.oditeRefId, subjectList: ['alpha@1_rel_gamma@1_exact'] }] }) }, (planErr) =>
				done({ pass: new RegExp(`'alpha@1_rel_gamma@1_exact' requires ${GAMMA.refId}, which is not a member of the composition`).test(`${planErr}`), detail: `${planErr}`.slice(0, 160) }),
			);
		}),
};

// the CLI surface runs the real graphBuilder (not a double), so it has no twin here; its refusal texts are the action's
const runCli = (stdinDocument) => spawnSync(process.execPath, [executable], { input: JSON.stringify(stdinDocument), encoding: 'utf8', timeout: 120000 });
const cliConjunct = (done) =>
	seedStore((err, seeded) => {
		if (err) return done({ pass: false, detail: `seed: ${err}` });
		const compositionPath = path.join(scratchDirPath, 'cli.compose.json');
		fs.writeFileSync(compositionPath, JSON.stringify(compositionFor(seeded), null, '\t'));
		const absentRun = runCli({ switches: { composeManifest: true }, values: { standardsDatabaseFilePath: [seeded.databaseFilePath] } });
		const before = tableCountsOf(seeded.databaseFilePath);
		const dryRun = runCli({ switches: { composeManifest: true }, values: { standardsDatabaseFilePath: [seeded.databaseFilePath], compositionPath: [compositionPath] } });
		const afterDry = tableCountsOf(seeded.databaseFilePath);
		const applyRun = runCli({ switches: { composeManifest: true }, values: { standardsDatabaseFilePath: [seeded.databaseFilePath], compositionPath: [compositionPath], apply: ['true'] } });
		const afterApply = tableCountsOf(seeded.databaseFilePath);
		const dryResult = (() => { const parsed = /\{[\s\S]*\}\s*$/.exec(dryRun.stdout || ''); return parsed ? JSON.parse(parsed[0]) : {}; })();
		const pass =
			absentRun.status === 1 && /--compositionPath/.test(absentRun.stderr + absentRun.stdout) &&
			dryRun.status === 0 && dryResult.dryRun === true && dryResult.plan && dryResult.plan.memberPlanList.length === 5 && JSON.stringify(before) === JSON.stringify(afterDry) &&
			applyRun.status === 0 && afterApply.manifests === before.manifests + 1 && manifestRowOf(seeded.databaseFilePath, dryResult.plan.manifestRefId);
		done({ pass: !!pass, detail: `absent exit ${absentRun.status}; dry exit ${dryRun.status} members ${dryResult.plan && dryResult.plan.memberPlanList.length}; apply exit ${applyRun.status} manifests ${before.manifests}->${afterApply.manifests} ${(applyRun.stderr || '').slice(0, 200)}` });
	});

const TWIN_LIST = [
	{ conjunctRefId: 'a_planOrderAndOrigin', twinName: 'additionsUnordered', find: '.sort((first, second) => kindRankByName[first.oneMember.kind] - kindRankByName[second.oneMember.kind] || first.arrivalIndex - second.arrivalIndex)', replace: '' },
	{ conjunctRefId: 'b_dryRunWritesNothing', twinName: 'planSavesBlock', find: '			// the base: its members in order, minus the removals (a removal that is not a member is refused)', replace: '			taskList.push((args, next) => standardsDatabase.saveBlock({ text: "{\\"kind\\":\\"header\\",\\"blockType\\":\\"standardBase\\"}\\nplan", kind: "standardBase", subject: "plan@1_base", version: "1" }, () => next("", args)));' },
	{ conjunctRefId: 'c_applyRecordsIdentity', twinName: 'noLineage', find: '				basedOnManifestRefId: plan.basedOnManifestRefId,\n			});', replace: '			});' },
	{ conjunctRefId: 'd_applyIdempotent', twinName: 'presenceNotReported', find: "						callback('', saveReport);", replace: "						callback('', { ...saveReport, alreadyPresent: false });" },
	{ conjunctRefId: 'e_composedIsReplayable', twinName: 'additionsDropped', find: 'const memberPlanList = args.carriedPlanList.concat(orderedAdditionList)', replace: 'const memberPlanList = args.carriedPlanList.concat(orderedAdditionList.slice(0, 1))' },
	{ conjunctRefId: 'f_absentBaseRefused', twinName: 'absentManifestIsEmpty', find: "				if (!storedManifest) {\n					callback(`${moduleName}: the ${roleText} manifest", replace: "				if (!storedManifest) {\n					callback('', { members: [] }); return;\n					callback(`${moduleName}: the ${roleText} manifest" },
	{ conjunctRefId: 'g_strangerSubjectRefused', twinName: 'strangersIgnored', find: 'const strangerList = oneAddition.subjectList.filter((oneSubject) => !memberRowBySubject[oneSubject]);', replace: 'const strangerList = []; oneAddition.subjectList = oneAddition.subjectList.filter((oneSubject) => memberRowBySubject[oneSubject]);' },
	{ conjunctRefId: 'h_absentBlockRefused', twinName: 'absentBlockAdmitted', find: '	memberRow.kind == null\n', replace: '	false\n' },
	{ conjunctRefId: 'i_duplicateRefused', twinName: 'duplicatesAdmitted', find: '				if (duplicateList.length) {', replace: '				if (false) {' },
	{ conjunctRefId: 'j_strayRemovalRefused', twinName: 'strayRemovalIgnored', find: 'const strayRemovalList = removeSubjectList.filter((oneSubject) => !baseSubjectList.includes(oneSubject));', replace: 'const strayRemovalList = [];' },
	{ conjunctRefId: 'k_shapeRefused', twinName: 'undeclaredFieldsAdmitted', find: 'const unknownFieldList = unknownFieldListOf(compositionDocument, compositionRules.compositionFieldList);', replace: 'const unknownFieldList = [];' },
	{ conjunctRefId: 'l_requiresRefused', twinName: 'requiresUnchecked', find: '				const requiresRefusal = requiresRefusalFor(memberPlanList);', replace: "				const requiresRefusal = '';" },
];

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0;
const runSequence = (stepList, whenDone) => {
	// setImmediate between steps: the store's callbacks are synchronous, so an unbroken chain of suites would only ever grow the stack
	const nextStep = (stepIndex) => (stepIndex >= stepList.length ? whenDone() : stepList[stepIndex](() => setImmediate(() => nextStep(stepIndex + 1))));
	nextStep(0);
};
harness.section('BASELINE — the real compose-manifest passes every conjunct');
runSequence(
	refIdList.map((oneRefId) => (stepDone) => conjunctJudgeByRefId[oneRefId]([], (verdict) => { reportedCount += 1; harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail); stepDone(); })),
	() => {
		harness.section('CLI SURFACE — graphBuilder -composeManifest, the real program');
		cliConjunct((verdict) => {
			reportedCount += 1;
			harness.ok('m_cliSurface PASS', verdict.pass, verdict.detail);
			harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a compose-manifest.js double (in memory)');
			runSequence(
				TWIN_LIST.map((oneTwin) => (stepDone) =>
					conjunctJudgeByRefId[oneTwin.conjunctRefId]([{ find: oneTwin.find, replace: oneTwin.replace }], (twinVerdict) => {
						reportedCount += 1;
						harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !twinVerdict.pass, twinVerdict.detail);
						harness.note(`RED-OBSERVED ${oneTwin.conjunctRefId} twin='${oneTwin.twinName}' → ${twinVerdict.pass ? 'STILL PASSING' : 'FAIL'}: ${twinVerdict.detail}`);
						stepDone();
					})),
				() => {
					harness.equal('every conjunct, the CLI surface and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + 1 + TWIN_LIST.length);
					fs.rmSync(scratchDirPath, { recursive: true, force: true });
					harness.report();
				},
			);
		});
	},
);
