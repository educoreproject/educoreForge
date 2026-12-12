#!/usr/bin/env node
'use strict';

// test-shapeCheck.js — lib/shape-check: one ontology shape run by pySHACL over one slice (educoreOntologyForge Phase 6).
// Every active shape of ontology 0.4 is run on a CONFORMING slice (real view output: test/fixtures, cut from the demo graph by
// lib/graph-view) and on the same slice with ONE planted fault, which must be reported under the RIGHT shape at the planted
// node. The plants cover the twelve kinds the ontology's README lists, a judgment with two relations, and one plant for each
// shape the twelve do not reach. A runner twin (moduleDouble: the module compiled in memory with one mutation, nothing
// written to the tree) proves the planted sections can go red.
//
// Needs the shape-check Python environment ([ontologyShapeCheck] shapeCheckVenvDirPath; created on first use).
// Run: node lib/shape-check/test/test-shapeCheck.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- shape-check: every active ontology shape, conforming and with a planted fault, reported under its shape
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 all assertions passed;  1 at least one failed.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const harness = require('../../../test/testLib/harness')(moduleName);
const moduleDouble = require(path.join(__dirname, '..', '..', 'forge-framework', 'test', 'testSupport', 'moduleDouble'));

const SHAPE_CHECK_PATH = path.join(__dirname, '..', 'shape-check.js');
const shapeCheck = require(SHAPE_CHECK_PATH);
const FIXTURE_PATH = path.join(__dirname, 'fixtures');
const SNAPSHOT_PATH = path.join(__dirname, '..', '..', '..', 'forges', 'educoredmeontology', 'assets', 'standardSourceData', '02');
const ONTOLOGY_FILE_PATH = path.join(SNAPSHOT_PATH, 'educoreOntology.ttl');
const SHAPES_FILE_PATH = path.join(SNAPSHOT_PATH, 'educoreOntologyShapes.ttl');
const SCRATCH_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'shapeCheckTest-'));

const EDC = 'https://w3id.org/EDUcore/';
const RDF_TYPE = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#type>';
const edc = (localName) => `<${EDC}${localName}>`;
const shapeIriOf = (shapeCurie) => `${EDC}${shapeCurie.slice('edc:'.length)}`;
const BRIDGE_RELATION_LIST = ['exact', 'close', 'broad', 'narrow', 'related', 'bestMatch', 'alsoAcceptable'].map(edc);

const SHAPE_FIXTURE_LIST = JSON.parse(fs.readFileSync(path.join(FIXTURE_PATH, 'shapeFixtureList.json'), 'utf8')).fixtureList;
const lineListOf = (groupName) => fs.readFileSync(path.join(FIXTURE_PATH, `${groupName}.nt`), 'utf8').split('\n').filter((oneLine) => oneLine !== '');

// a line's subject, predicate and object as written (N-Triples: subject and predicate are always <iri>)
const tripleOf = (oneLine) => {
	const subjectEnd = oneLine.indexOf('> ') + 1;
	const predicateEnd = oneLine.indexOf('> ', subjectEnd + 1) + 1;
	return { subjectText: oneLine.slice(0, subjectEnd), predicateText: oneLine.slice(subjectEnd + 1, predicateEnd), objectText: oneLine.slice(predicateEnd + 1, oneLine.length - 2) };
};
const lineOf = ({ subjectText, predicateText, objectText }) => `${subjectText} ${predicateText} ${objectText} .`;
const iriTextOf = (bracketedText) => bracketedText.slice(1, -1);
const firstTriple = (lineList, test) => lineList.map(tripleOf).find(test);
const withoutLine = (lineList, triple) => lineList.filter((oneLine) => oneLine !== lineOf(triple));
const replacedLine = (lineList, triple, replacement) => lineList.map((oneLine) => (oneLine === lineOf(triple) ? lineOf({ ...triple, ...replacement }) : oneLine));
const subjectsTyped = (lineList, classLocalName) => lineList.map(tripleOf).filter((oneTriple) => oneTriple.predicateText === RDF_TYPE && oneTriple.objectText === edc(classLocalName)).map((oneTriple) => oneTriple.subjectText);
const objectOf = (lineList, subjectText, predicateLocalName) => (firstTriple(lineList, (oneTriple) => oneTriple.subjectText === subjectText && oneTriple.predicateText === edc(predicateLocalName)) || {}).objectText;
const bridgeAssertionOf = (lineList) => subjectsTyped(lineList, 'Assertion').find((assertionText) => BRIDGE_RELATION_LIST.indexOf(objectOf(lineList, assertionText, 'relation')) !== -1 && objectOf(lineList, assertionText, 'reportsJudgment') !== undefined);
const declaredAssertionOf = (lineList) => subjectsTyped(lineList, 'Assertion').find((assertionText) => objectOf(lineList, assertionText, 'declaredIn') !== undefined || objectOf(lineList, assertionText, 'relation') === edc('asDeclared'));

