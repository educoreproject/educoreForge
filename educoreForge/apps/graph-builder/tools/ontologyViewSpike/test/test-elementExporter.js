#!/usr/bin/env node
'use strict';

// test-elementExporter.js — step 16: an element becomes its view lines for one shape's slice (Phase 1b).
//
// PROVES:
//   (a) under edc:ExternalReferenceShape's slice, an external reference is typed edc:ExternalReferenceElement at its
//       MINTED address, and gets no label line
//   (b) under edc:DenormalizedPropertyNameShape's slice, a property element gets its name as a plain skos:prefLabel, and
//       no type line (that slice does not use the role classes)
//   (c) an unmintable DCTERMS element, an unknown role and an unknown _source are each refused by name, with no line
// RED TWINS: the slice ignored for the type; the label written with a language tag.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: element rows to view lines, by slice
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
const { spikeConfig, SPIKE_DIRECTORY_PATH, runPython, runChecksWithTwins, check } = require('./testSupport');

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'elementExporter.js');
const viewRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const termSetFor = (shapeCurie) => new Set(turtleFacts.termList.filter((oneTerm) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1).map((oneTerm) => oneTerm.term));
const standardVersionBySourceKey = { CEDS: '14.0.0.0', UseCase: '1.1', DCTERMS: 'DCMI Metadata Terms 2020-01-20' };
const EDC = 'https://w3id.org/EDUcore/';
const REFERENCE = { stableId: 'usecase:ref/attendance-ceds', source: 'UseCase', role: 'DmeExternalReference', name: 'CEDS attendance' };
const PROPERTY = { stableId: 'https://w3id.org/CEDStandards/terms/P000033', source: 'CEDS', role: 'DmeProperty', name: 'Birthdate' };

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const { makeElementExporter } = require(modulePath);
	const referenceExporter = makeElementExporter({ viewRules, standardVersionBySourceKey, termCurieSet: termSetFor('edc:ExternalReferenceShape') });
	const labelExporter = makeElementExporter({ viewRules, standardVersionBySourceKey, termCurieSet: termSetFor('edc:DenormalizedPropertyNameShape') });
	const referenceLines = referenceExporter.elementLinesOf(REFERENCE);
	const propertyLines = labelExporter.elementLinesOf(PROPERTY);
	const dcterms = labelExporter.elementLinesOf({ stableId: 'http://purl.org/dc/terms/title', source: 'DCTERMS', role: 'DmeProperty', name: 'Title' });
	const badRole = labelExporter.elementLinesOf(Object.assign({}, PROPERTY, { role: 'HubReference' }));
	const badSource = labelExporter.elementLinesOf(Object.assign({}, PROPERTY, { source: 'CEDSX' }));
	const elementShapeExporter = makeElementExporter({ viewRules, standardVersionBySourceKey, termCurieSet: termSetFor('edc:ElementShape') });
	const propertyUnderElementShape = elementShapeExporter.elementLinesOf(PROPERTY);
	return [
		check('an external reference is typed at its minted address', JSON.stringify(referenceLines.lineList) === JSON.stringify([`<${EDC}UseCase/1.1/usecase:ref/attendance-ceds> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}ExternalReferenceElement> .`]), JSON.stringify(referenceLines)),
		check('a property element gets its name as a plain prefLabel, and no type line', JSON.stringify(propertyLines.lineList) === JSON.stringify([`<${EDC}CEDS/14.0.0.0/ceds:P000033> <http://www.w3.org/2004/02/skos/core#prefLabel> "Birthdate" .`]), JSON.stringify(propertyLines)),
		check('under edc:ElementShape an element gets its role type and its standard version, no label', JSON.stringify(propertyUnderElementShape.lineList) === JSON.stringify([`<${EDC}CEDS/14.0.0.0/ceds:P000033> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <${EDC}PropertyElement> .`, `<${EDC}CEDS/14.0.0.0/ceds:P000033> <${EDC}elementOf> <urn:educore:view:standardVersion/CEDS/14.0.0.0> .`]), JSON.stringify(propertyUnderElementShape)),
		check('an unmintable DCTERMS element is refused by name, no line', dcterms.lineList.length === 0 && dcterms.refusalList.some((text) => /segment value "" is forbidden/.test(text)), JSON.stringify(dcterms)),
		check('a role that is no element role is refused by name', badRole.lineList.length === 0 && /role "HubReference"/.test(badRole.refusalList[0] || ''), JSON.stringify(badRole)),
		check('an unknown _source is refused by name', badSource.lineList.length === 0 && /CEDSX/.test(badSource.refusalList[0] || ''), JSON.stringify(badSource)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'sliceIgnoredForType', fromText: 'if (termCurieSet.has(roleClassCurieByRoleValue[oneElement.role])) {', toText: 'if (true) {', expectRedLabel: 'a property element gets its name as a plain prefLabel, and no type line' },
		{ twinName: 'elementOfIgnored', fromText: "if (termCurieSet.has('edc:elementOf')) {", toText: 'if (false) {', expectRedLabel: 'under edc:ElementShape an element gets its role type and its standard version, no label' },
		{ twinName: 'labelWithLanguage', fromText: 'ntriples.plainLiteralTermOf(oneElement.name).termText', toText: '`${ntriples.plainLiteralTermOf(oneElement.name).termText}@en`', expectRedLabel: 'a property element gets its name as a plain prefLabel, and no type line' },
	],
});
harness.report();
