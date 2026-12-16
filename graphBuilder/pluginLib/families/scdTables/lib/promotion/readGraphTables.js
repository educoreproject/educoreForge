'use strict';

// What the graph says, as statements of the kind that the tables give. The text of a cell is under its column's name on the
// node, and the node says which tables it comes from: the one that defines it, and the one that gives its IRI.

const { optionSetRowName, termColumnNameList, readNameList, namespaceLocator } = require('./comparisonFacts.json');

const tablesPattern = /^Table (\d+)(?:, Table (\d+))?$/;
const notePattern = /^NOTE (\d*)—(.*)$/;
const noCrossReferences = '[]';

const makeReadGraphTables = ({ collectStatements, sortGraph, tableProfile, stableUriPropertyName }) => {
	const { columnNameByHeader, perStandardLabelByRole, namespaceTable } = tableProfile;
	const columnNameList = [...new Set(Object.values(columnNameByHeader))];
	const labelList = Object.values(perStandardLabelByRole);

	return ({ nodeList, edgeList }) => {
		const statements = collectStatements();
		const { faultList, sourceNodeList, ownerEdgeList, linkEdgeList, describeOwner } = sortGraph({ nodeList, edgeList });
		if (faultList.length > 0) {
			statements.faultList.push(...faultList);
			return statements;
		}

		// --------------------------------------------------
		// THE CELLS OF A NODE

		const addCells = ({ tableNumber, rowName, cellEntryList }) =>
			cellEntryList
				.filter(([, cellText]) => cellText !== undefined)
				.forEach(([columnName, cellText]) => statements.addKey(['cell', tableNumber, rowName, columnName, cellText]));

		const addDefinitionCells = ({ node: { role, propertyByName }, definitionTableNumber, rowName }) => {
			const nameColumn = role === 'DmeSupport' ? 'termNamespace' : 'alias';
			const otherColumnList = columnNameList.filter(
				(columnName) => columnName !== nameColumn && !termColumnNameList.includes(columnName)
			);
			addCells({
				tableNumber: definitionTableNumber,
				rowName,
				cellEntryList: [
					[nameColumn, propertyByName.name],
					...otherColumnList.map((columnName) => [columnName, propertyByName[columnName]]),
				],
			});
		};

		// a term of no vocabulary has a mark in both cells, and the node has neither
		const addTermCells = ({ node: { propertyByName }, termTableNumber }) => {
			const { name, termIri = namespaceTable.noIriCellText, termNamespace = namespaceTable.noIriCellText } = propertyByName;
			const cellByColumnName = { ...propertyByName, termIri, termNamespace };
			addCells({
				tableNumber: termTableNumber,
				rowName: name,
				cellEntryList: [['alias', name], ...termColumnNameList.map((columnName) => [columnName, cellByColumnName[columnName]])],
			});
		};

		const addNotes = ({ node: { stableId, propertyByName }, definitionTableNumber, rowName }) => {
			const noteLineList = propertyByName.referencedNotes ? propertyByName.referencedNotes.split('\n') : [];
			noteLineList.forEach((noteLine) => {
				const [isNote, noteNumber, noteText] = noteLine.match(notePattern) || [];
				if (isNote) {
					statements.addKey(['note', definitionTableNumber, rowName, noteNumber, noteText]);
				} else {
					statements.addUnread(stableId, 'referencedNotes', noteLine);
				}
			});
		};

		// --------------------------------------------------
		// A NODE

		const readNode = (node) => {
			const { stableId, role, labels, propertyByName } = node;
			const { name, clauseRef, parentId, sourceTables, sectionHeading, sourceErratum, crossRefs } = propertyByName;
			const [, definitionTableNumber, termTableNumber] = String(sourceTables).match(tablesPattern) || [];
			const isOptionSet = role === 'DmeOptionSet';
			const rowName = isOptionSet ? optionSetRowName : clauseRef || name;

			statements.addKey(['node', sourceTables, rowName, stableId]);
			statements.addKey([
				'held',
				stableId,
				role,
				labels.filter((label) => labelList.includes(label)),
				parentId,
				describeOwner(node),
			]);
			if (isOptionSet) {
				statements.addKey(['caption', definitionTableNumber, name]);
				statements.addKey(['heading', definitionTableNumber, sectionHeading]);
			} else {
				addDefinitionCells({ node, definitionTableNumber, rowName });
			}
			if (termTableNumber && !isOptionSet) {
				addTermCells({ node, termTableNumber });
			}
			addNotes({ node, definitionTableNumber, rowName });
			(sourceErratum ? sourceErratum.split(',') : []).forEach((mistakeId) =>
				statements.addKey(['mistake', definitionTableNumber, rowName, mistakeId])
			);
			statements.addUnreadOfNode({
				node,
				stableUriPropertyName,
				readNameList: [
					...readNameList,
					...(isOptionSet ? ['sectionHeading'] : columnNameList),
					...(crossRefs === noCrossReferences ? ['crossRefs'] : []),
				],
			});
		};

		// --------------------------------------------------
		// THE EDGES

		const readLink = (edge) => {
			const { edgeType, fromStableId, toStableId, propertyByName } = edge;
			if (edgeType !== 'REFERENCES' || propertyByName.locator !== namespaceLocator) {
				statements.addUnread(edgeType, fromStableId, toStableId);
				return;
			}
			statements.addKey(['namespace', fromStableId, toStableId]);
			statements.addUnreadOfEdge({ edge, readNameList: ['locator'] });
		};

		sourceNodeList.forEach(readNode);
		ownerEdgeList.forEach((edge) => statements.addUnreadOfEdge({ edge }));
		linkEdgeList.forEach(readLink);
		return statements;
	};
};

module.exports = makeReadGraphTables;
