#!/usr/bin/env node
'use strict';

// test-graphView.js — the graph's RDF view read from ontology 0.4 (educoreOntologyForge Phase 5). Pure: Turtle in, rule out;
// a small fixture graph in (cut from the Phase 1 graph, its lines proven against the spike's when it was cut), triples out.
// Each section's twins are the planted faults it was OBSERVED to catch (moduleDouble compiles the module in memory with one
// textual mutation, so no fault is ever written into the tree).
//
// Run: node lib/graph-view/test/test-graphView.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- graph-view: the view rule read from the ontology's Turtle, and the slices it writes
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const harness = require('../../../test/testLib/harness')(moduleName);
const moduleDouble = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'moduleDouble'));

const GRAPH_VIEW_PATH = path.join(__dirname, '..', 'graph-view.js');
const LIB_PATH = path.join(__dirname, '..', 'lib');
const FIXTURE_PATH = path.join(__dirname, 'fixtures');
const SNAPSHOT_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'educoredmeontology', 'assets', 'standardSourceData', '02');
const ONTOLOGY_TEXT = fs.readFileSync(path.join(SNAPSHOT_PATH, 'educoreOntology.ttl'), 'utf8');
const SHAPES_TEXT = fs.readFileSync(path.join(SNAPSHOT_PATH, 'educoreOntologyShapes.ttl'), 'utf8');
const fixtureOf = (fileName) => JSON.parse(fs.readFileSync(path.join(FIXTURE_PATH, fileName), 'utf8'));
const RDFLIB_WALK = fixtureOf('rdflibWalk-0.4.json');
const RESPELLING = fixtureOf('spikeRespelling-DEMO_currentAll_261206.json');
const EXPORT_GROUP_LIST = fixtureOf('exportGroupList.json').exportGroupList;
const FIXTURE_GRAPH = fixtureOf('fixtureGraph.json');
const EDC = 'https://w3id.org/EDUcore/';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const shaOf = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

const graphView = require(GRAPH_VIEW_PATH);
const ruleOf = (candidate, ontologyTurtleText) => candidate.loadViewRule({ ontologyTurtleText: ontologyTurtleText || ONTOLOGY_TEXT, shapesTurtleText: SHAPES_TEXT });
const VIEW_RULE = ruleOf(graphView).viewRule;

// a module double with one mutation in graph-view.js or one of its lib files
const doubleWith = (relativePath, find, replace) => moduleDouble.loadWithMutations({ modulePath: GRAPH_VIEW_PATH, mutationList: [{ modulePath: path.join(path.dirname(GRAPH_VIEW_PATH), relativePath), find, replace }] });
const runTwinList = (twinList, probe) =>
	twinList.forEach((oneTwin) => {
		const redReason = probe(doubleWith(oneTwin.relativePath, oneTwin.find, oneTwin.replace));
		harness.ok(`twin '${oneTwin.twinName}' is RED${redReason ? ` (${redReason})` : ''}`, Boolean(redReason));
	});

// the fixture graph's answers, by the sha256 of the statement text: a changed statement finds no answer
const fixtureQueryFunction = ({ cypherText }, callback) => {
	const answer = FIXTURE_GRAPH.answerBySha[shaOf(cypherText)];
	return answer ? callback('', { rowList: answer.rowList }) : callback(`the fixture graph holds no answer for ${cypherText.slice(0, 100)}`);
};
const sliceThrough = (candidate, shapeCurieList, queryFunction) => {
	let outcome;
	const rule = ruleOf(candidate);
	if (rule.refusalText) {
		return { errorText: rule.refusalText };
	}
	candidate.exportShapeSlice({ viewRule: rule.viewRule, shapeCurieList, queryFunction: queryFunction || fixtureQueryFunction, pageRowLimit: FIXTURE_GRAPH.pageRowLimit, identitySampleSize: FIXTURE_GRAPH.identitySampleSize }, (errorText, slice) => {
		outcome = { errorText, slice };
	});
	return outcome || { errorText: 'the slice did not answer synchronously on the fixture graph' };
};
const groupOf = (groupName) => EXPORT_GROUP_LIST.find((oneGroup) => oneGroup.groupName === groupName);

