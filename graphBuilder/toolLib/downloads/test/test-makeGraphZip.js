'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { makeGraphZip, rewriteListing } = require('../lib/makeGraphZip');
const { readPromotionFolder } = require('../lib/readPromotionFolder');
const { makeMadeUpPlugins } = require('./lib/madeUpPlugins');
const { makeMadeUpPromotion } = require('./lib/madeUpPromotion');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

process.global = { xLog: { status: () => {}, error: () => {} } };

const { settings, rules, agreementText, removeAll } = makeMadeUpPlugins();
const promotionResultFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphZipPromotion-'));
const graphFacts = { graphName: 'DEMO_madeUp', graphContractSha256: 'c0ffee', generatedDate: '2026-12-16' };

const pets = { standardKey: 'madeUpPets', snapshotKey: '01', standardName: 'Pets', standardFamily: 'PetFamily', version: '1.0' };
const farms = { standardKey: 'madeUpFarms', snapshotKey: '01', standardName: 'Farms', standardFamily: 'FarmFamily', version: '2.0' };

const entryTextOf = (made, entryPath) => {
	const entry = (made.zipEntryList || []).find((zipEntry) => zipEntry.entryPath === entryPath);
	return entry ? entry.contentBuffer.toString('utf8') : `no ${entryPath}`;
};

const taskList = new taskListPlus();

const addPromotion = ({ graphName, verdictChangeBySubject, checkChange }) => {
	taskList.push((args, next) => {
		makeMadeUpPromotion({ promotionResultFolder, graphName, verdictChangeBySubject, checkChange }, (err) => next(err, args));
	});
};

const addCase = ({ graphName, standard, layerKeyList = [], caseRules = rules }, check) => {
	taskList.push((args, next) => {
		readPromotionFolder({ promotionResultFolder, graphName }, (readErr, read = {}) => {
			if (readErr) {
				check(readErr, {}, []);
				next('', args);
				return;
			}
			const request = { settings, rules: caseRules, standard, layerKeyList, graphFacts: { ...graphFacts, graphName }, promotionFolderPath: read.folderPath };
			makeGraphZip(request, (err, made = {}) => {
				check(err, made, (made.zipEntryList || []).map(({ entryPath }) => entryPath).sort());
				next('', args);
			});
		});
	});
};

// --------------------------------------------------
// A STATEMENT LISTING, WITH ITS LAYER AND ITS NOTICE

addPromotion({ graphName: 'DEMO_madeUp' });

addCase({ graphName: 'DEMO_madeUp', standard: pets, layerKeyList: ['fleas'] }, (err, made, entryPathList) => {
	checkEqual('a listed standard with a layer is made', err, '');
	checkEqual('every entry, in its place', entryPathList, [
		...['NOTICE.txt', 'README_DOWNLOAD.md', 'graph/statementListing.jsonl', 'licence/agreement.txt'],
		...['validation/thisGraph/layers/fleas/roundTripVerdict.json', 'validation/thisGraph/roundTripVerdict.json'],
	]);
	checkEqual('each statement in the old tool\'s shape, in promotion\'s order', entryTextOf(made, 'graph/statementListing.jsonl'), [
		'{"statementKey":"class|Cat","statement":{"label":"Cat"}}',
		'{"statementKey":"class|Dog","statement":{"label":"Dog"}}',
		'{"statementKey":"property|Cat.says","statement":{"text":"meow"}}',
		'',
	].join('\n'));
	const promotionVerdictText = fs.readFileSync(path.join(promotionResultFolder, 'DEMO_madeUp', 'roundTrip', 'madeUpPets', 'roundTripVerdict.json'), 'utf8');
	checkEqual('the verdict is promotion\'s, byte for byte', entryTextOf(made, 'validation/thisGraph/roundTripVerdict.json'), promotionVerdictText);
	checkEqual('the agreement rides with the graph too', entryTextOf(made, 'licence/agreement.txt'), agreementText);
	checkIncludes('the README counts the statements', made.readmeText, 'the 3 statements promotion read back from the graph');
	checkIncludes('and gives the verdict\'s totals', made.readmeText, 'Its totals: invented 0, lost 0, explicitly omitted 0, roundTripClean true.');
	checkIncludes('and the layer\'s', made.readmeText, 'fleas (invented 0, lost 0). A layer has no download of its own.');
	checkIncludes('and quotes what the round trip compares', made.readmeText, '> what the madeUpPets round trip compares');
	checkEqual('no earlier certificate', entryPathList.some((entryPath) => entryPath.includes('Earlier')), false);
});

