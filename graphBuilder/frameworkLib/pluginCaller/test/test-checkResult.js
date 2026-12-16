'use strict';

// One right result for each method that promises something, and one damaged copy for each promise.

const fs = require('fs');
const path = require('path');

const vocabulary = require('../../../pluginLib/vocabulary/vocabulary');
const { checkResult, checkErrorResult } = require('../lib/checkResult')({ vocabulary });
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const specificationOf = ({ pluginKind, methodName }) =>
	require(`../methodSpecifications/${pluginKind}.json`).methodList.find((method) => method.methodName === methodName);

const block = { nodeByStableId: new Map([['a', {}], ['b', {}], ['c', {}]]) };
const hash = '0'.repeat(64);

// Each row: kind, method, request, reference, a right result, then pairs of [a change, what is said of it].
const standardFacts = {
	standardKey: 'madeup', standardSource: 'MadeUp', standardDisplayName: 'Made Up 1', standardKind: 'dataStandard',
	standardFamily: 'MadeUp', releaseLabel: 'MadeUp', standardUsageTips: null, descriptionSource: 'typed by hand',
	nativeIdentifierPropertyName: null, stableUriPropertyName: 'madeupStableId',
	stableIdPattern: { pattern: '^madeup:', trimmed: true }, rootStableIdFrom: 'declared', rootStableId: 'madeup:root',
	rootLabel: 'MadeUpRoot', parserVersion: '1', nonEmbeddableRoleList: [], embedTextFacts: null, defaultSnapshot: '01',
	sourceFileName: null, extraSourceFileList: [], logicalSourceFileNameList: [], rootExtraPropertyNameList: ['motto'],
	unknownVersionAllowed: false, layerNamespace: null,
};
const derivedPairing = {
	pairingName: 'p1', targetStandardKey: 'other', discriminator: '', matchBasis: 'derived', hiddenNameList: [],
	searchName: 's', searchSettings: {}, questionFormName: 'q', judgeName: 'j', guidanceList: [], subjectLabel: 'L',
};
const layerNode = { stableId: 'L/1', role: 'DmeConcept', labels: ['X'], propertyByName: { name: 'one' } };
const layerEdge = { edgeType: 'DECLARES_CONCEPT', fromStableId: 'L/', toStableId: 'L/1', propertyByName: {} };
const call = { provider: 'p', model: 'm', inputTokens: 1, outputTokens: 1, dollars: 0.1, outcome: 'answered' };
const link = { subjectStableId: 'a', statedTarget: 't', sourcePredicate: 'owl:sameAs', foundAt: 'here' };

