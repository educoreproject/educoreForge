'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdWalk.js — the H3 walk for the SCD forge bundle (odite P1; DESIGN-scdForge-113026.md as amended by AMENDMENT 1). PURE.
//
// TWO STAGES, so that nothing here throws as control flow (AMENDMENT 1 item 9, supervisor ruling B):
//   graphPlanOf      reads the loader's verbatim cells and the snapshot's profile and returns the whole graph as a PLAN (node and
//                    edge specifications), or the first problem as text. Every rule is a pure check returning text; nothing throws.
//   emitContractGraph  refuses ONCE, at its boundary, if the plan names a problem (a thrown named Error is the framework's one
//                    sanctioned refusal channel for the pure layer, under its one adapter: SPEC §3.3, Profile §2.2), else mints the
//                    plan through the kit.
//
// THE MODEL (identity: lib/scdIdentity.js):
//   DmeSupport      one per Table 11 row (the namespace table), carried verbatim                         HAS_SUPPORT from the root
//   DmeClass        one per Table 1 row, joined to its Table 12 row                                    HAS_CLASS from the root
//   DmeProperty     one per row of a class's property table (2, 3, 4, 6, 8, 9) and its Clause 8 row     HAS_PROPERTY from its class
//   DmeOptionSet    associationType (Tables 5 + 16) and method (Tables 7 + 18), on their property         HAS_OPTION_SET
//   DmeOptionValue  one per row of the set's tables                                                      HAS_VALUE (kit.emitOptionValue)
//   REFERENCES      each term node -> the namespace node its Namespace cell names (locator termNamespace)
//
// THE RULES (each a problem by name, never a repair): Clause 5 / Clause 8 parity (same aliases, same order); one IRI per alias and one
// alias per IRI (8.1); a Namespace cell is a Table 11 prefix and the IRI starts with that prefix's IRI; an SCD term's IRI is its namespace
// IRI plus its alias, a concept's under vocab/ (8.2 a); the no-IRI text stands in both IRI and Namespace or in neither. The errata rules are the loader's.
// CARRIED VERBATIM, cell for cell: an empty cell as '', an erratum-absent cell not at all. Nothing is derived from prose (AMENDMENT 1
// items 4, 5): no CURIE, no scheme IRI, no clauseRef the source does not state. A definition's "See NOTE n" is answered by carrying
// that NOTE's text (referencedNotes), so the description never points at text the graph lacks (item 7).

const path = require('path');
const { DME_ROLES, EDGE_TYPES } = require(path.join(__dirname, '..', '..', '..', 'lib', 'vocabulary', 'vocabulary'));
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));
const scdIdentity = require('./scdIdentity');

const PER_STANDARD_LABEL_BY_ROLE = Object.freeze({
	[DME_ROLES.CLASS]: 'ScdClass',
	[DME_ROLES.PROPERTY]: 'ScdProperty',
	[DME_ROLES.OPTION_SET]: 'ScdOptionSet',
	[DME_ROLES.OPTION_VALUE]: 'ScdOptionValue',
	[DME_ROLES.SUPPORT]: 'ScdNamespace',
});
const ALIAS_PROPERTY_NAME = 'alias';
const DESCRIPTION_PROPERTY_NAME = 'description';
// the Clause 5 cells carried as their own properties (alias becomes name, Definition becomes description)
const CLAUSE5_CARRIED_PROPERTY_NAME_LIST = Object.freeze(['clauseRef', 'rangeIncludes', 'ordinality', 'cardinality', 'domain']);
const TERM_NAMESPACE_LOCATOR = 'termNamespace';
const PATH_SEPARATOR = '.';
const NOTE_NUMBER_REGEX = /NOTE (\d+)/g;

