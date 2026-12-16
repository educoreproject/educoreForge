'use strict';

// What a forge's buildLayer promises: nodes of its own, under the layer's root, and edges that each
// touch one of them.

const { findRepeated } = require('./findRepeated');

const listNulls = ({ propertyByName, what }) =>
	Object.keys(propertyByName)
		.filter((propertyName) => propertyByName[propertyName] === null)
		.map((propertyName) => `${what} has a null in ${propertyName}`);

const checkNode = ({ node, layer, layerRootStableId }) => {
	const { stableId, role, propertyByName } = node;
	return [
		...(stableId.startsWith(layerRootStableId) ? [] : [`${stableId} is outside the layer's root ${layerRootStableId}`]),
		...(layer.roleList.includes(role) ? [] : [`${stableId} has the role ${role}, which the layer does not list`]),
		...(propertyByName.name ? [] : [`${stableId} has no name`]),
		...listNulls({ propertyByName, what: stableId }),
	];
};

const checkEdge = ({ edge, layer, isInLayer, isInBase }) => {
	const { edgeType, fromStableId, toStableId, propertyByName } = edge;
	const what = `${edgeType} from ${fromStableId} to ${toStableId}`;
	const endList = [fromStableId, toStableId];
	const missingList = endList.filter((stableId) => !isInLayer(stableId) && !isInBase(stableId));
	return [
		...(layer.edgeTypeList.includes(edgeType) ? [] : [`${what}: the layer does not list this type`]),
		...missingList.map((stableId) => `${what}: there is no ${stableId}`),
		...(missingList.length > 0 || endList.some(isInLayer) ? [] : [`${what}: neither end is in the layer`]),
		...listNulls({ propertyByName, what }),
	];
};

// --------------------------------------------------
// checkLayer({ request, result, reference }) -> sentences. The reference is what listLayers gave.

const checkLayer = ({ request, result, reference }) => {
	const { layerKey, baseIndex, layerIdentity } = request;
	const { layerRootStableId } = layerIdentity;
	const layer = reference.layerList.find((listed) => listed.layerKey === layerKey);
	const stableIdList = result.nodeList.map(({ stableId }) => stableId);
	const layerStableIds = new Set([layerRootStableId, ...stableIdList]);
	const isInLayer = (stableId) => layerStableIds.has(stableId);
	const isInBase = (stableId) => baseIndex.nodeByStableId.has(stableId);

	return [
		...findRepeated([layerRootStableId, ...stableIdList]).map((stableId) => `${stableId} is used twice`),
		...result.nodeList.flatMap((node) => checkNode({ node, layer, layerRootStableId })),
		...result.edgeList.flatMap((edge) => checkEdge({ edge, layer, isInLayer, isInBase })),
	];
};

module.exports = { checkLayer };
