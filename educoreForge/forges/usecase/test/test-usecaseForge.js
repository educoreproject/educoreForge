#!/usr/bin/env node
'use strict';

// test-usecaseForge.js — the use-case forge bundle's hermetic suite (useCaseForge-102926 Phase 1, 2026-10-29). No graph, no Docker:
// the real snapshot through the real forge, the walk driven directly on mutated in-memory corpora, and the round trip over the
// framework's graph double.
//   (a) the bundle: descriptor keys, the factory shape, the forge over snapshot 01
//   (b) T1.2 counts: every role's node count equals the Phase 0 census (evidence/P0/identityCensus.json), counted from the JSON first
//   (c) T1.3 the integrity refusals: each fault fixture refused BY NAME; each refusal's twin (the throw disabled in a module double)
//       ACCEPTS the fixture, so every conjunct is OBSERVED RED
//   (d) the schema twin (an invalid document refused naming the file and the JSON pointer) and the format twin (format 9.9 refused by
//       name), each over a temporary copy of the snapshot
//   (e) T1.4 determinism: two forges of one snapshot, byte-identical; twin: a clock stamped into one stableId differs
//   (f) T1.1 the round trip over the graph double: clean, 0 invented, 0 lost; cheating twin (edges dropped) loses; invention twin invents
//   (g) non-embeddable by declaration: no DmeExternalReference carries a searchText; every other use-case node does
//   (i) ⟪odite P4, 2026-12-02⟫ snapshot 02, the DEFAULT (release 1.1: release 1.0 plus the ODITE case): 01's cases carried byte-identical;
//       every 01 node but the root and every 01 edge forged byte-identical; the new reference nodes are exactly those the ODITE case cites
//       (read from its JSON, not from the forge); a whole-standard citation is a CONSUMES/PRODUCES to usecase:ref/<STD> and the bridge never
//       walks it (twin: the walked population widened, observed RED); each element citation resolves to its EXACT node in the cited
//       standard's own forge (twin: the identifier one character off resolves to nothing, an orphan); the round trip is clean
//
// Run: node forges/usecase/test/test-usecaseForge.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the use-case forge: bundle, counts, integrity refusals, schema and format twins, determinism, round trip
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
EXIT STATUS
     0 every conjunct PASS and every twin observed RED;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const moduleDouble = require('../../../lib/forge-framework/test/testSupport/moduleDouble');
const { contractGraphKit } = require('../../../lib/forge-framework/contractGraphKit');
const roundTripHarness = require('../../../lib/forge-framework/roundTripHarness/roundTripHarness')();

const BUNDLE_DIR = path.join(__dirname, '..');
const SNAPSHOT_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData', '01');
// ⟪odite P4⟫ snapshot 01 is still forged EXPLICITLY by (a)-(h) (its output must not move); (i) forges snapshot 02, the default
const SNAPSHOT_02_DIR = path.join(BUNDLE_DIR, 'assets', 'standardSourceData', '02');
const ODITE_CASE_PATH = path.join(SNAPSHOT_02_DIR, 'cases', 'oditePayloadTranslation.json');
const FORGES_DIR = path.join(BUNDLE_DIR, '..');
const BRIDGING_PATH = path.join(BUNDLE_DIR, 'bridges', 'usecaseBridging.js');
const WALK_PATH = path.join(BUNDLE_DIR, 'lib', 'usecaseWalk.js');
const forgeDeclaration = require('../lib/usecaseForgeDeclaration');
const usecaseSnapshotLoader = require('../lib/usecaseSnapshotLoader');
const roundTripValidator = require('../roundTripValidator');

// the Phase 0 census (evidence/P0/identityCensus.json, sha256 7b3dc114…), counted from the JSON by a script that shares no code with
// the forge: 190 identifier-bearing nodes, plus the root
const EXPECTED_NODE_COUNT_BY_ROLE = Object.freeze({
	DmeStandardRoot: 1, DmeUseCase: 7, DmeUserStory: 55, DmeActor: 21, DmeCondition: 30, DmeEvent: 5, DmeValueDriver: 7, DmeSubject: 6,
	DmeExternalReference: 29, DmeDataReference: 21, DmeResource: 9,
});

const temporaryDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'test-usecaseForge-'));
const silentLog = { status: () => {}, error: () => {}, warn: () => {}, verbose: () => {}, debug: () => {} };
const cloneJson = (candidate) => JSON.parse(JSON.stringify(candidate));

// forgeOf — the real forge over a snapshot directory
const forgeOf = ({ sourcePath }, callback) => require('../forgeUsecase')({ embedder: null }).forge({ sourcePath, skipEmbedding: true }, callback);

// walkVerdictOf — the walk driven directly over an in-memory corpus: { refusalText } | { nodeCount }
const walkVerdictOf = ({ loaded, mutationList }) => {
	const walk = mutationList.length === 0 ? require(WALK_PATH) : moduleDouble.loadWithMutations({ modulePath: WALK_PATH, mutationList });
	const { kit, kitInternals } = contractGraphKit({ forgeDeclaration, metadata: {} });
	kitInternals.setRootStableId(forgeDeclaration.rootStableId);
	try {
		const result = walk.emitContractGraph({ loaded, kit });
		return { nodeCount: result.nodes.length };
	} catch (walkError) {
		return { refusalText: walkError.message };
	}
};

// a minimal valid case whose only data is a source artifact (the artifact-only grounding fixture)
const artifactOnlyCase = () => ({
	id: 'uc:test-artifact-only',
	shortName: 'Artifact only',
	longName: 'A test case grounded in a source artifact alone',
	level: 'sub-function',
	primaryActor: 'actor:test-reader',
	actors: [{ actor: 'Test Reader', identifier: 'actor:test-reader', role: 'reads', interest: 'knowing' }],
	scenario: [{ codedNotation: '1', kind: 'main', story: { identifier: 'us:test-read-policy', actor: 'actor:test-reader', action: 'reads a policy', intention: 'to know it', consumes: [{ kind: 'artifact', name: 'A policy document', origin: 'the state', role: 'input' }] } }],
	triggeredBy: { name: 'A test trigger', identifier: 'event:test-trigger' },
	subject: 'A test subject',
	guarantees: [{ role: 'success', condition: { statement: 'The policy is known.' } }],
});