// =====================================================================================================================
// THE PLANTS: one fault each, the shape(s) that must report it, and the node it must be reported at. Every plant works on
// predicates and classes of the ontology alone; no standard's or hub's address is written here (the fixtures hold them).
// The claim group's three shapes run together, so a claim plant names EXACTLY which of them must fail.
// =====================================================================================================================
const CLAIM_SHAPE_LIST = ['edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape'];
const PLANT_LIST = [
	{ kindName: 'wrong kind', groupName: 'meaningShape', failingShapeList: ['edc:MeaningShape'], plant: (lineList) => {
		const kindTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('meaningKind') && oneTriple.objectText === edc('valueMeaning'));
		return { lineList: replacedLine(lineList, kindTriple, { objectText: edc('termMeaning') }), focusText: kindTriple.subjectText };
	} },
	{ kindName: 'wrong copied name', groupName: 'denormalizedPropertyNameShape', failingShapeList: ['edc:DenormalizedPropertyNameShape'], plant: (lineList) => {
		const nameTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('propertyName'));
		return { lineList: replacedLine(lineList, nameTriple, { objectText: '"a planted name that is not the slot element\'s"' }), focusText: nameTriple.subjectText };
	} },
	{ kindName: 'duplicate identity', groupName: 'meaningIdentityShape', failingShapeList: ['edc:MeaningIdentityShape'], plant: (lineList) => {
		const meaningText = subjectsTyped(lineList, 'Meaning')[0];
		const twinText = `<${iriTextOf(meaningText)}-plantedTwin>`;
		const twinLineList = lineList.map(tripleOf).filter((oneTriple) => oneTriple.subjectText === meaningText).map((oneTriple) => lineOf({ ...oneTriple, subjectText: twinText }));
		return { lineList: lineList.concat(twinLineList), focusText: meaningText };
	} },
	{ kindName: 'no source', groupName: 'elementShape', failingShapeList: ['edc:ElementShape'], plant: (lineList) => {
		const sourceTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('elementOf'));
		return { lineList: withoutLine(lineList, sourceTriple), focusText: sourceTriple.subjectText };
	} },
	{ kindName: 'two roles', groupName: 'elementShape', failingShapeList: ['edc:ElementShape'], plant: (lineList) => {
		const elementText = subjectsTyped(lineList, 'PropertyElement')[0];
		return { lineList: lineList.concat([lineOf({ subjectText: elementText, predicateText: RDF_TYPE, objectText: edc('ClassElement') })]), focusText: elementText };
	} },
	{ kindName: 'no decision block', groupName: 'claimShapes', failingShapeList: ['edc:AssertionShape'], plant: (lineList) => {
		const blockTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('inDecisionBlock'));
		return { lineList: withoutLine(lineList, blockTriple), focusText: blockTriple.subjectText };
	} },
	// a bridge with its judgment removed has no one standing behind it either, so AssertionShape reports it too
	{ kindName: 'no judgment', groupName: 'claimShapes', failingShapeList: ['edc:AssertionShape', 'edc:BridgeShape'], plant: (lineList) => {
		const bridgeText = bridgeAssertionOf(lineList);
		const judgmentTriple = firstTriple(lineList, (oneTriple) => oneTriple.subjectText === bridgeText && oneTriple.predicateText === edc('reportsJudgment'));
		return { lineList: withoutLine(lineList, judgmentTriple), focusText: bridgeText };
	} },
	{ kindName: 'bridge to an element', groupName: 'claimShapes', failingShapeList: ['edc:BridgeShape'], plant: (lineList) => {
		const bridgeText = bridgeAssertionOf(lineList);
		const objectTriple = firstTriple(lineList, (oneTriple) => oneTriple.subjectText === bridgeText && oneTriple.predicateText === edc('object'));
		return { lineList: replacedLine(lineList, objectTriple, { objectText: objectOf(lineList, bridgeText, 'subject') }), focusText: bridgeText };
	} },
	{ kindName: 'second citation', groupName: 'externalReferenceShape', failingShapeList: ['edc:ExternalReferenceShape'], plant: (lineList) => {
		const referenceText = subjectsTyped(lineList, 'ExternalReferenceElement')[0];
		const citingList = subjectsTyped(lineList, 'Assertion').slice(0, 2);
		const plantedLineList = citingList.reduce((soFar, assertionText) => {
			const subjectTriple = firstTriple(soFar, (oneTriple) => oneTriple.subjectText === assertionText && oneTriple.predicateText === edc('subject'));
			const relationTriple = firstTriple(soFar, (oneTriple) => oneTriple.subjectText === assertionText && oneTriple.predicateText === edc('relation'));
			return replacedLine(replacedLine(soFar, subjectTriple, { objectText: referenceText }), relationTriple, { objectText: edc('cites') });
		}, lineList);
		return { lineList: plantedLineList, focusText: referenceText };
	} },
	{ kindName: 'no one standing behind a claim', groupName: 'claimShapes', failingShapeList: ['edc:AssertionShape'], plant: (lineList) => {
		const declaredText = declaredAssertionOf(lineList);
		const declarerTriple = firstTriple(lineList, (oneTriple) => oneTriple.subjectText === declaredText && oneTriple.predicateText === edc('declaredIn'));
		return { lineList: withoutLine(lineList, declarerTriple), focusText: declaredText };
	} },
	{ kindName: 'citation from a non-reference', groupName: 'citationSubjectShape', failingShapeList: ['edc:CitationSubjectShape'], plant: (lineList) => {
		const assertionText = subjectsTyped(lineList, 'Assertion')[0];
		const relationTriple = firstTriple(lineList, (oneTriple) => oneTriple.subjectText === assertionText && oneTriple.predicateText === edc('relation'));
		return { lineList: replacedLine(lineList, relationTriple, { objectText: edc('cites') }), focusText: assertionText };
	} },
	{ kindName: 'declared correspondence ending at a meaning', groupName: 'publisherClaimShape', failingShapeList: ['edc:PublisherClaimShape'], plant: (lineList) => {
		const declaredText = declaredAssertionOf(lineList);
		const objectTriple = firstTriple(lineList, (oneTriple) => oneTriple.subjectText === declaredText && oneTriple.predicateText === edc('object'));
		return { lineList: replacedLine(lineList, objectTriple, { objectText: subjectsTyped(lineList, 'Meaning')[0] }), focusText: declaredText };
	} },
	{ kindName: 'a judgment with two relations', groupName: 'judgmentOneRelationShape', failingShapeList: ['edc:JudgmentOneRelationShape'], plant: (lineList) => {
		const reportTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('reportsJudgment'));
		const firstRelationText = objectOf(lineList, reportTriple.subjectText, 'relation');
		const secondText = `<${iriTextOf(reportTriple.subjectText)}-plantedSecondRelation>`;
		const secondLineList = [
			lineOf({ subjectText: secondText, predicateText: RDF_TYPE, objectText: edc('Assertion') }),
			lineOf({ subjectText: secondText, predicateText: edc('reportsJudgment'), objectText: reportTriple.objectText }),
			lineOf({ subjectText: secondText, predicateText: edc('relation'), objectText: firstRelationText === edc('broad') ? edc('narrow') : edc('broad') }),
		];
		return { lineList: lineList.concat(secondLineList), focusText: reportTriple.objectText };
	} },
	// the shapes the README's twelve do not reach
	{ kindName: 'a judgment with no judge', groupName: 'claimShapes', failingShapeList: ['edc:JudgmentShape'], plant: (lineList) => {
		const judgeTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('assertedBy') && subjectsTyped(lineList, 'Judgment').indexOf(oneTriple.subjectText) !== -1);
		return { lineList: withoutLine(lineList, judgeTriple), focusText: judgeTriple.subjectText };
	} },
	{ kindName: 'a provenance tier outside the five', groupName: 'provenanceTierShape', failingShapeList: ['edc:ProvenanceTierShape'], plant: (lineList) => {
		const tierTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('provenanceTier'));
		return { lineList: replacedLine(lineList, tierTriple, { objectText: edc('plantedTierNotInTheList') }), focusText: tierTriple.subjectText };
	} },
	{ kindName: 'a clue with no caveat', groupName: 'graphClueShape', failingShapeList: ['edc:GraphClueShape'], plant: (lineList) => {
		const caveatTriple = firstTriple(lineList, (oneTriple) => oneTriple.predicateText === edc('caveat'));
		return { lineList: withoutLine(lineList, caveatTriple), focusText: caveatTriple.subjectText };
	} },
];