const resultTable = [
	['forge', 'describeStandard', {}, undefined, standardFacts, [
		[{ standardKey: 'another' }, 'the folder is madeup'],
		[{ standardKind: 'novel' }, 'novel is not a known standardKind'],
		[{ nonEmbeddableRoleList: ['DmeThing'] }, 'DmeThing is not a known role'],
		[{ embedTextFacts: { embedTextLabel: 'X', textPropertyListByRole: { DmeThing: [] } } }, 'DmeThing is not a known role'],
		[{ stableIdPattern: { pattern: '(', trimmed: true } }, '( is not a valid expression'],
		[{ rootStableId: 'root' }, 'rootStableId root does not fit'],
		[{ rootStableIdFrom: 'sourceUrl' }, 'rootStableId must be absent'],
		[{ layerNamespace: 'https://x' }, 'layerNamespace is'],
		[{ motto: 'x' }, 'motto is not a known field'],
	]],
	['forge', 'describeSource', {}, undefined, { selfDescribedVersion: null, sourceFormat: 'text', sourceFiles: ['a'], sourceUrl: null }, [
		[{ sourceFiles: [] }, 'sourceFiles is empty'],
		[{ selfDescribedVersion: undefined }, 'selfDescribedVersion is missing'],
	]],
	['forge', 'describeRoot', {}, standardFacts, { extraProperties: { motto: 'x' } }, [
		[{ description: '' }, 'description is empty'],
		[{ extraProperties: { colour: 'x' } }, 'colour is not in the facts'],
	]],
	['forge', 'describeHub', {}, standardFacts, { hubFacts: null }, []],
	['forge', 'buildLayer',
		{ layerKey: 'g', baseIndex: block, layerIdentity: { layerRootStableId: 'L/' } },
		{ layerList: [{ layerKey: 'g', roleList: ['DmeConcept'], edgeTypeList: ['DECLARES_CONCEPT'] }] },
		{ nodeList: [layerNode], edgeList: [layerEdge], rootPropertyByName: {}, layerReport: {} }, [
			[{ nodeList: [layerNode, layerNode] }, 'L/1 is used twice'],
			[{ nodeList: [layerNode, { ...layerNode, stableId: 'M/1' }] }, 'M/1 is outside the layer'],
			[{ nodeList: [{ ...layerNode, role: 'DmeClass' }] }, 'the role DmeClass'],
			[{ nodeList: [{ ...layerNode, propertyByName: {} }] }, 'L/1 has no name'],
			[{ nodeList: [{ ...layerNode, propertyByName: { name: 'x', note: null } }] }, 'a null in note'],
			[{ edgeList: [{ ...layerEdge, edgeType: 'HAS_CLASS' }] }, 'does not list this type'],
			[{ edgeList: [{ ...layerEdge, toStableId: 'L/2' }] }, 'there is no L/2'],
			[{ edgeList: [{ ...layerEdge, fromStableId: 'a', toStableId: 'b' }] }, 'neither end is in the layer'],
		]],
	['bridge', 'listPairings', {}, undefined, { pairingList: [derivedPairing] }, [
		[{ pairingList: [derivedPairing, { ...derivedPairing, discriminator: 'x' }] }, 'two pairings are called p1'],
		[{ pairingList: [derivedPairing, { ...derivedPairing, pairingName: 'p2' }] }, 'two pairings have target other'],
		[{ pairingList: [{ ...derivedPairing, targetStandardKey: 'madeup' }] }, 'the standard itself'],
		[{ pairingList: [{ ...derivedPairing, judgeName: undefined }] }, 'has no judgeName'],
		[{ pairingList: [{ ...derivedPairing, provenanceSource: 'x' }] }, 'provenanceSource does not belong'],
	]],
	['bridge', 'describeAsTarget', {}, undefined, { candidateNoun: null, forbiddenPatternList: ['x+'] }, [
		[{ forbiddenPatternList: ['('] }, '( is not a valid expression'],
	]],
	['bridge', 'chooseSubjects', { sourceBlock: block }, undefined,
		{ subjectList: [{ stableId: 'a', contextName: 'x', instanceStableIdList: ['b'] }, { stableId: 'a', contextName: null, instanceStableIdList: null }] }, [
			[{ subjectList: [{ stableId: 'z', contextName: null, instanceStableIdList: null }] }, 'z is not in the block'],
			[{ subjectList: [1, 2].map(() => ({ stableId: 'a', contextName: 'x', instanceStableIdList: null })) }, 'a in the context x is asked about twice'],
			[{ subjectList: [{ stableId: 'a', contextName: null, instanceStableIdList: ['b', 'b'] }] }, 'the instance b twice'],
			[{ subjectList: [{ stableId: 'a', contextName: null, instanceStableIdList: 'b' }] }, 'neither a list nor null'],
		]],
	['bridge', 'describeElements', { elementList: [{ stableId: 'a' }, { stableId: 'b' }] }, undefined,
		{ descriptionList: ['a', 'b'].map((stableId) => ({ stableId, fieldList: [{ fieldName: 'name', value: 'x' }], owningDefinition: null })) }, [
			[{ descriptionList: [] }, '2 elements were asked about, and 0'],
			[{ descriptionList: ['b', 'a'].map((stableId) => ({ stableId, fieldList: [], owningDefinition: null })) }, 'description 0 is of b'],
		]],
	['bridge', 'findStatedLinks', { pairing: { matchBasis: 'declared' }, blockByStandardKey: { madeup: block } }, undefined, { statedLinkList: [link] }, [
		[{ statedLinkList: [{ ...link, subjectStableId: 'z' }] }, 'z is not in the block'],
		[{ statedLinkList: [{ ...link, edgeType: 'REFERENCES' }] }, 'does not fit matchBasis declared'],
	]],
	['bridge', 'resolveStatedTarget', { statedTargetList: ['x', 'y'], block }, undefined, { targetStableIdList: ['a', null] }, [
		[{ targetStableIdList: ['a'] }, '2 targets were asked about, and 1'],
		[{ targetStableIdList: ['a', 'z'] }, 'z is not in the block'],
	]],
	['promotion', 'describeComparison', {}, undefined, { comparisonVersion: '1', comparisonLimitText: 'x', omittedKindList: [], omissionText: '' }, [
		[{ omittedKindList: ['k'] }, 'omissionText is blank'],
	]],
	['promotion', 'readSourceStatements', {}, { omittedKindList: ['k'] }, { statementByKey: new Map([['s', { omittedKind: 'k', valueText: 'x' }]]) }, [
		[{ statementByKey: new Map() }, 'the source gave no statement'],
		[{ statementByKey: {} }, 'not a Map'],
		[{ statementByKey: new Map([['s', { omittedKind: 'm' }]]) }, 'statement s: omittedKind m'],
		[{ statementByKey: new Map([['s', { valueText: 7 }]]) }, 'valueText is not a text'],
		[{ statementByKey: new Map([['s', null]]) }, 'statement s: is not an object'],
	]],
	['promotion', 'readGraphStatements', {}, undefined, { statementByKey: new Map([['s', {}]]), rebuiltFileList: [{ fileName: 'f', text: '' }] }, [
		[{ statementByKey: new Map([['s', { omittedKind: 'k' }]]) }, 'the graph may not leave a statement out'],
		[{ rebuiltFileList: [1, 2].map(() => ({ fileName: 'f', text: 'x' })) }, 'two rebuilt files are called f'],
		[{ rebuiltFileList: [{ fileName: '../f', text: 'x' }] }, 'fileName is'],
	]],
	['judge', 'describeJudge', {}, undefined, {
		model: `m:1#judgeConfig:${hash}`, judgeKind: 'm:1', mappingSource: 'x', answerFormNameList: [], maxConcurrency: 2,
		judgeSettings: { judgeTemperaturePolicy: null, judgeMaxTokens: null, judgeCategoryFloorByCategory: {}, judgeToolSchemaSha256: hash },
	}, [
		[{ model: 'm:1#judgeConfig:12' }, 'model is'],
		[{ judgeKind: 'm:2' }, 'does not begin with judgeKind m:2'],
		[{ maxConcurrency: 0 }, 'maxConcurrency is 0'],
	]],
	['judge', 'estimateCost', {}, undefined, { mostDollars: 0 }, [[{ mostDollars: -1 }, 'mostDollars is -1']]],
	['judge', 'ask', {}, undefined, { judgeAnswer: {}, callList: [call] }, [
		[{ callList: [{ ...call, dollars: undefined }] }, 'dollars is missing (at callList[0].dollars)'],
	]],
	['question', 'writeQuestion', { candidateList: [{ stableId: 'a' }, { stableId: 'b' }] }, undefined, {
		question: {
			questionFormName: 'q', rendererVersion: 'r', promptHash: hash, systemPrompt: 's', userPrompt: 'u', instruction: 'i',
			noneText: 'n', judgeState: {}, sourceElement: {}, owningDefinition: null, cardByNumber: { 1: {} }, stableIdListByNumber: { 1: ['a', 'b'] },
		},
	}, []],
	['search', 'findCandidates', { elementStableIdList: ['e'], targetBlock: block }, undefined, { candidateListByStableId: { e: ['a'] } }, [
		[{ candidateListByStableId: {} }, 'e was asked about, and has no list'],
	]],
];