// the fault fixtures (each a mutation of the real corpus) and the twin that disables the refusal the fixture must meet
const caseNamed = (loaded, fileName) => loaded.caseRecordList.find((oneRecord) => oneRecord.fileName === `cases/${fileName}`).caseDocument;
const REFUSAL_FIXTURE_LIST = [
	{
		conjunctRefId: 'c1_duplicateName', refusalPattern: /duplicate name: .*longName of cases\/fs002Compilation\.json and of cases\/fs002FederalReporting\.json/,
		fault: (loaded) => { caseNamed(loaded, 'fs002FederalReporting.json').longName = caseNamed(loaded, 'fs002Compilation.json').longName; },
		disableList: ['throw refusal(`duplicate name:'],
	},
	{
		conjunctRefId: 'c2_hierarchyCycle', refusalPattern: /hierarchy cycle: uc:fs002-compilation -> uc:ler-issuance -> uc:fs002-compilation|hierarchy cycle: uc:ler-issuance -> uc:fs002-compilation -> uc:ler-issuance/,
		fault: (loaded) => {
			caseNamed(loaded, 'lerIssuance.json').relatedUseCases.push({ useCase: 'uc:fs002-compilation', relationship: 'child' });
			caseNamed(loaded, 'fs002Compilation.json').relatedUseCases = (caseNamed(loaded, 'fs002Compilation.json').relatedUseCases || []).concat([{ useCase: 'uc:ler-issuance', relationship: 'child' }]);
		},
		disableList: ['throw refusal(`hierarchy cycle:'],
	},
	{
		conjunctRefId: 'c3_unclaimedServes', refusalPattern: /unclaimed serves: cases\/lerIssuance\.json step 1 serves 'vd:idea-618-compliance'/,
		fault: (loaded) => { caseNamed(loaded, 'lerIssuance.json').scenario[0].story.serves = [{ ref: 'vd:idea-618-compliance' }]; },
		disableList: ['throw refusal(`unclaimed serves:'],
	},
	{
		conjunctRefId: 'c4_identifierConflict', refusalPattern: /identifier conflict: condition 'cond:holder-has-wallet' is defined inline at cases\/fs5003Confirmation\.json assumes\/3 and again, differently, at cases\/lerIssuance\.json assumes\/0/,
		fault: (loaded) => { caseNamed(loaded, 'fs5003Confirmation.json').assumes.push({ identifier: 'cond:holder-has-wallet', statement: 'A different claim under the same identifier.' }); },
		disableList: ['throw refusal(`identifier conflict: ${kindName}', "throw refusal(`identifier conflict: '${stableId}' is defined"],
	},
	{
		conjunctRefId: 'c5_ascendingInvocation', refusalPattern: /ascending invocation: cases\/fs002PackageSubmission\.json \(summary\) step 2 invokes 'uc:fs002-compilation' \(summary\)/,
		fault: (loaded) => { caseNamed(loaded, 'fs002Compilation.json').level = 'summary'; },
		disableList: ['throw refusal(`ascending invocation:'],
	},
	{
		conjunctRefId: 'c6_emptyStep', refusalPattern: /empty step: cases\/lerIssuance\.json step 8 has neither a story nor an invokes/,
		fault: (loaded) => { delete caseNamed(loaded, 'lerIssuance.json').scenario.find((step) => step.codedNotation === '8').story; },
		disableList: ['throw refusal(`empty step:'],
	},
	{
		conjunctRefId: 'c7_unresolvableBranchPoint', refusalPattern: /unresolvable branch point: cases\/lerIssuance\.json step 7a branches from '99', which is no step of this case/,
		fault: (loaded) => { caseNamed(loaded, 'lerIssuance.json').scenario.find((step) => step.codedNotation === '7a').branchesFrom = '99'; },
		disableList: ["throw refusal(`unresolvable branch point: ${fileName} step ${step.codedNotation} branches from"],
	},
	{
		conjunctRefId: 'c8_nonExtendingDeviation', refusalPattern: /non-extending deviation notation: cases\/lerIssuance\.json step 7a does not extend its branch point '6'/,
		fault: (loaded) => { caseNamed(loaded, 'lerIssuance.json').scenario.find((step) => step.codedNotation === '7a').branchesFrom = '6'; },
		disableList: ['throw refusal(`non-extending deviation notation:'],
	},
	{
		conjunctRefId: 'c9_artifactOnlyGrounding', refusalPattern: /artifact-only grounding: cases\/zzArtifactOnly\.json \(uc:test-artifact-only\) binds to no DataElement, Standard or OrphanElement/,
		fault: (loaded) => { loaded.caseRecordList.push({ fileName: 'cases/zzArtifactOnly.json', caseDocument: artifactOnlyCase(), formatVersion: '0.11', formatVersionSource: 'schemaId' }); },
		disableList: ['throw refusal(`artifact-only grounding:'],
	},
	{
		conjunctRefId: 'c10_danglingRef', refusalPattern: /dangling ref: cases\/lerIssuance\.json scenario\/0\/story names story 'us:no-such-story'/,
		fault: (loaded) => { caseNamed(loaded, 'lerIssuance.json').scenario[0].story = { ref: 'us:no-such-story' }; },
		disableList: ['throw refusal(`dangling ref:'],
	},
];

const conjunctResultList = [];
const recordConjunct = ({ conjunctRefId, pass, detail }) => conjunctResultList.push({ conjunctRefId, pass, detail });

const taskList = new taskListPlus();

