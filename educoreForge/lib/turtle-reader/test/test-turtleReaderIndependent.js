#!/usr/bin/env node
'use strict';

// test-turtleReaderIndependent.js — THE PROOF of the shared Turtle reader (educoreOntologyForge Phase 2): for each ontology file,
// the reader's triples against rdflib's reading of the same text, triple for triple. rdflib shares no code with the reader.
//
// HOW: the reader's triples are restated as N-Triples (nTriplesLineFor) and rdflib reads that restatement and the Turtle source;
// both graphs go through rdflib.compare.to_isomorphic and graph_diff. N-Triples is a channel with no abbreviations, so a fault in
// the restatement shows as a difference or a parse refusal, never as agreement.
//
// BLANK NODES. Labels are an artefact of each reader (this reader mints b0, b1, ...; rdflib mints its own), so a comparison by
// label would report differences that do not exist. Collapsing every blank node to one token (what lib/rdf-independent-check's
// RDF/XML comparison does, deliberately) would HIDE a real difference: two list nodes trading their items would compare equal.
// This suite does neither. to_isomorphic gives each blank node a canonical label computed from the graph's structure around it
// (RDF graph isomorphism, rdflib's RGDA1), so the comparison is independent of labels AND exact: two graphs agree only if they are
// isomorphic. Both halves are shown by twins below: relabelling every blank node stays IDENTICAL; swapping two list items between
// two different lists goes NOT IDENTICAL.
//
// ONE NORMALIZATION, declared: rdflib keeps a plain string's datatype absent, while RDF 1.1 (and this reader) say it is
// xsd:string. The comparison gives rdflib's plain strings xsd:string on both sides before comparing. Nothing else is normalized.
//
// THE ENVIRONMENT. rdflib comes from lib/rdf-independent-check's ensureEnvironment (the venv named by [independentCheck]
// rdfVenvDirPath). That library's compareRdfDocuments is not called: it reads RDF/XML only, and its blank-node collapse is the
// weakening described above. When rdflib cannot be had, a file's verdict is UNMEASURED and the suite FAILS; it never reads pass.
//
// THE FIXTURES are the text proven; their sha256 is in fixtures/ontology/SHA256SUMS and checked first. A changed fixture fails
// here by name before any comparison: the proof is of that text and no other.
//
// Run: node lib/turtle-reader/test/test-turtleReaderIndependent.js [-verbose]

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- the Turtle reader's triples against rdflib's, for each ontology file
SYNOPSIS
     ${moduleName} [-verbose] [-help]
EXIT STATUS
     0 every file IDENTICAL and every twin as expected;  1 otherwise, including when rdflib is unavailable (UNMEASURED).
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const harness = require('../../../test/testLib/harness')(moduleName);
const reader = require('../turtle-reader');
const rdfIndependentCheck = require('../../rdf-independent-check/rdf-independent-check')();

const ONTOLOGY_FIXTURE_DIR_PATH = path.join(__dirname, 'fixtures', 'ontology');
const ONTOLOGY_FILE_NAME_LIST = ['educoreOntology.ttl', 'educoreOntologyShapes.ttl'];
const SCRATCH_DIR_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'turtleReaderIndependent-'));
const COMPARE_TIMEOUT_MS = 120000;

const VERDICT = Object.freeze({ identical: 'IDENTICAL', notIdentical: 'NOT IDENTICAL', unmeasured: 'UNMEASURED' });
// verdictPasses — the ONE rule the suite applies to a verdict: only IDENTICAL passes. UNMEASURED is not a pass.
const verdictPasses = (verdictText) => verdictText === VERDICT.identical;

