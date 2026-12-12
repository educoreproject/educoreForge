#!/usr/bin/env node
'use strict';

// test-claimExporter.js — step 7: claim edges become Assertions, bridges report derived Judgments (fixtures/claimRows.json),
// and the result runs through edc:AssertionShape, edc:BridgeShape and edc:JudgmentShape in pySHACL.
//
// PROVES:
//   (a) every claim is an edc:Assertion at its assertionId, its subject the minted element IRI typed by its role
//   (b) relation: a bridge's edge type is the member with that notation; a DECLARED_CORRESPONDENCE whose sourcePredicate is a
//       member's notation (edc:cites, edc:revisedAs) is that member, any other (owl:sameAs) is edc:asDeclared
//   (c) declaredBy becomes the StandardVersion view IRI; decisionBlockHash a decisionSchemaBlock IRI
//   (d) the two fanned-out SIF bridges (two relations) report ONE judgment, judged on the declaration, asserted by the judge;
//       the Ed-Fi bridge (no judgedSubjectStableId) is judged on its own start: 2 judgments for 3 bridges
//   (e) the fixture conforms to the three claim shapes
//   (f) a judged subject in another standard than the edge's subject is refused by name
// RED TWINS: every declared correspondence asDeclared; the judged subject ignored; the subject left untyped.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: claim rows to view triples, and the claim shapes on them
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 otherwise.
`;
const fs = require('fs');
const path = require('path');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText: helpText() });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { spikeConfig, SPIKE_DIRECTORY_PATH, scratchDirectoryPath, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'claimExporter.js');
const CLAIM_SHAPE_LIST = ['edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape'];
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'claimRows.json'), 'utf8'));
const termCurieSet = new Set(turtleFacts.termList.filter((oneTerm) => CLAIM_SHAPE_LIST.some((shapeCurie) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1)).map((oneTerm) => oneTerm.term));
const EDC = 'https://w3id.org/EDUcore/';
const cloneOf = (anything) => JSON.parse(JSON.stringify(anything));
const fixtureStandardVersionBySourceKeyOf = () => fixture.standardVersionBySourceKey;
let fileCounter = 0;

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { makeClaimExporter } = require(modulePath);
	const exporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet });
	const resultList = fixture.claimRowList.map((oneRow) => exporter.claimLinesOf(oneRow));
	const allRefusalList = resultList.reduce((soFar, one) => soFar.concat(one.refusalList), []);
	const linesOf = (rowIndex) => resultList[rowIndex].lineList.join('\n');
	const assertionOf = (rowIndex) => fixture.claimRowList[rowIndex].assertionId;
	const judgmentIriList = [...new Set(resultList.map((one) => one.judgmentIri).filter(Boolean))];
	fileCounter += 1;
	const filePath = path.join(scratchDirectoryPath, `claims-${fileCounter}.nt`);
	fs.writeFileSync(filePath, `${resultList.map((one) => one.lineList.join('\n')).join('\n')}\n`);
	const ran = runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'runShapes.py'), [], JSON.stringify({ ontologyFilePath: spikeConfig.ontologyFilePath, shapesFilePath: spikeConfig.shapesFilePath, dataFilePathList: [filePath], shapeCurieList: CLAIM_SHAPE_LIST }));
	const shapeReport = ran.exitStatus === 0 ? JSON.parse(ran.stdoutText) : { error: ran.stderrText };
	const crossStandard = cloneOf(fixture.claimRowList[1]);
	crossStandard.judgedSubjectNode.source = 'EdFi';
	const rollbackExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixtureStandardVersionBySourceKeyOf(), termCurieSet });
	const refusedFirst = cloneOf(fixture.claimRowList[3]);
	refusedFirst.endNode.source = 'NOT_A_STANDARD';
	const refusedResult = rollbackExporter.claimLinesOf(refusedFirst);
	const afterRefusal = rollbackExporter.claimLinesOf(fixture.claimRowList[3]);
	const tierTermSet = new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf('edc:ProvenanceTierShape') !== -1).map((oneTerm) => oneTerm.term));
	const tierExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet: tierTermSet });
	const tierLines = tierExporter.claimLinesOf(fixture.claimRowList[3]);
	const badTierRow = cloneOf(fixture.claimRowList[4]);
	badTierRow.edgePropertyByName.provenanceTier = 'spec-authoritive';
	const badTier = tierExporter.claimLinesOf(badTierRow);
	const bridgeTier = tierExporter.claimLinesOf(fixture.claimRowList[0]);
	const judgmentOnlyExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet: new Set(['edc:Judgment', 'edc:reportsJudgment', 'edc:relation']) });
	const judgmentOnly = judgmentOnlyExporter.claimLinesOf(fixture.claimRowList[0]);
	const dctermsExporter = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: Object.assign({ DCTERMS: 'DCMI Metadata Terms 2020-01-20' }, fixture.standardVersionBySourceKey), termCurieSet: tierTermSet });
	const dctermsRow = cloneOf(fixture.claimRowList[3]);
	dctermsRow.endNode = { stableId: 'http://purl.org/dc/terms/title', source: 'DCTERMS', role: 'DmeProperty', isMeaning: false };
	const dctermsUnderTier = dctermsExporter.claimLinesOf(dctermsRow);
	const crossResult = makeClaimExporter({ viewRules, turtleFacts, standardVersionBySourceKey: fixture.standardVersionBySourceKey, termCurieSet: new Set(termCurieSet) }).claimLinesOf(crossStandard);
	return [
		check('the fixture claims export with no refusal', allRefusalList.length === 0, allRefusalList.join('\n')),
		check('a claim is an edc:Assertion at its assertionId', linesOf(0).indexOf(`<${assertionOf(0)}> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}Assertion> .`) !== -1, linesOf(0)),
		check('its subject is the minted element IRI, typed by role', linesOf(0).indexOf(`<${assertionOf(0)}> <${EDC}subject> <${EDC}EdFi/5.2.0/edfi:property/abstractEntity.EducationOrganization.NameOfInstitution> .`) !== -1 && linesOf(0).indexOf(`<${EDC}EdFi/5.2.0/edfi:property/abstractEntity.EducationOrganization.NameOfInstitution> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}PropertyElement> .`) !== -1, linesOf(0)),
		check('a bridge\'s relation is the member with its edge type as notation', linesOf(0).indexOf(`<${EDC}relation> <${EDC}exact> .`) !== -1, linesOf(0)),
		check('owl:sameAs is edc:asDeclared', linesOf(3).indexOf(`<${EDC}relation> <${EDC}asDeclared> .`) !== -1, linesOf(3)),
		check('a citation\'s relation is edc:cites', linesOf(4).indexOf(`<${EDC}relation> <${EDC}cites> .`) !== -1, linesOf(4)),
		check('a revision\'s relation is edc:revisedAs', linesOf(5).indexOf(`<${EDC}relation> <${EDC}revisedAs> .`) !== -1, linesOf(5)),
		check('declaredBy becomes the StandardVersion view IRI', linesOf(3).indexOf(`<${EDC}declaredIn> <urn:educore:view:standardVersion/SEDM/unknown> .`) !== -1, linesOf(3)),
		check('decisionBlockHash becomes a decisionSchemaBlock IRI', linesOf(0).indexOf(`<${EDC}inDecisionBlock> <${EDC}decisionSchemaBlock/sha256/${fixture.claimRowList[0].edgePropertyByName.decisionBlockHash}> .`) !== -1, linesOf(0)),
		check('three bridges report two judgments (the fanned-out pair with two relations is one)', judgmentIriList.length === 2 && resultList[1].judgmentIri === resultList[2].judgmentIri, JSON.stringify(resultList.map((one) => one.judgmentIri))),
		check('the fanned-out judgment is judged on the declaration', linesOf(1).indexOf(`<${EDC}judgedSubject> <${EDC}SIF260928/4.3/sif:Name/LastName> .`) !== -1, linesOf(1)),
		check('the judgment is asserted by the judge', linesOf(1).indexOf(`<${EDC}assertedBy> <${EDC}agent/judge/jev:jev-1.13.0:data:cfg-cf8d41f82791> .`) !== -1, linesOf(1)),
		check('a declared correspondence reports no judgment', linesOf(3).indexOf(`${EDC}reportsJudgment`) === -1, linesOf(3)),
		check('the fixture conforms to the three claim shapes', shapeReport.conforms === true && shapeReport.violationCount === 0, JSON.stringify(shapeReport).slice(0, 2000)),
		check('a refused row writes no line at all', refusedResult.refusalList.length > 0 && refusedResult.lineList.length === 0, JSON.stringify(refusedResult)),
		check('a refused row does not use up its subject\'s type: the next row naming it types it', afterRefusal.lineList.some((line) => /sedm:Student.Birthdate> <http:\/\/www.w3.org\/1999\/02\/22-rdf-syntax-ns#type>/.test(line)), afterRefusal.lineList.join('\n')),
		check('a stored provenanceTier becomes the member with that notation', tierLines.lineList.join('\n').indexOf(`<${EDC}provenanceTier> <${EDC}specAuthoritative> .`) !== -1, tierLines.lineList.join('\n')),
		check('a provenanceTier no member carries is refused by name', badTier.lineList.length === 0 && badTier.refusalList.some((text) => /provenanceTier: .*spec-authoritive/.test(text)), JSON.stringify(badTier.refusalList)),
		check('a slice with the judgment but neither end still reports the judgment, at the same address', judgmentOnly.refusalList.length === 0 && judgmentOnly.judgmentIri === resultList[0].judgmentIri && judgmentOnly.lineList.join('\n').indexOf('reportsJudgment') !== -1 && judgmentOnly.lineList.join('\n').indexOf('judgedSubject') === -1, JSON.stringify(judgmentOnly)),
		check('an unaddressable end leaves the claim out even of a slice that writes no end', dctermsUnderTier.lineList.length === 0 && dctermsUnderTier.refusalList.some((text) => /segment value "" is forbidden/.test(text)), JSON.stringify(dctermsUnderTier)),
		check('a bridge with no stored tier gets no tier line', bridgeTier.refusalList.length === 0 && bridgeTier.lineList.join('\n').indexOf('provenanceTier') === -1, JSON.stringify(bridgeTier)),
		check('a judged subject in another standard is refused by name', crossResult.refusalList.some((text) => /its judgment cannot be built/.test(text)), JSON.stringify(crossResult.refusalList)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'everyDeclaredAsDeclared', fromText: 'return member.error ? { iri: iriOf(declaredRule.otherwise) } : { iri: member.memberIri };', toText: 'return { iri: iriOf(declaredRule.otherwise) };', expectRedLabel: 'a citation\'s relation is edc:cites' },
		{ twinName: 'judgedSubjectIgnored', fromText: "const judgedNode = typeof propertyByName.judgedSubjectStableId === 'string' ? claimRow.judgedSubjectNode : claimRow.startNode;", toText: 'const judgedNode = claimRow.startNode;', expectRedLabel: 'three bridges report two judgments (the fanned-out pair with two relations is one)' },
		{ twinName: 'judgmentNeedsObjectSlice', fromText: 'if (meaningIri === undefined && claimRow.endNode.isMeaning && !viewIri.meaningIriFor(claimRow.endNode.stableId).error) {', toText: 'if (false) {', expectRedLabel: 'a slice with the judgment but neither end still reports the judgment, at the same address' },
		{ twinName: 'addressabilityBySlice', fromText: 'if (endAddressRefusalList.length > 0) {', toText: 'if (false) {', expectRedLabel: 'an unaddressable end leaves the claim out even of a slice that writes no end' },
		{ twinName: 'unknownTierDropped', fromText: 'refusalList.push(`claimExporter REFUSED: ${claimRow.assertionId}: provenanceTier: ${tier.error}`);', toText: '', expectRedLabel: 'a provenanceTier no member carries is refused by name' },
		{ twinName: 'refusedTypesKept', fromText: 'typedThisRowList.forEach((nodeIri) => typedNodeSet.delete(nodeIri));', toText: '', expectRedLabel: 'a refused row does not use up its subject\'s type: the next row naming it types it' },
		{ twinName: 'subjectUntyped', fromText: 'lineOrRefusal(element.iri, RDF_TYPE_IRI, `<${roleClassIri}>`);', toText: '', expectRedLabel: 'the fixture conforms to the three claim shapes' },
	],
});
harness.report();
