'use strict';

// Small right examples of what the validators read, for the tests here and for the store's.

const { writeBlockText } = require('../lib/blockText/blockText');
const { vectorIdFor } = require('../lib/vectorId');
const { writeDecisionText } = require('../savedDecisions/lib/decisionText');

const embeddingModelVersion = 'model-a';
const embeddingDims = 1024;

const embeddingHeader = {
	embeddingModelVersion,
	embeddingEncoding: 'base64',
	embeddingDtype: 'float32',
	embeddingByteOrder: 'little-endian',
	embeddingDims,
};

const sourceNameOf = (standardKey) => standardKey.toUpperCase();
const rootIdOf = (standardKey) => `${standardKey}:root`;

const makeVectorBuffer = (number) => Buffer.from(new Float32Array(embeddingDims).fill(number).buffer);

// --------------------------------------------------
// BLOCKS
// A base block has a root, with a class and a property under it. The root's text may have a vector.
// Extra nodes stand under the root.

const makeBaseBlock = ({ standardKey, searchText, extraNodeList = [] }) => {
	const sourceName = sourceNameOf(standardKey);
	const makeNode = ({ localName, role, parentName, propertyByName, ...more }) => ({
		stableId: `${standardKey}:${localName}`,
		sourceName,
		role,
		labels: ['ForgedNode', 'StandardBase', role],
		propertyByName: {
			name: localName,
			description: `the ${localName}`,
			...(parentName && { parentId: `${standardKey}:${parentName}` }),
			...propertyByName,
		},
		...more,
	});
	const makeEdge = ({ edgeType, from, to }) => ({
		edgeType,
		fromStableId: `${standardKey}:${from}`,
		toStableId: `${standardKey}:${to}`,
		fromSourceName: sourceName,
		toSourceName: sourceName,
		propertyByName: { provenanceTier: 'structural' },
	});
	const searchableRoot = searchText && {
		propertyByName: { searchText },
		embeddingRef: vectorIdFor({ embeddingModelVersion, embeddingDims, sourceText: searchText }),
	};

	return writeBlockText({
		header: {
			kind: 'header',
			blockType: 'standardBase',
			serializerVersion: '2',
			standardKey,
			version: '1',
			stableUriPropertyName: 'id',
			resolutionKey: 'id',
			embeddingRefGrammar: 2,
			...embeddingHeader,
		},
		nodeList: [
			makeNode({ localName: 'root', role: 'DmeStandardRoot', ...searchableRoot }),
			makeNode({ localName: 'class', role: 'DmeClass', parentName: 'root' }),
			makeNode({ localName: 'property', role: 'DmeProperty', parentName: 'class' }),
			...extraNodeList.map((extraNode) => makeNode({ parentName: 'root', ...extraNode })),
		],
		edgeList: [
			makeEdge({ edgeType: 'HAS_CLASS', from: 'root', to: 'class' }),
			makeEdge({ edgeType: 'HAS_PROPERTY', from: 'class', to: 'property' }),
			...extraNodeList.map(({ localName }) => makeEdge({ edgeType: 'HAS_CLASS', from: 'root', to: localName })),
		],
		requiredSchemaBlockRefIdList: null,
	}).block;
};

// A layer with one note about the class of its base.
const makeLayerBlock = ({ base }) => {
	const { standardKey, version } = base.header;
	const sourceName = sourceNameOf(standardKey);
	const noteId = `${standardKey}:note`;
	return writeBlockText({
		header: {
			kind: 'header',
			blockType: 'layer',
			serializerVersion: '2',
			standardKey,
			version,
			layerKey: 'notes',
			layerVersion: '1',
			stableUriPropertyName: 'id',
			resolutionKey: 'id',
		},
		nodeList: [{ stableId: noteId, sourceName, labels: ['ForgedNode', 'StandardLayer'], propertyByName: { name: 'a note' } }],
		edgeList: [
			{
				edgeType: 'HAS_NOTE',
				fromStableId: `${standardKey}:class`,
				toStableId: noteId,
				fromSourceName: sourceName,
				toSourceName: sourceName,
				propertyByName: { provenanceTier: 'structural' },
			},
		],
		requiredSchemaBlockRefIdList: [base.schemaBlockRefId],
	}).block;
};