// =====================================================================================================================
const runShapeOn = ({ candidate, pythonPath, shapeCurie, lineList, fileStem }, callback) => {
	const dataFilePath = path.join(SCRATCH_PATH, `${fileStem}.nt`);
	fs.writeFileSync(dataFilePath, `${lineList.join('\n')}\n`);
	candidate.runShape({ pythonPath, ontologyFilePath: ONTOLOGY_FILE_PATH, shapesFilePath: SHAPES_FILE_PATH, shapeIri: shapeIriOf(shapeCurie), dataFilePath }, callback);
};
// runs every shape of a group on one slice and calls back { shapeCurie: shapeRun }
const runGroupShapes = ({ candidate, pythonPath, shapeCurieList, lineList, fileStem }, callback) => {
	const taskList = new taskListPlus();
	shapeCurieList.forEach((shapeCurie) => {
		taskList.push((args, next) => {
			runShapeOn({ candidate, pythonPath, shapeCurie, lineList, fileStem }, (runError, shapeRun) => {
				if (runError) {
					next(`${shapeCurie}: ${runError}`);
					return;
				}
				next('', { ...args, [shapeCurie]: shapeRun });
			});
		});
	});
	pipeRunner(taskList.getList(), {}, callback);
};
const groupShapeListOf = (groupName) => SHAPE_FIXTURE_LIST.find((oneFixture) => oneFixture.groupName === groupName).shapeCurieList;

