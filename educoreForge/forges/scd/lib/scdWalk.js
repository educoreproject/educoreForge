'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdWalk.js — the H3 walk for the SCD forge bundle (odite P1; DESIGN-scdForge-113026.md). PURE: it reads the loader's verbatim cells
// and the source profile, and mints through the kit only; a refusal is a thrown named Error under the framework's one adapter.
//
// THE MODEL (identity: lib/scdIdentity.js):
//   DmeClass        one per Table 1 row, joined to its Table 12 row                                HAS_CLASS from the root
//   DmeProperty     one per row of a class's property table (2, 3, 4, 6, 8, 9) and its Clause 8 row  HAS_PROPERTY from its class
//   DmeOptionSet    associationType (Tables 5 + 16) and method (Tables 7 + 18), on their property     HAS_OPTION_SET
//   DmeOptionValue  one per row of the set's tables                                                  HAS_VALUE (kit.emitOptionValue)
//
// THE DECLARED RULES (each a refusal by name, never a repair):
//   parity        a Clause 5 table and its Clause 8 table name the same aliases in the same order (measured equal at 439f092f)
//   one IRI       an alias carries one IRI in every Clause 8 table, and one IRI is carried by one alias (8.1)
//   namespace     a Namespace cell is a Table 11 prefix and its IRI starts with that prefix's Namespace IRI; the noIriCellText cell
//                 ('—', the six id rows: "Not a term", 8.1) stands in BOTH cells or in neither, and then no termIri is carried
//   scheme IRI    an Option Set with a declared annotation pattern takes its schemeIri from EVERY value's SCD annotation, which agree
// Carried VERBATIM, cell for cell, including the declared defects D1 to D7 (README_ERRATA.md): an empty cell is carried as '' and a
// cell an erratum declares absent is not carried at all.

const path = require('path');
const { DME_ROLES, EDGE_TYPES } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));
const sourceProfile = require('./scdSourceProfile.json');
const scdIdentity = require('./scdIdentity');

const PER_STANDARD_LABEL_BY_ROLE = Object.freeze({
	[DME_ROLES.CLASS]: 'ScdClass',
	[DME_ROLES.PROPERTY]: 'ScdProperty',
	[DME_ROLES.OPTION_SET]: 'ScdOptionSet',
	[DME_ROLES.OPTION_VALUE]: 'ScdOptionValue',
});
const COLUMN_PROPERTY_NAME_BY_HEADER = sourceProfile.columnPropertyNameByHeader;
const NO_IRI_CELL_TEXT = sourceProfile.noIriCellText;
const ALIAS_PROPERTY_NAME = 'alias';
const DESCRIPTION_PROPERTY_NAME = 'description';
// the Clause 5 cells carried as their own properties (alias becomes name, Definition becomes description)
const CLAUSE5_CARRIED_PROPERTY_NAME_LIST = Object.freeze(['clauseRef', 'rangeIncludes', 'ordinality', 'cardinality', 'domain']);
const PATH_SEPARATOR = '.';

const refusal = (what, where) => refuse.byName({ moduleName, what, where });

// cellsByPropertyName — one loaded row's present cells, renamed to their carried property names
const cellsByPropertyName = (oneRow) => Object.keys(oneRow.cellByHeader).reduce((byName, oneHeader) => {
	const propertyName = COLUMN_PROPERTY_NAME_BY_HEADER[oneHeader];
	if (propertyName === undefined) {
		throw refusal(`header '${oneHeader}' (line ${oneRow.lineNumber}) has no carried property name`, 'scdSourceProfile.json columnPropertyNameByHeader names every header the profile tables use');
	}
	return { ...byName, [propertyName]: oneRow.cellByHeader[oneHeader] };
}, {});

