'use strict';

// The one record a reader opens first: which manifest this graph is, how big it is, and whether its links
// between standards can be relied on.

const crypto = require('crypto');
const fs = require('fs');
const { passportRef, makeRecordEdge, refOfStableId, withoutEmpty } = require('./recordShapes');
const { manifestStableId } = require('./manifestRecipe');
const { version: programVersion } = require('../../../../package.json');
const contractFilePath = require.resolve('../../../../frameworkLib/validators/graph/graphContract.json');
const { engineVersionsNameList } = require(contractFilePath);

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// WHAT IT ASKS THE GRAPH

// A stated link to a standard that is no hub here says nothing about meaning. It is only a citation.
const meaningCypher = `
	MATCH ()-[r]->()
	WHERE (r.mappingKind IS NOT NULL OR r.provenanceTier <> 'structural')
		AND NOT (type(r) = 'DECLARED_CORRESPONDENCE' AND NOT EXISTS { MATCH (hub:HubDefinition) WHERE hub.hubName = r.objectSource })
	RETURN type(r) AS edgeType, r.provenanceTier AS provenanceTier, r.mappingKind AS mappingKind,
		r.mappingSource AS mappingSource, count(r) AS tierCount
	ORDER BY edgeType, provenanceTier, mappingKind, mappingSource`;

const otherCypher = `
	CALL () { MATCH (n:ForgedNode) WHERE n._source IS NOT NULL RETURN collect(DISTINCT n._source) AS sourceNameList }
	CALL () {
		MATCH ()-[r]->() WHERE r.mappingKind IS NOT NULL
		RETURN collect(DISTINCT r.judgeIdentity) AS judgeIdentityList, collect(DISTINCT r.rendererVersion) AS rendererVersionList
	}
	RETURN sourceNameList, judgeIdentityList, rendererVersionList`;

// --------------------------------------------------
// CAN IT BE RELIED ON

const isFromTestJudge = ({ mappingSource, provenanceTier }) => mappingSource === 'bridge-debug' || provenanceTier === 'invalid-debug';

const sumCounts = (rowList) => rowList.reduce((total, { tierCount }) => total + tierCount, 0);

const judgeTrust = (meaningRowList) => {
	const total = sumCounts(meaningRowList);
	const testCount = sumCounts(meaningRowList.filter(isFromTestJudge));
	if (total === 0) {
		return {
			...{ trustworthyForMeaning: false, trustBasis: 'noMeaningBearingEdges' },
			trustNote: 'This graph links no standard to another by meaning, so there is nothing to rely on.',
		};
	}
	if (testCount > 0) {
		return {
			...{ trustworthyForMeaning: false, trustBasis: 'invalidDebugPresent' },
			trustNote: `${testCount} of the ${total} links by meaning come from a judge that is only for testing. Don't rely on them.`,
		};
	}
	return {
		...{ trustworthyForMeaning: true, trustBasis: 'allMeaningBearingEdgesCarryAValidTier' },
		trustNote: `Each of the ${total} links by meaning says who made it and how. That tells where they come from, not that they are right.`,
	};
};

const makeBreakdownRow = ({ edgeType, provenanceTier, mappingKind, mappingSource, tierCount }) =>
	mappingKind ? { edgeType, mappingKind, mappingSource, tierCount } : { edgeType, provenanceTier, tierCount };

// --------------------------------------------------
// THE RECORD

const describeModel = ({ embeddingModelVersion, embeddingDims }) =>
	embeddingDims ? { embeddingModelVersion, embeddingDims } : { embeddingBasis: 'the blocks of this graph have no vectors' };

const makePassport = ({ graphName, manifest, loaded, vectorIndexNameList, structuralVersion, builtAt, meaningRowList, others }) => {
	const standardsIncluded = [...others.sourceNameList].sort();
	const programText = `graphBuilder/${programVersion}`;
	return {
		recordRef: passportRef,
		labels: ['GraphProvenance', 'GraphMeta'],
		propertyByName: withoutEmpty({
			...{ builtAt, structuralVersion, graphName },
			...{ manifestRefId: manifest.manifestId, recipeName: manifest.recipeName, recipeHash: manifest.recipeHash },
			...{ contentNodeCount: loaded.nodeCount, contentEdgeCount: loaded.edgeCount },
			...{ standardCount: standardsIncluded.length, standardsIncluded },
			meaningTierBreakdown: JSON.stringify(meaningRowList.map(makeBreakdownRow)),
			meaningBearingEdgeCount: sumCounts(meaningRowList),
			...judgeTrust(meaningRowList),
			...describeModel(loaded),
			judgeIdentityList: [...others.judgeIdentityList].sort(),
			rendererVersionList: [...others.rendererVersionList].sort(),
			vectorIndexNameList: [...vectorIndexNameList].sort(),
			engineVersions: JSON.stringify(Object.fromEntries(engineVersionsNameList.map((engineName) => [engineName, programText]))),
			graphContractSha256: crypto.createHash('sha256').update(fs.readFileSync(contractFilePath)).digest('hex'),
			frameworkFingerprintBasis: "made from stored blocks: each bridge's version is in its saved decisions",
			previousManifestRefIdBasis: 'no record is kept of an earlier graph',
		}),
	};
};

// recordRefListByEdgeType: the records it points to, by the edge that says why
const passport = ({ graphHandle, manifest, recordRefListByEdgeType, ...request }, callback) => {
	graphHandle.runQuery({ cypher: meaningCypher, readOnly: true }, (err, meaningResult) => {
		graphHandle.runQuery({ cypher: otherCypher, readOnly: true }, (otherErr, otherResult) => {
			if (err || otherErr) {
				callback(`${moduleName}: ${err || otherErr}`);
				return;
			}
			const oneRecord = makePassport({
				...request,
				...{ manifest, graphName: graphHandle.graphName, builtAt: new Date().toISOString() },
				...{ meaningRowList: meaningResult.rowList, others: otherResult.rowList[0] },
			});
			const everyRefList = { BUILT_FROM: [refOfStableId(manifestStableId(manifest.manifestId))], ...recordRefListByEdgeType };
			const edgeList = Object.entries(everyRefList).flatMap(([edgeType, recordRefList]) =>
				recordRefList.map((toRef) => makeRecordEdge({ edgeType, fromRef: passportRef, toRef })),
			);
			callback('', { nodeList: [oneRecord], edgeList });
		});
	});
};

module.exports = { passport, judgeTrust };