// --------------------------------------------------
// REBUILT FILES

addCase({ graphName: 'DEMO_madeUp', standard: farms }, (err, made, entryPathList) => {
	checkEqual('a rebuilt standard is made', err, '');
	checkEqual('with promotion\'s rebuilt file and no listing', entryPathList, [
		...['NOTICE.txt', 'README_DOWNLOAD.md', 'graph/farms.rebuilt.ttl', 'validation/thisGraph/roundTripVerdict.json'],
	]);
	checkEqual('the rebuilt file as promotion wrote it', entryTextOf(made, 'graph/farms.rebuilt.ttl'), '<a> <b> <c> .\n');
	checkIncludes('the README names it', made.readmeText, '`graph/farms.rebuilt.ttl`');
});

const petsRebuiltRules = {
	...rules,
	offeredStandardList: rules.offeredStandardList.map((row) => (row.standardKey === 'madeUpPets' ? { ...row, graphFacetKind: 'rebuiltSource' } : row)),
};
addCase({ graphName: 'DEMO_madeUp', standard: pets, caseRules: petsRebuiltRules }, (err) => {
	checkIncludes('rules that want rebuilt files promotion did not write refuse', err, 'promotion rebuilt none');
});

// --------------------------------------------------
// WHAT IS REFUSED

addPromotion({ graphName: 'DEMO_miscounted', verdictChangeBySubject: { madeUpPets: { graphStatementCount: 4 } } });
addCase({ graphName: 'DEMO_miscounted', standard: pets }, (err) => {
	checkIncludes('a listing the verdict does not count refuses', err, 'it has 3 lines and the verdict counts 4');
});

addCase({ graphName: 'DEMO_madeUp', standard: pets, layerKeyList: ['ticks'] }, (err) => {
	checkIncludes('a layer with no verdict refuses', err, 'madeUpPets:ticks');
});

addPromotion({ graphName: 'DEMO_demoOnly', checkChange: { roundTripList: [] } });
addCase({ graphName: 'DEMO_demoOnly', standard: pets }, (err) => {
	checkIncludes('a promotion with no round trip refuses', err, 'its promotion ran no round trip');
});

addPromotion({ graphName: 'DEMO_older', checkChange: { graphContractSha256: undefined } });
addCase({ graphName: 'DEMO_older', standard: pets }, (err) => {
	checkIncludes('a check file from before the contract was named refuses', err, 'promote the graph again');
});

addPromotion({ graphName: 'DEMO_failed', checkChange: { passed: false } });
addCase({ graphName: 'DEMO_failed', standard: pets }, (err) => {
	checkIncludes('a refused promotion has no named folder', err, 'DEMO_failed has no promotion result');
});

addPromotion({ graphName: 'DEMO_lostFile' });
taskList.push((args, next) => {
	fs.unlinkSync(path.join(promotionResultFolder, 'DEMO_lostFile', 'roundTrip', 'madeUpFarms', 'graphStatements.jsonl'));
	next('', args);
});
addCase({ graphName: 'DEMO_lostFile', standard: farms }, (err) => {
	checkIncludes('a missing statement file refuses', err, 'roundTrip/madeUpFarms/graphStatements.jsonl is missing');
});

addCase({ graphName: '../DEMO_madeUp', standard: pets }, (err) => {
	checkIncludes('a name that leaves the folder refuses', err, 'is no name for a graph');
});

// --------------------------------------------------
// THE LISTING'S LINES

const badListing = rewriteListing('{"statementKey":"a"}\nnot json\n{"noKey":1}\n');
checkEqual('a listing line that is not JSON, or has no key, is a fault', badListing.faultList, ['line 2 is not JSON', 'line 3 has no statementKey']);

pipeRunner(taskList.getList(), {}, (err) => {
	removeAll();
	fs.rmSync(promotionResultFolder, { recursive: true });
	finish(err);
});