// pairedRowListOf — a Clause 5 table and its Clause 8 table, row by row; the parity rule
const pairedRowListOf = ({ tableByNumber, clause5, clause8 }) => {
	const clause5RowList = tableByNumber[clause5].rowList.map(cellsByPropertyName);
	const clause8RowList = tableByNumber[clause8].rowList.map(cellsByPropertyName);
	const clause5AliasList = clause5RowList.map((oneRow) => oneRow[ALIAS_PROPERTY_NAME]);
	const clause8AliasList = clause8RowList.map((oneRow) => oneRow[ALIAS_PROPERTY_NAME]);
	if (clause5AliasList.join('|') !== clause8AliasList.join('|')) {
		const onlyInClause5 = clause5AliasList.filter((oneAlias) => clause8AliasList.indexOf(oneAlias) === -1);
		const onlyInClause8 = clause8AliasList.filter((oneAlias) => clause5AliasList.indexOf(oneAlias) === -1);
		throw refusal(
			`Clause 5 Table ${clause5} and Clause 8 Table ${clause8} do not name the same aliases in the same order (only in Table ${clause5}: ${JSON.stringify(onlyInClause5)}; only in Table ${clause8}: ${JSON.stringify(onlyInClause8)})`,
			'the standard repeats Tables 1 to 9 as Tables 12 to 20 (8.1); a mismatch is a source fault, reported, never repaired',
		);
	}
	return clause5RowList.map((clause5Row, rowIndex) => ({
		clause5Row,
		clause8Row: clause8RowList[rowIndex],
		erratumIdList: tableByNumber[clause5].rowList[rowIndex].erratumIdList.concat(tableByNumber[clause8].rowList[rowIndex].erratumIdList),
	}));
};

// termPropertiesOf — a Clause 8 row's term cells: termIri, termNamespace, termCurie (from Table 11), termDescription, scdAnnotation
const termPropertiesOf = ({ clause8Row, namespaceIriByPrefix, tableNumber }) => {
	const { termIri, termNamespace, termDescription, scdAnnotation, alias } = clause8Row;
	const describedCells = { termDescription, scdAnnotation };
	if (termIri === NO_IRI_CELL_TEXT || termNamespace === NO_IRI_CELL_TEXT) {
		if (termIri !== termNamespace) {
			throw refusal(`Table ${tableNumber} '${alias}' has IRI ${JSON.stringify(termIri)} and Namespace ${JSON.stringify(termNamespace)}: only one of them says '${NO_IRI_CELL_TEXT}'`, 'a row with no term IRI (8.1: the id rows) has the no-IRI text in both cells');
		}
		return describedCells;
	}
	const namespaceIri = namespaceIriByPrefix[termNamespace];
	if (namespaceIri === undefined) {
		throw refusal(`Table ${tableNumber} '${alias}' names namespace '${termNamespace}', which Table 11 does not list`, 'every Namespace cell is a Table 11 prefix');
	}
	if (!termIri.startsWith(namespaceIri) || termIri.length === namespaceIri.length) {
		throw refusal(`Table ${tableNumber} '${alias}' IRI ${termIri} is not a term under its namespace '${termNamespace}' (Table 11: ${namespaceIri})`, 'a term IRI is its Table 11 namespace IRI followed by the term');
	}
	return { termIri, termNamespace, termCurie: `${termNamespace}:${termIri.slice(namespaceIri.length)}`, ...describedCells };
};

// clause5CarriedOf — the Clause 5 cells carried beside name and description, each exactly as present (an erratum-absent cell is absent)
const clause5CarriedOf = (clause5Row) => CLAUSE5_CARRIED_PROPERTY_NAME_LIST
	.filter((propertyName) => clause5Row[propertyName] !== undefined)
	.reduce((carried, propertyName) => ({ ...carried, [propertyName]: clause5Row[propertyName] }), {});

const erratumPropertiesOf = (erratumIdList) => {
	const distinctIdList = erratumIdList.filter((erratumId, idIndex) => erratumIdList.indexOf(erratumId) === idIndex);
	return distinctIdList.length === 0 ? {} : { sourceErratum: distinctIdList.join(',') };
};

// checkTermConsistency — 8.1: one IRI per alias across every Clause 8 table, one alias per IRI
const checkTermConsistency = ({ tableByNumber }) => {
	const iriByAlias = {};
	const aliasByIri = {};
	sourceProfile.tableList.filter((oneTable) => oneTable.tableKind === 'clause8Term').forEach((oneTable) => {
		tableByNumber[oneTable.tableNumber].rowList.map(cellsByPropertyName).forEach(({ alias, termIri }) => {
			if (iriByAlias[alias] !== undefined && iriByAlias[alias] !== termIri) {
				throw refusal(`alias '${alias}' has IRI ${iriByAlias[alias]} in one Clause 8 table and ${termIri} in Table ${oneTable.tableNumber}`, "8.1: an alias that appears in more than one class has the same IRI in every class");
			}
			iriByAlias[alias] = termIri;
			if (termIri === NO_IRI_CELL_TEXT) {
				return;
			}
			if (aliasByIri[termIri] !== undefined && aliasByIri[termIri] !== alias) {
				throw refusal(`IRI ${termIri} is carried by alias '${aliasByIri[termIri]}' and by alias '${alias}' (Table ${oneTable.tableNumber})`, '8.1: each alias has one IRI; two aliases for one IRI would make one term two names');
			}
			aliasByIri[termIri] = alias;
		});
	});
};

