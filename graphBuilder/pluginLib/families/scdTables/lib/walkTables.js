'use strict';

// Makes the graph of the tables that readTables gives.
//
//     root ─ HAS_SUPPORT ─ a namespace            one per row of the namespace table
//     root ─ HAS_CLASS ─ a class ─ HAS_PROPERTY ─ a property ─ HAS_OPTION_SET ─ a set ─ HAS_VALUE ─ a value
//     a class, property or value ─ REFERENCES ─ the namespace of its IRI

const makeStableIds = require('./stableIds');
const pairRows = require('./pairRows');
const describeTerm = require('./describeTerm');
const { findNotes } = require('./findNotes');

const makeWalk = ({ vocabulary, tableProfile }) => {
	const { perStandardLabelByRole, classTable, propertyTableList, optionSetList, namespaceTable } = tableProfile;
	const stableIds = makeStableIds(tableProfile);

	// --------------------------------------------------
	// THE NAMESPACES

	const walkNamespaces = ({ tableByNumber, graphKit }) => {
		const table = tableByNumber[namespaceTable.tableNumber];
		const prefixList = table.rowList.map(({ cellByColumnName }) => cellByColumnName.termNamespace);
		const strayPrefixList = Object.keys(namespaceTable.noteNumberListByPrefix).filter((prefix) => !prefixList.includes(prefix));

		const noteFaultList = table.rowList.flatMap(({ lineNumber, cellByColumnName }) => {
			const { termNamespace: namespacePrefix, ...otherCells } = cellByColumnName;
			const stableId = stableIds.forNamespace({ namespacePrefix });
			const origin = `line ${lineNumber}`;
			const { noteProperties, faultList } = findNotes({
				table,
				noteNumberList: namespaceTable.noteNumberListByPrefix[namespacePrefix] || [],
			});

			graphKit.makeNode({
				role: 'DmeSupport',
				perStandardLabel: perStandardLabelByRole.DmeSupport,
				stableId,
				name: namespacePrefix,
				structural: { parentId: graphKit.rootStableId, path: `namespace.${namespacePrefix}` },
				carriedProperties: { ...otherCells, ...noteProperties, sourceTables: `Table ${table.tableNumber}` },
				origin,
			});
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeSupport' }),
				fromStableId: graphKit.rootStableId,
				toStableId: stableId,
				origin,
			});
			return faultList;
		});
		return [...noteFaultList, ...strayPrefixList.map((prefix) => `the profile has notes for ${prefix}, which isn't in the table`)];
	};

	// --------------------------------------------------
	// THE ROWS THAT BECOME NODES

	// makeTermNode gets the rest of the node's request and makes the node with its edge
	const walkRows = ({ tablePair, tableByNumber, graphKit, makeTermNode }) => {
		const definitionTable = tableByNumber[tablePair.definitionTableNumber];
		const termTable = tableByNumber[tablePair.termTableNumber];
		const namespaceRowList = namespaceTable ? tableByNumber[namespaceTable.tableNumber].rowList : [];
		const namespaceIriByPrefix = Object.fromEntries(
			namespaceRowList.map(({ cellByColumnName: { termNamespace, namespaceIri } }) => [termNamespace, namespaceIri])
		);
		const { pairList, faultList } = pairRows({ definitionTable, termTable });

		const termFaultList = pairList.flatMap((pair) => {
			const term = describeTerm({
				pair,
				definitionTable,
				termTable,
				noIriCellText: namespaceTable && namespaceTable.noIriCellText,
				namespaceIriByPrefix,
			});
			const { name, description, carriedProperties, namespacePrefix } = term;
			const origin = `line ${pair.definitionRow.lineNumber}`;

			const stableId = makeTermNode({ name, description, carriedProperties, origin });
			if (namespacePrefix) {
				graphKit.addEdge({
					edgeType: 'REFERENCES',
					fromStableId: stableId,
					toStableId: stableIds.forNamespace({ namespacePrefix }),
					edgeProperties: { locator: 'termNamespace' },
					origin,
				});
			}
			return term.faultList;
		});
		return [...faultList, ...termFaultList];
	};

	const walkClasses = ({ tableByNumber, graphKit }) =>
		walkRows({
			tablePair: classTable,
			tableByNumber,
			graphKit,
			makeTermNode: (term) => {
				const stableId = stableIds.forClass({ className: term.name });
				graphKit.makeNode({
					...term,
					role: 'DmeClass',
					perStandardLabel: perStandardLabelByRole.DmeClass,
					stableId,
					structural: { parentId: graphKit.rootStableId, path: term.name },
				});
				graphKit.addEdge({
					edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }),
					fromStableId: graphKit.rootStableId,
					toStableId: stableId,
					origin: term.origin,
				});
				return stableId;
			},
		});

	const walkProperties = ({ tablePair, tableByNumber, graphKit }) => {
		const className = tablePair.owningClass;
		const parentId = stableIds.forClass({ className });
		return walkRows({
			tablePair,
			tableByNumber,
			graphKit,
			makeTermNode: (term) => {
				const stableId = stableIds.forProperty({ className, propertyName: term.name });
				graphKit.makeNode({
					...term,
					role: 'DmeProperty',
					perStandardLabel: perStandardLabelByRole.DmeProperty,
					stableId,
					structural: { parentId, path: `${className}.${term.name}`, owningName: className },
				});
				graphKit.addEdge({ edgeType: 'HAS_PROPERTY', fromStableId: parentId, toStableId: stableId, origin: term.origin });
				return stableId;
			},
		});
	};

	// --------------------------------------------------
	// AN OPTION SET

	const walkOptionSet = ({ tablePair, tableByNumber, graphKit }) => {
		const { owningClass: className, propertyAlias: propertyName, definitionTableNumber, termTableNumber } = tablePair;
		const { caption, headingText, lineNumber } = tableByNumber[definitionTableNumber];
		const parentId = stableIds.forProperty({ className, propertyName });
		const optionSetStableId = stableIds.forOptionSet({ className, propertyName });
		const path = `${className}.${propertyName}.vocab`;
		const origin = `line ${lineNumber}`;

		graphKit.makeNode({
			role: 'DmeOptionSet',
			perStandardLabel: perStandardLabelByRole.DmeOptionSet,
			stableId: optionSetStableId,
			name: caption,
			structural: { parentId, path, owningName: className },
			carriedProperties: {
				sectionHeading: headingText,
				sourceTables: [definitionTableNumber, termTableNumber].filter((tableNumber) => tableNumber).map((tableNumber) => `Table ${tableNumber}`).join(', '),
			},
			origin,
		});
		graphKit.addEdge({ edgeType: 'HAS_OPTION_SET', fromStableId: parentId, toStableId: optionSetStableId, origin });

		return walkRows({
			tablePair,
			tableByNumber,
			graphKit,
			makeTermNode: (term) => {
				const optionValueStableId = stableIds.forOptionValue({ className, propertyName, valueName: term.name });
				graphKit.addOptionValue({
					...term,
					optionSetStableId,
					optionValueStableId,
					perStandardLabel: perStandardLabelByRole.DmeOptionValue,
					path: `${path}.${term.name}`,
					owningName: caption,
				});
				return optionValueStableId;
			},
		});
	};

	// --------------------------------------------------
	// THE WALK

	const walkTables = ({ tableByNumber, graphKit }) => ({
		faultList: [
			...(namespaceTable ? walkNamespaces({ tableByNumber, graphKit }) : []),
			...walkClasses({ tableByNumber, graphKit }),
			...propertyTableList.flatMap((tablePair) => walkProperties({ tablePair, tableByNumber, graphKit })),
			...optionSetList.flatMap((tablePair) => walkOptionSet({ tablePair, tableByNumber, graphKit })),
		],
	});

	return { walkTables };
};

module.exports = makeWalk;