// (a) + (b) + (g): the real forge over the real snapshot
taskList.push((args, next) => {
	harness.section('(a) the bundle: descriptor, factory, the forge over snapshot 01');
	const descriptorText = fs.readFileSync(path.join(BUNDLE_DIR, 'parserDescriptor.ini'), 'utf8');
	harness.ok('parserDescriptor.ini carries the section header and the five keys', /^\[parserDescriptor\]$/m.test(descriptorText) && ['standardName=UseCase', 'entryModule=forgeUsecase.js', 'roundTripValidator=roundTripValidator.js', 'defaultSnapshot=02'].every((oneLine) => descriptorText.indexOf(oneLine) !== -1), descriptorText.slice(0, 120));
	forgeOf({ sourcePath: SNAPSHOT_DIR }, (forgeError, forgeResult) => {
		harness.ok('the forge over snapshot 01 succeeds', !forgeError, forgeError);
		if (forgeError) {
			next(forgeError);
			return;
		}
		harness.ok('metadata: release 1.0 from the provenance file, the published standard as sourceUrl', forgeResult.metadata.version === '1.0' && forgeResult.metadata.versionSource === 'provenance-file' && forgeResult.metadata.sourceUrl === 'https://genericwhite.com/26/educore/useCaseV11/', JSON.stringify(forgeResult.metadata).slice(0, 300));

		harness.section('(b) T1.2 the node counts equal the Phase 0 census');
		const countByRole = forgeResult.nodes.reduce((byRole, oneNode) => ({ ...byRole, [oneNode.role]: (byRole[oneNode.role] || 0) + 1 }), {});
		harness.equal('node count by role', JSON.stringify(Object.keys(countByRole).sort().map((oneRole) => [oneRole, countByRole[oneRole]])), JSON.stringify(Object.keys(EXPECTED_NODE_COUNT_BY_ROLE).sort().map((oneRole) => [oneRole, EXPECTED_NODE_COUNT_BY_ROLE[oneRole]])));
		const caseNodeList = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeUseCase');
		harness.ok('every case carries formatVersion 0.11 from the schema $id (R3)', caseNodeList.every((oneNode) => oneNode.properties.formatVersion === '0.11' && oneNode.properties.formatVersionSource === 'schemaId'), JSON.stringify(caseNodeList.map((oneNode) => [oneNode.stableId, oneNode.properties.formatVersion, oneNode.properties.formatVersionSource])));

		harness.section('(g) non-embeddable by declaration');
		const externalWithText = forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeExternalReference' && oneNode.properties.searchText !== undefined);
		const otherWithoutText = forgeResult.nodes.filter((oneNode) => oneNode.role !== 'DmeExternalReference' && oneNode.properties.searchText === undefined);
		harness.ok('no DmeExternalReference carries a searchText; every other node does', externalWithText.length === 0 && otherWithoutText.length === 0, `external with text ${externalWithText.length}, others without ${otherWithoutText.map((oneNode) => oneNode.stableId).join(', ')}`);
		next('', { ...args, forgeResult });
	});
});

// (c) the integrity refusals
taskList.push((args, next) => {
	harness.section('(c) T1.3 the integrity refusals, each fixture refused BY NAME');
	usecaseSnapshotLoader.loadSnapshot({ sourcePath: SNAPSHOT_DIR, additionalSourceInputPathByName: {}, xLog: silentLog }, (loadError, loaded) => {
		if (loadError) {
			next(loadError);
			return;
		}
		const baseline = walkVerdictOf({ loaded: cloneJson(loaded), mutationList: [] });
		harness.ok('the unmutated corpus passes the walk', baseline.refusalText === undefined, baseline.refusalText);
		REFUSAL_FIXTURE_LIST.forEach((oneFixture) => {
			const faulted = cloneJson(loaded);
			oneFixture.fault(faulted);
			const verdict = walkVerdictOf({ loaded: faulted, mutationList: [] });
			const pass = verdict.refusalText !== undefined && oneFixture.refusalPattern.test(verdict.refusalText);
			harness.ok(`${oneFixture.conjunctRefId} refused by name`, pass, verdict.refusalText || 'ACCEPTED');
			recordConjunct({ conjunctRefId: oneFixture.conjunctRefId, pass, detail: verdict.refusalText });
		});
		harness.section('(c) THE TWIN SWEEP — each refusal disabled in a module double; the fixture is then NOT refused by name (RED)');
		REFUSAL_FIXTURE_LIST.forEach((oneFixture) => {
			const mutationList = oneFixture.disableList.map((findText) => {
				moduleDouble.assertMutationApplies({ modulePath: WALK_PATH, find: findText });
				return { modulePath: WALK_PATH, find: findText, replace: findText.replace('throw refusal(', 'void refusal(') };
			});
			const faulted = cloneJson(loaded);
			oneFixture.fault(faulted);
			const verdict = walkVerdictOf({ loaded: faulted, mutationList });
			const stillRefusedByName = verdict.refusalText !== undefined && oneFixture.refusalPattern.test(verdict.refusalText);
			harness.ok(`${oneFixture.conjunctRefId} observed RED with its refusal disabled`, !stillRefusedByName, verdict.refusalText || 'accepted');
			harness.note(`RED-OBSERVED ${oneFixture.conjunctRefId} twin='refusalDisabled' → ${stillRefusedByName ? 'STILL REFUSED' : `FAIL: ${verdict.refusalText ? `refused otherwise: ${verdict.refusalText.slice(0, 120)}` : 'the fault was accepted'}`}`);
		});
		next('', { ...args, loaded });
	});
});