// the rdflib side, run inside the environment's python; one JSON object on stdout, never prose
const RDFLIB_COMPARE_SCRIPT_TEXT = `
import json, sys
try:
    import rdflib
    from rdflib import Graph, Literal
    from rdflib.namespace import XSD
    from rdflib.compare import to_isomorphic, graph_diff
except ImportError as importError:
    print(json.dumps({'unmeasuredReason': 'rdflib is not importable: %s' % importError}))
    sys.exit(0)
turtlePath, nTriplesPath = sys.argv[1], sys.argv[2]
def plainStringsTyped(graph):
    typedGraph = Graph()
    for subjectTerm, predicateTerm, objectTerm in graph:
        if isinstance(objectTerm, Literal) and objectTerm.datatype is None and objectTerm.language is None:
            objectTerm = Literal(str(objectTerm), datatype=XSD.string)
        typedGraph.add((subjectTerm, predicateTerm, objectTerm))
    return typedGraph
try:
    rdflibGraph = Graph().parse(turtlePath, format='turtle')
except Exception as parseError:
    print(json.dumps({'unmeasuredReason': 'rdflib could not read the Turtle source: %s' % parseError}))
    sys.exit(0)
try:
    readerGraph = Graph().parse(nTriplesPath, format='nt')
except Exception as parseError:
    print(json.dumps({'faultText': "rdflib could not read the reader's N-Triples restatement: %s" % parseError}))
    sys.exit(0)
inBoth, onlyRdflib, onlyReader = graph_diff(to_isomorphic(plainStringsTyped(rdflibGraph)), to_isomorphic(plainStringsTyped(readerGraph)))
sampleFor = lambda graph: sorted(' '.join(oneTerm.n3() for oneTerm in oneTriple)[:300] for oneTriple in graph)[:10]
print(json.dumps({
    'rdflibVersion': rdflib.__version__,
    'rdflibTripleCount': len(rdflibGraph),
    'readerTripleCount': len(readerGraph),
    'inBothCount': len(inBoth),
    'inRdflibNotReaderCount': len(onlyRdflib),
    'inReaderNotRdflibCount': len(onlyReader),
    'inRdflibNotReaderSampleList': sampleFor(onlyRdflib),
    'inReaderNotRdflibSampleList': sampleFor(onlyReader),
}))
`;