// a plant's outcome: '' when exactly its shapes fail and each reports the planted node, else what went wrong
const plantOutcomeOf = ({ candidate, pythonPath, onePlant }, callback) => {
	const planted = onePlant.plant(lineListOf(onePlant.groupName));
	const shapeCurieList = groupShapeListOf(onePlant.groupName);
	runGroupShapes({ candidate, pythonPath, shapeCurieList, lineList: planted.lineList, fileStem: `planted-${onePlant.kindName.replace(/[^A-Za-z]+/g, '_')}` }, (runError, runByShape) => {
		if (runError) {
			callback('', runError);
			return;
		}
		const failingShapeList = shapeCurieList.filter((shapeCurie) => runByShape[shapeCurie].verdict === 'fail');
		const missingFocusShape = onePlant.failingShapeList.find((shapeCurie) => runByShape[shapeCurie].violationList.every((oneViolation) => `<${oneViolation.focusNode}>` !== planted.focusText));
		const wrongSet = JSON.stringify(failingShapeList) !== JSON.stringify(onePlant.failingShapeList);
		callback('', wrongSet ? `failing ${JSON.stringify(failingShapeList)}, expected ${JSON.stringify(onePlant.failingShapeList)}` : missingFocusShape ? `${missingFocusShape} does not report the planted node ${planted.focusText}` : '');
	});
};