// (d) the schema twin and the format twin, over temporary snapshot copies
const snapshotCopyWith = ({ copyName, editCase }) => {
	const copyDirPath = path.join(temporaryDirPath, copyName);
	fs.cpSync(SNAPSHOT_DIR, copyDirPath, { recursive: true });
	const caseFilePath = path.join(copyDirPath, 'cases', 'lerIssuance.json');
	const caseDocument = JSON.parse(fs.readFileSync(caseFilePath, 'utf8'));
	editCase(caseDocument);
	fs.writeFileSync(caseFilePath, JSON.stringify(caseDocument, null, '\t'));
	const checksumText = fs.readFileSync(path.join(copyDirPath, 'SHA256SUMS'), 'utf8').split('\n').filter((oneLine) => oneLine.trim() !== '').map((oneLine) => {
		const relativePath = oneLine.replace(/^[0-9a-f]{64}\s+/, '');
		return `${crypto.createHash('sha256').update(fs.readFileSync(path.join(copyDirPath, relativePath))).digest('hex')}  ${relativePath}`;
	}).join('\n');
	fs.writeFileSync(path.join(copyDirPath, 'SHA256SUMS'), `${checksumText}\n`);
	return copyDirPath;
};
taskList.push((args, next) => {
	harness.section('(d) the schema twin and the format twin');
	forgeOf({ sourcePath: snapshotCopyWith({ copyName: 'schemaTwin', editCase: (caseDocument) => { caseDocument.level = 'banana'; } }) }, (schemaError) => {
		const schemaPass = typeof schemaError === 'string' && /'cases\/lerIssuance\.json' fails the format 0\.11 schema \(formats\/v011-schema\.json\) at '\/level'/.test(schemaError);
		harness.ok('d1_schemaTwin: an invalid document is refused naming the file and the JSON pointer', schemaPass, schemaError || 'ACCEPTED');
		forgeOf({ sourcePath: snapshotCopyWith({ copyName: 'formatTwin', editCase: (caseDocument) => { caseDocument.formatVersion = '9.9'; } }) }, (formatError) => {
			const formatPass = typeof formatError === 'string' && /'cases\/lerIssuance\.json' names format version '9\.9', and the snapshot holds a schema for 0\.11 only/.test(formatError);
			harness.ok('d2_formatTwin: a case naming format 9.9 is refused by name', formatPass, formatError || 'ACCEPTED');
			// the unedited copy forges: the twins' refusals come from the edit, not from the copying
			forgeOf({ sourcePath: snapshotCopyWith({ copyName: 'controlCopy', editCase: () => {} }) }, (controlError) => {
				harness.ok('the unedited temporary copy forges (the control)', !controlError, controlError);
				next('', args);
			});
		});
	});
});

