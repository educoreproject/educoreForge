'use strict';

// shapeSlice.js — the view lines one Phase 1b shape is run on: only the terms that shape uses (turtleFacts usedByShapeList),
// written by the three exporters over only the row families the shape reads. Which families a shape reads is DATA
// (rowFamilyListByShape); a shape with no entry is refused by name. PURE and synchronous.
//
//   sliceLinesOf({ shapeCurie, viewRules, turtleFacts, standardVersionBySourceKey, rowListByFamily })
//     → { lineList, refusalList, refusalListByFamily, rowCountByFamily } | { error }
//   rowListByFamily: { meaning: [meaningRow], claim: [claimRow], element: [elementRow], allElement: [elementRow], graphClue: [graphClueRow] };
//   (element: the elements two shapes need by name; allElement: every element, for edc:ElementShape) a family the shape reads must be
//   present. refusalList carries every refused row's refusal text; the caller decides which are explained (not producible).

const path = require('path');
const { makeMeaningExporter } = require(path.join(__dirname, 'meaningExporter'));
const { makeClaimExporter } = require(path.join(__dirname, 'claimExporter'));
const { makeElementExporter } = require(path.join(__dirname, 'elementExporter'));
const { makeGraphClueExporter } = require(path.join(__dirname, 'graphClueExporter'));

const rowFamilyListByShape = {
	'edc:ExternalReferenceShape': ['claim', 'element'],
	'edc:ProvenanceTierShape': ['claim'],
	'edc:PublisherClaimShape': ['claim'],
	'edc:CitationSubjectShape': ['claim'],
	'edc:DenormalizedPropertyNameShape': ['meaning', 'element'],
	'edc:JudgmentOneRelationShape': ['claim'],
	'edc:GraphClueShape': ['graphClue'],
	'edc:ElementShape': ['allElement'],
};

// the families whose rows are a whole population, so a refusal count there is held to the view rule's exact expectation
// (expectedLeftOut<Claim|Element>CountByGraph); refusals in any other family must still be named, but have no expected count
const expectationRowFamilyByFamily = { claim: 'claim', allElement: 'element' };

const exporterMakerByFamily = {
	meaning: { make: makeMeaningExporter, linesOf: (exporter, oneRow) => exporter.meaningLinesOf(oneRow) },
	claim: { make: makeClaimExporter, linesOf: (exporter, oneRow) => exporter.claimLinesOf(oneRow) },
	element: { make: makeElementExporter, linesOf: (exporter, oneRow) => exporter.elementLinesOf(oneRow) },
	allElement: { make: makeElementExporter, linesOf: (exporter, oneRow) => exporter.elementLinesOf(oneRow) },
	graphClue: { make: makeGraphClueExporter, linesOf: (exporter, oneRow) => exporter.graphClueLinesOf(oneRow) },
};

const sliceLinesOf = ({ shapeCurie, viewRules, turtleFacts, standardVersionBySourceKey, rowListByFamily } = {}) => {
	const familyList = rowFamilyListByShape[shapeCurie];
	if (familyList === undefined) {
		return { error: `shapeSlice REFUSED: no row families are named for ${JSON.stringify(shapeCurie)}` };
	}
	const absentFamily = familyList.find((familyName) => !rowListByFamily || !Array.isArray(rowListByFamily[familyName]));
	if (absentFamily !== undefined) {
		return { error: `shapeSlice REFUSED: ${shapeCurie} reads ${absentFamily} rows and none were given` };
	}
	const termCurieSet = new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1).map((oneTerm) => oneTerm.term));
	const lineList = [];
	const refusalList = [];
	const refusalListByFamily = {};
	const rowCountByFamily = {};
	for (const familyName of familyList) {
		const exporter = exporterMakerByFamily[familyName].make({ viewRules, turtleFacts, standardVersionBySourceKey, termCurieSet });
		if (exporter.error) {
			return { error: exporter.error };
		}
		rowListByFamily[familyName].forEach((oneRow) => {
			const made = exporterMakerByFamily[familyName].linesOf(exporter, oneRow);
			made.lineList.forEach((lineText) => lineList.push(lineText));
			made.refusalList.forEach((refusalText) => {
				refusalList.push(refusalText);
				refusalListByFamily[familyName] = (refusalListByFamily[familyName] || []).concat([refusalText]);
			});
		});
		rowCountByFamily[familyName] = rowListByFamily[familyName].length;
	}
	return { lineList, refusalList, refusalListByFamily, rowCountByFamily };
};

module.exports = { sliceLinesOf, rowFamilyListByShape, expectationRowFamilyByFamily };