// =====================================================================================================================
harness.section('step 1 — the shape walk reads the 0.4 Turtle to exactly the terms rdflib reaches');
// =====================================================================================================================
const walkFaultFor = (candidate) => {
	const rule = ruleOf(candidate);
	if (rule.refusalText) {
		return `refused: ${rule.refusalText}`;
	}
	const mineList = rule.viewRule.termUseList.map((oneUse) => ({ iri: oneUse.iri, kind: oneUse.termKind, usedByShapeList: oneUse.usedByShapeIriList.map(rule.viewRule.curieOf).sort() })).sort((one, other) => (one.iri < other.iri ? -1 : 1));
	if (JSON.stringify(mineList) !== JSON.stringify(RDFLIB_WALK.termList)) {
		return `walk differs from rdflib (${mineList.length} terms against ${RDFLIB_WALK.termList.length})`;
	}
	const activeList = rule.viewRule.activeShapeIriList.map(rule.viewRule.curieOf).sort();
	return JSON.stringify(activeList) === JSON.stringify(RDFLIB_WALK.activeShapeList) ? '' : 'active shapes differ';
};
harness.equal('the rdflib fixture was made from this snapshot (ontology sha256)', shaOf(ONTOLOGY_TEXT), RDFLIB_WALK.ontologySha256);
harness.equal('the rdflib fixture was made from this snapshot (shapes sha256)', shaOf(SHAPES_TEXT), RDFLIB_WALK.shapesSha256);
harness.equal('13 active shapes, 71 terms reached', [VIEW_RULE.activeShapeIriList.length, VIEW_RULE.termUseList.length].join('/'), '13/71');
harness.equal('the walk equals rdflib\'s, term by term and shape by shape', walkFaultFor(graphView), '');
runTwinList([{ twinName: 'the walk does not follow sh:or', relativePath: 'lib/ontologyFacts.js', find: 'W3C_IRI.property, W3C_IRI.node, W3C_IRI.or,', replace: 'W3C_IRI.property, W3C_IRI.node,' }], walkFaultFor);

// =====================================================================================================================
harness.section('step 2 — the rule read from 0.4: 75 rows, 71 wholly from their own annotations, 3 supplement facts');
// =====================================================================================================================
const summary = graphView.ruleSummaryOf(VIEW_RULE);
harness.equal('75 rule rows (71 used by an active shape, 4 needed as an address-bearing range)', [summary.rowCount, summary.usedByActiveShapeRowCount, summary.neededAsRangeRowCuries.slice().sort().join(' ')].join(' | '), '75 | 71 | edc:Agent edc:DecisionBlock edc:StandardLayer edc:StandardVersion');
harness.equal('71 rows are read wholly from their own annotations', summary.readWhollyFromTurtleCount, 71);
harness.equal('4 rows need the supplement: Judgment, caveat, query, question', summary.supplementedRowList.map((oneRow) => oneRow.curie).sort().join(' '), 'edc:Judgment edc:caveat edc:query edc:question');
const supplement = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'viewRuleSupplement-0.4.json'), 'utf8'));
harness.equal('the supplement file holds exactly 3 facts', supplement.supplementFactList.length, 3);
harness.equal('the rule counts 3 supplement facts', summary.supplementFactCount, 3);
harness.equal('the supplement is for ontology 0.4', supplement.ontologyVersionIri, 'https://w3id.org/EDUcore/ontologies/dme/0.4');
harness.ok('each fact names the annotation that would carry it', supplement.supplementFactList.every((oneFact) => typeof oneFact.proposedAnnotation === 'string' && oneFact.proposedAnnotation.length > 0));
const rolePropertyFact = summary.globalSupplementFactList.find((oneFact) => oneFact.factName === 'rolePropertyName');
harness.equal('fact C (the role property is named "role") is used by 22 rows: 21 element classes and StandardLayer', rolePropertyFact && [rolePropertyFact.usedByRowCurieList.length, rolePropertyFact.usedByRowCurieList.indexOf('edc:StandardLayer') !== -1].join('/'), '22/true');
harness.equal('21 element role classes', VIEW_RULE.elementRoleClassRowList.length, 21);
const withoutClueFact = { ...supplement, supplementFactList: supplement.supplementFactList.filter((oneFact) => oneFact.factName !== 'clueLiteralCarrier') };
const ontologyFactsOf = require(path.join(LIB_PATH, 'ontologyFacts')).ontologyFactsOf;
const { viewRuleOf } = require(path.join(LIB_PATH, 'viewRule'));
const annotationVocabulary = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'annotationVocabulary.json'), 'utf8'));
const ontologyFacts = ontologyFactsOf({ ontologyTurtleText: ONTOLOGY_TEXT, shapesTurtleText: SHAPES_TEXT });
harness.match('without the clue fact, edc:question is refused by name (the supplement is needed, not decoration)', viewRuleOf({ ontologyFacts, annotationVocabulary, supplement: withoutClueFact }).refusalText, /edc:(question|query|caveat)/);
harness.match('a supplement for another version is refused', viewRuleOf({ ontologyFacts, annotationVocabulary, supplement: { ...supplement, ontologyVersionIri: 'https://w3id.org/EDUcore/ontologies/dme/0.3' } }).refusalText, /0\.3/);