// compareWithRdflib — callback('', { verdictText, comparison, unmeasuredReason }) ; the callback error is for a fault in THIS
// suite's own plumbing only. environmentProvider is the seam: the real one is rdf-independent-check's ensureEnvironment.
const compareWithRdflib = ({ turtlePath, nTriplesText, environmentProvider }, callback) => {
	environmentProvider((environmentError, environment) => {
		if (environmentError) {
			callback('', { verdictText: VERDICT.unmeasured, unmeasuredReason: String(environmentError) });
			return;
		}
		const nTriplesPath = path.join(SCRATCH_DIR_PATH, `${crypto.randomBytes(6).toString('hex')}.nt`);
		fs.writeFileSync(nTriplesPath, nTriplesText);
		execFile(environment.pythonPath, ['-c', RDFLIB_COMPARE_SCRIPT_TEXT, turtlePath, nTriplesPath], { timeout: COMPARE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (runError, stdoutText, stderrText) => {
			if (runError) {
				callback('', { verdictText: VERDICT.unmeasured, unmeasuredReason: `the rdflib comparison did not run: ${runError.message} ${String(stderrText).slice(0, 300)}` });
				return;
			}
			let comparison;
			let parseFaultText = '';
			try {
				comparison = JSON.parse(stdoutText);
			} catch (parseError) {
				parseFaultText = parseError.message;
			}
			if (parseFaultText) {
				callback('', { verdictText: VERDICT.unmeasured, unmeasuredReason: `the rdflib comparison returned unparseable output (${parseFaultText}): ${String(stdoutText).slice(0, 300)}` });
				return;
			}
			if (comparison.unmeasuredReason !== undefined) {
				callback('', { verdictText: VERDICT.unmeasured, unmeasuredReason: comparison.unmeasuredReason });
				return;
			}
			if (comparison.faultText !== undefined) {
				callback('', { verdictText: VERDICT.notIdentical, comparison });
				return;
			}
			const isIdentical = comparison.rdflibTripleCount === comparison.readerTripleCount && comparison.inRdflibNotReaderCount === 0 && comparison.inReaderNotRdflibCount === 0;
			callback('', { verdictText: isIdentical ? VERDICT.identical : VERDICT.notIdentical, comparison });
		});
	});
};

// comparisonTextFor — one readable paragraph per comparison, printed for every file whatever the verdict
const comparisonTextFor = ({ verdictText, comparison, unmeasuredReason }) => {
	if (verdictText === VERDICT.unmeasured) {
		return `UNMEASURED: ${unmeasuredReason}`;
	}
	if (comparison.faultText !== undefined) {
		return `${verdictText}: ${comparison.faultText}`;
	}
	const lineList = [
		`${verdictText} (rdflib ${comparison.rdflibVersion}): rdflib ${comparison.rdflibTripleCount} triples, reader ${comparison.readerTripleCount}; in both ${comparison.inBothCount}; in rdflib not reader ${comparison.inRdflibNotReaderCount}; in reader not rdflib ${comparison.inReaderNotRdflibCount}`,
	];
	comparison.inRdflibNotReaderSampleList.forEach((oneSample) => lineList.push(`  rdflib only: ${oneSample}`));
	comparison.inReaderNotRdflibSampleList.forEach((oneSample) => lineList.push(`  reader only: ${oneSample}`));
	return lineList.join('\n');
};

const realEnvironmentProvider = (callback) => rdfIndependentCheck.ensureEnvironment(callback);
const withheldEnvironmentProvider = (callback) => callback('environment withheld BY THIS TEST (the unmeasured twin): no rdflib is offered');

// readerRestatementFor — the reader's read of one fixture, as N-Triples lines (refusal text when it refuses)
const readerRestatementFor = (fileName, fixtureDirPath) => {
	const readResult = reader.readTurtleText({ turtleText: fs.readFileSync(path.join(fixtureDirPath, fileName), 'utf8'), sourceFileName: fileName });
	return readResult.refusalText !== undefined ? { refusalText: readResult.refusalText } : { nTriplesLineList: readResult.tripleList.map(reader.nTriplesLineFor) };
};

const taskList = new taskListPlus();

// ---------------------------------------------------------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('fixtures — the text proven is the text SHA256SUMS records (a changed fixture fails HERE, by name)');
	const recordedShaByFileName = {};
	fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, 'SHA256SUMS'), 'utf8')
		.split('\n')
		.filter(Boolean)
		.forEach((oneLine) => {
			const [shaText, fileName] = oneLine.split(/\s+/);
			recordedShaByFileName[fileName] = shaText;
		});
	ONTOLOGY_FILE_NAME_LIST.forEach((fileName) => {
		const actualSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName))).digest('hex');
		harness.equal(`fixture ${fileName} matches its recorded sha256 (a mismatch means the text under proof was changed)`, actualSha, recordedShaByFileName[fileName]);
	});
	next('', args);
});

// ---------------------------------------------------------------------------------------------------------------------
ONTOLOGY_FILE_NAME_LIST.forEach((fileName) =>
	taskList.push((args, next) => {
		harness.section(`the proof — ${fileName}: the reader's triples against rdflib's, triple for triple`);
		const restatement = readerRestatementFor(fileName, ONTOLOGY_FIXTURE_DIR_PATH);
		if (restatement.refusalText !== undefined) {
			harness.ok(`the reader reads ${fileName}`, false, restatement.refusalText);
			next('', args);
			return;
		}
		const distinctLineCount = new Set(restatement.nTriplesLineList).size;
		harness.equal(`the reader states no triple of ${fileName} twice (${restatement.nTriplesLineList.length} read)`, distinctLineCount, restatement.nTriplesLineList.length);
		compareWithRdflib({ turtlePath: path.join(ONTOLOGY_FIXTURE_DIR_PATH, fileName), nTriplesText: restatement.nTriplesLineList.join('\n') + '\n', environmentProvider: realEnvironmentProvider }, (plumbingError, outcome) => {
			if (plumbingError) {
				next(plumbingError, args);
				return;
			}
			harness.note(comparisonTextFor(outcome));
			harness.ok(`${fileName}: ${outcome.verdictText} — same triple count from both readers and zero triples in one and not the other`, verdictPasses(outcome.verdictText), comparisonTextFor(outcome));
			next('', { ...args, [`baseline_${fileName}`]: restatement.nTriplesLineList });
		});
	}),
);

