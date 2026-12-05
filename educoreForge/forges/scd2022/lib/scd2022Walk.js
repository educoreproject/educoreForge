'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022Walk.js — the H3 walk for the SCD 2022 edition forge (odite P1c). PURE. Modelled on forges/scd/lib/scdWalk.js (untouched).
//
// TWO STAGES, so that nothing here throws as control flow:
//   graphPlanOf        reads the loader's verbatim cells and the snapshot's profile and returns the whole graph as a PLAN (node and
//                      edge specifications), or the first problem as text. Every rule is a pure check returning text; nothing throws.
//   emitContractGraph  refuses ONCE, at its boundary, if the plan names a problem (a thrown named Error is the framework's one
//                      sanctioned refusal channel for the pure layer, SPEC §3.3, Profile §2.2), else mints the plan through the kit.
//
// THE MODEL (identity: lib/scd2022Identity.js). This edition has Clause 5 only: no term IRIs, no namespace nodes (Table 10 is
// read strictly but not carried, ruling R3):
//   DmeClass        one per Table 1 row                                                   HAS_CLASS from the root
//   DmeProperty     one per row of a class's property table (2, 3, 4, 6, 8, 9)            HAS_PROPERTY from its class
//   DmeOptionSet    associationType (Table 5) and method (Table 7), on their property      HAS_OPTION_SET
//   DmeOptionValue  one per row of the set's table                                         HAS_VALUE (kit.emitOptionValue)
// CARRIED VERBATIM, cell for cell, under the profile's column names: the Range column as range (NOT rangeIncludes: it is this
// edition's own column, and the edition pairing names the correspondence, bridges/scd2022EditionPairing.json). Nothing is derived
// from prose. A definition's "See NOTE n" is answered by carrying that NOTE's text (referencedNotes), so the description never points
// at text the graph lacks. An erratum that applies to a row is stamped on its node (sourceErratum).

const path = require('path');
const { DME_ROLES, EDGE_TYPES } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));
const scd2022Identity = require('./scd2022Identity');

const PER_STANDARD_LABEL_BY_ROLE = Object.freeze({
	[DME_ROLES.CLASS]: 'Scd2022Class',
	[DME_ROLES.PROPERTY]: 'Scd2022Property',
	[DME_ROLES.OPTION_SET]: 'Scd2022OptionSet',
	[DME_ROLES.OPTION_VALUE]: 'Scd2022OptionValue',
});
const ALIAS_PROPERTY_NAME = 'alias';
const DESCRIPTION_PROPERTY_NAME = 'description';
// the cells carried as their own properties (alias becomes name, Definition becomes description)
const CARRIED_CELL_PROPERTY_NAME_LIST = Object.freeze(['clauseRef', 'range', 'ordinality', 'cardinality', 'domain']);
const PATH_SEPARATOR = '.';
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;