// =====================================================================================================================
harness.section('work order case 4 — an annotation the module cannot turn into a rule is refused by name');
// =====================================================================================================================
const withAnnotation = (lineText) => ONTOLOGY_TEXT.replace('edc:hasTermMeaning edc:graphSubjectEnd "start" .', `edc:hasTermMeaning edc:graphSubjectEnd "start" .\n${lineText}`);
const unknownAnnotationFaultFor = (candidate) => {
	const refusalText = ruleOf(candidate, withAnnotation('edc:hasTermMeaning edc:graphSpellingHint "x" .')).refusalText || '';
	return /edc:graphSpellingHint/.test(refusalText) && /edc:hasTermMeaning/.test(refusalText) ? '' : `not refused by name: ${refusalText || 'accepted'}`;
};
harness.equal('an unknown edc:graph* annotation is refused, naming it and the term that carries it', unknownAnnotationFaultFor(graphView), '');
harness.match('a value outside a closed list is refused by name', ruleOf(graphView, withAnnotation('edc:hasTermMeaning edc:graphStoredAs "blob" .')).refusalText, /graphStoredAs "blob".*none of the values/);
harness.match('an IRI where text is read is refused by name', ruleOf(graphView, withAnnotation('edc:hasTermMeaning edc:graphEdgeType edc:Meaning .')).refusalText, /graphEdgeType has a iri value/);
runTwinList([{ twinName: 'unknown annotations are skipped', relativePath: 'lib/viewRule.js', find: '			if (vocabularyEntry === undefined) {\n				return refusal(', replace: '			if (vocabularyEntry === undefined) {\n				continue; refusal(' }], unknownAnnotationFaultFor);

// =====================================================================================================================
harness.section('the fixture graph — every group\'s lines equal those proven against the spike when the fixture was cut');
// =====================================================================================================================
const fixtureFaultFor = (candidate) => {
	const faultList = EXPORT_GROUP_LIST.map((oneGroup) => {
		const outcome = sliceThrough(candidate, oneGroup.shapeCurieList);
		if (outcome.errorText) {
			return `${oneGroup.groupName}: ${outcome.errorText.slice(0, 160)}`;
		}
		return JSON.stringify(outcome.slice.lineList.slice().sort()) === JSON.stringify(FIXTURE_GRAPH.expectedLineListByGroup[oneGroup.groupName]) ? '' : `${oneGroup.groupName} differs`;
	}).filter(Boolean);
	return faultList.join('; ');
};
harness.equal('all 11 groups (13 shapes) write exactly their expected lines', fixtureFaultFor(graphView), '');
runTwinList([
	{ twinName: 'the judgment hash joins its inputs with a space', relativePath: 'lib/viewAddress.js', find: ".join('\\n')", replace: ".join(' ')" },
	{ twinName: 'an element is typed again by every claim that names it', relativePath: 'lib/rowExporters.js', find: '			if (!typedNodeSet.has(element.iri)) {', replace: '			if (true) {' },
	{ twinName: 'the meaning kind is written as a literal', relativePath: 'lib/rowExporters.js', find: "		if (storedAs === 'notation') {", replace: "		if (storedAs === 'notation' && false) {" },
], fixtureFaultFor);