const taskList = new taskListPlus();

taskList.push((args, next) => {
	harness.section('the environment: made on first use, pinned, refused by name otherwise');
	harness.match('no venvDirPath setting is refused by name', shapeCheck.venvDirPathFor(() => ({})).error, /\[ontologyShapeCheck\] shapeCheckVenvDirPath is absent/);
	harness.equal('the pin agrees with itself', shapeCheck.versionRefusalOf({ installedPackageList: shapeCheck.PINNED_PACKAGE_LIST, pinnedPackageList: shapeCheck.PINNED_PACKAGE_LIST }), '');
	harness.match('a version other than the pin is refused, naming the package', shapeCheck.versionRefusalOf({ installedPackageList: [{ packageName: 'rdflib', version: '7.1.0' }, { packageName: 'pyshacl', version: '0.40.2' }], pinnedPackageList: shapeCheck.PINNED_PACKAGE_LIST }), /rdflib is 7\.1\.0, pinned 7\.6\.0/);
	harness.match('an absent package is refused, naming it', shapeCheck.versionRefusalOf({ installedPackageList: [{ packageName: 'rdflib', version: '7.6.0' }], pinnedPackageList: shapeCheck.PINNED_PACKAGE_LIST }), /pyshacl is absent, pinned 0\.40\.2/);
	const pinTwin = moduleDouble.loadWithMutations({ modulePath: SHAPE_CHECK_PATH, mutationList: [{ modulePath: SHAPE_CHECK_PATH, find: "return disagreementList.length === 0 ? '' :", replace: "return true ? '' :" }] });
	harness.equal('twin: a version check that agrees with anything is RED (it accepts 7.1.0)', pinTwin.versionRefusalOf({ installedPackageList: [{ packageName: 'rdflib', version: '7.1.0' }], pinnedPackageList: shapeCheck.PINNED_PACKAGE_LIST }), '');
	harness.match('a relative venvDirPath is refused', (() => { let refusalText; shapeCheck.ensureEnvironment({ venvDirPath: 'venv' }, (errorText) => { refusalText = errorText; }); return refusalText; })(), /absolute path/);
	const venvDirPathResolution = shapeCheck.venvDirPathFor(process.global.getConfig);
	if (venvDirPathResolution.error) {
		next(venvDirPathResolution.error);
		return;
	}
	shapeCheck.ensureEnvironment({ venvDirPath: venvDirPathResolution.value }, (environmentError, environment) => {
		if (environmentError) {
			next(environmentError);
			return;
		}
		harness.equal('the environment holds the pinned versions', JSON.stringify(environment.packageVersionList), JSON.stringify(shapeCheck.PINNED_PACKAGE_LIST));
		next('', { ...args, pythonPath: environment.pythonPath });
	});
});