// graphPlanOf — the plan of one loaded snapshot: { nodeSpecList, edgeSpecList } | { problemText }
const graphPlanOf = ({ loaded, rootStableId }) => {
	const { tableByNumber, sourceProfile } = loaded;
	const columnPropertyNameByHeader = sourceProfile.columnPropertyNameByHeader;
	const noteReferenceRegex = new RegExp(sourceProfile.noteReferencePatternSource);
	const nodeSpecList = [];
	const edgeSpecList = [];

	// tableCellsOf — a table's rows as { cells, lineNumber, erratumIdList }: { rowList } | { problemText }
	const tableCellsOf = (tableNumber) => {
		const rowList = [];
		for (let rowIndex = 0; rowIndex < tableByNumber[tableNumber].rowList.length; rowIndex++) {
			const oneRow = tableByNumber[tableNumber].rowList[rowIndex];
			const unnamedHeader = Object.keys(oneRow.cellByHeader).find((oneHeader) => columnPropertyNameByHeader[oneHeader] === undefined);
			if (unnamedHeader !== undefined) {
				return { problemText: `Table ${tableNumber} header '${unnamedHeader}' (line ${oneRow.lineNumber}) has no carried property name in the profile's columnPropertyNameByHeader` };
			}
			const cells = Object.keys(oneRow.cellByHeader).reduce((byName, oneHeader) => ({ ...byName, [columnPropertyNameByHeader[oneHeader]]: oneRow.cellByHeader[oneHeader] }), {});
			rowList.push({ cells, lineNumber: oneRow.lineNumber, erratumIdList: oneRow.erratumIdList });
		}
		return { rowList };
	};
	// referencedNotesOf — the NOTEs a definition's "See NOTE n[ and NOTE m]" names, verbatim from its own table, one per line
	const referencedNotesOf = ({ definitionText, tableNumber }) => {
		const referenceMatch = definitionText.match(noteReferenceRegex);
		if (referenceMatch === null) {
			return {};
		}
		const noteByNumber = tableByNumber[tableNumber].noteByNumber;
		return { referencedNotes: [...referenceMatch[1].matchAll(NOTE_NUMBER_REGEX)].map((noteMatch) => `NOTE ${noteMatch[1]}—${noteByNumber[noteMatch[1]]}`).join('\n') };
	};
	const erratumPropertiesOf = (erratumIdList) => {
		const distinctIdList = erratumIdList.filter((erratumId, idIndex) => erratumIdList.indexOf(erratumId) === idIndex);
		return distinctIdList.length === 0 ? {} : { sourceErratum: distinctIdList.join(',') };
	};
	// rowNodeSpecOf — one row as a node specification
	const rowNodeSpecOf = ({ role, stableId, oneRow, tableNumber, structural, origin }) => {
		const definitionText = oneRow.cells[DESCRIPTION_PROPERTY_NAME];
		return {
			role,
			stableId,
			name: oneRow.cells[ALIAS_PROPERTY_NAME],
			description: definitionText,
			structural,
			carriedProperties: {
				...CARRIED_CELL_PROPERTY_NAME_LIST.filter((propertyName) => oneRow.cells[propertyName] !== undefined).reduce((carried, propertyName) => ({ ...carried, [propertyName]: oneRow.cells[propertyName] }), {}),
				...referencedNotesOf({ definitionText, tableNumber }),
				sourceTables: `Table ${tableNumber}`,
				...erratumPropertiesOf(oneRow.erratumIdList),
			},
			origin,
		};
	};

	// the classes
	const classStableIdByName = {};
	const classTableNumber = sourceProfile.classTableNumber;
	const classRead = tableCellsOf(classTableNumber);
	if (classRead.problemText !== undefined) {
		return classRead;
	}
	for (let rowIndex = 0; rowIndex < classRead.rowList.length; rowIndex++) {
		const oneRow = classRead.rowList[rowIndex];
		const className = oneRow.cells[ALIAS_PROPERTY_NAME];
		const origin = `Table ${classTableNumber} class '${className}'`;
		const minted = scd2022Identity.classStableIdOf({ className, origin });
		if (minted.problemText !== undefined) {
			return minted;
		}
		if (classStableIdByName[className] !== undefined) {
			return { problemText: `Table ${classTableNumber} defines class '${className}' twice` };
		}
		nodeSpecList.push(rowNodeSpecOf({ role: DME_ROLES.CLASS, stableId: minted.stableId, oneRow, tableNumber: classTableNumber, structural: { parentId: rootStableId, path: className }, origin }));
		edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_CLASS, fromStableId: rootStableId, toStableId: minted.stableId, edgeContext: `root->${className}` });
		classStableIdByName[className] = minted.stableId;
	}

	// the properties, class by class
	const propertyStableIdByOwner = {};
	for (let tableIndex = 0; tableIndex < sourceProfile.propertyTableList.length; tableIndex++) {
		const { owningClass, tableNumber } = sourceProfile.propertyTableList[tableIndex];
		const classStableId = classStableIdByName[owningClass];
		if (classStableId === undefined) {
			return { problemText: `the profile gives Table ${tableNumber} to class '${owningClass}', which Table ${classTableNumber} does not define` };
		}
		const propertyRead = tableCellsOf(tableNumber);
		if (propertyRead.problemText !== undefined) {
			return propertyRead;
		}
		for (let rowIndex = 0; rowIndex < propertyRead.rowList.length; rowIndex++) {
			const oneRow = propertyRead.rowList[rowIndex];
			const propertyAlias = oneRow.cells[ALIAS_PROPERTY_NAME];
			const origin = `Table ${tableNumber} ${oneRow.cells.clauseRef} '${propertyAlias}'`;
			const minted = scd2022Identity.propertyStableIdOf({ classStableId, propertyAlias, origin });
			if (minted.problemText !== undefined) {
				return minted;
			}
			if (propertyStableIdByOwner[`${owningClass}/${propertyAlias}`] !== undefined) {
				return { problemText: `Table ${tableNumber} defines property '${propertyAlias}' twice` };
			}
			nodeSpecList.push(rowNodeSpecOf({ role: DME_ROLES.PROPERTY, stableId: minted.stableId, oneRow, tableNumber, structural: { parentId: classStableId, path: `${owningClass}${PATH_SEPARATOR}${propertyAlias}`, owningName: owningClass }, origin }));
			edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_PROPERTY, fromStableId: classStableId, toStableId: minted.stableId, edgeContext: `${owningClass}->${propertyAlias}` });
			propertyStableIdByOwner[`${owningClass}/${propertyAlias}`] = minted.stableId;
		}
	}

	// the two option sets and their values
	for (let setIndex = 0; setIndex < sourceProfile.optionSetList.length; setIndex++) {
		const { owningClass, propertyAlias, tableNumber } = sourceProfile.optionSetList[setIndex];
		const propertyStableId = propertyStableIdByOwner[`${owningClass}/${propertyAlias}`];
		if (propertyStableId === undefined) {
			return { problemText: `the profile gives the option set of Table ${tableNumber} to '${owningClass}/${propertyAlias}', which no property table defines` };
		}
		const valueRead = tableCellsOf(tableNumber);
		if (valueRead.problemText !== undefined) {
			return valueRead;
		}
		const optionSetName = tableByNumber[tableNumber].caption;
		const optionSetStableId = scd2022Identity.optionSetStableIdOf({ propertyStableId }).stableId;
		const setPath = `${owningClass}${PATH_SEPARATOR}${propertyAlias}${PATH_SEPARATOR}vocab`;
		nodeSpecList.push({
			role: DME_ROLES.OPTION_SET,
			stableId: optionSetStableId,
			name: optionSetName,
			structural: { parentId: propertyStableId, path: setPath, owningName: owningClass },
			// the heading the table sits under, verbatim (marked as coming from the heading, never a forge-made clauseRef)
			carriedProperties: { sectionHeading: tableByNumber[tableNumber].headingText, sourceTables: `Table ${tableNumber}` },
			origin: `Table ${tableNumber}`,
		});
		edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_OPTION_SET, fromStableId: propertyStableId, toStableId: optionSetStableId, edgeContext: `${propertyAlias}->vocab` });
		for (let rowIndex = 0; rowIndex < valueRead.rowList.length; rowIndex++) {
			const oneRow = valueRead.rowList[rowIndex];
			const valueAlias = oneRow.cells[ALIAS_PROPERTY_NAME];
			const origin = `Table ${tableNumber} value '${valueAlias}'`;
			const minted = scd2022Identity.optionValueStableIdOf({ optionSetStableId, valueAlias, origin });
			if (minted.problemText !== undefined) {
				return minted;
			}
			nodeSpecList.push({ ...rowNodeSpecOf({ role: DME_ROLES.OPTION_VALUE, stableId: minted.stableId, oneRow, tableNumber, structural: { parentId: optionSetStableId, path: `${setPath}${PATH_SEPARATOR}${valueAlias}`, owningName: optionSetName }, origin }), optionSetStableId });
		}
	}

	return { nodeSpecList, edgeSpecList };
};