const emitContractGraph = ({ loaded, kit }) => {
	const { tableByNumber } = loaded;
	const namespaceIriByPrefix = tableByNumber[sourceProfile.namespaceTableNumber].rowList.map(cellsByPropertyName)
		.reduce((byPrefix, oneRow) => {
			if (byPrefix[oneRow.termNamespace] !== undefined) {
				throw refusal(`Table ${sourceProfile.namespaceTableNumber} lists namespace '${oneRow.termNamespace}' twice`, 'a namespace prefix names one IRI');
			}
			return { ...byPrefix, [oneRow.termNamespace]: oneRow.namespaceIri };
		}, {});
	checkTermConsistency({ tableByNumber });
	const sourceTablesText = (clause5, clause8) => `Table ${clause5}, Table ${clause8}`;

	// 1. the classes
	const classStableIdByName = {};
	const { clause5: classClause5, clause8: classClause8 } = sourceProfile.classTablePair;
	pairedRowListOf({ tableByNumber, clause5: classClause5, clause8: classClause8 }).forEach(({ clause5Row, clause8Row, erratumIdList }) => {
		const className = clause5Row[ALIAS_PROPERTY_NAME];
		const origin = `Table ${classClause5} class '${className}'`;
		const classStableId = scdIdentity.classStableIdOf({ className, origin });
		kit.makeNode({
			role: DME_ROLES.CLASS,
			perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[DME_ROLES.CLASS],
			stableId: classStableId,
			name: className,
			description: clause5Row[DESCRIPTION_PROPERTY_NAME],
			structural: { parentId: kit.rootStableId, path: className },
			carriedProperties: {
				...clause5CarriedOf(clause5Row),
				...termPropertiesOf({ clause8Row, namespaceIriByPrefix, tableNumber: classClause8 }),
				sourceTables: sourceTablesText(classClause5, classClause8),
				...erratumPropertiesOf(erratumIdList),
			},
			origin,
		});
		kit.addEdge({ edgeType: EDGE_TYPES.HAS_CLASS, fromStableId: kit.rootStableId, toStableId: classStableId, edgeContext: `root->${className}` });
		classStableIdByName[className] = classStableId;
	});

	// 2. the properties, class by class
	const propertyStableIdByOwner = {};
	sourceProfile.propertyTablePairList.forEach(({ owningClass, clause5, clause8 }) => {
		const classStableId = classStableIdByName[owningClass];
		if (classStableId === undefined) {
			throw refusal(`the profile gives Table ${clause5} to class '${owningClass}', which Table ${classClause5} does not define`, 'scdSourceProfile.json propertyTablePairList names Table 1 classes');
		}
		pairedRowListOf({ tableByNumber, clause5, clause8 }).forEach(({ clause5Row, clause8Row, erratumIdList }) => {
			const propertyAlias = clause5Row[ALIAS_PROPERTY_NAME];
			const origin = `Table ${clause5} ${clause5Row.clauseRef} '${propertyAlias}'`;
			const propertyStableId = scdIdentity.propertyStableIdOf({ classStableId, propertyAlias, origin });
			kit.makeNode({
				role: DME_ROLES.PROPERTY,
				perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[DME_ROLES.PROPERTY],
				stableId: propertyStableId,
				name: propertyAlias,
				description: clause5Row[DESCRIPTION_PROPERTY_NAME],
				structural: { parentId: classStableId, path: `${owningClass}${PATH_SEPARATOR}${propertyAlias}`, owningName: owningClass },
				carriedProperties: {
					...clause5CarriedOf(clause5Row),
					...termPropertiesOf({ clause8Row, namespaceIriByPrefix, tableNumber: clause8 }),
					sourceTables: sourceTablesText(clause5, clause8),
					...erratumPropertiesOf(erratumIdList),
				},
				origin,
			});
			kit.addEdge({ edgeType: EDGE_TYPES.HAS_PROPERTY, fromStableId: classStableId, toStableId: propertyStableId, edgeContext: `${owningClass}->${propertyAlias}` });
			propertyStableIdByOwner[`${owningClass}/${propertyAlias}`] = propertyStableId;
		});
	});

	// 3. the two option sets and their values
	sourceProfile.optionSetList.forEach(({ owningClass, propertyAlias, clause5, clause8, clauseRef, schemeIriAnnotationPatternSource }) => {
		const propertyStableId = propertyStableIdByOwner[`${owningClass}/${propertyAlias}`];
		if (propertyStableId === undefined) {
			throw refusal(`the profile gives the option set of Tables ${clause5} and ${clause8} to '${owningClass}/${propertyAlias}', which no property table defines`, 'scdSourceProfile.json optionSetList names a forged property');
		}
		const pairedRowList = pairedRowListOf({ tableByNumber, clause5, clause8 });
		const schemeIriList = schemeIriAnnotationPatternSource === null ? [] : pairedRowList.map(({ clause8Row }) => {
			const annotationMatch = clause8Row.scdAnnotation.match(new RegExp(schemeIriAnnotationPatternSource));
			if (annotationMatch === null) {
				throw refusal(`Table ${clause8} '${clause8Row.alias}' SCD annotation ${JSON.stringify(clause8Row.scdAnnotation)} does not state its scheme by the declared pattern`, 'scdSourceProfile.json optionSetList schemeIriAnnotationPatternSource');
			}
			return annotationMatch[1];
		});
		const distinctSchemeIriList = schemeIriList.filter((schemeIri, iriIndex) => schemeIriList.indexOf(schemeIri) === iriIndex);
		if (distinctSchemeIriList.length > 1) {
			throw refusal(`the values of Table ${clause8} name ${distinctSchemeIriList.length} different schemes: ${distinctSchemeIriList.join(', ')}`, 'one concept scheme per option set');
		}
		const optionSetName = tableByNumber[clause5].caption;
		const optionSetStableId = scdIdentity.optionSetStableIdOf({ propertyStableId });
		kit.makeNode({
			role: DME_ROLES.OPTION_SET,
			perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[DME_ROLES.OPTION_SET],
			stableId: optionSetStableId,
			name: optionSetName,
			structural: { parentId: propertyStableId, path: `${owningClass}${PATH_SEPARATOR}${propertyAlias}${PATH_SEPARATOR}vocab`, owningName: owningClass },
			carriedProperties: {
				clauseRef,
				sourceTables: sourceTablesText(clause5, clause8),
				...(distinctSchemeIriList.length === 1 ? { schemeIri: distinctSchemeIriList[0] } : {}),
			},
			origin: `Tables ${clause5} and ${clause8}`,
		});
		kit.addEdge({ edgeType: EDGE_TYPES.HAS_OPTION_SET, fromStableId: propertyStableId, toStableId: optionSetStableId, edgeContext: `${propertyAlias}->vocab` });
		pairedRowList.forEach(({ clause5Row, clause8Row, erratumIdList }) => {
			const valueAlias = clause5Row[ALIAS_PROPERTY_NAME];
			const origin = `Table ${clause5} value '${valueAlias}'`;
			kit.emitOptionValue({
				optionSetStableId,
				optionValueStableId: scdIdentity.optionValueStableIdOf({ optionSetStableId, valueAlias, origin }),
				perStandardLabel: PER_STANDARD_LABEL_BY_ROLE[DME_ROLES.OPTION_VALUE],
				name: valueAlias,
				description: clause5Row[DESCRIPTION_PROPERTY_NAME],
				path: `${owningClass}${PATH_SEPARATOR}${propertyAlias}${PATH_SEPARATOR}vocab${PATH_SEPARATOR}${valueAlias}`,
				owningName: optionSetName,
				carriedProperties: {
					clauseRef,
					...clause5CarriedOf({ ...clause5Row, clauseRef: undefined }),
					...termPropertiesOf({ clause8Row, namespaceIriByPrefix, tableNumber: clause8 }),
					sourceTables: sourceTablesText(clause5, clause8),
					...erratumPropertiesOf(erratumIdList),
				},
				origin,
			});
		});
	});

	return { nodes: kit.nodes, edges: kit.edges, stats: kit.stats };
};

module.exports = { emitContractGraph, PER_STANDARD_LABEL_BY_ROLE, moduleName };
