'use strict';

// What the graph says, as statements of the kind that the CSV files give

const noText = '(nothing)';

const readNameListByRole = {
	DmeClass: ['name', 'path', 'parentId', 'termCurie', 'termIri', 'crossRefs'],
	DmeProperty: [
		...['name', 'path', 'parentId', 'termCurie', 'termIri', 'crossRefs'],
		...['sourceTabs', 'sourceValueConflicts', 'valueConstraint', 'valueConstraintDeclaredEmpty'],
	],
	DmeOptionSet: ['name', 'path', 'parentId', 'crossRefs'],
	DmeOptionValue: ['name', 'path', 'parentId', 'termCurie', 'termIri', 'crossRefs', 'listRepeatCount'],
};
const labelList = ['PescLdShape', 'PescLdProperty', 'PescLdPicklist', 'PescLdPicklistValue'];

const makeReadGraphStatements = ({ collectStatements, sortGraph, sourceProfile, stableUriPropertyName }) => {
	const { shapeColumnList, profileColumnList, booleanByCellText } = sourceProfile;

	// [{ propertyName, columnName }], each property of a node that is one cell
	const listCarried = (columnList) =>
		columnList.flatMap(({ columnName, carriage, propertyName, dmeTextPropertyName }) => [
			...(carriage === 'name' ? [{ propertyName: 'name', columnName }] : []),
			...(['identityAndTermCurie', 'termCurie'].includes(carriage) ? [{ propertyName: 'termCurie', columnName }] : []),
			...(propertyName ? [{ propertyName, columnName }] : []),
			...(dmeTextPropertyName ? [{ propertyName: dmeTextPropertyName, columnName: dmeTextPropertyName }] : []),
		]);
	const ownNameList = ['termIri', 'valueConstraint'].map((name) => ({ propertyName: name, columnName: name }));
	const carriedListByRole = {
		DmeClass: [...listCarried(shapeColumnList), ownNameList[0]],
		DmeProperty: [...listCarried(profileColumnList), ...ownNameList],
	};

	const writeCell = (value) =>
		typeof value === 'boolean' ? Object.keys(booleanByCellText).find((cellText) => booleanByCellText[cellText] === value) : value;

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements();
		const { faultList, nodeByStableId, sourceNodeList, ownerEdgeList, linkEdgeList, describeOwner } = sortGraph({ nodeList, edgeList });
		if (faultList.length > 0) {
			statements.faultList.push(...faultList);
			return statements;
		}

		const describeNode = (node) => [
			node.stableId,
			node.role,
			node.labels.filter((label) => labelList.includes(label)),
			node.propertyByName.parentId,
			describeOwner(node),
		];

		// --------------------------------------------------
		// SHAPES AND PROPERTIES

		const addCells = ({ statementKind, node: { stableId, role, propertyByName }, conflictList = [] }) =>
			carriedListByRole[role]
				.filter(({ propertyName }) => propertyByName[propertyName] !== undefined)
				.filter(({ columnName }) => !conflictList.some((conflict) => conflict.columnName === columnName))
				.forEach(({ propertyName, columnName }) =>
					statements.addKey([statementKind, stableId, columnName, writeCell(propertyByName[propertyName])])
				);

		const addCrossReferences = ({ statementKind, node: { stableId, propertyByName } }) =>
			JSON.parse(propertyByName.crossRefs || '[]').forEach(({ raw, locator }) =>
				statements.addKey([statementKind, stableId, locator, raw])
			);

		// where the files differ, each text is a statement, and which one the node has
		const addConflict = ({ node: { stableId, propertyByName }, conflict: { columnName, cellTextBySourceFileName, resolvedCellText } }) => {
			const { propertyName } = carriedListByRole.DmeProperty.find((carried) => carried.columnName === columnName) || {};
			[...new Set(Object.values(cellTextBySourceFileName))].forEach((text) =>
				statements.addKey(['property', stableId, columnName, text])
			);
			statements.addKey(['differs', stableId, columnName, resolvedCellText, JSON.stringify(cellTextBySourceFileName)]);
			if (writeCell(propertyByName[propertyName]) !== resolvedCellText) {
				statements.addUnread(stableId, propertyName, propertyByName[propertyName]);
			}
		};

		const readShape = (node) => {
			statements.addKey(['node', ...describeNode(node)]);
			addCells({ statementKind: 'shape', node });
			addCrossReferences({ statementKind: 'shape', node });
		};

		const readProperty = (node) => {
			const { stableId, propertyByName } = node;
			const { sourceTabs, sourceValueConflicts, valueConstraintDeclaredEmpty } = propertyByName;
			const conflictList = JSON.parse(sourceValueConflicts || '[]');
			statements.addKey(['node', ...describeNode(node)]);
			addCells({ statementKind: 'property', node, conflictList });
			addCrossReferences({ statementKind: 'property', node });
			JSON.parse(sourceTabs || '[]').forEach((sourceFileName) =>
				statements.addKey(['property', stableId, 'inFile', sourceFileName])
			);
			conflictList.forEach((conflict) => addConflict({ node, conflict }));
			if (valueConstraintDeclaredEmpty) {
				statements.addKey(['property', stableId, 'valueConstraint', noText]);
			}
		};

		// --------------------------------------------------
		// THE VALUES A PROPERTY ALLOWS. Each says what its list is, so a list without values says nothing

		const readList = (node) => {
			addCrossReferences({ statementKind: 'list', node });
			if (!ownerEdgeList.some(({ fromStableId }) => fromStableId === node.stableId)) {
				statements.addUnread(node.stableId, 'a list without values');
			}
		};

		const readValue = (node) => {
			const { stableId, propertyByName } = node;
			const { name, termCurie, termIri, listRepeatCount } = propertyByName;
			const list = nodeByStableId.get(describeOwner(node));
			statements.addKey(['value', name, ...describeNode(node), ...(list ? [...describeNode(list), list.propertyByName.name] : [])]);
			addCrossReferences({ statementKind: 'value', node });
			if (listRepeatCount !== undefined) {
				statements.addKey(['valueRepeated', stableId, listRepeatCount]);
			}
			if (termCurie !== undefined || termIri !== undefined) {
				statements.addKey(['valueTerm', stableId, termCurie, termIri]);
			}
		};

		// --------------------------------------------------
		// THE GRAPH

		const readByRole = { DmeClass: readShape, DmeProperty: readProperty, DmeOptionSet: readList, DmeOptionValue: readValue };

		const readNode = (node) => {
			const { role, stableId } = node;
			if (!readByRole[role]) {
				statements.addUnread(stableId, role);
				return;
			}
			readByRole[role](node);
			const carriedNameList = (carriedListByRole[role] || []).map(({ propertyName }) => propertyName);
			statements.addUnreadOfNode({
				node,
				stableUriPropertyName,
				readNameList: [...readNameListByRole[role], ...carriedNameList],
			});
		};

		const readLink = (edge) => {
			const { edgeType, fromStableId, toStableId, propertyByName } = edge;
			if (edgeType !== 'REFERENCES' || propertyByName.locator !== 'valueShape') {
				statements.addUnread(edgeType, fromStableId, toStableId);
				return;
			}
			statements.addKey(['property', fromStableId, 'valueShape', toStableId]);
			statements.addUnreadOfEdge({ edge, readNameList: ['locator'] });
		};

		sourceNodeList.forEach(readNode);
		ownerEdgeList.forEach((edge) => statements.addUnreadOfEdge({ edge }));
		linkEdgeList.forEach(readLink);
		return statements;
	};
};

module.exports = makeReadGraphStatements;