// ---------------------------------------------------------------------------------------------------------------------
// The subset fixtures: small texts that exercise what the ontology files do not (every escape, keyword and punctuation form the
// reader accepts), held to the same standard.
const SUBSET_FIXTURE_DIR_PATH = path.join(__dirname, 'fixtures', 'subset');
fs.readdirSync(SUBSET_FIXTURE_DIR_PATH)
	.filter((fileName) => fileName.endsWith('.ttl'))
	.sort()
	.forEach((fileName, fileIndex) =>
		taskList.push((args, next) => {
			if (fileIndex === 0) {
				harness.section('the subset fixtures — each against rdflib, triple for triple');
			}
			const restatement = readerRestatementFor(fileName, SUBSET_FIXTURE_DIR_PATH);
			if (restatement.refusalText !== undefined) {
				harness.ok(`the reader reads subset/${fileName}`, false, restatement.refusalText);
				next('', args);
				return;
			}
			compareWithRdflib({ turtlePath: path.join(SUBSET_FIXTURE_DIR_PATH, fileName), nTriplesText: restatement.nTriplesLineList.join('\n') + '\n', environmentProvider: realEnvironmentProvider }, (plumbingError, outcome) => {
				if (plumbingError) {
					next(plumbingError, args);
					return;
				}
				harness.ok(`subset/${fileName}: ${outcome.verdictText}${outcome.comparison ? ` (${outcome.comparison.rdflibTripleCount} triples)` : ''}`, verdictPasses(outcome.verdictText), comparisonTextFor(outcome));
				next('', args);
			});
		}),
	);

// ---------------------------------------------------------------------------------------------------------------------
// The twins. Each changes the READER'S SIDE only (the restatement handed to rdflib), so it measures the comparison itself.
const SHAPES_FILE_NAME = 'educoreOntologyShapes.ttl';
const comparisonTwinList = [
	{
		twinName: 'oneTripleDropped',
		expectedVerdictText: VERDICT.notIdentical,
		whatItShows: 'a triple the reader lost is caught and named',
		mutateLineList: (lineList) => lineList.filter((oneLine, lineIndex) => lineIndex !== lineList.findIndex((candidateLine) => !candidateLine.startsWith('_:'))),
	},
	{
		twinName: 'oneTripleInvented',
		expectedVerdictText: VERDICT.notIdentical,
		whatItShows: 'a triple the reader invented is caught and named',
		mutateLineList: (lineList) => lineList.concat(['<https://example.org/invented> <https://example.org/p> "invented" .']),
	},
	{
		twinName: 'everyBlankNodeRelabelled',
		expectedVerdictText: VERDICT.identical,
		whatItShows: 'the comparison does not depend on blank-node labels',
		mutateLineList: (lineList) => lineList.map((oneLine) => oneLine.replace(/_:b(\d+)/g, (matchText, digitText) => `_:renamed${1000 - Number(digitText)}x`)),
	},
	{
		twinName: 'listItemsTradedBetweenTwoLists',
		expectedVerdictText: VERDICT.notIdentical,
		whatItShows: 'a difference carried only by blank nodes is not hidden (collapsing blank nodes would call this identical)',
		mutateLineList: (lineList) => {
			// the first item of one list traded with an item of a DIFFERENT list: every triple keeps its predicate and object kind
			const RDF_FIRST_TEXT = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#first>';
			const RDF_REST_TEXT = '<http://www.w3.org/1999/02/22-rdf-syntax-ns#rest>';
			const partsFor = (oneLine) => ({ subjectText: oneLine.split(' ')[0], predicateText: oneLine.split(' ')[1], objectText: oneLine.split(' ').slice(2).join(' ').replace(/ \.$/, '') });
			const previousNodeByNode = {};
			lineList.map(partsFor).filter((oneParts) => oneParts.predicateText === RDF_REST_TEXT).forEach((oneParts) => {
				previousNodeByNode[oneParts.objectText] = oneParts.subjectText;
			});
			const headNodeFor = (nodeText) => (previousNodeByNode[nodeText] === undefined ? nodeText : headNodeFor(previousNodeByNode[nodeText]));
			const itemIndexList = lineList.map((oneLine, lineIndex) => (partsFor(oneLine).predicateText === RDF_FIRST_TEXT ? lineIndex : -1)).filter((lineIndex) => lineIndex !== -1);
			const firstItemIndex = itemIndexList[0];
			const firstParts = partsFor(lineList[firstItemIndex]);
			const otherItemIndex = itemIndexList.find((lineIndex) => headNodeFor(partsFor(lineList[lineIndex]).subjectText) !== headNodeFor(firstParts.subjectText) && partsFor(lineList[lineIndex]).objectText !== firstParts.objectText);
			const otherParts = partsFor(lineList[otherItemIndex]);
			const tradedLineList = lineList.slice();
			tradedLineList[firstItemIndex] = `${firstParts.subjectText} ${RDF_FIRST_TEXT} ${otherParts.objectText} .`;
			tradedLineList[otherItemIndex] = `${otherParts.subjectText} ${RDF_FIRST_TEXT} ${firstParts.objectText} .`;
			return tradedLineList;
		},
	},
];
comparisonTwinList.forEach((oneTwin) =>
	taskList.push((args, next) => {
		if (oneTwin === comparisonTwinList[0]) {
			harness.section(`twins — the comparison itself, on ${SHAPES_FILE_NAME} (each changes only the reader's restatement)`);
		}
		const baselineLineList = args[`baseline_${SHAPES_FILE_NAME}`];
		if (baselineLineList === undefined) {
			harness.ok(`twin '${oneTwin.twinName}' could run`, false, 'the baseline comparison did not complete, so no twin can be measured');
			next('', args);
			return;
		}
		const twinLineList = oneTwin.mutateLineList(baselineLineList);
		compareWithRdflib({ turtlePath: path.join(ONTOLOGY_FIXTURE_DIR_PATH, SHAPES_FILE_NAME), nTriplesText: twinLineList.join('\n') + '\n', environmentProvider: realEnvironmentProvider }, (plumbingError, outcome) => {
			if (plumbingError) {
				next(plumbingError, args);
				return;
			}
			harness.equal(`twin '${oneTwin.twinName}' reads ${oneTwin.expectedVerdictText}: ${oneTwin.whatItShows}`, outcome.verdictText, oneTwin.expectedVerdictText);
			harness.note(comparisonTextFor(outcome));
			next('', args);
		});
	}),
);