taskList.push((args, next) => {
	harness.section('refusals: no verdict from a request that cannot be honoured');
	const refusalOf = (runShapeArguments, callback) => shapeCheck.runShape(runShapeArguments, (errorText) => callback(errorText));
	const fixtureFilePath = path.join(FIXTURE_PATH, 'meaningShape.nt');
	refusalOf({ pythonPath: args.pythonPath, ontologyFilePath: ONTOLOGY_FILE_PATH, shapesFilePath: SHAPES_FILE_PATH, dataFilePath: fixtureFilePath }, (missingShapeText) => {
		harness.match('no shapeIri is refused', missingShapeText, /shapeIri is required/);
		refusalOf({ pythonPath: args.pythonPath, ontologyFilePath: ONTOLOGY_FILE_PATH, shapesFilePath: SHAPES_FILE_PATH, shapeIri: shapeIriOf('edc:HubShape'), dataFilePath: fixtureFilePath }, (deactivatedText) => {
			harness.match('a deactivated shape is refused, never run', deactivatedText, /HubShape is sh:deactivated/);
			refusalOf({ pythonPath: args.pythonPath, ontologyFilePath: ONTOLOGY_FILE_PATH, shapesFilePath: SHAPES_FILE_PATH, shapeIri: shapeIriOf('edc:NoSuchShape'), dataFilePath: fixtureFilePath }, (unknownText) => {
				harness.match('a shape the file does not hold is refused', unknownText, /NoSuchShape is not a sh:NodeShape/);
				refusalOf({ pythonPath: args.pythonPath, ontologyFilePath: ONTOLOGY_FILE_PATH, shapesFilePath: SHAPES_FILE_PATH, shapeIri: shapeIriOf('edc:MeaningShape'), dataFilePath: path.join(SCRATCH_PATH, 'absent.nt') }, (absentText) => {
					harness.match('an absent slice file is refused', absentText, /does not exist: dataFilePath/);
					next('', args);
				});
			});
		});
	});
});

taskList.push((args, next) => {
	harness.section('every active shape conforms on its real slice, and counts the nodes it checked');
	const conformingTaskList = new taskListPlus();
	SHAPE_FIXTURE_LIST.forEach((oneFixture) => {
		conformingTaskList.push((innerArgs, innerNext) => {
			runGroupShapes({ candidate: shapeCheck, pythonPath: args.pythonPath, shapeCurieList: oneFixture.shapeCurieList, lineList: lineListOf(oneFixture.groupName), fileStem: `conforming-${oneFixture.groupName}` }, (runError, runByShape) => {
				if (runError) {
					innerNext(runError);
					return;
				}
				oneFixture.shapeCurieList.forEach((shapeCurie) => {
					const shapeRun = runByShape[shapeCurie];
					harness.ok(`${shapeCurie} on ${oneFixture.fixtureFileName}: pass, ${shapeRun.focusNodeCount} node(s) checked`, shapeRun.verdict === 'pass' && shapeRun.focusNodeCount > 0 && shapeRun.violationCount === 0, JSON.stringify(shapeRun.violationList.slice(0, 2)));
				});
				innerNext('', innerArgs);
			});
		});
	});
	pipeRunner(conformingTaskList.getList(), {}, (conformingError) => next(conformingError, args));
});

taskList.push((args, next) => {
	harness.section('every planted fault is reported under the right shape, at the planted node');
	const plantTaskList = new taskListPlus();
	PLANT_LIST.forEach((onePlant) => {
		plantTaskList.push((innerArgs, innerNext) => {
			plantOutcomeOf({ candidate: shapeCheck, pythonPath: args.pythonPath, onePlant }, (unused, outcomeText) => {
				harness.equal(`${onePlant.kindName}: reported by ${onePlant.failingShapeList.join(', ')}`, outcomeText, '');
				innerNext('', innerArgs);
			});
		});
	});
	pipeRunner(plantTaskList.getList(), {}, (plantError) => next(plantError, args));
});

taskList.push((args, next) => {
	harness.section('twin: a runner that reads every run as conforming is RED on a plant');
	const blindRunner = moduleDouble.loadWithMutations({ modulePath: SHAPE_CHECK_PATH, mutationList: [{ modulePath: SHAPE_CHECK_PATH, find: 'verdict: answer.conforms ?', replace: 'verdict: true ?' }] });
	plantOutcomeOf({ candidate: blindRunner, pythonPath: args.pythonPath, onePlant: PLANT_LIST[0] }, (unused, outcomeText) => {
		harness.match('twin \'verdictAlwaysPass\' is RED on the wrong-kind plant', outcomeText, /failing \[\], expected \["edc:MeaningShape"\]/);
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(SCRATCH_PATH, { recursive: true, force: true });
	harness.report();
});