// (e) determinism
taskList.push((args, next) => {
	harness.section('(e) T1.4 determinism: two forges, byte-identical; a clock stamped in one stableId is caught');
	forgeOf({ sourcePath: SNAPSHOT_DIR }, (secondError, secondResult) => {
		if (secondError) {
			next(secondError);
			return;
		}
		const firstText = JSON.stringify({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
		const secondText = JSON.stringify({ nodes: secondResult.nodes, edges: secondResult.edges });
		harness.ok('two forges of snapshot 01 are byte-identical', firstText === secondText, `${firstText.length} vs ${secondText.length} chars`);
		const clockedWalk = moduleDouble.loadWithMutations({ modulePath: WALK_PATH, mutationList: [{ modulePath: WALK_PATH, find: "const stableId = `${MINTED_PREFIX}ref/${citation.standard}`;", replace: "const stableId = `${MINTED_PREFIX}ref/${citation.standard}-${Date.now()}`;" }] });
		const { kit, kitInternals } = contractGraphKit({ forgeDeclaration: { ...forgeDeclaration, stableIdPattern: { pattern: '.+', trimmed: true } }, metadata: {} });
		kitInternals.setRootStableId(forgeDeclaration.rootStableId);
		usecaseSnapshotLoader.loadSnapshot({ sourcePath: SNAPSHOT_DIR, additionalSourceInputPathByName: {}, xLog: silentLog }, (loadError, loaded) => {
			const clockedText = JSON.stringify(clockedWalk.emitContractGraph({ loaded, kit }).nodes.map((oneNode) => oneNode.stableId).sort());
			const realText = JSON.stringify(args.forgeResult.nodes.filter((oneNode) => oneNode.role !== 'DmeStandardRoot').map((oneNode) => oneNode.stableId).sort());
			harness.ok('e_determinism observed RED: a clock in the wholesale reference id changes the node ids', clockedText !== realText, 'the clocked walk minted the same ids');
			harness.note(`RED-OBSERVED e_determinism twin='clockInStableId' → ${clockedText !== realText ? 'FAIL: the ids differ' : 'STILL EQUAL'}`);
			next('', args);
		});
	});
});

// (f) the round trip over the graph double
const verdictOverDouble = ({ forgeResult, outputName }, callback) => {
	const outputPath = path.join(temporaryDirPath, outputName);
	fs.mkdirSync(outputPath, { recursive: true });
	roundTripValidator.validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: SNAPSHOT_DIR, outputPath, graphIdentity: { containerName: 'graphDouble' } }, callback);
};
taskList.push((args, next) => {
	harness.section('(f) T1.1 the round trip over the graph double');
	verdictOverDouble({ forgeResult: args.forgeResult, outputName: 'clean' }, (verdictError, verdict) => {
		harness.ok('the validator produces a verdict', !verdictError, verdictError);
		if (verdictError) {
			next(verdictError);
			return;
		}
		harness.ok('roundTripClean, invented 0, lost 0', verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
		harness.ok('the omissions are exactly the registry entries and the format schema', verdict.explicitlyOmittedTotal === 7 && verdict.explicitlyOmittedList.every((oneItem) => ['resolutionRegistryEntry', 'formatSchema'].indexOf(oneItem.kind) !== -1), JSON.stringify(verdict.explicitlyOmittedList.map((oneItem) => oneItem.kind)));
		const droppedResult = { ...args.forgeResult, edges: args.forgeResult.edges.filter((oneEdge, edgeIndex) => !(oneEdge.type === 'CONSUMES' && edgeIndex % 50 === 0)) };
		verdictOverDouble({ forgeResult: droppedResult, outputName: 'cheating' }, (droppedError, droppedVerdict) => {
			const cheatingCaught = !droppedError && droppedVerdict.lostTotal > 0 && droppedVerdict.roundTripClean === false;
			harness.ok('f_cheatingDetector observed RED: CONSUMES edges dropped from the double are lost', cheatingCaught, droppedError || `lost ${droppedVerdict.lostTotal}`);
			harness.note(`RED-OBSERVED f_cheatingDetector twin='edgesDropped' → ${cheatingCaught ? `FAIL: lost ${droppedVerdict.lostTotal}` : 'STILL CLEAN'}`);
			const inventedResult = cloneJson({ nodes: args.forgeResult.nodes, edges: args.forgeResult.edges });
			inventedResult.nodes.find((oneNode) => oneNode.role === 'DmeUseCase').properties.frequency = 'hourly';
			verdictOverDouble({ forgeResult: inventedResult, outputName: 'invention' }, (inventedError, inventedVerdict) => {
				const inventionCaught = !inventedError && inventedVerdict.inventedTotal > 0;
				harness.ok('f_inventionDetector observed RED: a frequency the source never states is invented', inventionCaught, inventedError || `invented ${inventedVerdict.inventedTotal}`);
				harness.note(`RED-OBSERVED f_inventionDetector twin='propertyInvented' → ${inventionCaught ? `FAIL: invented ${inventedVerdict.inventedTotal}` : 'STILL CLEAN'}`);
				next('', args);
			});
		});
	});
});

// F-10 (Build 5a-2): every source node is reached at least once. A use-case document is rebuilt from its case node out along its
// edges, so a node no read edge reaches was never visited and the verdict stayed clean. Shared nodes (an actor in several cases)
// are reached many times on purpose: the rule is AT LEAST once. Each orphan is a copy of the first node of its role under a new
// stableId with no edge; the same-content copy keeps the edges into it (its document lists grow, so it is invented already).
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_REFUSAL_RE = /uses every graph node at least once/;
const ORPHAN_ROLE_LIST = ['DmeUserStory', 'DmeActor', 'DmeCondition', 'DmeDataReference', 'DmeValueDriver', 'DmeSubject', 'DmeResource', 'DmeEvent', 'DmeExternalReference'];
const withPlantedCopy = (forgeResult, { role, withIncomingEdges }) => {
	const copied = cloneJson({ nodes: forgeResult.nodes, edges: forgeResult.edges });
	const modelNode = copied.nodes.find((oneNode) => oneNode.role === role);
	if (modelNode === undefined) {
		return undefined;
	}
	const plantedStableId = `${modelNode.stableId}${PLANT_SUFFIX}`;
	copied.nodes.push({ ...modelNode, stableId: plantedStableId, properties: { ...modelNode.properties } });
	if (withIncomingEdges === true) {
		copied.edges.push(...copied.edges.filter((oneEdge) => oneEdge.toRef.id === modelNode.stableId).map((oneEdge) => ({ ...oneEdge, toRef: { ...oneEdge.toRef, id: plantedStableId }, properties: { ...oneEdge.properties } })));
	}
	return { plantedStableId, plantedResult: copied };
};
const EVERY_NODE_TWIN_LIST = ORPHAN_ROLE_LIST.map((role) => ({ twinName: `orphan${role}`, role, withIncomingEdges: false }))
	.concat([{ twinName: 'secondRoot', role: 'DmeStandardRoot', withIncomingEdges: false }, { twinName: 'sameContentActorCopy', role: 'DmeActor', withIncomingEdges: true, expectation: 'invented' }]);
EVERY_NODE_TWIN_LIST.forEach((oneTwin, twinIndex) => taskList.push((args, next) => {
	if (twinIndex === 0) {
		harness.section('(h) F-10: every node reached at least once (orphans, a second root, a same-content copy)');
	}
	const planted = withPlantedCopy(args.forgeResult, oneTwin);
	if (planted === undefined) {
		harness.note(`${oneTwin.twinName}: the forged snapshot holds no ${oneTwin.role}; not applicable`);
		next('', args);
		return;
	}
	verdictOverDouble({ forgeResult: planted.plantedResult, outputName: `everyNode-${oneTwin.twinName}` }, (twinError, twinVerdict) => {
		if (oneTwin.expectation === 'invented') {
			harness.ok(`${oneTwin.twinName}: RED by count (invented)`, !twinError && twinVerdict.inventedTotal > 0, twinError || `invented ${twinVerdict.inventedTotal}`);
			next('', args);
			return;
		}
		harness.match(`${oneTwin.twinName}: the round trip refuses`, twinError || `not refused: invented ${twinVerdict.inventedTotal}, lost ${twinVerdict.lostTotal}`, EVERY_NODE_REFUSAL_RE);
		harness.ok(`${oneTwin.twinName}: the refusal names the planted node`, typeof twinError === 'string' && twinError.includes(`'${planted.plantedStableId}'`), twinError || 'not refused');
		next('', args);
	});
}));

// ═══ (i) ⟪odite P4, 2026-12-02; WORKORDER-P4-oditeCaseIn-120226, TQ Q16/Q31⟫ snapshot 02, the default ═══════════════════════════════
// The expectations are read from the ODITE case's OWN JSON (an external grader: no forge code), and each element citation's target from
// the cited standard's OWN forge, found by its parserDescriptor standardName (the registry's graphSource), never named here.
const citationListOfCase = (caseDocument) => {
	const citationList = [];
	(caseDocument.scenario || []).forEach((step) => ['consumes', 'produces'].forEach((slotName) => ((step.story || {})[slotName] || []).forEach((citation) => citationList.push({ storyStableId: step.story.identifier, edgeType: slotName.toUpperCase(), citation }))));
	return citationList;
};
const descriptorValueOf = ({ descriptorText, descriptorName }) => {
	const descriptorLine = descriptorText.split('\n').find((oneLine) => oneLine.startsWith(`${descriptorName}=`));
	if (descriptorLine === undefined) {
		throw new Error(`parserDescriptor.ini names no ${descriptorName}`);
	}
	return descriptorLine.slice(descriptorName.length + 1).trim();
};
// forgeBundleDirFor — the forge whose parserDescriptor standardName is the cited standard's graphSource; none or two is refused by name
const forgeBundleDirFor = (graphSource) => {
	const matchList = fs.readdirSync(FORGES_DIR)
		.filter((forgeDirName) => fs.existsSync(path.join(FORGES_DIR, forgeDirName, 'parserDescriptor.ini')))
		.filter((forgeDirName) => /^standardName=(.*)$/m.exec(fs.readFileSync(path.join(FORGES_DIR, forgeDirName, 'parserDescriptor.ini'), 'utf8'))?.[1].trim() === graphSource);
	if (matchList.length !== 1) {
		throw new Error(`forgeBundleDirFor: ${matchList.length} forges name standardName=${graphSource} (${matchList.join(', ')}); exactly one expected`);
	}
	return path.join(FORGES_DIR, matchList[0]);
};
const forgeDefaultSnapshotOf = ({ bundleDirPath }, callback) => {
	const descriptorText = fs.readFileSync(path.join(bundleDirPath, 'parserDescriptor.ini'), 'utf8');
	const entryModule = descriptorValueOf({ descriptorText, descriptorName: 'entryModule' });
	const snapshotDirPath = path.join(bundleDirPath, 'assets', 'standardSourceData', descriptorValueOf({ descriptorText, descriptorName: 'defaultSnapshot' }));
	require(path.join(bundleDirPath, entryModule))({ embedder: null }).forge({ sourcePath: snapshotDirPath, skipEmbedding: true }, callback);
};
const facetNameForCitationToken = (bridgingLib, targetToken) => {
	const facet = bridgingLib.standardBridging.facetList.find((oneFacet) => oneFacet.pairByCitationToken !== undefined && oneFacet.pairByCitationToken[targetToken] !== undefined);
	if (facet === undefined) {
		throw new Error(`no citation facet pairs with token '${targetToken}'`);
	}
	return facet.facetName;
};
// walkAllFacets — every facet's walk over one node list: { assertionListByFacetName } | { refusalText } (the first refusal)
const walkAllFacets = ({ bridgingLib, nodeList }, callback) => {
	const walkTaskList = new taskListPlus();
	bridgingLib.standardBridging.facetList.forEach((oneFacet) => walkTaskList.push((walkArgs, walkNext) => {
		bridgingLib.bridgeHooksByFacetName[oneFacet.facetName].walkSourceAssertions({ sourceChannelPathByKey: {}, sourceReader: { readSourceNodes: (unusedArgs, readCallback) => readCallback('', nodeList) }, xLog: silentLog }, (walkError, walkResult) => {
			if (walkError) {
				walkNext(walkError);
				return;
			}
			walkNext('', { assertionListByFacetName: { ...walkArgs.assertionListByFacetName, [oneFacet.facetName]: walkResult.assertionList } });
		});
	}));
	pipeRunner(walkTaskList.getList(), { assertionListByFacetName: {} }, (walkError, walkArgs) => callback('', walkError ? { refusalText: walkError } : { assertionListByFacetName: walkArgs.assertionListByFacetName }));
};
// the forged node list in the shape a sourceReader returns (stableId + properties)
const readerNodeListOf = (forgeResult) => forgeResult.nodes.map((oneNode) => ({ stableId: oneNode.stableId, properties: oneNode.properties }));

taskList.push((args, next) => {
	harness.section('(i) odite P4: snapshot 02, the default (release 1.1)');
	const descriptorText = fs.readFileSync(path.join(BUNDLE_DIR, 'parserDescriptor.ini'), 'utf8');
	harness.equal('parserDescriptor.ini pins defaultSnapshot 02', descriptorValueOf({ descriptorText, descriptorName: 'defaultSnapshot' }), path.basename(SNAPSHOT_02_DIR));
	const caseLineListOf = (snapshotDirPath) => fs.readFileSync(path.join(snapshotDirPath, 'SHA256SUMS'), 'utf8').split('\n').filter((oneLine) => / {2}cases\//.test(oneLine));
	const caseLineList01 = caseLineListOf(SNAPSHOT_DIR);
	const caseLineList02 = caseLineListOf(SNAPSHOT_02_DIR);
	const addedCaseLineList = caseLineList02.filter((oneLine) => caseLineList01.indexOf(oneLine) === -1);
	harness.ok('02 lists every 01 case line byte-identical, plus exactly the ODITE case', caseLineList01.every((oneLine) => caseLineList02.indexOf(oneLine) !== -1) && addedCaseLineList.length === 1 && addedCaseLineList[0].endsWith('  cases/oditePayloadTranslation.json'), JSON.stringify(addedCaseLineList));
	forgeOf({ sourcePath: SNAPSHOT_02_DIR }, (forgeError, forgeResult02) => {
		harness.ok('the forge over snapshot 02 succeeds', !forgeError, forgeError);
		if (forgeError) {
			next(forgeError);
			return;
		}
		harness.ok('metadata: release 1.1 from the provenance file', forgeResult02.metadata.version === '1.1' && forgeResult02.metadata.versionSource === 'provenance-file', JSON.stringify(forgeResult02.metadata).slice(0, 300));
		const rootStableId = forgeDeclaration.rootStableId;
		const textSetOf = (itemList) => new Set(itemList.map((oneItem) => JSON.stringify(oneItem)));
		const nodeTextSet02 = textSetOf(forgeResult02.nodes);
		const edgeTextSet02 = textSetOf(forgeResult02.edges);
		const movedNodeList = args.forgeResult.nodes.filter((oneNode) => oneNode.stableId !== rootStableId && !nodeTextSet02.has(JSON.stringify(oneNode)));
		const lostEdgeList = args.forgeResult.edges.filter((oneEdge) => !edgeTextSet02.has(JSON.stringify(oneEdge)));
		harness.ok('every 01 node but the root, and every 01 edge, is forged byte-identical in 02', movedNodeList.length === 0 && lostEdgeList.length === 0, `moved ${movedNodeList.map((oneNode) => oneNode.stableId).join(', ')}; lost edges ${lostEdgeList.length}`);

		// the citations, read from the case's own JSON
		const caseDocument = JSON.parse(fs.readFileSync(ODITE_CASE_PATH, 'utf8'));
		const citedList = citationListOfCase(caseDocument);
		const wholesaleList = citedList.filter((oneCited) => oneCited.citation.kind === 'standard-wholesale');
		const elementList = citedList.filter((oneCited) => oneCited.citation.kind === 'element');
		const referenceStableIdOf = (citation) => (citation.kind === 'element' ? `usecase:ref/${citation.standard}/${citation.identifier}` : `usecase:ref/${citation.standard}`);
		const externalSetOf = (forgeResult) => new Set(forgeResult.nodes.filter((oneNode) => oneNode.role === 'DmeExternalReference').map((oneNode) => oneNode.stableId));
		const external01Set = externalSetOf(args.forgeResult);
		const addedExternalList = Array.from(externalSetOf(forgeResult02)).filter((stableId) => !external01Set.has(stableId)).sort();
		const expectedAddedList = Array.from(new Set(citedList.map((oneCited) => referenceStableIdOf(oneCited.citation)))).filter((stableId) => !external01Set.has(stableId)).sort();
		harness.ok('the case cites whole standards and elements (the fixture is not empty)', wholesaleList.length > 0 && elementList.length > 0, `${wholesaleList.length} wholesale, ${elementList.length} element`);
		harness.equal('the new reference nodes are exactly the ones the ODITE case cites', JSON.stringify(addedExternalList), JSON.stringify(expectedAddedList));
		const nodeByStableId = new Map(forgeResult02.nodes.map((oneNode) => [oneNode.stableId, oneNode]));
		const wholesaleNodeList = Array.from(new Set(wholesaleList.map((oneCited) => referenceStableIdOf(oneCited.citation)))).map((stableId) => nodeByStableId.get(stableId));
		harness.ok('each whole-standard node: referenceKind standardWholesale, graph-anchored, no citedIdentifier', wholesaleNodeList.every((oneNode) => oneNode !== undefined && oneNode.properties.referenceKind === 'standardWholesale' && oneNode.properties.resolutionAnchor === 'graph' && oneNode.properties.citedIdentifier === undefined), JSON.stringify(wholesaleNodeList.map((oneNode) => oneNode && oneNode.properties)).slice(0, 400));
		const storyEdgeTextOf = ({ storyStableId, edgeType, toStableId }) => `${storyStableId} ${edgeType} ${toStableId}`;
		const expectedWholesaleEdgeList = wholesaleList.map((oneCited) => storyEdgeTextOf({ storyStableId: oneCited.storyStableId, edgeType: oneCited.edgeType, toStableId: referenceStableIdOf(oneCited.citation) })).sort();
		const wholesaleStableIdSet = new Set(wholesaleNodeList.filter((oneNode) => oneNode !== undefined).map((oneNode) => oneNode.stableId));
		const storyStableIdSet = new Set(citedList.map((oneCited) => oneCited.storyStableId));
		const forgedWholesaleEdgeList = forgeResult02.edges.filter((oneEdge) => storyStableIdSet.has(oneEdge.fromRef.id) && wholesaleStableIdSet.has(oneEdge.toRef.id)).map((oneEdge) => storyEdgeTextOf({ storyStableId: oneEdge.fromRef.id, edgeType: oneEdge.type, toStableId: oneEdge.toRef.id })).sort();
		harness.equal('each step\'s whole-standard citation is its CONSUMES/PRODUCES to usecase:ref/<STD>', JSON.stringify(forgedWholesaleEdgeList), JSON.stringify(expectedWholesaleEdgeList));
		next('', { ...args, forgeResult02, wholesaleStableIdSet, elementList });
	});
});

// (i) the bridge: a whole-standard node is never walked; each element citation is a citation-facet assertion of its identifier, verbatim
taskList.push((args, next) => {
	harness.section('(i) odite P4: the use-case bridge over snapshot 02');
	const bridgingLib = require(BRIDGING_PATH);
	const citationTargetForm = require(path.join(BUNDLE_DIR, 'bridges', 'usecaseCitationTargetForm.json'));
	const subjectListOf = (assertionListByFacetName) => Object.values(assertionListByFacetName).flat().map((oneAssertion) => oneAssertion.subjectIdentity.stableId);
	walkAllFacets({ bridgingLib, nodeList: readerNodeListOf(args.forgeResult02) }, (unusedError, walkVerdict) => {
		harness.ok('every facet walks snapshot 02 without refusal', walkVerdict.refusalText === undefined, walkVerdict.refusalText);
		if (walkVerdict.refusalText !== undefined) {
			next(walkVerdict.refusalText);
			return;
		}
		const walkedWholesaleList = subjectListOf(walkVerdict.assertionListByFacetName).filter((stableId) => args.wholesaleStableIdSet.has(stableId));
		harness.ok('no facet walks a whole-standard reference node', walkedWholesaleList.length === 0, walkedWholesaleList.join(', '));
		args.elementList.forEach(({ citation }) => {
			const facetName = facetNameForCitationToken(bridgingLib, citationTargetForm.citationTargetTokenByCitedStandard[citation.standard]);
			const rawTargetList = walkVerdict.assertionListByFacetName[facetName].filter((oneAssertion) => oneAssertion.subjectIdentity.stableId === `usecase:ref/${citation.standard}/${citation.identifier}`).map((oneAssertion) => oneAssertion.tupleFieldValues.canonicalKey);
			harness.equal(`${citation.standard} ${citation.identifier}: one assertion in facet ${facetName}, raw target verbatim`, JSON.stringify(rawTargetList), JSON.stringify([citation.identifier]));
		});
		// twin: the walked population widened to every graph-anchored reference (the referenceKind/linkage filter dropped)
		const walkedReferenceFind = "const WALKED_REFERENCE = Object.freeze({ referenceKind: 'element', resolutionAnchor: 'graph', linkageStatus: 'linked' });";
		moduleDouble.assertMutationApplies({ modulePath: BRIDGING_PATH, find: walkedReferenceFind });
		const widenedLib = moduleDouble.loadWithMutations({ modulePath: BRIDGING_PATH, mutationList: [{ modulePath: BRIDGING_PATH, find: walkedReferenceFind, replace: "const WALKED_REFERENCE = Object.freeze({ resolutionAnchor: 'graph' });" }] });
		// over the ODITE case's own reference nodes only, so the twin goes red for THEIR sake (release 1.0's unmapped OpenBadges would refuse first)
		const oditeReferenceStableIdSet = new Set(Array.from(args.wholesaleStableIdSet).concat(args.elementList.map(({ citation }) => `usecase:ref/${citation.standard}/${citation.identifier}`)));
		const oditeNodeList = readerNodeListOf(args.forgeResult02).filter((oneNode) => oditeReferenceStableIdSet.has(oneNode.stableId));
		walkAllFacets({ bridgingLib: widenedLib, nodeList: oditeNodeList }, (unusedTwinError, twinVerdict) => {
			const walkedWholesaleTwinList = twinVerdict.refusalText === undefined ? subjectListOf(twinVerdict.assertionListByFacetName).filter((stableId) => args.wholesaleStableIdSet.has(stableId)) : [];
			const twinCaught = walkedWholesaleTwinList.length > 0;
			harness.ok('i_wholesaleNotWalked observed RED: with the walked population widened, the ODITE whole-standard nodes are walked', twinCaught, twinVerdict.refusalText || 'the widened walk walked no whole-standard node');
			harness.note(`RED-OBSERVED i_wholesaleNotWalked twin='walkedPopulationWidened' → ${twinCaught ? `FAIL: walked ${walkedWholesaleTwinList.join(', ')}` : 'STILL UNWALKED'}`);
			next('', args);
		});
	});
});

// (i) exact node: each element citation's raw target, through the bridge's OWN rule list, against the cited standard's OWN forge
taskList.push((args, next) => {
	harness.section('(i) odite P4: each element citation resolves to its exact node in the cited standard\'s forge');
	const citationTargetForm = require(path.join(BUNDLE_DIR, 'bridges', 'usecaseCitationTargetForm.json'));
	const declaredTargetResolution = require(path.join(BUNDLE_DIR, '..', '..', 'lib', 'bridge-framework', 'declaredTargetResolution'));
	const resolutionRegistry = JSON.parse(fs.readFileSync(path.join(SNAPSHOT_02_DIR, 'resolutionRegistry.json'), 'utf8'));
	const ruleList = citationTargetForm.citationTargetRuleList;
	const exactTaskList = new taskListPlus();
	args.elementList.forEach(({ citation }, elementIndex) => exactTaskList.push((exactArgs, exactNext) => {
		const registryEntry = resolutionRegistry[citation.standard];
		if (registryEntry === undefined || typeof registryEntry.graphSource !== 'string') {
			harness.ok(`${citation.identifier}: the snapshot's registry names a graphSource for ${citation.standard}`, false, JSON.stringify(registryEntry));
			exactNext('', exactArgs);
			return;
		}
		const graphSource = registryEntry.graphSource;
		forgeDefaultSnapshotOf({ bundleDirPath: forgeBundleDirFor(graphSource) }, (forgeError, targetForgeResult) => {
			if (forgeError) {
				exactNext(`${graphSource} forge: ${forgeError}`);
				return;
			}
			const targetIndex = declaredTargetResolution.targetIndexFor({ targetRecordList: targetForgeResult.nodes.map((oneNode) => ({ stableId: oneNode.stableId })), targetEdgeList: [] });
			const resolved = declaredTargetResolution.resolveDeclaredTarget({ ruleList, rawTarget: citation.identifier, targetIndex });
			const targetNode = targetForgeResult.nodes.find((oneNode) => oneNode.stableId === citation.identifier);
			harness.ok(`${citation.identifier} resolves to exactly one node, itself, a ${graphSource} node`, JSON.stringify(resolved.stableIdList) === JSON.stringify([citation.identifier]) && targetNode !== undefined && targetNode.properties._source === graphSource, JSON.stringify({ resolved, source: targetNode && targetNode.properties._source }));
			if (elementIndex === args.elementList.length - 1) {
				// twin: the identifier one character off (its last character changed) resolves to NOTHING: an orphan, never a near match
				const faultedIdentifier = `${citation.identifier.slice(0, -1)}${citation.identifier.slice(-1) === 'f' ? 'g' : 'f'}`;
				const faulted = declaredTargetResolution.resolveDeclaredTarget({ ruleList, rawTarget: faultedIdentifier, targetIndex });
				harness.ok(`i_exactNodeOnly observed RED: '${faultedIdentifier}' (one character off) resolves to no node`, faulted.stableIdList.length === 0, JSON.stringify(faulted));
				harness.note(`RED-OBSERVED i_exactNodeOnly twin='identifierOneCharacterOff' → ${faulted.stableIdList.length === 0 ? 'FAIL: no node (orphan)' : `STILL RESOLVED to ${faulted.stableIdList.join(', ')}`}`);
			}
			exactNext('', exactArgs);
		});
	}));
	pipeRunner(exactTaskList.getList(), {}, (exactError) => next(exactError || '', args));
});

// (i) the round trip of snapshot 02 over the graph double
taskList.push((args, next) => {
	harness.section('(i) odite P4: the round trip of snapshot 02');
	const outputPath = path.join(temporaryDirPath, 'snapshot02');
	fs.mkdirSync(outputPath, { recursive: true });
	roundTripValidator.validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult: args.forgeResult02 }), snapshotPath: SNAPSHOT_02_DIR, outputPath, graphIdentity: { containerName: 'graphDouble' } }, (verdictError, verdict) => {
		harness.ok('snapshot 02: roundTripClean, invented 0, lost 0', !verdictError && verdict.roundTripClean === true && verdict.inventedTotal === 0 && verdict.lostTotal === 0, verdictError || JSON.stringify({ roundTripClean: verdict.roundTripClean, inventedTotal: verdict.inventedTotal, lostTotal: verdict.lostTotal }));
		const registryKeyCount = Object.keys(JSON.parse(fs.readFileSync(path.join(SNAPSHOT_02_DIR, 'resolutionRegistry.json'), 'utf8'))).length;
		harness.ok('snapshot 02: the omissions are exactly the registry entries (with its $comment) and the format schema', !verdictError && verdict.explicitlyOmittedTotal === registryKeyCount + 1 && verdict.explicitlyOmittedList.every((oneItem) => ['resolutionRegistryEntry', 'formatSchema'].indexOf(oneItem.kind) !== -1), verdictError || JSON.stringify(verdict.explicitlyOmittedList.map((oneItem) => oneItem.kind)));
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(temporaryDirPath, { recursive: true, force: true });
	harness.report();
});
