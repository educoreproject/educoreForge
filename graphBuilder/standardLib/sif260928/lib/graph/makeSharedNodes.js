'use strict';

// Makes the nodes that fields of many objects share, questions and codesets, and the edges between
// them and their fields. They belong to no object, so they hang from the root.

const makeSharedNodes = ({ questionList, codesetList, stableIdOfPath, graphKit, vocabulary }) => {
	const { rootStableId } = graphKit;

	const makeRootedNode = ({ role, stableId, path, ...others }) => {
		graphKit.makeNode({ role, stableId, structural: { parentId: rootStableId, path }, origin: stableId, ...others });
		graphKit.addEdge({
			edgeType: vocabulary.rootEdgeTypeFor({ role }),
			fromStableId: rootStableId,
			toStableId: stableId,
			origin: stableId,
		});
	};

	questionList.forEach(({ name, description, carriedProperties, fieldList }) => {
		const stableId = `sif260928:question/${carriedProperties.questionRefId}`;
		makeRootedNode({
			role: 'DmeProperty',
			perStandardLabel: 'Sif260928Question',
			stableId,
			name,
			description,
			path: carriedProperties.relativePath,
			carriedProperties,
		});
		fieldList.forEach(({ xpath }) =>
			graphKit.addEdge({
				edgeType: 'HAS_INSTANCE',
				fromStableId: stableId,
				toStableId: stableIdOfPath(xpath),
				origin: xpath,
			}),
		);
	});

	codesetList.forEach(({ digest, name, formatCellText, codeValueList, fieldList }) => {
		const path = `codeset/${digest}`;
		const stableId = `sif260928:${path}`;
		makeRootedNode({
			role: 'DmeOptionSet',
			perStandardLabel: 'Sif260928Codeset',
			stableId,
			name,
			path,
			carriedProperties: { formatCellText, valueCount: codeValueList.length },
		});
		codeValueList.forEach((codeValue, valueIndex) => {
			const valuePath = `codesetValue/${digest}/${codeValue}`;
			graphKit.addOptionValue({
				optionSetStableId: stableId,
				optionValueStableId: `sif260928:${valuePath}`,
				perStandardLabel: 'Sif260928CodesetValue',
				name: codeValue,
				path: valuePath,
				carriedProperties: { valueOrdinal: valueIndex + 1 },
				origin: fieldList[0].xpath,
			});
		});
		fieldList.forEach(({ xpath }) =>
			graphKit.addEdge({
				edgeType: 'HAS_OPTION_SET',
				fromStableId: stableIdOfPath(xpath),
				toStableId: stableId,
				origin: xpath,
			}),
		);
	});
};

module.exports = { makeSharedNodes };
