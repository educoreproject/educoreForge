'use strict';

// graph-view.js — the graph's RDF view, built from the ontology's own Turtle (ontology forge Phase 5: the Phase 1 spike's rule
// made a module). README.md is the normative statement of the rule in words.
//
//   loadViewRule({ ontologyTurtleText, shapesTurtleText }) → { refusalText } | { viewRule }
//       pure, synchronous. Reads the Turtle through lib/turtle-reader, the module's annotationVocabulary.json, and the
//       supplement for the ontology's owl:versionIRI (viewRuleSupplement-<version>.json) when there is one.
//   ruleSummaryOf(viewRule) → { rowCount, readWhollyFromTurtleCount, supplementedRowList, globalSupplementFactList, ... }
//   rowFamilyListFor({ shapeCurieList }) → { refusalText } | { familyNameList }       which rows a slice is written from
//   prepareExport({ viewRule }) → { refusalText } | { graphNames, graphStatements }     the graph's names and statements
//   readGraphFacts / readRowFamily                                                      lib/graphFamilies.js (callback)
//   sliceOf({ viewRule, graphNames, graphFacts, shapeCurieList, rowListByFamily })
//       → { refusalText } | { lineList, leftOutList, unexplainedRefusalList, rowCountByFamily }   pure, synchronous
//   exportShapeSlice({ viewRule, shapeCurieList, queryFunction, pageRowLimit, identitySampleSize }, callback)
//       the whole road for one slice: graph facts, the families it needs, the slice. callback(errorText, slice)
//
// A row the address scheme refuses is LEFT OUT, named by its case (leftOutCaseList.json) with the reason; a refusal no case
// names is UNEXPLAINED. sliceOf returns both; exportShapeSlice fails on any unexplained refusal.

const fs = require('fs');
const path = require('path');
const { ontologyFactsOf } = require('./lib/ontologyFacts');
const { viewRuleOf } = require('./lib/viewRule');
const { makeViewAddress } = require('./lib/viewAddress');
const { graphNamesOf, makeGraphStatements } = require('./lib/graphStatements');
const { makeRowExporters } = require('./lib/rowExporters');
const { readGraphFacts, readRowFamily } = require('./lib/graphFamilies');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const readJsonOf = (fileName) => JSON.parse(fs.readFileSync(path.join(__dirname, fileName), 'utf8'));
const ANNOTATION_VOCABULARY = readJsonOf('annotationVocabulary.json');
const EXPORT_PLAN = readJsonOf('exportPlan.json');
const LEFT_OUT_CASE_LIST = readJsonOf('leftOutCaseList.json').leftOutCaseList;
// the order families are read and written in: meanings before the sample drawn from them
const FAMILY_ORDER_LIST = Object.freeze(['hub', 'meaning', 'identitySampleMeaning', 'claim', 'namedElement', 'allElement', 'graphClue']);

const supplementFileNameOf = (versionIri) => `viewRuleSupplement-${versionIri.split('/').pop()}.json`;

const loadViewRule = ({ ontologyTurtleText, shapesTurtleText } = {}) => {
	const ontologyFacts = ontologyFactsOf({ ontologyTurtleText, shapesTurtleText });
	if (ontologyFacts.refusalText) {
		return ontologyFacts;
	}
	const supplementFilePath = path.join(__dirname, supplementFileNameOf(ontologyFacts.versionIri));
	const supplement = fs.existsSync(supplementFilePath) ? JSON.parse(fs.readFileSync(supplementFilePath, 'utf8')) : null;
	const viewRule = viewRuleOf({ ontologyFacts, annotationVocabulary: ANNOTATION_VOCABULARY, supplement });
	return viewRule.refusalText ? viewRule : { viewRule };
};

const ruleSummaryOf = (viewRule) => viewRule.summary;