// =====================================================================================================================
harness.section('work order case 1 — a CEDS element\'s IRI is the minted edc:CEDS/… form, not CEDS\'s own');
// =====================================================================================================================
const elementLines = FIXTURE_GRAPH.expectedLineListByGroup.elementShape;
const cedsOwnIri = 'https://w3id.org/CEDStandards/terms/';
const cedsFaultFor = (candidate) => {
	const outcome = sliceThrough(candidate, groupOf('elementShape').shapeCurieList);
	if (outcome.errorText) {
		return outcome.errorText.slice(0, 160);
	}
	const ownList = outcome.slice.lineList.filter((lineText) => lineText.indexOf(`<${cedsOwnIri}`) === 0);
	if (ownList.length > 0) {
		return `a CEDS element is named by CEDS's own IRI: ${ownList[0]}`;
	}
	const cedsTypeLineList = outcome.slice.lineList.filter((lineText) => lineText.indexOf(`<${RDF_TYPE}>`) !== -1 && lineText.indexOf('/CEDS/') !== -1);
	if (cedsTypeLineList.length === 0) {
		return 'no CEDS element typed';
	}
	return cedsTypeLineList.every((lineText) => lineText.indexOf(`<${EDC}CEDS/14.0.0.0/`) === 0) ? '' : `not minted: ${cedsTypeLineList[0]}`;
};
harness.equal('every CEDS element is named edc:CEDS/14.0.0.0/…, none by https://w3id.org/CEDStandards/terms/…', cedsFaultFor(graphView), '');
harness.ok('the expected lines hold a minted CEDS element (the fixture is not empty of them)', elementLines.some((lineText) => lineText.indexOf(`<${EDC}CEDS/14.0.0.0/`) === 0));
runTwinList([{ twinName: 'the element address is the stored stableId', relativePath: 'lib/rowExporters.js', find: "				: viewAddress.elementAddressOf({ classIri: elementClassIri, partValueByName: { standardName: nodeRow.source, standardVersion, elementStableId: nodeRow.stableId } }));", replace: '				: { iri: nodeRow.stableId });' }], cedsFaultFor);

// =====================================================================================================================
harness.section('work order case 2 — a StandardDefinition and its root yield one individual');
// =====================================================================================================================
const standardVersionRow = VIEW_RULE.rowOf(`${EDC}StandardVersion`);
const oneIndividualFaultFor = (candidate) => {
	const rule = ruleOf(candidate);
	if (rule.refusalText) {
		return rule.refusalText.slice(0, 160);
	}
	const carrier = rule.viewRule.rowOf(`${EDC}StandardVersion`).carrier;
	if (JSON.stringify(carrier.nodeLabelList) !== JSON.stringify(['StandardDefinition', 'DmeStandardRoot']) || carrier.joinEdgeType !== 'DEFINES') {
		return `StandardVersion is not one class over both labels joined by DEFINES: ${JSON.stringify(carrier)}`;
	}
	const otherClassOfRoot = rule.viewRule.rowList.find((oneRow) => oneRow.iri !== `${EDC}StandardVersion` && (oneRow.carrier.nodeLabel === 'DmeStandardRoot' || oneRow.carrier.roleValue === 'DmeStandardRoot'));
	if (otherClassOfRoot) {
		return `the root is also ${otherClassOfRoot.curie}`;
	}
	const prepared = candidate.prepareExport({ viewRule: rule.viewRule });
	const statementText = prepared.graphStatements.statementFor('standardVersionList').cypherText;
	return statementText.indexOf('DmeStandardRoot') === -1 && /MATCH \(d:StandardDefinition\)/.test(statementText) ? '' : `standard versions are not read once, from the record: ${statementText}`;
};
harness.equal('StandardVersion is carried by StandardDefinition and DmeStandardRoot together, read once from the record', oneIndividualFaultFor(graphView), '');
const elementOfLineList = FIXTURE_GRAPH.expectedLineListByGroup.elementShape.filter((lineText) => lineText.indexOf(`<${EDC}elementOf>`) !== -1);
harness.equal('every element of CEDS names the same one standard version individual', [...new Set(elementOfLineList.filter((lineText) => lineText.indexOf(`<${EDC}CEDS/`) === 0).map((lineText) => lineText.split(' ')[2]))].join(' '), '<urn:educore:view:standardVersion/CEDS/14.0.0.0>');
harness.equal('the address of StandardVersion is built from sourceKey and version only', standardVersionRow.address.partNameList.join(','), 'sourceKey,version');
runTwinList([{ twinName: 'StandardVersion keeps only its first label', relativePath: 'lib/viewRule.js', find: "nodeLabel: namedLabelList[0], nodeLabelList, joinEdgeType", replace: "nodeLabel: namedLabelList[0], nodeLabelList: nodeLabelList.slice(0, 1), joinEdgeType" }], oneIndividualFaultFor);

