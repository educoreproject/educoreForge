#!/usr/bin/env node
'use strict';

// test-notProducible.js — step 12: the unmintable-element case is a NAMED entry of the view rule (notProducibleList,
// NIMBLE_MANTEL ruling 2026-12-12), and every refusal the spike meets must be an instance of a named entry.
//
// PROVES:
//   (a) the real rule carries the entry unmintableAbsoluteStableId on edc:Element, and is still well-formed
//   (b) the REAL refusal (edcUri.mint on a DCTERMS element, through viewIri) is matched to that entry
//   (c) a CEDS element, whose prefix uriScheme.json declares, mints; a refusal of another kind matches no entry
//   (d) an entry with no cure, or an entry for a term with no row, makes the rule refuse
//   (e) the left-out count is an EXACT expectation per graph: 26 on demo agrees; 25, a graph with no expectation, or a
//       count under an unnamed reason is a DIFFERENCE (NIMBLE_MANTEL / JOCULAR_EASEL ruling, 2026-12-12)
//   (f) the claim exporter refuses the SCD -> DCTERMS sameAs row, writes no line, and the refusal names the entry's pattern
// RED TWINS: the matcher matches nothing; a count difference ignored; a vague entry (no cure) accepted.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gate: the unmintable element is a named not-producible case, matched from the real refusal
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
const viewIri = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewIri'));
const { makeClaimExporter } = require(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'claimExporter'));

const REAL_MODULE_PATH = path.join(SPIKE_DIRECTORY_PATH, 'lib', 'viewRules.js');
const realRules = JSON.parse(fs.readFileSync(path.join(SPIKE_DIRECTORY_PATH, 'graphViewRules.json'), 'utf8'));
const turtleFacts = JSON.parse(runPython(path.join(SPIKE_DIRECTORY_PATH, 'lib', 'turtleFacts.py'), [spikeConfig.ontologyFilePath, spikeConfig.shapesFilePath]).stdoutText);
const cloneOf = (anything) => JSON.parse(JSON.stringify(anything));

const DCTERMS_VERSION = 'DCMI Metadata Terms 2020-01-20';
const dctermsMint = viewIri.elementIriFor({ sourceKey: 'DCTERMS', standardVersion: DCTERMS_VERSION, stableId: 'http://purl.org/dc/terms/description' });
const cedsMint = viewIri.elementIriFor({ sourceKey: 'CEDS', standardVersion: '14.0.0.0', stableId: 'https://w3id.org/CEDStandards/terms/P000033' });
const otherRefusal = viewIri.judgmentViewIriFor({ judgeIri: 'urn:x:judge', judgedSubjectIri: 'urn:x:s', meaningIri: 'urn:x:m', relation: 'exact' });
const sameAsRow = {
	assertionId: `https://w3id.org/EDUcore/assertion/${'a'.repeat(64)}/${'b'.repeat(64)}`,
	edgeType: 'DECLARED_CORRESPONDENCE',
	startNode: { stableId: 'scd:CompetencyDefinition.description', source: 'SCD', role: 'DmeProperty' },
	endNode: { stableId: 'http://purl.org/dc/terms/description', source: 'DCTERMS', role: 'DmeProperty', isMeaning: false },
	edgePropertyByName: { decisionBlockHash: 'a'.repeat(64), sourcePredicate: 'owl:sameAs', declaredBy: 'SCD', mappingKind: 'authored', mappingMethod: 'semapv:ManualMappingCuration' },
	judgedSubjectNode: null,
};
const claimTermSet = new Set(turtleFacts.termList.filter((oneTerm) => ['edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape'].some((shapeCurie) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1)).map((oneTerm) => oneTerm.term));
const sameAsResult = makeClaimExporter({ viewRules: realRules, turtleFacts, standardVersionBySourceKey: { SCD: '1484.20.3 draft', DCTERMS: DCTERMS_VERSION }, termCurieSet: claimTermSet }).claimLinesOf(sameAsRow);