const leftOutCaseRefusalOf = (caseList) => {
	const ambiguous = caseList.find((oneCase) => typeof oneCase.stableIdPrefix !== 'string' && caseList.some((otherCase) => otherCase !== oneCase && otherCase.refusalPattern === oneCase.refusalPattern));
	return ambiguous ? `graph-view REFUSED: left-out case ${ambiguous.caseName} shares its refusalPattern with another and has no stableIdPrefix to tell them apart` : undefined;
};
const leftOutCaseOf = (oneRefusal) => LEFT_OUT_CASE_LIST.find((oneCase) => oneRefusal.refusalText.indexOf(oneCase.refusalPattern) !== -1 && (typeof oneCase.stableIdPrefix !== 'string' || (typeof oneRefusal.elementStableId === 'string' && oneRefusal.elementStableId.indexOf(oneCase.stableIdPrefix) === 0)));

const rowFamilyListFor = ({ shapeCurieList } = {}) => {
	if (!Array.isArray(shapeCurieList) || shapeCurieList.length === 0) {
		return { refusalText: 'graph-view REFUSED: shapeCurieList is required (one or more shapes)' };
	}
	const unplanned = shapeCurieList.find((shapeCurie) => EXPORT_PLAN.rowFamilyListByShapeCurie[shapeCurie] === undefined);
	if (unplanned !== undefined) {
		return { refusalText: `graph-view REFUSED: exportPlan.json names no row families for ${unplanned}` };
	}
	const familySet = new Set(shapeCurieList.reduce((soFar, shapeCurie) => soFar.concat(EXPORT_PLAN.rowFamilyListByShapeCurie[shapeCurie]), []));
	return { familyNameList: FAMILY_ORDER_LIST.filter((familyName) => familySet.has(familyName)) };
};

const prepareExport = ({ viewRule } = {}) => {
	const caseRefusal = leftOutCaseRefusalOf(LEFT_OUT_CASE_LIST);
	if (caseRefusal) {
		return { refusalText: caseRefusal };
	}
	const graphNames = graphNamesOf({ viewRule, exportPlan: EXPORT_PLAN });
	if (graphNames.refusalText) {
		return graphNames;
	}
	return { graphNames, graphStatements: makeGraphStatements({ graphNames }) };
};

// the exporter that writes each family's rows
const linesOfFamily = Object.freeze({
	hub: (exporters) => () => exporters.hubLinesOf(),
	meaning: (exporters) => exporters.meaningLinesOf,
	identitySampleMeaning: (exporters) => exporters.meaningLinesOf,
	claim: (exporters) => exporters.claimLinesOf,
	namedElement: (exporters) => exporters.elementLinesOf,
	allElement: (exporters) => exporters.elementLinesOf,
	graphClue: (exporters) => exporters.graphClueLinesOf,
});