// ---------------------------------------------------------------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('unmeasured — with no rdflib the verdict is UNMEASURED, and UNMEASURED does not pass');
	compareWithRdflib({ turtlePath: path.join(ONTOLOGY_FIXTURE_DIR_PATH, SHAPES_FILE_NAME), nTriplesText: '', environmentProvider: withheldEnvironmentProvider }, (plumbingError, outcome) => {
		if (plumbingError) {
			next(plumbingError, args);
			return;
		}
		harness.equal('a withheld environment yields the verdict UNMEASURED', outcome.verdictText, VERDICT.unmeasured);
		harness.match('and names why', outcome.unmeasuredReason, /environment withheld BY THIS TEST/);
		harness.equal('the rule the proof applies to a verdict rejects UNMEASURED (it would fail this suite, never read pass)', verdictPasses(outcome.verdictText), false);
		next('', args);
	});
});
taskList.push((args, next) => {
	// a "python" that answers with prose (here /bin/echo, which prints its arguments): the output is not the comparison's JSON
	const proseEnvironmentProvider = (callback) => callback('', { pythonPath: '/bin/echo', created: false });
	compareWithRdflib({ turtlePath: path.join(ONTOLOGY_FIXTURE_DIR_PATH, SHAPES_FILE_NAME), nTriplesText: '', environmentProvider: proseEnvironmentProvider }, (plumbingError, outcome) => {
		if (plumbingError) {
			next(plumbingError, args);
			return;
		}
		harness.equal('an environment that answers with prose, not the comparison, also yields UNMEASURED', outcome.verdictText, VERDICT.unmeasured);
		harness.match('and names why', outcome.unmeasuredReason, /returned unparseable output/);
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	fs.rmSync(SCRATCH_DIR_PATH, { recursive: true, force: true });
	if (pipeError) {
		harness.ok('the suite ran to the end', false, String(pipeError));
	}
	harness.report();
});