// graphPlanOf — the plan of one loaded snapshot: { nodeSpecList, edgeSpecList } | { problemText }
const graphPlanOf = ({ loaded, rootStableId }) => {
	const { tableByNumber, sourceProfile } = loaded;
	const columnPropertyNameByHeader = sourceProfile.columnPropertyNameByHeader;
	const noIriCellText = sourceProfile.noIriCellText;
	const noteReferenceRegex = new RegExp(sourceProfile.noteReferencePatternSource);
	const nodeSpecList = [];
	const edgeSpecList = [];

	// cellsByPropertyName — one row's present cells under their carried property names: { cells } | { problemText }
	const cellsByPropertyName = (oneRow) => {
		const unnamedHeader = Object.keys(oneRow.cellByHeader).find((oneHeader) => columnPropertyNameByHeader[oneHeader] === undefined);
		if (unnamedHeader !== undefined) {
			return { problemText: `header '${unnamedHeader}' (line ${oneRow.lineNumber}) has no carried property name in the profile's columnPropertyNameByHeader` };
		}
		return { cells: Object.keys(oneRow.cellByHeader).reduce((byName, oneHeader) => ({ ...byName, [columnPropertyNameByHeader[oneHeader]]: oneRow.cellByHeader[oneHeader] }), {}) };
	};
	// tableCellsOf — a table's rows as { cells, lineNumber, erratumIdList }: { rowList } | { problemText }
	const tableCellsOf = (tableNumber) => {
		const rowList = [];
		for (let rowIndex = 0; rowIndex < tableByNumber[tableNumber].rowList.length; rowIndex++) {
			const oneRow = tableByNumber[tableNumber].rowList[rowIndex];
			const named = cellsByPropertyName(oneRow);
			if (named.problemText !== undefined) {
				return named;
			}
			rowList.push({ cells: named.cells, lineNumber: oneRow.lineNumber, erratumIdList: oneRow.erratumIdList });
		}
		return { rowList };
	};
	// pairedRowsOf — a Clause 5 table and its Clause 8 table, row by row (the parity rule): { pairList } | { problemText }
	const pairedRowsOf = ({ clause5, clause8 }) => {
		const clause5Read = tableCellsOf(clause5);
		const clause8Read = tableCellsOf(clause8);
		if (clause5Read.problemText !== undefined || clause8Read.problemText !== undefined) {
			return clause5Read.problemText !== undefined ? clause5Read : clause8Read;
		}
		const clause5AliasList = clause5Read.rowList.map((oneRow) => oneRow.cells[ALIAS_PROPERTY_NAME]);
		const clause8AliasList = clause8Read.rowList.map((oneRow) => oneRow.cells[ALIAS_PROPERTY_NAME]);
		if (clause5AliasList.join('|') !== clause8AliasList.join('|')) {
			const onlyInClause5 = clause5AliasList.filter((oneAlias) => clause8AliasList.indexOf(oneAlias) === -1);
			const onlyInClause8 = clause8AliasList.filter((oneAlias) => clause5AliasList.indexOf(oneAlias) === -1);
			return { problemText: `Clause 5 Table ${clause5} and Clause 8 Table ${clause8} do not name the same aliases in the same order (only in Table ${clause5}: ${JSON.stringify(onlyInClause5)}; only in Table ${clause8}: ${JSON.stringify(onlyInClause8)}); the standard repeats Tables 1 to 9 as Tables 12 to 20 (8.1), so this is a source fault, reported, never repaired` };
		}
		return { pairList: clause5Read.rowList.map((clause5Row, rowIndex) => ({ clause5Row, clause8Row: clause8Read.rowList[rowIndex], erratumIdList: clause5Row.erratumIdList.concat(clause8Read.rowList[rowIndex].erratumIdList) })) };
	};

	// the namespace table (Table 11), first: every term refers to one of its rows
	const namespaceRead = tableCellsOf(sourceProfile.namespaceTableNumber);
	if (namespaceRead.problemText !== undefined) {
		return namespaceRead;
	}
	const namespaceByPrefix = {};
	// the Table 11 NOTEs the profile attaches to namespace nodes (critique pass 2, F6), verbatim, one per line, in NOTE order
	const namespaceNoteByNumber = tableByNumber[sourceProfile.namespaceTableNumber].noteByNumber;
	const attachedNamespaceNotesOf = (namespacePrefix) => {
		const noteLineList = sourceProfile.namespaceNoteAttachmentList
			.filter((oneAttachment) => oneAttachment.prefixList.indexOf(namespacePrefix) !== -1 && namespaceNoteByNumber[oneAttachment.noteNumber] !== undefined)
			.map((oneAttachment) => `NOTE ${oneAttachment.noteNumber}—${namespaceNoteByNumber[oneAttachment.noteNumber]}`);
		return noteLineList.length === 0 ? {} : { referencedNotes: noteLineList.join('\n') };
	};
	const missingAttachment = sourceProfile.namespaceNoteAttachmentList.find((oneAttachment) => namespaceNoteByNumber[oneAttachment.noteNumber] === undefined);
	if (missingAttachment !== undefined) {
		return { problemText: `the profile attaches Table ${sourceProfile.namespaceTableNumber} NOTE ${missingAttachment.noteNumber} to namespace nodes, but the table states no such NOTE` };
	}
	for (let rowIndex = 0; rowIndex < namespaceRead.rowList.length; rowIndex++) {
		const { cells } = namespaceRead.rowList[rowIndex];
		const namespacePrefix = cells.termNamespace;
		if (namespaceByPrefix[namespacePrefix] !== undefined) {
			return { problemText: `Table ${sourceProfile.namespaceTableNumber} lists namespace '${namespacePrefix}' twice` };
		}
		const minted = scdIdentity.namespaceStableIdOf({ namespacePrefix, origin: `Table ${sourceProfile.namespaceTableNumber} row '${namespacePrefix}'` });
		if (minted.problemText !== undefined) {
			return minted;
		}
		namespaceByPrefix[namespacePrefix] = { stableId: minted.stableId, namespaceIri: cells.namespaceIri };
		nodeSpecList.push({
			role: DME_ROLES.SUPPORT,
			stableId: minted.stableId,
			name: namespacePrefix,
			structural: { parentId: rootStableId, path: `namespace${PATH_SEPARATOR}${namespacePrefix}` },
			carriedProperties: { namespaceIri: cells.namespaceIri, namespaceStandard: cells.namespaceStandard, ...attachedNamespaceNotesOf(namespacePrefix), sourceTables: `Table ${sourceProfile.namespaceTableNumber}` },
			origin: `Table ${sourceProfile.namespaceTableNumber} row '${namespacePrefix}'`,
		});
		edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_SUPPORT, fromStableId: rootStableId, toStableId: minted.stableId, edgeContext: `root->namespace:${namespacePrefix}` });
	}

	// termOf — a Clause 8 row's term cells and its namespace node: { termProperties, namespaceStableId? } | { problemText }
	const termOf = ({ clause8Row, tableNumber }) => {
		const { termIri, termNamespace, termDescription, scdAnnotation, alias } = clause8Row;
		const describedCells = { termDescription, scdAnnotation };
		if (termIri === noIriCellText || termNamespace === noIriCellText) {
			return termIri === termNamespace
				? { termProperties: describedCells }
				: { problemText: `Table ${tableNumber} '${alias}' has IRI ${JSON.stringify(termIri)} and Namespace ${JSON.stringify(termNamespace)}: a row with no term IRI (8.1: the id rows) has the no-IRI text in both cells` };
		}
		const namespace = namespaceByPrefix[termNamespace];
		if (namespace === undefined) {
			return { problemText: `Table ${tableNumber} '${alias}' names namespace '${termNamespace}', which Table ${sourceProfile.namespaceTableNumber} does not list` };
		}
		if (!termIri.startsWith(namespace.namespaceIri) || termIri.length === namespace.namespaceIri.length) {
			return { problemText: `Table ${tableNumber} '${alias}' IRI ${termIri} is not a term under its namespace '${termNamespace}' (Table ${sourceProfile.namespaceTableNumber}: ${namespace.namespaceIri})` };
		}
		const ownRule = sourceProfile.ownTermIriRule;
		const isOwnTermIri = termNamespace !== ownRule.prefix
			|| termIri === `${namespace.namespaceIri}${alias}`
			|| (termIri.startsWith(`${namespace.namespaceIri}${ownRule.vocabularySegment}`) && termIri.endsWith(`/${alias}`));
		if (!isOwnTermIri) {
			return { problemText: `Table ${tableNumber} '${alias}' IRI ${termIri} breaks 8.2 a): a term defined by SCD is its namespace IRI followed by its alias (a concept: under ${ownRule.vocabularySegment}, ending with its alias)` };
		}
		return { termProperties: { termIri, termNamespace, ...describedCells }, namespaceStableId: namespace.stableId };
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
	const clause5CarriedOf = (clause5Cells) => CLAUSE5_CARRIED_PROPERTY_NAME_LIST
		.filter((propertyName) => clause5Cells[propertyName] !== undefined)
		.reduce((carried, propertyName) => ({ ...carried, [propertyName]: clause5Cells[propertyName] }), {});
	const erratumPropertiesOf = (erratumIdList) => {
		const distinctIdList = erratumIdList.filter((erratumId, idIndex) => erratumIdList.indexOf(erratumId) === idIndex);
		return distinctIdList.length === 0 ? {} : { sourceErratum: distinctIdList.join(',') };
	};
	// termNodeSpecOf — one paired row as a node specification and its namespace edge: { nodeSpec, namespaceEdgeSpec? } | { problemText }
	const termNodeSpecOf = ({ role, stableId, pairedRow, clause5, clause8, structural, origin, extraCarried }) => {
		const term = termOf({ clause8Row: pairedRow.clause8Row.cells, tableNumber: clause8 });
		if (term.problemText !== undefined) {
			return term;
		}
		const definitionText = pairedRow.clause5Row.cells[DESCRIPTION_PROPERTY_NAME];
		return {
			nodeSpec: {
				role,
				stableId,
				name: pairedRow.clause5Row.cells[ALIAS_PROPERTY_NAME],
				description: definitionText,
				structural,
				carriedProperties: {
					...clause5CarriedOf(pairedRow.clause5Row.cells),
					...term.termProperties,
					...referencedNotesOf({ definitionText, tableNumber: clause5 }),
					sourceTables: `Table ${clause5}, Table ${clause8}`,
					...erratumPropertiesOf(pairedRow.erratumIdList),
					...extraCarried,
				},
				origin,
			},
			namespaceEdgeSpec: term.namespaceStableId === undefined ? undefined : { edgeType: EDGE_TYPES.REFERENCES, fromStableId: stableId, toStableId: term.namespaceStableId, edgeContext: `${stableId}->namespace`, edgeProperties: { locator: TERM_NAMESPACE_LOCATOR } },
		};
	};
	const pushTermNode = (specRead) => {
		nodeSpecList.push(specRead.nodeSpec);
		if (specRead.namespaceEdgeSpec !== undefined) {
			edgeSpecList.push(specRead.namespaceEdgeSpec);
		}
	};

	// 8.1: one IRI per alias across every Clause 8 table, one alias per IRI
	const iriByAlias = {};
	const aliasByIri = {};
	const clause8TableNumberList = sourceProfile.tableList.filter((oneTable) => oneTable.tableKind === 'clause8Term').map((oneTable) => oneTable.tableNumber);
	for (let tableIndex = 0; tableIndex < clause8TableNumberList.length; tableIndex++) {
		const clause8Read = tableCellsOf(clause8TableNumberList[tableIndex]);
		if (clause8Read.problemText !== undefined) {
			return clause8Read;
		}
		let inconsistentRow;
		for (let rowIndex = 0; rowIndex < clause8Read.rowList.length && inconsistentRow === undefined; rowIndex++) {
			const { cells } = clause8Read.rowList[rowIndex];
			const isAliasConflict = iriByAlias[cells.alias] !== undefined && iriByAlias[cells.alias] !== cells.termIri;
			const isIriConflict = cells.termIri !== noIriCellText && aliasByIri[cells.termIri] !== undefined && aliasByIri[cells.termIri] !== cells.alias;
			if (isAliasConflict || isIriConflict) {
				inconsistentRow = clause8Read.rowList[rowIndex];
			}
			iriByAlias[cells.alias] = cells.termIri;
			aliasByIri[cells.termIri] = cells.alias;
		}
		if (inconsistentRow !== undefined) {
			return { problemText: `Table ${clause8TableNumberList[tableIndex]} '${inconsistentRow.cells.alias}' (${inconsistentRow.cells.termIri}) breaks 8.1: an alias has one IRI in every class, and one IRI names one alias` };
		}
	}

	// the classes
	const classStableIdByName = {};
	const { clause5: classClause5, clause8: classClause8 } = sourceProfile.classTablePair;
	const classPairs = pairedRowsOf({ clause5: classClause5, clause8: classClause8 });
	if (classPairs.problemText !== undefined) {
		return classPairs;
	}
	for (let pairIndex = 0; pairIndex < classPairs.pairList.length; pairIndex++) {
		const pairedRow = classPairs.pairList[pairIndex];
		const className = pairedRow.clause5Row.cells[ALIAS_PROPERTY_NAME];
		const origin = `Table ${classClause5} class '${className}'`;
		const minted = scdIdentity.classStableIdOf({ className, origin });
		if (minted.problemText !== undefined) {
			return minted;
		}
		const specRead = termNodeSpecOf({ role: DME_ROLES.CLASS, stableId: minted.stableId, pairedRow, clause5: classClause5, clause8: classClause8, structural: { parentId: rootStableId, path: className }, origin, extraCarried: {} });
		if (specRead.problemText !== undefined) {
			return specRead;
		}
		pushTermNode(specRead);
		edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_CLASS, fromStableId: rootStableId, toStableId: minted.stableId, edgeContext: `root->${className}` });
		classStableIdByName[className] = minted.stableId;
	}

	// the properties, class by class
	const propertyStableIdByOwner = {};
	for (let tableIndex = 0; tableIndex < sourceProfile.propertyTablePairList.length; tableIndex++) {
		const { owningClass, clause5, clause8 } = sourceProfile.propertyTablePairList[tableIndex];
		const classStableId = classStableIdByName[owningClass];
		if (classStableId === undefined) {
			return { problemText: `the profile gives Table ${clause5} to class '${owningClass}', which Table ${classClause5} does not define` };
		}
		const propertyPairs = pairedRowsOf({ clause5, clause8 });
		if (propertyPairs.problemText !== undefined) {
			return propertyPairs;
		}
		for (let pairIndex = 0; pairIndex < propertyPairs.pairList.length; pairIndex++) {
			const pairedRow = propertyPairs.pairList[pairIndex];
			const propertyAlias = pairedRow.clause5Row.cells[ALIAS_PROPERTY_NAME];
			const origin = `Table ${clause5} ${pairedRow.clause5Row.cells.clauseRef} '${propertyAlias}'`;
			const minted = scdIdentity.propertyStableIdOf({ classStableId, propertyAlias, origin });
			if (minted.problemText !== undefined) {
				return minted;
			}
			const specRead = termNodeSpecOf({ role: DME_ROLES.PROPERTY, stableId: minted.stableId, pairedRow, clause5, clause8, structural: { parentId: classStableId, path: `${owningClass}${PATH_SEPARATOR}${propertyAlias}`, owningName: owningClass }, origin, extraCarried: {} });
			if (specRead.problemText !== undefined) {
				return specRead;
			}
			pushTermNode(specRead);
			edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_PROPERTY, fromStableId: classStableId, toStableId: minted.stableId, edgeContext: `${owningClass}->${propertyAlias}` });
			propertyStableIdByOwner[`${owningClass}/${propertyAlias}`] = minted.stableId;
		}
	}

	// the two option sets and their values
	for (let setIndex = 0; setIndex < sourceProfile.optionSetList.length; setIndex++) {
		const { owningClass, propertyAlias, clause5, clause8 } = sourceProfile.optionSetList[setIndex];
		const propertyStableId = propertyStableIdByOwner[`${owningClass}/${propertyAlias}`];
		if (propertyStableId === undefined) {
			return { problemText: `the profile gives the option set of Tables ${clause5} and ${clause8} to '${owningClass}/${propertyAlias}', which no property table defines` };
		}
		const valuePairs = pairedRowsOf({ clause5, clause8 });
		if (valuePairs.problemText !== undefined) {
			return valuePairs;
		}
		const optionSetName = tableByNumber[clause5].caption;
		const optionSetStableId = scdIdentity.optionSetStableIdOf({ propertyStableId }).stableId;
		const setPath = `${owningClass}${PATH_SEPARATOR}${propertyAlias}${PATH_SEPARATOR}vocab`;
		nodeSpecList.push({
			role: DME_ROLES.OPTION_SET,
			stableId: optionSetStableId,
			name: optionSetName,
			structural: { parentId: propertyStableId, path: setPath, owningName: owningClass },
			// the heading the table sits under, verbatim (AMENDMENT 1 item 2: marked as coming from the heading, never a forge-made clauseRef)
			carriedProperties: { sectionHeading: tableByNumber[clause5].headingText, sourceTables: `Table ${clause5}, Table ${clause8}` },
			origin: `Tables ${clause5} and ${clause8}`,
		});
		edgeSpecList.push({ edgeType: EDGE_TYPES.HAS_OPTION_SET, fromStableId: propertyStableId, toStableId: optionSetStableId, edgeContext: `${propertyAlias}->vocab` });
		for (let pairIndex = 0; pairIndex < valuePairs.pairList.length; pairIndex++) {
			const pairedRow = valuePairs.pairList[pairIndex];
			const valueAlias = pairedRow.clause5Row.cells[ALIAS_PROPERTY_NAME];
			const origin = `Table ${clause5} value '${valueAlias}'`;
			const minted = scdIdentity.optionValueStableIdOf({ optionSetStableId, valueAlias, origin });
			if (minted.problemText !== undefined) {
				return minted;
			}
			const specRead = termNodeSpecOf({ role: DME_ROLES.OPTION_VALUE, stableId: minted.stableId, pairedRow, clause5, clause8, structural: { parentId: optionSetStableId, path: `${setPath}${PATH_SEPARATOR}${valueAlias}`, owningName: optionSetName }, origin, extraCarried: {} });
			if (specRead.problemText !== undefined) {
				return specRead;
			}
			pushTermNode({ ...specRead, nodeSpec: { ...specRead.nodeSpec, optionSetStableId } });
		}
	}

	return { nodeSpecList, edgeSpecList };
};

// emitContractGraph — the H3 walk: the plan, refused once at this boundary if it names a problem, else minted through the kit.
// WHY A THROW HERE (AMENDMENT 1 item 9, AMENDMENT 2 item 4): the hook contract is synchronous and offers no error channel.
// emitContractGraph has arity 1 and must RETURN { nodes, edges, stats } (lib/forge-framework/standardHookContract.js); its
// declared refusal path is a thrown named Error, which the framework's one adapter (forge-framework.js, STEP 5) turns into the
// forge callback's error string (SPEC-forgeFramework-v1 §3.3; Profile §2.2). This is that single, terminal refusal, not control flow.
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
