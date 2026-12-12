#!/usr/bin/env node
'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = `
NAME
     ${moduleName} -- the ontology forge Phase 1 spike: the graph's RDF view, run through the ontology's shapes at full size

SYNOPSIS
     node ${moduleName}.js --graph=<graphName> [-help]

DESCRIPTION
     Reads the graph ONLY through the query script named in spikeConfig.json (demoQ.sh: HTTP with Access-Mode: READ, the
     password read on the server and never seen here), one statement at a time, 5,000 rows a page at most, keyset-ordered;
     each answer is cached under <spikeDataDirectoryPath>/queryCache so a re-run asks the server nothing.
     Then, by measurement:
       1. exports every meaning (HubReference) as the edc:MeaningShape slice and runs that shape on all of them;
       2. exports every claim edge (the view rule's Assertion edge types) as the AssertionShape/BridgeShape/JudgmentShape slice,
          with each bridge's Judgment at its D10 view address, and runs each of the three shapes;
       3. counts by query the judged pairs with more than one relation, judge or decision block;
       4. runs the identity rule (rules 3 and 4) as one grouped query on all meanings, and as edc:MeaningIdentityShape on the
          first <identitySampleSize> meanings by addressSignature, and compares the two verdicts meaning by meaning;
       5. plants the work order's five faults in COPIES of the exported files and checks each is reported under its shape;
       6. prints the view rule's row counts.
     Prints the acceptance block, and writes the full run report (examples, refusals, every timing) to
     <spikeDataDirectoryPath>/runs/<graphName>-<time>/runReport.json.

     A full-size shape run that passes ten minutes is stopped and reported (the brief's stop): nothing is redesigned here.

OPTIONS
     --graph=<graphName>   required; must equal spikeConfig.json graphName (the graph the query script is wired to)
     --ontology=<version>  required; a version spikeConfig.json ontologyByVersion names (0.1 or 0.2), whose two Turtle
                           files must still carry the recorded sha256; it also picks that version's view rule file

EXIT STATUS
     0 the spike ran to the end (a shape's verdict, conforms or not, is a measurement, not a failure);
     1 refused, a server error, a refusal no notProducibleList entry names, a stopped run, a planted fault not reported, or a
       count of left-out claims that differs from the rule's exact expectation for this graph.
`;

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const TREE_ROOT = path.join(__dirname, '..', '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText });
const { xLog, commandLineParameters } = process.global;
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const viewRulesLib = require(path.join(__dirname, 'lib', 'viewRules'));
const viewIri = require(path.join(__dirname, 'lib', 'viewIri'));
const { makeGraphReader } = require(path.join(__dirname, 'lib', 'graphReader'));
const { makeGraphQueries, identityAgreementOf, localIdentityGroupingOf } = require(path.join(__dirname, 'lib', 'graphQueries'));
const { makeMeaningExporter } = require(path.join(__dirname, 'lib', 'meaningExporter'));
const { makeClaimExporter } = require(path.join(__dirname, 'lib', 'claimExporter'));
const { plantFaultsIn, plantedVerdictOf, plantShapeFaultIn, SHAPE_FAULT_LIST } = require(path.join(__dirname, 'lib', 'plantFaults'));
const { sliceLinesOf, rowFamilyListByShape, expectationRowFamilyByFamily } = require(path.join(__dirname, 'lib', 'shapeSlice'));
const { graphRefusalOf, configRefusalOf, ontologyChoiceOf } = require(path.join(__dirname, 'lib', 'spikeArguments'));

const spikeConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'spikeConfig.json'), 'utf8'));
const CLAIM_SHAPE_LIST = ['edc:AssertionShape', 'edc:BridgeShape', 'edc:JudgmentShape'];
const SHAPE_RUN_TIMEOUT_MILLISECONDS = 10 * 60 * 1000;
const EXAMPLE_COUNT = 3;

const flagValueOf = (flagName) => {
	const flagValue = commandLineParameters.values[flagName];
	return Array.isArray(flagValue) ? flagValue[0] : flagValue;
};
const refuse = (refusalText) => {
	xLog.error(`${moduleName}: REFUSED: ${refusalText}\n(${moduleName} -help for the full page)`);
	process.exit(1);
};

const configRefusal = configRefusalOf({ spikeConfig, fileExists: fs.existsSync, spikeDirectoryPath: __dirname });
if (configRefusal) {
	refuse(configRefusal);
}
const graphName = flagValueOf('graph');
const graphRefusal = graphRefusalOf({ graphName, configuredGraphName: spikeConfig.graphName });
if (graphRefusal) {
	refuse(graphRefusal);
}
const ontologyChoice = ontologyChoiceOf({ ontologyVersionText: flagValueOf('ontology'), spikeConfig, sha256Of: (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex') });
if (ontologyChoice.error) {
	refuse(ontologyChoice.error);
}
const viewRules = JSON.parse(fs.readFileSync(path.join(__dirname, ontologyChoice.viewRulesFileName), 'utf8'));
const runDirectoryPath = path.join(spikeConfig.spikeDataDirectoryPath, 'runs', `${graphName}-${new Date().toISOString().replace(/[:.]/g, '')}`);
const exportDirectoryPath = path.join(runDirectoryPath, 'exports');
fs.mkdirSync(exportDirectoryPath, { recursive: true });
// the run report is the program's own record, kept outside the pipe's args so a stopped run still writes what it measured
const report = { graphName, ontologyChoice, runDirectoryPath, startedAt: new Date().toISOString() };
const secondsSince = (startMilliseconds) => Math.round((Date.now() - startMilliseconds) / 100) / 10;

// one Python program, its JSON on stdin and out; the ten-minute stop is the timeout
const pythonJsonOf = (scriptName, argumentList, stdinText) => {
	const ran = spawnSync(spikeConfig.pythonExecutablePath, ['-I', path.join(__dirname, 'lib', scriptName)].concat(argumentList), { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, input: stdinText, timeout: SHAPE_RUN_TIMEOUT_MILLISECONDS });
	if (ran.error && ran.error.code === 'ETIMEDOUT') {
		return { error: `STOP: ${scriptName} passed ten minutes (${SHAPE_RUN_TIMEOUT_MILLISECONDS / 1000} s) and was stopped; this is the brief's stop for the supervisor` };
	}
	if (ran.status !== 0) {
		return { error: `${scriptName} exited ${ran.status}${ran.signal ? ` (signal ${ran.signal}: possibly out of memory)` : ''}: ${(ran.stderr || '').slice(-1500)}` };
	}
	return { result: JSON.parse(ran.stdout) };
};
const shapeRunOf = ({ dataFilePathList, shapeCurieList, watchedFocusIriList }) => pythonJsonOf('runShapes.py', [], JSON.stringify({ ontologyFilePath: ontologyChoice.ontologyFilePath, shapesFilePath: ontologyChoice.shapesFilePath, dataFilePathList, shapeCurieList, watchedFocusIriList: watchedFocusIriList || [] }));
const termSetFor = (turtleFacts, shapeCurieList) => new Set(turtleFacts.termList.filter((oneTerm) => shapeCurieList.some((shapeCurie) => oneTerm.usedByShapeList.indexOf(shapeCurie) !== -1)).map((oneTerm) => oneTerm.term));

// writes the lines a row list gives, row by row (the full files are too large to hold as one string comfortably)
const writeLinesOf = ({ filePath, headLineList, rowList, linesOfRow }) => {
	const fileDescriptor = fs.openSync(filePath, 'w');
	const refusalList = [];
	let lineCount = 0;
	const writeList = (lineList) => {
		if (lineList.length > 0) {
			fs.writeSync(fileDescriptor, `${lineList.join('\n')}\n`);
			lineCount += lineList.length;
		}
	};
	writeList(headLineList);
	rowList.forEach((oneRow) => {
		const made = linesOfRow(oneRow);
		made.refusalList.forEach((refusalText) => refusalList.push(refusalText));
		writeList(made.lineList);
	});
	fs.closeSync(fileDescriptor);
	return { lineCount, refusalList };
};
const refusalSummaryOf = (refusalList) => ({ refusalCount: refusalList.length, exampleList: refusalList.slice(0, EXAMPLE_COUNT) });

const taskList = new taskListPlus();

// the inputs: the Turtle's facts, the view rule checked against them, and the road to the graph
taskList.push((args, next) => {
	const facts = pythonJsonOf('turtleFacts.py', [ontologyChoice.ontologyFilePath, ontologyChoice.shapesFilePath]);
	if (facts.error) {
		return next(`turtleFacts: ${facts.error}`);
	}
	const turtleFacts = facts.result;
	const rulesRefusal = viewRulesLib.rulesRefusalFor(viewRules);
	const coverage = viewRulesLib.coverageOf(viewRules, turtleFacts);
	const disagreementList = viewRulesLib.turtleDisagreementListOf(viewRules, turtleFacts);
	if (rulesRefusal || coverage.termWithNoRowList.length > 0 || disagreementList.length > 0) {
		return next(`the view rule does not stand: ${JSON.stringify({ rulesRefusal, termWithNoRowList: coverage.termWithNoRowList, disagreementList })}`);
	}
	const graphReader = makeGraphReader({ queryScriptPath: path.resolve(__dirname, spikeConfig.demoQueryScriptPath), cacheDirectoryPath: path.join(spikeConfig.spikeDataDirectoryPath, 'queryCache', graphName) });
	if (graphReader.error) {
		return next(graphReader.error);
	}
	next('', { ...args, turtleFacts, graphReader, graphQueries: makeGraphQueries(viewRules) });
});

// the graph's own small facts
taskList.push((args, next) => {
	const answerByName = {};
	for (const statementName of ['standardVersionList', 'hubList', 'meaningCount', 'claimCountByEdgeType']) {
		const statement = args.graphQueries.statementFor(statementName);
		const answer = statement.error ? statement : args.graphReader.rowListOf(statement.cypherText);
		if (answer.error) {
			return next(`${statementName}: ${answer.error}`);
		}
		answerByName[statementName] = answer.rowList;
	}
	const standardVersionBySourceKey = {};
	answerByName.standardVersionList.forEach((oneRow) => {
		standardVersionBySourceKey[oneRow[0]] = oneRow[1];
	});
	const hubRowList = answerByName.hubList.map((oneRow) => ({ hubName: oneRow[0], version: oneRow[1] }));
	report.graphFacts = { standardVersionBySourceKey, hubRowList, meaningCount: answerByName.meaningCount[0][0], claimCountByEdgeType: answerByName.claimCountByEdgeType };
	next('', { ...args, standardVersionBySourceKey, hubRowList });
});

// 1. every meaning: export the MeaningShape slice, run the shape
taskList.push((args, next) => {
	const exportStart = Date.now();
	const paged = args.graphReader.pagedRowListOf({ pageCypherFor: (afterOrderText, pageRowLimit) => args.graphQueries.statementFor('meaningPage', afterOrderText, pageRowLimit).cypherText, orderColumnIndex: 0, pageRowLimit: spikeConfig.pageRowLimit });
	if (paged.error) {
		return next(`meaning export: ${paged.error}`);
	}
	const meaningRowList = paged.rowList.map(args.graphQueries.meaningRowOf);
	const exporter = makeMeaningExporter({ viewRules, turtleFacts: args.turtleFacts, standardVersionBySourceKey: args.standardVersionBySourceKey, termCurieSet: termSetFor(args.turtleFacts, ['edc:MeaningShape']) });
	const meaningFilePath = path.join(exportDirectoryPath, 'meanings-MeaningShape.nt');
	const written = writeLinesOf({ filePath: meaningFilePath, headLineList: exporter.hubLinesOf(args.hubRowList).lineList, rowList: meaningRowList, linesOfRow: exporter.meaningLinesOf });
	const exportSeconds = secondsSince(exportStart);
	report.meaningExport = { meaningCount: meaningRowList.length, pageCount: paged.pageCount, cachedPageCount: paged.cachedPageCount, serverSecondsWhenAsked: paged.askSecondsTotal, unrecordedPageCount: paged.unrecordedPageCount, lineCount: written.lineCount, exportSeconds, filePath: meaningFilePath, ...refusalSummaryOf(written.refusalList) };
	if (written.refusalList.length > 0) {
		return next(`the rule refused ${written.refusalList.length} meaning rows: ${JSON.stringify(written.refusalList.slice(0, EXAMPLE_COUNT))}`);
	}
	const shapeRun = shapeRunOf({ dataFilePathList: [meaningFilePath], shapeCurieList: ['edc:MeaningShape'] });
	if (shapeRun.error) {
		return next(`edc:MeaningShape on all meanings: ${shapeRun.error}`);
	}
	report.meaningShape = shapeRun.result;
	next('', { ...args, meaningRowList, meaningFilePath });
});

// 2. every claim: export the three claim shapes' slice, run each
taskList.push((args, next) => {
	const exportStart = Date.now();
	const paged = args.graphReader.pagedRowListOf({ pageCypherFor: (afterOrderText, pageRowLimit) => args.graphQueries.statementFor('claimPage', afterOrderText, pageRowLimit).cypherText, orderColumnIndex: 0, pageRowLimit: spikeConfig.pageRowLimit });
	if (paged.error) {
		return next(`claim export: ${paged.error}`);
	}
	const claimRowList = paged.rowList.map(args.graphQueries.claimRowOf);
	const exporter = makeClaimExporter({ viewRules, turtleFacts: args.turtleFacts, standardVersionBySourceKey: args.standardVersionBySourceKey, termCurieSet: termSetFor(args.turtleFacts, CLAIM_SHAPE_LIST) });
	const judgmentIriSet = new Set();
	const relationSetByJudgmentIri = new Map();
	// a claim the address scheme cannot address is LEFT OUT of the view, counted and named (never given an invented address)
	const leftOutList = [];
	const claimFilePath = path.join(exportDirectoryPath, 'claims-AssertionBridgeJudgment.nt');
	const written = writeLinesOf({
		filePath: claimFilePath,
		headLineList: [],
		rowList: claimRowList,
		linesOfRow: (oneRow) => {
			const made = exporter.claimLinesOf(oneRow);
			if (made.refusalList.length > 0) {
				const entryList = made.refusalList.map((refusalText) => viewRulesLib.notProducibleEntryFor(viewRules, refusalText) || { name: 'UNEXPLAINED', reason: refusalText });
				const unmintableElementList = [oneRow.startNode, oneRow.endNode.isMeaning ? null : oneRow.endNode, oneRow.judgedSubjectNode]
					.filter((oneNode) => oneNode && args.standardVersionBySourceKey[oneNode.source] !== undefined && viewIri.elementIriFor({ sourceKey: oneNode.source, standardVersion: args.standardVersionBySourceKey[oneNode.source], stableId: oneNode.stableId }).error !== undefined)
					.map((oneNode) => ({ standard: oneNode.source, stableId: oneNode.stableId }));
				leftOutList.push({ notProducibleNameList: [...new Set(entryList.map((oneEntry) => oneEntry.name))], reasonList: [...new Set(entryList.map((oneEntry) => oneEntry.reason))], unmintableElementList, assertionId: oneRow.assertionId, edgeType: oneRow.edgeType, subjectSource: oneRow.startNode.source, objectSource: oneRow.endNode.source, sourcePredicate: oneRow.edgePropertyByName.sourcePredicate, declaredBy: oneRow.edgePropertyByName.declaredBy, refusalList: made.refusalList });
			}
			if (made.judgmentIri) {
				judgmentIriSet.add(made.judgmentIri);
				relationSetByJudgmentIri.set(made.judgmentIri, (relationSetByJudgmentIri.get(made.judgmentIri) || new Set()).add(oneRow.edgeType));
			}
			return made;
		},
	});
	const bridgeEdgeTypeSet = new Set(args.graphQueries.bridgeEdgeTypeList);
	const bridgeCount = claimRowList.filter((oneRow) => bridgeEdgeTypeSet.has(oneRow.edgeType)).length;
	report.claimExport = {
		claimCount: claimRowList.length,
		bridgeCount,
		declaredCorrespondenceCount: claimRowList.filter((oneRow) => oneRow.edgeType === 'DECLARED_CORRESPONDENCE').length,
		otherCount: claimRowList.length - bridgeCount - claimRowList.filter((oneRow) => oneRow.edgeType === 'DECLARED_CORRESPONDENCE').length,
		judgmentCount: judgmentIriSet.size,
		judgmentsWithMoreThanOneRelationInTheView: [...relationSetByJudgmentIri.values()].filter((relationSet) => relationSet.size > 1).length,
		pageCount: paged.pageCount,
		cachedPageCount: paged.cachedPageCount,
		serverSecondsWhenAsked: paged.askSecondsTotal,
		unrecordedPageCount: paged.unrecordedPageCount,
		lineCount: written.lineCount,
		exportSeconds: secondsSince(exportStart),
		filePath: claimFilePath,
		...refusalSummaryOf(written.refusalList),
	};
	const leftOutCountByKind = {};
	leftOutList.forEach((oneLeftOut) => {
		const kindText = `${oneLeftOut.notProducibleNameList.join('+')}: ${oneLeftOut.edgeType} ${oneLeftOut.subjectSource} -> ${oneLeftOut.objectSource}${oneLeftOut.sourcePredicate ? ` ${oneLeftOut.sourcePredicate}` : ''}`;
		leftOutCountByKind[kindText] = (leftOutCountByKind[kindText] || 0) + 1;
	});
	report.claimExport.leftOutOfView = { leftOutCount: leftOutList.length, leftOutCountByKind, exampleList: leftOutList.slice(0, EXAMPLE_COUNT), leftOutList };
	const leftOutCountByEntryName = {};
	leftOutList.forEach((oneLeftOut) => oneLeftOut.notProducibleNameList.forEach((entryName) => {
		leftOutCountByEntryName[entryName] = (leftOutCountByEntryName[entryName] || 0) + 1;
	}));
	report.claimExport.leftOutOfView.leftOutCountByEntryName = leftOutCountByEntryName;
	report.claimExport.leftOutOfView.expectationVerdict = viewRulesLib.leftOutVerdictOf({ viewRules, graphName, leftOutCountByEntryName, rowFamily: 'claim' });
	const unexplainedList = leftOutList.filter((oneLeftOut) => oneLeftOut.notProducibleNameList.indexOf('UNEXPLAINED') !== -1);
	if (unexplainedList.length > 0) {
		return next(`${unexplainedList.length} claims were refused for a reason no notProducibleList entry names: ${JSON.stringify(unexplainedList.slice(0, EXAMPLE_COUNT))}`);
	}
	report.claimShapeList = [];
	for (const shapeCurie of CLAIM_SHAPE_LIST) {
		const shapeRun = shapeRunOf({ dataFilePathList: [claimFilePath], shapeCurieList: [shapeCurie] });
		if (shapeRun.error) {
			return next(`${shapeCurie} on all claims: ${shapeRun.error}`);
		}
		report.claimShapeList.push({ shapeCurie, ...shapeRun.result });
	}
	next('', { ...args, claimFilePath, claimRowList });
});

// 3. the judged pairs, by query
taskList.push((args, next) => {
	const answer = args.graphReader.rowListOf(args.graphQueries.statementFor('judgedPairCounts').cypherText);
	if (answer.error) {
		return next(`judged pairs: ${answer.error}`);
	}
	const [judgedPairCount, moreThanOneRelation, moreThanOneJudge, moreThanOneBlock] = answer.rowList[0];
	report.judgedPairs = { judgedPairCount, moreThanOneRelation, moreThanOneJudge, moreThanOneBlock };
	next('', args);
});

// 4. the identity rule: grouped query on all meanings (and the same rule locally as a second witness); shape on the sample
taskList.push((args, next) => {
	const groupedStart = Date.now();
	const grouped = args.graphReader.rowListOf(args.graphQueries.statementFor('identityGrouped').cypherText);
	if (grouped.error) {
		return next(`identity grouped query: ${grouped.error}`);
	}
	const groupedSeconds = grouped.fromCache ? grouped.askSeconds : secondsSince(groupedStart);
	const groupedFromCache = grouped.fromCache;
	const groupedOf = (rowList) => rowList.map((oneRow) => ({ isTerm: oneRow[0], identityCount: oneRow[1], meaningCount: oneRow[2], duplicateGroupList: oneRow[3] }));
	const groupedAll = groupedOf(grouped.rowList);
	const localAll = localIdentityGroupingOf(args.meaningRowList);
	const sampleSize = spikeConfig.identitySampleSize;
	const sampleMembers = args.graphReader.rowListOf(args.graphQueries.statementFor('identitySampleMemberList', sampleSize).cypherText);
	const groupedSample = args.graphReader.rowListOf(args.graphQueries.statementFor('identityGrouped', sampleSize).cypherText);
	if (sampleMembers.error || groupedSample.error) {
		return next(`identity sample: ${sampleMembers.error || groupedSample.error}`);
	}
	const sampleStableIdSet = new Set(sampleMembers.rowList[0][0]);
	const sampleRowList = args.meaningRowList.filter((oneRow) => sampleStableIdSet.has(oneRow.stableId));
	const localSampleOrderList = args.meaningRowList.map((oneRow) => oneRow.addressSignature).sort().slice(0, sampleSize);
	const exporter = makeMeaningExporter({ viewRules, turtleFacts: args.turtleFacts, standardVersionBySourceKey: args.standardVersionBySourceKey, termCurieSet: termSetFor(args.turtleFacts, ['edc:MeaningIdentityShape']) });
	const sampleFilePath = path.join(exportDirectoryPath, `meanings-MeaningIdentityShape-sample${sampleSize}.nt`);
	const written = writeLinesOf({ filePath: sampleFilePath, headLineList: [], rowList: sampleRowList, linesOfRow: exporter.meaningLinesOf });
	const shapeRun = shapeRunOf({ dataFilePathList: [sampleFilePath], shapeCurieList: ['edc:MeaningIdentityShape'] });
	if (shapeRun.error) {
		return next(`edc:MeaningIdentityShape on the sample: ${shapeRun.error}`);
	}
	const groupedSampleList = groupedOf(groupedSample.rowList);
	// ruling 2026-12-12: the sample is fixed (first by addressSignature) and must hold both term and non-term meanings
	const sampleKindList = [false, true].map((isTerm) => ({ isTerm, meaningCount: (groupedSampleList.find((one) => one.isTerm === isTerm) || { meaningCount: 0 }).meaningCount }));
	if (sampleKindList.some((oneKind) => !(oneKind.meaningCount > 0))) {
		return next(`identity sample of ${sampleSize}: it must hold both non-term and term meanings, and holds ${JSON.stringify(sampleKindList)}`);
	}
	const agreement = identityAgreementOf({
		groupedDuplicateGroupList: groupedSampleList.reduce((soFar, one) => soFar.concat(one.duplicateGroupList), []),
		shapeViolatingFocusIriList: shapeRun.result.violatingFocusIriListByTopShape['edc:MeaningIdentityShape'],
		meaningIriOfStableId: (stableId) => viewIri.meaningIriFor(stableId).iri,
	});
	report.identity = {
		groupedAll,
		groupedSeconds,
		groupedFromCache,
		localAll: localAll.map((one) => ({ isTerm: one.isTerm, identityCount: one.identityCount, meaningCount: one.meaningCount, duplicateGroupCount: one.duplicateGroupList.length })),
		localAgreesWithGrouped: JSON.stringify(localAll.map((one) => [one.isTerm, one.identityCount, one.meaningCount])) === JSON.stringify(groupedAll.map((one) => [one.isTerm, one.identityCount, one.meaningCount])),
		sampleSize,
		sampleKindList,
		sampleMemberCount: sampleStableIdSet.size,
		sampleRowsFound: sampleRowList.length,
		sampleIsFirstByAddressSignature: sampleRowList.every((oneRow) => oneRow.addressSignature <= localSampleOrderList[localSampleOrderList.length - 1]) && sampleRowList.length === sampleSize,
		sampleLineCount: written.lineCount,
		groupedSample: groupedSampleList.map((one) => ({ isTerm: one.isTerm, identityCount: one.identityCount, meaningCount: one.meaningCount, duplicateGroupCount: one.duplicateGroupList.length })),
		shapeOnSample: shapeRun.result,
		agreement,
		...refusalSummaryOf(written.refusalList),
	};
	if (written.refusalList.length > 0) {
		return next(`the rule refused ${written.refusalList.length} sample meaning rows: ${JSON.stringify(written.refusalList.slice(0, EXAMPLE_COUNT))}`);
	}
	next('', args);
});

// 5. the five planted faults, in copies of the exported files
taskList.push((args, next) => {
	const linesOfFile = (filePath) => fs.readFileSync(filePath, 'utf8').split('\n').filter((lineText) => lineText.length > 0);
	const planted = plantFaultsIn({ meaningLineList: linesOfFile(args.meaningFilePath), claimLineList: linesOfFile(args.claimFilePath) });
	if (planted.error) {
		return next(planted.error);
	}
	const plantedDirectoryPath = path.join(runDirectoryPath, 'planted');
	fs.mkdirSync(plantedDirectoryPath, { recursive: true });
	const plantedMeaningFilePath = path.join(plantedDirectoryPath, 'meanings-MeaningShape-planted.nt');
	const plantedClaimFilePath = path.join(plantedDirectoryPath, 'claims-AssertionBridgeJudgment-planted.nt');
	fs.writeFileSync(plantedMeaningFilePath, `${planted.meaningLineList.join('\n')}\n`);
	fs.writeFileSync(plantedClaimFilePath, `${planted.claimLineList.join('\n')}\n`);
	const watchedFocusIriList = planted.plantedList.map((one) => one.focusIri);
	const meaningRun = shapeRunOf({ dataFilePathList: [plantedMeaningFilePath], shapeCurieList: ['edc:MeaningShape'], watchedFocusIriList });
	const claimRun = meaningRun.error ? meaningRun : shapeRunOf({ dataFilePathList: [plantedClaimFilePath], shapeCurieList: CLAIM_SHAPE_LIST, watchedFocusIriList });
	if (claimRun.error) {
		return next(`planted-fault shape runs: ${claimRun.error}`);
	}
	const watchedFocusReport = {};
	watchedFocusIriList.forEach((focusIri) => {
		watchedFocusReport[focusIri] = (meaningRun.result.watchedFocusReport[focusIri] || []).concat(claimRun.result.watchedFocusReport[focusIri] || []);
	});
	const verdict = plantedVerdictOf({ plantedList: planted.plantedList, watchedFocusReport });
	report.plantedFaults = { plantedList: planted.plantedList, verdict, plantedMeaningFilePath, plantedClaimFilePath, meaningRunSeconds: meaningRun.result.validateSeconds, claimRunSeconds: claimRun.result.validateSeconds, meaningRunViolationCount: meaningRun.result.violationCount, claimRunViolationCountByTopShape: claimRun.result.violationCountByTopShape };
	next('', args);
});

// 6. Phase 1b: the further active shapes the view rule names for this ontology (furtherShapeList), at full size, each on
// its own slice, each with one planted fault in a copy; the element and clue rows are read only where a listed shape needs them
taskList.push((args, next) => {
	const neededFamilySet = new Set(viewRules.furtherShapeList.reduce((soFar, shapeCurie) => soFar.concat(rowFamilyListByShape[shapeCurie] || []), []));
	const exportStart = Date.now();
	const propertySlotEdgeTypeList = args.hubRowList.map((oneHub) => viewRulesLib.rowFor(viewRules, 'edc:propertySlot').carrier.edgeTypeTemplate.replace('{HUB}', oneHub.hubName));
	const paged = args.graphReader.pagedRowListOf({ pageCypherFor: (afterOrderText, pageRowLimit) => args.graphQueries.statementFor('elementPage', afterOrderText, pageRowLimit, propertySlotEdgeTypeList).cypherText, orderColumnIndex: 0, pageRowLimit: spikeConfig.pageRowLimit });
	if (paged.error) {
		return next(`element export: ${paged.error}`);
	}
	const elementRowList = paged.rowList.map(args.graphQueries.elementRowOf);
	const elementCountByRole = {};
	elementRowList.forEach((oneRow) => {
		elementCountByRole[oneRow.role] = (elementCountByRole[oneRow.role] || 0) + 1;
	});
	report.elementExport = { elementCount: elementRowList.length, elementCountByRole, propertySlotEdgeTypeList, pageCount: paged.pageCount, cachedPageCount: paged.cachedPageCount, serverSecondsWhenAsked: paged.askSecondsTotal, unrecordedPageCount: paged.unrecordedPageCount, exportSeconds: secondsSince(exportStart) };
	const rowListByFamily = { meaning: args.meaningRowList, claim: args.claimRowList, element: elementRowList };
	if (neededFamilySet.has('allElement')) {
		const allStart = Date.now();
		const allPaged = args.graphReader.pagedRowListOf({ pageCypherFor: (afterOrderText, pageRowLimit) => args.graphQueries.statementFor('allElementPage', afterOrderText, pageRowLimit).cypherText, orderColumnIndex: 0, pageRowLimit: spikeConfig.pageRowLimit });
		if (allPaged.error) {
			return next(`all-element export: ${allPaged.error}`);
		}
		rowListByFamily.allElement = allPaged.rowList.map(args.graphQueries.elementRowOf);
		report.allElementExport = { elementCount: rowListByFamily.allElement.length, pageCount: allPaged.pageCount, cachedPageCount: allPaged.cachedPageCount, serverSecondsWhenAsked: allPaged.askSecondsTotal, unrecordedPageCount: allPaged.unrecordedPageCount, exportSeconds: secondsSince(allStart) };
	}
	if (neededFamilySet.has('graphClue')) {
		const clueAnswer = args.graphReader.rowListOf(args.graphQueries.statementFor('graphClueList').cypherText);
		if (clueAnswer.error) {
			return next(`graph clues: ${clueAnswer.error}`);
		}
		rowListByFamily.graphClue = clueAnswer.rowList.map(args.graphQueries.graphClueRowOf);
		report.graphClueExport = { graphClueCount: rowListByFamily.graphClue.length, serverSecondsWhenAsked: clueAnswer.askSeconds };
	}
	const plantedDirectoryPath = path.join(runDirectoryPath, 'planted');
	fs.mkdirSync(plantedDirectoryPath, { recursive: true });
	report.furtherShapeList = [];
	for (const shapeCurie of viewRules.furtherShapeList) {
		const sliceStart = Date.now();
		const slice = sliceLinesOf({ shapeCurie, viewRules, turtleFacts: args.turtleFacts, standardVersionBySourceKey: args.standardVersionBySourceKey, rowListByFamily });
		if (slice.error) {
			return next(`${shapeCurie} slice: ${slice.error}`);
		}
		// a refused row is left out of this slice exactly as of the claim export: only for a named not-producible reason
		const refusalCountByEntryName = {};
		slice.refusalList.forEach((refusalText) => {
			const entryName = (viewRulesLib.notProducibleEntryFor(viewRules, refusalText) || { name: 'UNEXPLAINED' }).name;
			refusalCountByEntryName[entryName] = (refusalCountByEntryName[entryName] || 0) + 1;
		});
		if (refusalCountByEntryName.UNEXPLAINED) {
			return next(`${shapeCurie} slice: ${refusalCountByEntryName.UNEXPLAINED} refusals no notProducibleList entry names: ${JSON.stringify(slice.refusalList.filter((refusalText) => !viewRulesLib.notProducibleEntryFor(viewRules, refusalText)).slice(0, EXAMPLE_COUNT))}`);
		}
		// a whole population's refusals are held to the rule's exact expected count for this graph
		const expectationVerdictList = Object.keys(slice.refusalListByFamily).concat(slice.rowCountByFamily.claim !== undefined ? ['claim'] : []).concat(slice.rowCountByFamily.allElement !== undefined ? ['allElement'] : [])
			.filter((familyName, familyIndex, familyList) => familyList.indexOf(familyName) === familyIndex && expectationRowFamilyByFamily[familyName] !== undefined)
			.map((familyName) => {
				const countByEntryName = {};
				(slice.refusalListByFamily[familyName] || []).forEach((refusalText) => {
					const entryName = viewRulesLib.notProducibleEntryFor(viewRules, refusalText).name;
					countByEntryName[entryName] = (countByEntryName[entryName] || 0) + 1;
				});
				return { familyName, ...viewRulesLib.leftOutVerdictOf({ viewRules, graphName, leftOutCountByEntryName: countByEntryName, rowFamily: expectationRowFamilyByFamily[familyName] }) };
			});
		const localName = shapeCurie.replace('edc:', '');
		const sliceFilePath = path.join(exportDirectoryPath, `further-${localName}.nt`);
		fs.writeFileSync(sliceFilePath, `${slice.lineList.join('\n')}\n`);
		const sliceSeconds = secondsSince(sliceStart);
		const cleanRun = shapeRunOf({ dataFilePathList: [sliceFilePath], shapeCurieList: [shapeCurie] });
		if (cleanRun.error) {
			return next(`${shapeCurie} at full size: ${cleanRun.error}`);
		}
		const planted = plantShapeFaultIn({ shapeCurie, lineList: slice.lineList });
		if (planted.error) {
			return next(planted.error);
		}
		const plantedFilePath = path.join(plantedDirectoryPath, `further-${localName}-planted.nt`);
		fs.writeFileSync(plantedFilePath, `${planted.lineList.join('\n')}\n`);
		const plantedRun = shapeRunOf({ dataFilePathList: [plantedFilePath], shapeCurieList: [shapeCurie], watchedFocusIriList: [planted.planted.focusIri] });
		if (plantedRun.error) {
			return next(`${shapeCurie} planted: ${plantedRun.error}`);
		}
		const plantedVerdict = plantedVerdictOf({ plantedList: [planted.planted], watchedFocusReport: plantedRun.result.watchedFocusReport });
		report.furtherShapeList.push({ shapeCurie, rowCountByFamily: slice.rowCountByFamily, lineCount: slice.lineList.length, sliceSeconds, refusalCountByEntryName, expectationVerdictList, sliceFilePath, plantedFilePath, ...cleanRun.result, planted: planted.planted, plantedVerdict, plantedRunSeconds: plantedRun.result.validateSeconds, plantedRunViolationCount: plantedRun.result.violationCount });
	}
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipeError, args) => {
	report.outcome = pipeError ? `STOPPED: ${pipeError}` : 'ran to the end';
	report.viewRuleSummary = viewRulesLib.summaryOf(viewRules);
	report.finishedAt = new Date().toISOString();
	fs.writeFileSync(path.join(runDirectoryPath, 'runReport.json'), `${JSON.stringify(report, null, '\t')}\n`);
	if (pipeError) {
		xLog.error(`${moduleName}: ${report.outcome}\nrun report: ${path.join(runDirectoryPath, 'runReport.json')}`);
		process.exit(1);
	}
	const meaningShape = report.meaningShape;
	const claimExport = report.claimExport;
	const byTerm = (list, isTerm) => list.find((one) => one.isTerm === isTerm) || {};
	const groupedNonTerm = byTerm(report.identity.groupedAll, false);
	const groupedTerm = byTerm(report.identity.groupedAll, true);
	const identityShape = report.identity.shapeOnSample;
	const lineList = [
		`graph: ${graphName}; ontology ${ontologyChoice.ontologyVersionText} (${path.basename(path.dirname(ontologyChoice.ontologyFilePath))}); pySHACL ${meaningShape.pyshaclVersion}, rdflib ${meaningShape.rdflibVersion}, Python ${meaningShape.pythonVersion}`,
		`meanings exported: ${report.meaningExport.meaningCount}`,
		`edc:MeaningShape: conforms ${meaningShape.conforms}, violations ${meaningShape.violationCount}, export ${report.meaningExport.exportSeconds} s (${report.meaningExport.pageCount} pages, ${report.meaningExport.cachedPageCount} from the local cache; the server's time when asked: ${report.meaningExport.unrecordedPageCount === 0 ? `${report.meaningExport.serverSecondsWhenAsked} s` : `not recorded for ${report.meaningExport.unrecordedPageCount} pages`}), validate ${meaningShape.validateSeconds} s, peak memory ${meaningShape.peakMemoryMegabytes} MB`,
		`claims exported: ${claimExport.claimCount} (${claimExport.bridgeCount} bridges, ${claimExport.declaredCorrespondenceCount} declared correspondences${claimExport.otherCount ? `, ${claimExport.otherCount} other` : ''}); judgments in the view: ${claimExport.judgmentCount}`,
		`claims left out of the view (no honest address; never given an invented one): ${claimExport.leftOutOfView.leftOutCount}${claimExport.leftOutOfView.leftOutCount ? ` (${Object.entries(claimExport.leftOutOfView.leftOutCountByKind).map(([kindText, kindCount]) => `${kindCount} ${kindText}`).join('; ')})` : ''}`,
		...claimExport.leftOutOfView.expectationVerdict.lineList.map((lineText) => `  expected: ${lineText}`),
		...claimExport.leftOutOfView.leftOutList.map((oneLeftOut) => `  left out: ${oneLeftOut.assertionId} ${oneLeftOut.edgeType}: ${oneLeftOut.reasonList.join('; ')}: ${oneLeftOut.unmintableElementList.map((oneElement) => `${oneElement.standard} ${oneElement.stableId}`).join(', ')}`),
		...report.claimShapeList.map((one) => `${one.shapeCurie}: conforms ${one.conforms}, violations ${one.violationCount}, ${one.validateSeconds} s`),
		`judged pairs with more than one relation: ${report.judgedPairs.moreThanOneRelation}; more than one judge: ${report.judgedPairs.moreThanOneJudge}; more than one decision block: ${report.judgedPairs.moreThanOneBlock}`,
		`identity, grouped query: ${groupedNonTerm.identityCount} keys for ${groupedNonTerm.meaningCount} non-term meanings; ${groupedTerm.identityCount} term keys for ${groupedTerm.meaningCount} term meanings; ${typeof report.identity.groupedSeconds === 'number' ? `${report.identity.groupedSeconds} s${report.identity.groupedFromCache ? ' (the server\'s time when first asked; this run read the cache)' : ''}` : 'server time not recorded (cached before timing was kept)'}`,
		`identity, shape on ${report.identity.sampleRowsFound} (${report.identity.sampleKindList.map((oneKind) => `${oneKind.meaningCount} ${oneKind.isTerm ? 'term' : 'non-term'}`).join(' + ')}, the first by addressSignature): conforms ${identityShape.conforms}, ${identityShape.validateSeconds} s, peak memory ${identityShape.peakMemoryMegabytes} MB; agrees with the grouped query on the same ${report.identity.sampleRowsFound}: ${report.identity.agreement.agrees ? 'yes' : 'no'}`,
		`planted faults: ${report.plantedFaults.verdict.plantedCount} planted, ${report.plantedFaults.verdict.reportedCount} reported`,
		...report.plantedFaults.verdict.lineList,
		`further shapes (Phase 1b): ${report.furtherShapeList.length} (${viewRules.furtherShapeListNote}); elements read by name ${report.elementExport.elementCount} (${Object.entries(report.elementExport.elementCountByRole).map(([roleValue, roleCount]) => `${roleCount} ${roleValue}`).join(', ')}), ${report.elementExport.exportSeconds} s${report.allElementExport ? `; every element ${report.allElementExport.elementCount} (${report.allElementExport.pageCount} pages, ${report.allElementExport.cachedPageCount} from the local cache; the server's time when asked: ${report.allElementExport.unrecordedPageCount === 0 ? `${report.allElementExport.serverSecondsWhenAsked} s` : `not recorded for ${report.allElementExport.unrecordedPageCount} pages`})` : ''}${report.graphClueExport ? `; clues ${report.graphClueExport.graphClueCount}` : ''}`,
		...report.furtherShapeList.reduce((soFar, one) => soFar.concat([`${one.shapeCurie}: conforms ${one.conforms}, violations ${one.violationCount}, ${one.tripleCount} triples, validate ${one.validateSeconds} s, peak memory ${one.peakMemoryMegabytes} MB; left out: ${Object.keys(one.refusalCountByEntryName).length ? Object.entries(one.refusalCountByEntryName).map(([entryName, entryCount]) => `${entryCount} ${entryName}`).join(', ') : 'none'}`], one.expectationVerdictList.reduce((lineSoFar, oneVerdict) => lineSoFar.concat(oneVerdict.lineList.map((lineText) => `  expected (${oneVerdict.familyName}): ${lineText}`)), []), (one.exampleListByTopShape[one.shapeCurie] || []).map((oneExample) => `  example: ${oneExample.focusNode} (${oneExample.sourceShape}): ${oneExample.message}`)), []),
		...report.furtherShapeList.map((one) => one.plantedVerdict.lineList[0]),
		`further-shape planted faults: ${report.furtherShapeList.length} planted, ${report.furtherShapeList.filter((one) => one.plantedVerdict.reportedCount === 1).length} reported`,
		`view rule: ${report.viewRuleSummary.rowCount} rows, ${report.viewRuleSummary.readFromTurtleCount} read from the Turtle, ${report.viewRuleSummary.notInTurtleCount} not in the Turtle yet`,
		`run report: ${path.join(runDirectoryPath, 'runReport.json')}`,
	];
	xLog.result(`${lineList.join('\n')}\n`);
	const passed = report.plantedFaults.verdict.reportedCount === report.plantedFaults.verdict.plantedCount && claimExport.leftOutOfView.expectationVerdict.agrees && report.furtherShapeList.every((one) => one.plantedVerdict.reportedCount === 1 && one.expectationVerdictList.every((oneVerdict) => oneVerdict.agrees));
	process.exit(passed ? 0 : 1);
});
