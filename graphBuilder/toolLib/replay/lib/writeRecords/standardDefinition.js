'use strict';

// One record for each standard whose root is here: what its root says of it, and what the graph has of it.

const { makeRecord, makeRecordEdge, refOfStableId, withoutEmpty } = require('./recordShapes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const copiedFieldNameList = [
	...['standardKey', 'standardName', 'version', 'versionSource', 'publishedVersion', 'snapshotKey', 'sourceFormat'],
	...['sourceUrl', 'standardKind', 'standardUsageTips', 'standardFamily', 'releaseLabel', 'descriptionSource'],
	'nativeIdentifierPropertyName',
];

const roleCypher = `
	MATCH (n:ForgedNode) WHERE n.role IN ['DmeProperty', 'DmeClass', 'DmeOptionValue']
	RETURN n._source AS sourceName, n.role AS role, count(n) AS nodeCount`;

// a hub's own cards have its standard's _source, and what links them is no mapping
const matchCypher = `
	MATCH (n:ForgedNode)-[r]->(card:HubReference) WHERE NOT n:HubReference
	RETURN n._source AS sourceName, n.stableId AS stableId, type(r) AS edgeType, card.hubName AS hubName,
		r.mappingKind AS mappingKind, r.mappingSource AS mappingSource`;

// each part collects by itself, so that a graph with none of something still gives its one row
const readCypher = `
	CALL () { MATCH (root:DmeStandardRoot) RETURN collect(properties(root)) AS rootList }
	CALL () { MATCH (hub:HubDefinition) RETURN collect(DISTINCT hub.hubName) AS hubNameList }
	CALL () {
		CALL () { ${roleCypher} }
		RETURN collect({sourceName: sourceName, role: role, nodeCount: nodeCount}) AS roleCountList
	}
	RETURN rootList, hubNameList, roleCountList`;

const distinctSorted = (list) => [...new Set(list)].filter(Boolean).sort();

// --------------------------------------------------
// THE COUNTS OF ONE STANDARD

const countMapped = (matchList) => {
	const countType = (wantedType) =>
		new Set(matchList.filter(({ edgeType }) => edgeType === wantedType).map(({ stableId }) => stableId)).size;
	return { exactMappedProperties: countType('EXACT_MATCH'), closeMappedProperties: countType('CLOSE_MATCH') };
};

const countByHub = ({ matchList, hubNameList }) =>
	Object.fromEntries(
		[...hubNameList].sort().map((wantedName) => [wantedName, countMapped(matchList.filter(({ hubName }) => hubName === wantedName))]),
	);

const describeVersions = ({ version, publishedVersion }) => {
	const versionDisagreement = Boolean(version && publishedVersion && version !== publishedVersion);
	const versionNote = `The source was read as version '${version}', and that value is in the block's name. The standard is published as version '${publishedVersion}'.`;
	return versionDisagreement ? { versionDisagreement, versionNote } : { versionDisagreement };
};

// --------------------------------------------------
// THE RECORDS

const makeOne = ({ sourceName, root, roleCountList, matchList, hubNameList }) => {
	const countRole = (wantedRole) => (roleCountList.find(({ role }) => role === wantedRole) || { nodeCount: 0 }).nodeCount;
	const copiedByName = Object.fromEntries(copiedFieldNameList.map((fieldName) => [fieldName, root[fieldName]]));
	return makeRecord({
		label: 'StandardDefinition',
		stableId: `standardDefinition:${sourceName}`,
		propertyByName: withoutEmpty({
			...copiedByName,
			...describeVersions(root),
			sourceKey: sourceName,
			propertyCount: countRole('DmeProperty'),
			classCount: countRole('DmeClass'),
			optionValueCount: countRole('DmeOptionValue'),
			...countMapped(matchList),
			...(hubNameList.length > 1 && { mappedPropertyCountByHub: JSON.stringify(countByHub({ matchList, hubNameList })) }),
			mappingKindList: distinctSorted(matchList.map(({ mappingKind }) => mappingKind)),
			mappingSourceList: distinctSorted(matchList.map(({ mappingSource }) => mappingSource)),
			mappingEdgeTypes: distinctSorted(matchList.map(({ edgeType }) => edgeType)),
		}),
	});
};

// rootList is in the order the blocks came: when a standard has two roots, its fields are the last one's
const makeStandardDefinitions = ({ rootList, rootPropertyList, roleCountList, matchRowList, hubNameList }) => {
	const propertiesByStableId = new Map(rootPropertyList.map((root) => [root.stableId, root]));
	const lastRootBySource = new Map(rootList.map(({ stableId, sourceName }) => [sourceName, propertiesByStableId.get(stableId)]));
	const ofSource = (list, sourceName) => list.filter((oneRow) => oneRow.sourceName === sourceName);

	const nodeList = [...lastRootBySource].map(([sourceName, root]) =>
		makeOne({
			...{ sourceName, root, hubNameList },
			roleCountList: ofSource(roleCountList, sourceName),
			matchList: ofSource(matchRowList, sourceName),
		}),
	);
	const edgeList = rootPropertyList.map(({ stableId, _source }) =>
		makeRecordEdge({
			edgeType: 'DEFINES',
			fromRef: refOfStableId(`standardDefinition:${_source}`),
			toRef: refOfStableId(stableId),
		}),
	);
	return { nodeList, edgeList };
};

const standardDefinition = ({ graphHandle, rootList }, callback) => {
	graphHandle.runQuery({ cypher: readCypher, readOnly: true }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const [{ rootList: rootPropertyList, hubNameList, roleCountList }] = result.rowList;
		graphHandle.runQuery({ cypher: matchCypher, readOnly: true }, (matchErr, matchResult) => {
			if (matchErr) {
				callback(`${moduleName}: ${matchErr}`);
				return;
			}
			const request = { rootList, rootPropertyList, roleCountList, hubNameList, matchRowList: matchResult.rowList };
			callback('', makeStandardDefinitions(request));
		});
	});
};

module.exports = { standardDefinition, makeStandardDefinitions };