// =====================================================================================================================
harness.section('work order case 3 — a layer\'s content node is typed by its role, not as a layer; it is left out, named');
// =====================================================================================================================
const elementRowList = FIXTURE_GRAPH.answerBySha[Object.keys(FIXTURE_GRAPH.answerBySha).find((shaText) => FIXTURE_GRAPH.answerBySha[shaText].statementName === 'allElementPage')].rowList;
const layerContentRow = elementRowList.find((oneRow) => oneRow[1].indexOf('https://w3id.org/EDUcore/CEDStandards/layer/') === 0);
harness.ok('the fixture holds a layer content node (role, not DmeLayerRoot)', layerContentRow && layerContentRow[3] !== 'DmeLayerRoot');
const layerFaultFor = (candidate) => {
	const rule = ruleOf(candidate);
	if (rule.refusalText) {
		return rule.refusalText.slice(0, 160);
	}
	const layerCarrier = rule.viewRule.rowOf(`${EDC}StandardLayer`).carrier;
	if (layerCarrier.carrierKind !== 'nodeRoleValue' || layerCarrier.roleValue !== 'DmeLayerRoot') {
		return `StandardLayer is not carried by the role DmeLayerRoot: ${JSON.stringify(layerCarrier)}`;
	}
	const prepared = candidate.prepareExport({ viewRule: rule.viewRule });
	const { makeRowExporters } = require(path.join(LIB_PATH, 'rowExporters'));
	const { makeViewAddress } = require(path.join(LIB_PATH, 'viewAddress'));
	const exporters = makeRowExporters({ viewRule: rule.viewRule, graphNames: prepared.graphNames, viewAddress: makeViewAddress({ viewRule: rule.viewRule }), standardVersionBySourceKey: { CEDS: '14.0.0.0' }, hubRowList: [], termIriSet: new Set(rule.viewRule.termUseList.map((oneUse) => oneUse.iri)) });
	if (exporters.error) {
		return exporters.error;
	}
	// a layer content node whose stableId the scheme CAN mint: what it is typed as is the rule's choice alone
	const made = exporters.elementLinesOf({ stableId: 'https://w3id.org/CEDStandards/terms/LayerRepairProbe', source: 'CEDS', role: layerContentRow[3], literalValueByPropertyName: {} });
	const typeLineList = made.lineList.filter((lineText) => lineText.indexOf(`<${RDF_TYPE}>`) !== -1);
	const expectedClassIri = rule.viewRule.elementRoleClassRowList.find((oneRow) => oneRow.carrier.roleValue === layerContentRow[3]).iri;
	if (typeLineList.length !== 1 || typeLineList[0].indexOf(`<${expectedClassIri}>`) === -1) {
		return `not typed by its role: ${JSON.stringify(made)}`;
	}
	return made.lineList.some((lineText) => lineText.indexOf(`<${EDC}StandardLayer>`) !== -1) ? 'typed as a layer' : '';
};
harness.equal('typed by its role\'s class, never edc:StandardLayer', layerFaultFor(graphView), '');
runTwinList([{ twinName: 'a role-carried class is read as label-carried', relativePath: 'lib/viewRule.js', find: "		if (annotations.has('graphRoleValue')) {", replace: "		if (false && annotations.has('graphRoleValue')) {" }], layerFaultFor);

