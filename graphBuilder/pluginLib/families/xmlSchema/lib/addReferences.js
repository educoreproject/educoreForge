'use strict';

// Makes an edge for every written name that means a definition in the files. A foreign name, or a type
// of XML Schema's own, gets none: the node carries it as it is written.

const addReferences = ({ referenceList, resolveName, graphKit }) => {
	const faultList = [];
	referenceList.forEach(({ node, schemaFile, record, rule, writtenName }) => {
		const { symbolSpace, referenceConstruct, edgeType, edgeTypeToOptionSet } = rule;
		const { err, target } = resolveName({ schemaFile, writtenName, symbolSpace });
		if (err) {
			faultList.push(`${err}, at ${node.locator}`);
			return;
		}
		if (!target) {
			return;
		}
		graphKit.addEdge({
			edgeType: target.role === 'DmeOptionSet' && edgeTypeToOptionSet ? edgeTypeToOptionSet : edgeType,
			fromStableId: record.stableId,
			toStableId: target.stableId,
			edgeProperties: {
				referenceConstruct,
				writtenQName: writtenName,
				atLocator: node.locator,
				...(referenceConstruct === 'base' && { derivationVariety: node.localTag }),
			},
			origin: `${schemaFile.filePath} ${node.locator}`,
		});
	});
	return { faultList };
};

module.exports = { addReferences };
