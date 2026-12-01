'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// forge-census-gate.js — the forgeCensus BuildAttestation row (campaign P2, W-C-21, PLAN G6: the code-list check, specified).
//
// The forge COUNTS what it mints — the contract-graph kit's stats.nodeCountByRole and stats.edgeCountByType, computed from
// the source walk — and until P2 those counts were discarded by the forger. This gate compares them with the materialised
// graph, per standard: every role the kit counted must have exactly that many content nodes of the standard, and every
// edge type it counted exactly that many edges between two of the standard's nodes. Option sets and option values are
// roles, so a lost code list or code value fails the row by name. Nodes minted OUTSIDE the kit (hub cards and the hub
// definition, by the hub framework) are outside the census by label. ⟪campaign P3, R2 finding⟫ DmeEmbedText is NOT: the
// embed-text derivation mints its nodes through kit.makeNode (embedTextDerivation.js), so the kit counts them and the graph
// census must too — excluding them read 'forged 6684, graph 0' for every standard on the first live measurement.
//
// ⟪campaign P4a, PLAN G5/G6⟫ the row also carries the two verdict checks of graph-structure-check.js, run in the same READ
// session after the census: instanceStructure (every SIF Field / PESC occurrence has one declaration and one owner) and
// codeListStructure (every option value has one owning set of its standard; counts per standard). Either failing fails the
// row by name. ⟪forgeClean lane CLEAN, R2, 2026-10-08⟫ rootOwnership joins them, a verdict now: every -build fails BY NAME
// on a content node its standard's root does not reach (the orphans' stableIds in the detail). ⟪lane FIX, Fix 3⟫ dmeTextField joins
// them: a standard whose text the DME cannot read (no description) fails the build by name. ⟪lane BM25⟫ fulltextIndex joins them:
// a graph without the declared FULLTEXT index, or with a vector-searched node no keyword can reach, fails the row by name.
// ⟪guardFixes Build 5b, F-10⟫ ownershipRule joins them: a node filed under a parent with no declared containment edge to it,
// or reached by an undeclared use of a containment edge type, fails the row (and so the build) by name. The declarations
// are read here, by the graph's own standard roots, beside the source census.
// ⟪guardFixes Build 1a, F-1⟫ a row that says fail now stops the build (build.js failedGateRefusalFor); before, it was recorded
// and the build exited 0. The source-census half of codeListStructure is compared HERE as well as by tools/graphStructureCheck.js:
// the runner reads the graph's standard roots and hands the structure checks the frozen source census of every standard whose
// family declares one (until Build 1a it handed {}, and every standard read 'not compared' under pass).
//
// A -replay forges nothing, so it has no expectation: the census half is notRun, said so, and the structure checks run (a
// structure failure fails the replay too). A build that forged nothing (an empty list) is notRun, never pass. A forge result
// carrying no stats is notRun naming the standard (a double, or a bundle outside the framework), without reading the graph.
//
//   forgeCensusRowFor({ expectationList, liveByStandardName, structureCheckRowList }) → the row (pure); expectationList null = a replay
//   runForgeCensusGateOnSession({ session, forgeCensusSpec, treeRootPath }, callback(err, row)) → over an open READ session
//   runForgeCensusGate({ containerHandle, forgeCensusSpec }, callback(err, row))
//     forgeCensusSpec: null (a replay) | { expectationList: [{ standardName, nodeCountByRole, edgeCountByType }] }
//
// Async style: callback(errString, result). No async/await, no try/catch-for-control-flow.

const neo4j = require('neo4j-driver');
const path = require('path');
const vocabulary = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const graphStructureCheck = require(path.join(__dirname, 'graph-structure-check'));