const checksOver = (modulePath) => {
	delete require.cache[require.resolve(modulePath)];
	const viewRules = require(modulePath);
	const noCure = cloneOf(realRules);
	delete noCure.notProducibleList[0].cure;
	const noRowTerm = cloneOf(realRules);
	noRowTerm.notProducibleList[0].term = 'edc:NoSuchTerm';
	const matchedEntry = viewRules.notProducibleEntryFor(realRules, dctermsMint.error);
	const verdictOf = (graphName, leftOutCountByEntryName) => viewRules.leftOutVerdictOf({ viewRules: realRules, graphName, leftOutCountByEntryName, rowFamily: 'claim' });
	const exactVerdict = verdictOf('DEMO_currentAll_261206', { unmintableAbsoluteStableId: 26 });
	const shortVerdict = verdictOf('DEMO_currentAll_261206', { unmintableAbsoluteStableId: 25 });
	const otherGraphVerdict = verdictOf('DEV_someOtherGraph', { unmintableAbsoluteStableId: 26 });
	const strayNameVerdict = verdictOf('DEMO_currentAll_261206', { unmintableAbsoluteStableId: 26, somethingElse: 1 });
	const noExpectation = cloneOf(realRules);
	delete noExpectation.notProducibleList[0].expectedLeftOutClaimCountByGraph;
	return [
		check('the real rule is still well-formed', viewRules.rulesRefusalFor(realRules) === '', viewRules.rulesRefusalFor(realRules)),
		check('the real rule names unmintableAbsoluteStableId on edc:Element', realRules.notProducibleList.some((oneEntry) => oneEntry.name === 'unmintableAbsoluteStableId' && oneEntry.term === 'edc:Element'), JSON.stringify(realRules.notProducibleList.map((oneEntry) => oneEntry.name))),
		check('the real DCTERMS mint refusal is matched to that entry', dctermsMint.error !== undefined && matchedEntry !== undefined && matchedEntry.name === 'unmintableAbsoluteStableId', JSON.stringify({ dctermsMint, matched: matchedEntry && matchedEntry.name })),
		check('a CEDS element, with its declared prefix, mints', cedsMint.iri === 'https://w3id.org/EDUcore/CEDS/14.0.0.0/ceds:P000033', JSON.stringify(cedsMint)),
		check('a refusal of another kind matches no entry', otherRefusal.error !== undefined && viewRules.notProducibleEntryFor(realRules, otherRefusal.error) === undefined, JSON.stringify(otherRefusal)),
		check('an entry with no cure makes the rule refuse', /not-producible entry needs/.test(viewRules.rulesRefusalFor(noCure)), viewRules.rulesRefusalFor(noCure)),
		check('an entry for a term with no row makes the rule refuse', /not-producible entry needs/.test(viewRules.rulesRefusalFor(noRowTerm)), viewRules.rulesRefusalFor(noRowTerm)),
		check('26 left out on the demo graph agrees with the exact expectation', exactVerdict.agrees === true, exactVerdict.lineList.join('; ')),
		check('25 left out is reported as a difference and does not pass', shortVerdict.agrees === false && /25 claims left out, expected 26: DIFFERS/.test(shortVerdict.lineList.join('; ')), shortVerdict.lineList.join('; ')),
		check('a graph with no stated expectation is a difference', otherGraphVerdict.agrees === false && /no expected claim count for graph DEV_someOtherGraph/.test(otherGraphVerdict.lineList.join('; ')), otherGraphVerdict.lineList.join('; ')),
		check('a count under an unnamed reason is a difference', strayNameVerdict.agrees === false, strayNameVerdict.lineList.join('; ')),
		check('an entry with no expectation map makes the rule refuse', /not-producible entry needs/.test(viewRules.rulesRefusalFor(noExpectation)), viewRules.rulesRefusalFor(noExpectation)),
		check('the SCD -> DCTERMS sameAs claim is refused, no line written, matched by name', sameAsResult.lineList.length === 0 && sameAsResult.refusalList.some((text) => viewRules.notProducibleEntryFor(realRules, text) !== undefined), JSON.stringify(sameAsResult)),
	];
};

runChecksWithTwins({
	harness,
	realModulePath: REAL_MODULE_PATH,
	checksOver,
	twinList: [
		{ twinName: 'matcherBlind', fromText: 'viewRules.notProducibleList.find((oneEntry) => String(refusalText).indexOf(oneEntry.refusalPattern) !== -1 && ', toText: 'undefined && viewRules.notProducibleList.find((oneEntry) => ', expectRedLabel: 'the real DCTERMS mint refusal is matched to that entry' },
		{ twinName: 'countDifferenceIgnored', fromText: '		if (measuredCount !== expectedCount) {\n			agrees = false;\n		}', toText: '', expectRedLabel: '25 left out is reported as a difference and does not pass' },
		{ twinName: 'vagueEntryAccepted', fromText: '|| vagueFieldList.length > 0) {', toText: ') {', expectRedLabel: 'an entry with no cure makes the rule refuse' },
	],
});
harness.report();