const leftOutFaultFor = (candidate) => {
	const outcome = sliceThrough(candidate, groupOf('elementShape').shapeCurieList);
	if (outcome.errorText) {
		return outcome.errorText.slice(0, 160);
	}
	const caseByStableIdPrefix = { 'https://w3id.org/EDUcore/CEDStandards/layer/': 'layerContentStableId', 'http://www.w3.org/': 'w3cVocabularyStableId', 'http://purl.org/dc/terms/': 'unmintableAbsoluteStableId' };
	for (const [stableIdPrefix, caseName] of Object.entries(caseByStableIdPrefix)) {
		const leftOut = outcome.slice.leftOutList.find((oneLeftOut) => oneLeftOut.rowName.indexOf(stableIdPrefix) === 0);
		if (!leftOut) {
			return `no element under ${stableIdPrefix} is reported left out`;
		}
		if (leftOut.caseNameList.join() !== caseName || leftOut.reasonList.length !== 1 || leftOut.reasonList[0].length < 20) {
			return `${leftOut.rowName} is left out as ${leftOut.caseNameList.join()} (expected ${caseName}) or without its reason`;
		}
		if (outcome.slice.lineList.some((lineText) => lineText.indexOf(leftOut.rowName) !== -1 || lineText.indexOf(encodeURIComponent(leftOut.rowName)) !== -1)) {
			return `${leftOut.rowName} is left out but present in the triples`;
		}
	}
	return outcome.slice.unexplainedRefusalList.length === 0 ? '' : `${outcome.slice.unexplainedRefusalList.length} unexplained refusals`;
};
harness.equal('layer content, W3C terms and DCTERMS ids are each left out under their own case, with its reason, and absent from the triples', leftOutFaultFor(graphView), '');
runTwinList([{ twinName: 'a left-out case ignores its stableId prefix', relativePath: 'graph-view.js', find: "(typeof oneCase.stableIdPrefix !== 'string' || (typeof oneRefusal.elementStableId === 'string' && oneRefusal.elementStableId.indexOf(oneCase.stableIdPrefix) === 0))", replace: 'true' }], leftOutFaultFor);

// =====================================================================================================================
harness.section('each view-only template yields the scheme-encoded spelling');
// =====================================================================================================================
const templatePartsByKind = {
	standardVersion: (spikeSpelling) => ({ classIri: `${EDC}StandardVersion`, partList: ['sourceKey', 'version'] }),
	standardLayer: () => ({ classIri: `${EDC}StandardLayer`, partList: ['stableId'] }),
	graphClue: () => ({ classIri: `${EDC}GraphClue`, partList: ['stableId'] }),
};
const spellingFaultFor = (candidate) => {
	const { makeViewAddress } = candidate.viewAddressMutationList ? moduleDouble.loadWithMutations({ modulePath: path.join(LIB_PATH, 'viewAddress.js'), mutationList: candidate.viewAddressMutationList }) : require(path.join(LIB_PATH, 'viewAddress'));
	const viewAddress = makeViewAddress({ viewRule: VIEW_RULE });
	const faultList = RESPELLING.respellingList.map((onePair) => {
		const { classIri, partList } = templatePartsByKind[onePair.kind](onePair.spikeSpelling);
		const partTextList = onePair.spikeSpelling.slice(`urn:educore:view:${onePair.kind}/`.length).split('/').map(decodeURIComponent);
		const partValueByName = {};
		partList.forEach((partName, partIndex) => {
			partValueByName[partName] = partTextList[partIndex];
		});
		const made = viewAddress.addressOfClass({ classIri, partValueByName });
		return made.iri === onePair.schemeSpelling ? '' : `${onePair.kind}: ${made.iri || made.error} (expected ${onePair.schemeSpelling})`;
	}).filter(Boolean);
	return faultList.join('; ');
};
harness.equal('the 9 view-only addresses of the demo graph are spelled by the scheme rule (parentheses encoded, colons kept)', spellingFaultFor({}), '');
harness.equal('the respelling file names 9 addresses, of 3 kinds', [RESPELLING.respellingList.length, [...new Set(RESPELLING.respellingList.map((onePair) => onePair.kind))].sort().join(',')].join(' '), '9 graphClue,standardLayer,standardVersion');
const judgmentAddress = require(path.join(LIB_PATH, 'viewAddress')).makeViewAddress({ viewRule: VIEW_RULE }).judgmentAddressOf({ classIri: `${EDC}Judgment`, inputIriByName: { judge: 'a', judgedSubject: 'b', meaning: 'c' } });
harness.equal('the judgment address is the sha256 of judge, judged subject and meaning, one per line', judgmentAddress.iri, `urn:educore:view:judgment/${shaOf('a\nb\nc')}`);
const hubAddress = require(path.join(LIB_PATH, 'viewAddress')).makeViewAddress({ viewRule: VIEW_RULE }).addressOfClass({ classIri: `${EDC}Hub`, partValueByName: { hubName: 'CEDS', version: '14.0.0.0' } });
harness.equal('the hub address', hubAddress.iri, 'urn:educore:view:hub/CEDS/14.0.0.0');
[{ twinName: 'templates encoded with encodeURIComponent', find: '		const encoded = edcUri.encodeSegment(text);', replace: '		const encoded = { segmentText: encodeURIComponent(text) };' }].forEach((oneTwin) => {
	const redReason = spellingFaultFor({ viewAddressMutationList: [{ modulePath: path.join(LIB_PATH, 'viewAddress.js'), find: oneTwin.find, replace: oneTwin.replace }] });
	harness.ok(`twin '${oneTwin.twinName}' is RED${redReason ? ` (${redReason.slice(0, 120)})` : ''}`, Boolean(redReason));
});

