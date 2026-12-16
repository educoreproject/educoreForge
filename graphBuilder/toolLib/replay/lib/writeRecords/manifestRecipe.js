'use strict';

// What this graph was made from: its manifest, the manifests that one started from, and its blocks.

const { getBlockKind } = require('../../../../frameworkLib/validators/lib/blockKinds');
const { makeRecord, makeRecordEdge, refOfStableId, withoutEmpty } = require('./recordShapes');
const purposeSourceList = require('./purposeSources.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const manifestStableId = (manifestId) => `manifestRecipe:${manifestId}`;

// --------------------------------------------------
// THE MANIFESTS

const makeManifestRecord = ({ manifest, isRootOfThisGraph }) => {
	const { manifestId, name, description, recipeName, recipeHash, recipeFileName, basedOnManifestId, createdAt } = manifest;
	return makeRecord({
		label: 'ManifestRecipe',
		stableId: manifestStableId(manifestId),
		propertyByName: withoutEmpty({
			...{ name, description, recipeName, recipeHash, createdAt, isRootOfThisGraph },
			manifestRefId: manifestId,
			recipeFileName: recipeFileName || 'none',
			basedOnManifestRefId: basedOnManifestId,
			basedOnManifestRefIdBasis: basedOnManifestId ? 'operatorNamed' : 'none named at build',
		}),
	});
};

// this one first. The list ends at one that started from nothing, or from one that is no longer stored
const findLineage = ({ manifest, manifestList }) => {
	const manifestById = new Map(manifestList.map((oneManifest) => [oneManifest.manifestId, oneManifest]));
	const lineage = new Set();
	for (let current = manifest; current && !lineage.has(current); current = manifestById.get(current.basedOnManifestId)) {
		lineage.add(current);
		manifestById.delete(current.manifestId);
	}
	return [...lineage];
};

// --------------------------------------------------
// THE BLOCKS

const findPurposeSource = (description) => {
	const { purposeSource, purposeTemplateSite } = purposeSourceList.find(
		({ startsWith, includes }) => description.startsWith(startsWith) && description.includes(includes),
	);
	return { purposeSource, purposeTemplateSite };
};

const makeBlockRecord = ({ headerByBlockId, versionByStandardKey }) => (member) => {
	const { schemaBlockRefId, blockType, subject, position, description, producedByRecipeName } = member;
	const { pairA, pairAVersion, pairB, version } = headerByBlockId.get(schemaBlockRefId);
	return makeRecord({
		label: 'RecipeBlock',
		stableId: `recipeBlock:${schemaBlockRefId}`,
		propertyByName: withoutEmpty({
			...{ schemaBlockRefId, subject, position, producedByRecipeName, pairA, pairAVersion, pairB },
			kind: blockType,
			version: version || pairAVersion,
			purpose: description,
			...findPurposeSource(description),
			requiresSchemaBlockRefIdList: member.requiredSchemaBlockRefIdList,
			pairBVersion: pairB && versionByStandardKey.get(pairB),
		}),
	});
};

// --------------------------------------------------
// ALL OF THEM

const makeManifestRecipe = ({ manifest, manifestList, headerByBlockId }) => {
	const lineage = findLineage({ manifest, manifestList });
	const manifestRecordList = lineage.map((oneManifest) =>
		makeManifestRecord({ manifest: oneManifest, isRootOfThisGraph: oneManifest === manifest }),
	);
	const basedOnEdgeList = manifestRecordList.slice(1).map(({ recordRef }, index) =>
		makeRecordEdge({ edgeType: 'BASED_ON', fromRef: manifestRecordList[index].recordRef, toRef: recordRef }),
	);

	const baseHeaderList = [...headerByBlockId.values()].filter(({ blockType }) => getBlockKind({ blockType }).subjectForm === 'base');
	const versionByStandardKey = new Map(baseHeaderList.map(({ standardKey, version }) => [standardKey, version]));
	const blockRecordList = manifest.memberList.map(makeBlockRecord({ headerByBlockId, versionByStandardKey }));
	const hasBlockEdgeList = blockRecordList.map(({ recordRef }) =>
		makeRecordEdge({ edgeType: 'HAS_BLOCK', fromRef: refOfStableId(manifestStableId(manifest.manifestId)), toRef: recordRef }),
	);

	return { nodeList: [...manifestRecordList, ...blockRecordList], edgeList: [...basedOnEdgeList, ...hasBlockEdgeList] };
};

const manifestRecipe = ({ stores, manifest, headerByBlockId }, callback) => {
	stores.getManifestList({}, (err, manifestList) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		callback('', makeManifestRecipe({ manifest, manifestList, headerByBlockId }));
	});
};

module.exports = { manifestRecipe, makeManifestRecipe, manifestStableId };
