'use strict';

// Makes the nodes of the objects, the containers and the fields, and the edges of the tree they are.
//
// An object leads to each of its fields, however deep, by HAS_FIELD. The tree itself is HAS_CHILD.
// A field directly in its object has only the first.

const { parentOfXpath } = require('./describePlace');

const makeElementNodes = ({ objectList, containerList, fieldList, questionRefIdByXpath, stableIdOfPath, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;
	const objectPathSet = new Set(objectList.map(({ objectPath }) => objectPath));

	objectList.forEach(({ objectPath, objectName, fieldCount, tableTitle }) => {
		graphKit.makeNode({
			role: 'DmeClass',
			perStandardLabel: 'Sif260928Object',
			stableId: stableIdOfPath(objectPath),
			name: objectName,
			structural: { parentId: rootStableId, path: objectPath },
			carriedProperties: { objectName, fieldCount, tableTitleName: tableTitle },
			origin: objectPath,
		});
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }),
			fromStableId: rootStableId,
			toStableId: stableIdOfPath(objectPath),
			origin: objectPath,
		});
	});

	const addChildEdge = ({ parentPath, path }) =>
		graphKit.addEdge({
			edgeType: 'HAS_CHILD',
			fromStableId: stableIdOfPath(parentPath),
			toStableId: stableIdOfPath(path),
			origin: path,
		});

	containerList.forEach(({ containerPath, name, objectName }) => {
		const parentPath = parentOfXpath(containerPath);
		graphKit.makeNode({
			role: 'DmeSupport',
			perStandardLabel: 'Sif260928Container',
			stableId: stableIdOfPath(containerPath),
			name,
			structural: { parentId: stableIdOfPath(parentPath), path: containerPath },
			carriedProperties: { objectName },
			origin: containerPath,
		});
		addChildEdge({ parentPath, path: containerPath });
	});

	fieldList.forEach((field) => {
		const { name, description, tableTitle, codeValueList, objectPath, ...carriedProperties } = field;
		const { xpath, sourceLineNumber } = field;
		const parentPath = parentOfXpath(xpath);
		const origin = `line ${sourceLineNumber}, ${xpath}`;
		graphKit.makeNode({
			role: 'DmeInstance',
			perStandardLabel: 'Sif260928Field',
			stableId: stableIdOfPath(xpath),
			name,
			description,
			structural: { parentId: stableIdOfPath(parentPath), path: xpath },
			carriedProperties: { ...carriedProperties, questionRefId: questionRefIdByXpath.get(xpath) },
			origin,
		});
		graphKit.addEdge({
			edgeType: 'HAS_FIELD',
			fromStableId: stableIdOfPath(objectPath),
			toStableId: stableIdOfPath(xpath),
			origin,
		});
		if (!objectPathSet.has(parentPath)) {
			addChildEdge({ parentPath, path: xpath });
		}
	});
};

module.exports = { makeElementNodes };