const GATE_NAME = 'forgeCensus';
const STRUCTURE_CHECK_NAME_LIST = Object.freeze(['instanceStructure', 'codeListStructure', 'rootOwnership', 'dmeTextField', 'fulltextIndex', 'ownershipRule']);
const OUTSIDE_THE_KIT_LABEL_LIST = Object.freeze(['HubReference', 'HubDefinition']);
const NODE_CENSUS_CYPHER = `
	MATCH (n:ForgedNode) WHERE n._source = $standardName AND ${OUTSIDE_THE_KIT_LABEL_LIST.map((oneLabel) => `NOT n:\`${oneLabel}\``).join(' AND ')}
	RETURN n.role AS role, count(n) AS nodeCount`;
const EDGE_CENSUS_CYPHER = `
	MATCH (a:ForgedNode)-[e]->(b:ForgedNode) WHERE a._source = $standardName AND b._source = $standardName AND type(e) IN $edgeTypeList
	RETURN type(e) AS edgeType, count(e) AS edgeCount`;

// the standard roots the frozen source census is looked up by (the fields StandardDefinition later copies from them; the gate
// runs before finish, so it reads the roots themselves)
const STANDARD_ROOT_IDENTITY_CYPHER = `
	MATCH (root:\`${vocabulary.DME_ROLES.STANDARD_ROOT}\`) RETURN root._source AS sourceKey, root.standardKey AS standardKey, root.standardFamily AS standardFamily ORDER BY sourceKey`;
// where the forge bundles (and their frozen censuses) live: the educoreForge tree this file sits in
const FORGE_TREE_ROOT_PATH = path.join(__dirname, '..', '..', '..');

const mismatchListFor = ({ expectedByName, liveByName, kindText }) =>
	Object.keys(expectedByName).sort().filter((oneName) => Number(liveByName[oneName] || 0) !== Number(expectedByName[oneName])).map((oneName) => `${kindText} ${oneName}: forged ${expectedByName[oneName]}, graph ${Number(liveByName[oneName] || 0)}`);

// ⟪guardFixes Build 1a, F-1⟫ the census half says what it compared. expectationList null is a -replay (no forge ran) and []
// is a build that forged nothing: both notRun, never pass, and the structure checks still decide fail.
const censusTextFor = ({ expectationList, failureList }) => {
	if (expectationList === null) {
		return 'replay: no forge ran in this materialize, so there are no forge counts to compare; the structure checks ran';
	}
	if (expectationList.length === 0) {
		return 'no standard was forged in this build, so no forge count was compared';
	}
	return failureList.length === 0 ? `${expectationList.length} standard(s): every role and edge type the forge counted is in the graph at that count` : `FAILED — ${failureList.join(' | ')}`;
};

const forgeCensusRowFor = ({ expectationList, liveByStandardName, structureCheckRowList }) => {
	if (!Array.isArray(structureCheckRowList)) {
		throw new Error(`${moduleName}.forgeCensusRowFor: structureCheckRowList is REQUIRED — [] when no structure check ran; an absent list would read as a pass`);
	}
	if (expectationList !== null && !Array.isArray(expectationList)) {
		throw new Error(`${moduleName}.forgeCensusRowFor: expectationList is REQUIRED — a list from the build's forges, or null for a replay`);
	}
	const failedStructureRowList = structureCheckRowList.filter((oneRow) => oneRow.verdict !== vocabulary.BUILD_ATTESTATION_VERDICT.PASS);
	const structureText = structureCheckRowList.map((oneRow) => ` || ${oneRow.checkName} ${oneRow.verdict}: ${oneRow.detail}`).join('');
	const statlessList = (expectationList || []).filter((oneExpectation) => !oneExpectation.nodeCountByRole || !oneExpectation.edgeCountByType).map((oneExpectation) => oneExpectation.standardName);
	if (statlessList.length) {
		return { gate: GATE_NAME, verdict: failedStructureRowList.length ? vocabulary.BUILD_ATTESTATION_VERDICT.FAIL : vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN, detail: `the forge reported no kit stats for ${statlessList.join(', ')}, so nothing could be compared${structureText}` };
	}
	const failureList = (expectationList || []).reduce((soFar, oneExpectation) => {
		const live = liveByStandardName[oneExpectation.standardName] || { nodeCountByRole: {}, edgeCountByType: {} };
		const mismatchList = mismatchListFor({ expectedByName: oneExpectation.nodeCountByRole, liveByName: live.nodeCountByRole, kindText: 'role' }).concat(mismatchListFor({ expectedByName: oneExpectation.edgeCountByType, liveByName: live.edgeCountByType, kindText: 'edge' }));
		return mismatchList.length ? soFar.concat([`${oneExpectation.standardName}: ${mismatchList.slice(0, 5).join('; ')}${mismatchList.length > 5 ? `; +${mismatchList.length - 5} more` : ''}`]) : soFar;
	}, []);
	const censusCompared = expectationList !== null && expectationList.length > 0;
	const verdictFor = () => {
		if (failureList.length || failedStructureRowList.length) {
			return vocabulary.BUILD_ATTESTATION_VERDICT.FAIL;
		}
		return censusCompared ? vocabulary.BUILD_ATTESTATION_VERDICT.PASS : vocabulary.BUILD_ATTESTATION_VERDICT.NOT_RUN;
	};
	return {
		gate: GATE_NAME,
		verdict: verdictFor(),
		detail: `${censusTextFor({ expectationList, failureList })}${structureText}`,
	};
};

// runForgeCensusGateOnSession — the census and the structure checks over an open READ session. ⟪guardFixes Build 1a, F-1⟫
// the structure checks get the FROZEN SOURCE CENSUS of every standard whose family declares one (graphStructureRules.json),
// read from the forge tree by the graph's own standard roots; until then they were handed {} and every standard read
// 'not compared'. A declared census that is absent or unreadable is refused by name. Runs on a -replay too (spec null).
const runForgeCensusGateOnSession = ({ session, forgeCensusSpec, treeRootPath }, callback) => {
	const expectationList = forgeCensusSpec === null ? [] : forgeCensusSpec.expectationList;
	const liveByStandardName = {};
	const runStructureChecks = () => {
		session.run(STANDARD_ROOT_IDENTITY_CYPHER, {}).then(
			(rootResult) => {
				const standardRootRowList = rootResult.records.map((oneRecord) => ({ sourceKey: oneRecord.get('sourceKey'), standardKey: oneRecord.get('standardKey'), standardFamily: oneRecord.get('standardFamily') }));
				const { sourceCodeListCensusByStandard, refusal } = graphStructureCheck.sourceCodeListCensusFor({ treeRootPath, standardDefinitionRowList: standardRootRowList });
				if (refusal) {
					callback(`${moduleName}: the frozen source census cannot be read: ${refusal}`);
					return;
				}
				const ownershipDeclarationLoad = graphStructureCheck.ownershipDeclarationLoadFor({ treeRootPath, standardDefinitionRowList: standardRootRowList });
				graphStructureCheck.runGraphStructureCheck({ session, checkNameList: STRUCTURE_CHECK_NAME_LIST, sourceCodeListCensusByStandard, ownershipDeclarationLoad }, (structureError, structureCheckRowList) => {
					if (structureError) {
						callback(`${moduleName}: the structure checks failed to run: ${structureError}`);
						return;
					}
					callback('', forgeCensusRowFor({ expectationList: forgeCensusSpec === null ? null : expectationList, liveByStandardName, structureCheckRowList }));
				});
			},
			(rootError) => callback(`${moduleName}: reading the standard roots for the source census failed: ${rootError.message}`),
		);
	};
	const statlessPresent = expectationList.some((oneExpectation) => !oneExpectation.nodeCountByRole || !oneExpectation.edgeCountByType);
	const censusNext = (expectationIndex) => {
		if (statlessPresent || expectationIndex >= expectationList.length) {
			runStructureChecks();
			return;
		}
		const oneExpectation = expectationList[expectationIndex];
		session.run(NODE_CENSUS_CYPHER, { standardName: oneExpectation.standardName }).then(
			(nodeResult) =>
				session.run(EDGE_CENSUS_CYPHER, { standardName: oneExpectation.standardName, edgeTypeList: Object.keys(oneExpectation.edgeCountByType) }).then(
					(edgeResult) => {
						liveByStandardName[oneExpectation.standardName] = {
							nodeCountByRole: nodeResult.records.reduce((soFar, oneRecord) => ({ ...soFar, [oneRecord.get('role')]: oneRecord.get('nodeCount').toNumber() }), {}),
							edgeCountByType: edgeResult.records.reduce((soFar, oneRecord) => ({ ...soFar, [oneRecord.get('edgeType')]: oneRecord.get('edgeCount').toNumber() }), {}),
						};
						censusNext(expectationIndex + 1);
					},
					(edgeError) => callback(`${moduleName}: the edge census for ${oneExpectation.standardName} failed: ${edgeError.message}`),
				),
			(nodeError) => callback(`${moduleName}: the node census for ${oneExpectation.standardName} failed: ${nodeError.message}`),
		);
	};
	censusNext(0);
};

const runForgeCensusGate = ({ containerHandle, forgeCensusSpec } = {}, callback) => {
	if (forgeCensusSpec !== null && (!forgeCensusSpec || !Array.isArray(forgeCensusSpec.expectationList))) {
		callback(`${moduleName}: forgeCensusSpec is REQUIRED — null for a replay, or { expectationList } from the build's forges`);
		return;
	}
	// a forge result carrying no stats (a double, or a bundle outside the framework) is notRun naming the standard, without
	// reading the graph, as before Build 1a
	const statlessExpectationList = forgeCensusSpec === null ? [] : forgeCensusSpec.expectationList.filter((oneExpectation) => !oneExpectation.nodeCountByRole || !oneExpectation.edgeCountByType);
	if (statlessExpectationList.length) {
		callback('', forgeCensusRowFor({ expectationList: forgeCensusSpec.expectationList, liveByStandardName: {}, structureCheckRowList: [] }));
		return;
	}
	if (!containerHandle || !containerHandle.boltUrl || !containerHandle.password) {
		callback(`${moduleName}: the container handle carries no boltUrl/password — the census and the structure checks read the materialised graph`);
		return;
	}
	const driver = neo4j.driver(containerHandle.boltUrl, neo4j.auth.basic('neo4j', containerHandle.password), { encrypted: false });
	const session = driver.session({ defaultAccessMode: neo4j.session.READ });
	runForgeCensusGateOnSession({ session, forgeCensusSpec, treeRootPath: FORGE_TREE_ROOT_PATH }, (gateError, row) => {
		// two-armed then: the caller's callback runs once, after the session and the driver are closed either way
		const answer = () => callback(gateError, row);
		session.close().then(() => driver.close(), () => driver.close()).then(answer, answer);
	});
};

module.exports = { GATE_NAME, STRUCTURE_CHECK_NAME_LIST, NODE_CENSUS_CYPHER, EDGE_CENSUS_CYPHER, STANDARD_ROOT_IDENTITY_CYPHER, OUTSIDE_THE_KIT_LABEL_LIST, forgeCensusRowFor, runForgeCensusGateOnSession, runForgeCensusGate, moduleName };