resultTable.forEach(([pluginKind, methodName, request, reference, rightResult, damageList]) => {
	const methodSpecification = specificationOf({ pluginKind, methodName });
	const problemsOf = (result) =>
		checkResult({ pluginKind, pluginName: 'madeup', methodSpecification, request, reference, result });

	checkEqual(`${pluginKind}.${methodName} right`, problemsOf(rightResult), '');
	damageList.forEach(([change, expectedPart]) =>
		checkIncludes(`${pluginKind}.${methodName}`, problemsOf({ ...rightResult, ...change }), expectedPart),
	);
});

// --------------------------------------------------
// DAMAGE INSIDE THE QUESTION

const questionRow = resultTable.find(([pluginKind]) => pluginKind === 'question');
[
	[{ stableIdListByNumber: { 1: ['a'] } }, 'b is under no number'],
	[{ stableIdListByNumber: { 1: ['a', 'b'], 2: ['b'] }, cardByNumber: { 1: {}, 2: {} } }, 'b is under two numbers'],
	[{ stableIdListByNumber: { 1: ['a', 'b', 'z'] } }, 'z was not a candidate'],
	[{ cardByNumber: {} }, 'number 1 lacks its card'],
].forEach(([change, expectedPart]) => {
	const [pluginKind, methodName, request, , { question }] = questionRow;
	const methodSpecification = specificationOf({ pluginKind, methodName });
	const result = { question: { ...question, ...change } };
	checkIncludes(expectedPart, checkResult({ pluginKind, pluginName: 'madeup', methodSpecification, request, result }), expectedPart);
});