// One link, made by a judge, from the second standard's root to the first one's.
const makeRelationshipBlock = ({ firstBase, secondBase, decisionBlockHash }) => {
	const firstKey = firstBase.header.standardKey;
	const secondKey = secondBase.header.standardKey;
	const pairLabel = `BridgedRelation_${secondKey.toUpperCase()}_${firstKey.toUpperCase()}`;
	const makeCopy = (standardKey) => ({
		stableId: rootIdOf(standardKey),
		sourceName: sourceNameOf(standardKey),
		role: 'DmeStandardRoot',
		labels: ['ForgedNode', 'StandardBase', pairLabel],
		propertyByName: { name: 'root' },
		vectorBuffer: makeVectorBuffer(0.5),
	});

	return writeBlockText({
		header: {
			kind: 'header',
			blockType: 'relationship',
			serializerVersion: '2',
			pairA: firstKey,
			pairAVersion: firstBase.header.version,
			pairB: secondKey,
			pairBVersion: secondBase.header.version,
			producer: 'inferred',
			...embeddingHeader,
		},
		nodeList: [makeCopy(firstKey), makeCopy(secondKey)],
		edgeList: [
			{
				edgeType: 'CLOSE_MATCH',
				fromStableId: rootIdOf(secondKey),
				toStableId: rootIdOf(firstKey),
				fromSourceName: sourceNameOf(secondKey),
				toSourceName: sourceNameOf(firstKey),
				propertyByName: {
					assertionId: 'a1',
					attestationChannelList: ['retrieval:BeeProperty'],
					decisionBlockHash,
					judgeIdentity: 'toy',
					judgePickConfidence: 0.9,
					judgeRunnerUpMargin: 0.5,
					judgeTopProbability: 0.8,
					mappingConfidence: 0.7,
					mappingKind: 'inferred',
					mappingMethod: 'semapv:SemanticSimilarityThresholdMatching',
					mappingRationale: 'both are roots',
					mappingSource: 'toy',
					matchBasis: 'derived',
					matchId: 'm1',
					objectMatchField: 'definition',
					objectSource: firstKey,
					objectVersion: '1',
					predicate: 'closeMatch',
					predicateAssertedBy: 'judge',
					rendererVersion: 'wording-v1',
					resolution: 'judged',
					subjectSource: secondKey,
					subjectVersion: '1',
				},
			},
		],
		requiredSchemaBlockRefIdList: [firstBase.schemaBlockRefId, secondBase.schemaBlockRefId].sort(),
	}).block;
};

// --------------------------------------------------
// DECISIONS: ONE ELEMENT THAT GOT A CARD, AND ONE THAT GOT NONE

const makeRecord = ({ subjectStableId, objectStableId, category, choice, confidence, predicate }) => ({
	abstained: objectStableId === null,
	assertingSubjectList: [],
	attestationChannelList: ['retrieval:BeeProperty'],
	classification: 'judged',
	confidence,
	filteredPoolStableIdList: ['ant:class', 'ant:root'],
	judge: {
		category,
		choice,
		judgeModel: 'toy',
		judgeSummary: { judgeProbabilityByChoice: { 1: 0.8, 2: 0.1, 10: 0, NONE: 0.1 } },
		predicate: predicate || 'none',
		promptHash: 'ab'.repeat(32),
		rationale: 'it says so',
		rendererVersion: 'wording-v1',
	},
	judgedReason: 'retrieval',
	keyPoolStableIdList: [],
	lossyEcho: false,
	mappingMethod: 'semapv:SemanticSimilarityThresholdMatching',
	objectStableId,
	predicate,
	predicateAssertedBy: predicate && 'judge',
	remodelApplied: null,
	renderedPoolStableIdList: ['ant:class', 'ant:root'],
	resolution: 'judged',
	sourceDomainSuperseded: null,
	sourceLabel: null,
	sourceLabelList: [],
	sourceSideMismatch: null,
	subjectStableId,
	suppliedTupleByTarget: {},
	targetCanonicalKeyList: [],
	targetKey: `retrieval:${subjectStableId}`,
});

const makeDecisionParts = () => ({
	header: {
		frameworkGeneration: 'bridgeFramework-v1',
		frameworkFingerprint: 'ab'.repeat(32),
		rendererVersion: 'wording-v1',
		bridgeName: 'beeToAnt',
		pluginVersion: '1.0.0',
		declarationDigest: 'cd'.repeat(32),
		labelTableDigest: 'ef'.repeat(32),
		remodelTableDigest: null,
		matchBasis: 'derived',
		producerKind: 'inferred',
		judgeKind: 'toy',
		predicateRule: 'judgeSlot-v1',
		candidateRetrieval: { hitsPerText: 20 },
		subjectScopeDigest: null,
		sourceWindow: null,
		blindingDeclaration: [],
		sourceStandardName: 'bee',
		sourceVersion: '1',
		hubName: 'ant',
		hubVersion: '1',
		sourceBaseBlockRefId: '12'.repeat(32),
		hubBaseBlockRefId: '34'.repeat(32),
		sourceChannelDigestByKey: {},
		contentionCensus: {},
		cardinalityCensus: { noneCount: 1, pickedCount: 1, subjectCount: 2, unresolvedCount: 0 },
		generation: 'bridgeFramework-v1:beeToAnt@1.0.0+cdcdcdcdcdcd:wording-v1',
	},
	decisionRecordList: [
		makeRecord({
			subjectStableId: 'bee:class',
			objectStableId: null,
			category: 'none',
			choice: 'NONE',
			confidence: null,
			predicate: null,
		}),
		makeRecord({
			subjectStableId: 'bee:root',
			objectStableId: 'ant:root',
			category: 'moderate',
			choice: '2',
			confidence: 0.7,
			predicate: 'closeMatch',
		}),
	],
	refusalList: [],
});

const makeDecisionBuffer = () => Buffer.from(writeDecisionText(makeDecisionParts()));

module.exports = {
	embeddingModelVersion,
	embeddingDims,
	makeVectorBuffer,
	makeBaseBlock,
	makeLayerBlock,
	makeRelationshipBlock,
	makeDecisionParts,
	makeDecisionBuffer,
};