// emitContractGraph — the H3 walk: the plan, refused once at this boundary if it names a problem, else minted through the kit.
// WHY A THROW HERE: the hook contract is synchronous and offers no error channel. emitContractGraph has arity 1 and must RETURN
// { nodes, edges, stats } (lib/forge-framework/standardHookContract.js); its declared refusal path is a thrown named Error, which the
// framework's one adapter (forge-framework.js, STEP 5) turns into the forge callback's error string (SPEC-forgeFramework-v1 §3.3;
// Profile §2.2). This is that single, terminal refusal, not control flow.
const emitContractGraph = ({ loaded, kit }) => {
	const plan = graphPlanOf({ loaded, rootStableId: kit.rootStableId });
	if (plan.problemText !== undefined) {
		throw refuse.byName({ moduleName, what: plan.problemText, where: `snapshot ${loaded.snapshotKey}, ${loaded.sourceFileName}: a source fault is reported, never repaired` });
	}
	plan.nodeSpecList.forEach(({ optionSetStableId, role, stableId, name, description, structural, carriedProperties, origin }) => {
		if (role === DME_ROLES.OPTION_VALUE) {
			kit.emitOptionValue({ optionSetStableId, optionValueStableId: stableId, perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[role], name, description, path: structural.path, owningName: structural.owningName, carriedProperties, origin });
			return;
		}
		kit.makeNode({ role, perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[role], stableId, name, description, structural, carriedProperties, origin });
	});
	plan.edgeSpecList.forEach((oneEdgeSpec) => kit.addEdge(oneEdgeSpec));
	return { nodes: kit.nodes, edges: kit.edges, stats: kit.stats };
};

module.exports = { emitContractGraph, graphPlanOf, PER_STANDARD_LABEL_BY_ROLE, moduleName };