// =====================================================================================================================
harness.section('the judged subject is read where the Turtle says: the node named by judgedSubjectStableId within subjectSource');
// =====================================================================================================================
const prepared = graphView.prepareExport({ viewRule: VIEW_RULE });
const claimStatementText = prepared.graphStatements.statementFor('claimPage', '', 5000).cypherText;
harness.match('the claim page matches the judged subject on stableId and _source from the edge', claimStatementText, /OPTIONAL MATCH \(j:ForgedNode \{stableId: e\.judgedSubjectStableId, _source: e\.subjectSource\}\)/);
harness.equal('the judged subject rule names subjectSource as its standard', prepared.graphNames.judgedSubject.standardFromPropertyName, 'subjectSource');

// =====================================================================================================================
harness.section('paging and input: refused by name, never merged or defaulted');
// =====================================================================================================================
const readFamily = (queryFunction, pageRowLimit) => {
	let outcome;
	graphView.readRowFamily({ familyName: 'graphClue', graphStatements: prepared.graphStatements, graphNames: prepared.graphNames, graphFacts: { hubRowList: [], standardVersionBySourceKey: {} }, queryFunction, pageRowLimit }, (errorText, family) => {
		outcome = errorText || `read ${family.rowList.length}`;
	});
	return outcome;
};
harness.match('no pageRowLimit is refused', readFamily(fixtureQueryFunction, undefined), /pageRowLimit .*no default/);
harness.equal('the fixture\'s clues read', readFamily(fixtureQueryFunction, 5000), 'read 5');
let pagedOutcome;
graphView.readRowFamily({ familyName: 'allElement', graphStatements: prepared.graphStatements, graphNames: prepared.graphNames, graphFacts: {}, queryFunction: (query, callback) => callback('', { rowList: [['b'], ['a']] }), pageRowLimit: 5000 }, (errorText) => {
	pagedOutcome = errorText;
});
harness.match('a page out of order is refused, nothing merged', pagedOutcome, /not strictly after "b" at "a"/);
harness.match('an unplanned shape is refused', graphView.rowFamilyListFor({ shapeCurieList: ['edc:NoSuchShape'] }).refusalText, /edc:NoSuchShape/);
harness.match('a query function that fails is reported, not swallowed', readFamily((query, callback) => callback('connection refused'), 5000), /connection refused/);

harness.report();