const sliceOf = ({ viewRule, graphNames, graphFacts, shapeCurieList, rowListByFamily } = {}) => {
	const families = rowFamilyListFor({ shapeCurieList });
	if (families.refusalText) {
		return families;
	}
	const unknownShape = shapeCurieList.find((shapeCurie) => viewRule.activeShapeIriList.indexOf(viewRule.iriOf(shapeCurie)) === -1);
	if (unknownShape !== undefined) {
		return { refusalText: `graph-view REFUSED: ${unknownShape} is no active shape of this ontology` };
	}
	const shapeIriList = shapeCurieList.map(viewRule.iriOf);
	const termIriSet = new Set(viewRule.termUseList.filter((oneUse) => oneUse.usedByShapeIriList.some((shapeIri) => shapeIriList.indexOf(shapeIri) !== -1)).map((oneUse) => oneUse.iri));
	const exporters = makeRowExporters({ viewRule, graphNames, viewAddress: makeViewAddress({ viewRule }), standardVersionBySourceKey: graphFacts.standardVersionBySourceKey, hubRowList: graphFacts.hubRowList, termIriSet });
	if (exporters.error) {
		return { refusalText: exporters.error };
	}
	const lineList = [];
	const leftOutList = [];
	const unexplainedRefusalList = [];
	const rowCountByFamily = {};
	for (const familyName of families.familyNameList) {
		const rowList = familyName === 'hub' ? [null] : rowListByFamily[familyName];
		if (!Array.isArray(rowList)) {
			return { refusalText: `graph-view REFUSED: the slice for ${shapeCurieList.join(', ')} is written from ${familyName} rows, and none were given` };
		}
		const linesOf = linesOfFamily[familyName](exporters);
		rowList.forEach((oneRow) => {
			const made = linesOf(oneRow);
			made.lineList.forEach((lineText) => lineList.push(lineText));
			if (made.refusalList.length === 0) {
				return;
			}
			const caseList = made.refusalList.map(leftOutCaseOf);
			if (caseList.some((oneCase) => oneCase === undefined)) {
				made.refusalList.filter((oneRefusal, refusalIndex) => caseList[refusalIndex] === undefined).forEach((oneRefusal) => unexplainedRefusalList.push({ rowFamily: familyName, ...oneRefusal }));
				return;
			}
			const caseNameList = [...new Set(caseList.map((oneCase) => oneCase.caseName))];
			leftOutList.push({
				rowFamily: familyName,
				rowName: oneRow && (oneRow.assertionId || oneRow.stableId),
				caseNameList,
				reasonList: [...new Set(caseList.map((oneCase) => oneCase.reason))],
				elementList: made.refusalList.map((oneRefusal) => ({ standardName: oneRefusal.standardName, elementStableId: oneRefusal.elementStableId })),
			});
		});
		rowCountByFamily[familyName] = familyName === 'hub' ? graphFacts.hubRowList.length : rowList.length;
	}
	const leftOutCountByFamilyAndCase = {};
	leftOutList.forEach((oneLeftOut) => oneLeftOut.caseNameList.forEach((caseName) => {
		const countName = `${oneLeftOut.rowFamily}:${caseName}`;
		leftOutCountByFamilyAndCase[countName] = (leftOutCountByFamilyAndCase[countName] || 0) + 1;
	}));
	return { lineList, leftOutList, leftOutCountByFamilyAndCase, unexplainedRefusalList, rowCountByFamily };
};

const exportShapeSlice = ({ viewRule, shapeCurieList, queryFunction, pageRowLimit, identitySampleSize } = {}, callback) => {
	if (!viewRule || typeof queryFunction !== 'function') {
		return callback('graph-view REFUSED: exportShapeSlice needs viewRule and queryFunction');
	}
	const families = rowFamilyListFor({ shapeCurieList });
	const prepared = families.refusalText ? families : prepareExport({ viewRule });
	if (prepared.refusalText) {
		return callback(prepared.refusalText);
	}
	readGraphFacts({ graphStatements: prepared.graphStatements, graphNames: prepared.graphNames, queryFunction }, (factsError, graphFacts) => {
		if (factsError) {
			return callback(factsError);
		}
		const neededFamilyList = families.familyNameList.indexOf('identitySampleMeaning') !== -1 && families.familyNameList.indexOf('meaning') === -1 ? ['meaning'].concat(families.familyNameList) : families.familyNameList;
		const rowListByFamily = {};
		const readNext = (familyIndex) => {
			if (familyIndex === neededFamilyList.length) {
				const slice = sliceOf({ viewRule, graphNames: prepared.graphNames, graphFacts, shapeCurieList, rowListByFamily });
				if (slice.refusalText) {
					return callback(slice.refusalText);
				}
				if (slice.unexplainedRefusalList.length > 0) {
					return callback(`graph-view: ${slice.unexplainedRefusalList.length} refusals no left-out case names, e.g. ${JSON.stringify(slice.unexplainedRefusalList.slice(0, 3))}`);
				}
				return callback('', slice);
			}
			const familyName = neededFamilyList[familyIndex];
			readRowFamily({ familyName, graphStatements: prepared.graphStatements, graphNames: prepared.graphNames, graphFacts, queryFunction, pageRowLimit, identitySampleSize, meaningRowList: rowListByFamily.meaning }, (familyError, family) => {
				if (familyError) {
					return callback(familyError);
				}
				rowListByFamily[familyName] = family.rowList;
				readNext(familyIndex + 1);
			});
		};
		readNext(0);
	});
};

module.exports = { loadViewRule, ruleSummaryOf, rowFamilyListFor, prepareExport, readGraphFacts, readRowFamily, sliceOf, exportShapeSlice, EXPORT_PLAN, LEFT_OUT_CASE_LIST, moduleName };