// --------------------------------------------------
// WHAT IS OWED AFTER AN ERROR, AND A LONG LIST OF FAULTS

const askSpecification = specificationOf({ pluginKind: 'judge', methodName: 'ask' });
checkEqual('a call that failed and was paid for', checkErrorResult({ methodSpecification: askSpecification, result: { callList: [call] } }), '');
checkIncludes('a failed call that says nothing', checkErrorResult({ methodSpecification: askSpecification, result: undefined }), 'an object is needed');

const manyNulls = { ...standardFacts, nonEmbeddableRoleList: Array.from({ length: 14 }, (unused, index) => `Role${index}`) };
checkIncludes(
	'ten faults, and how many more',
	checkResult({ pluginKind: 'forge', pluginName: 'madeup', methodSpecification: specificationOf({ pluginKind: 'forge', methodName: 'describeStandard' }), request: {}, result: manyNulls }),
	'and 4 more',
);

// --------------------------------------------------
// THE FACTS AND THE HUBS OF EVERY STANDARD, AS THEY ARE

const standardLibFolder = path.join(__dirname, '../../../standardLib');
const standardKeyList = fs.readdirSync(standardLibFolder);
checkTrue('there are standards to look at', standardKeyList.length > 0);
standardKeyList.forEach((standardKey) => {
	const facts = require(path.join(standardLibFolder, standardKey, 'standardFacts.json'));
	const hubFilePath = path.join(standardLibFolder, standardKey, 'hubFacts.json');
	const hubFacts = fs.existsSync(hubFilePath) ? require(hubFilePath) : null;
	const problemsOf = (methodName, result) =>
		checkResult({
			pluginKind: 'forge',
			pluginName: standardKey,
			methodSpecification: specificationOf({ pluginKind: 'forge', methodName }),
			request: {},
			result,
			reference: facts,
		});
	checkEqual(`the facts of ${standardKey}`, problemsOf('describeStandard', facts), '');
	checkEqual(`the hub of ${standardKey}`, problemsOf('describeHub', { hubFacts }), '');
});

finish();
