'use strict';

// Replays one manifest, compares every node and edge of the graph with the blocks, and tears the graph down.
// Give it --manifestId, or --schemaBlockList with --graphLabel: then it makes the manifest first, in the
// database it is given, and deletes it at the end. Run it through withDockerLease.sh.
//
//     devTools/withDockerLease.sh --memoryGiB=4 --label=replayOne -- node --max-old-space-size=14000
//         devTools/benchTests/replayOne.js --databaseFilePath=<copy> --publishedAddressFilePath=<file>
//         --schemaBlockList=<ID,ID,…> --graphLabel=<lane>_<what> [--expect=<nodes>,<edges>] [-keep]
//         [--savedRecordsFilePath=<JSON>]   also shows how the records differ from another graph's

const commandLineParser = require('qtools-parse-command-line');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const makeGraphAccess = require('../../frameworkLib/graphAccess/graphAccess');
const graphSettings = require('../../frameworkLib/graphAccess/test/graphSettings.json');
const { findWholeIds } = require('../../frameworkLib/router/lib/findWholeIds');
const { openStores } = require('../../frameworkLib/stores/stores');
const makeManifestEditor = require('../../toolLib/manifestEditor/manifestEditor');
const makeReplay = require('../../toolLib/replay/replay');
const { openPluginCaller } = require('../../frameworkLib/pluginCaller/pluginCaller');
const { compareRecords } = require('./lib/compareRecords');
const { compareGraph } = require('./lib/compareGraph');

// the parser makes a list of a value with commas
const { values, switches } = commandLineParser.getParameters();
const firstValue = (valueName) => (values[valueName] || [])[0];

const say = (text) => process.stderr.write(`${text}\n`);
process.global = { xLog: { status: say, error: say } };

const settings = { graph: { ...graphSettings, structuralVersion: 'bench test' }, plugins: { extraPluginFolderList: [] } };
const graphAccess = makeGraphAccess({ settings });
const taskList = new taskListPlus();

taskList.push((args, next) => {
	const databaseFilePath = firstValue('databaseFilePath');
	const publishedAddressFilePath = firstValue('publishedAddressFilePath');
	openStores({ databaseFilePath, publishedAddressFilePath }, (err, stores) => next(err, { ...args, stores }));
});

// short IDs will do, as in the program itself
taskList.push((args, next) => {
	findWholeIds({ stores: args.stores, kind: 'block', shortIdList: values.schemaBlockList || [] }, (err, schemaBlockRefIdList) => {
		next(err, { ...args, schemaBlockRefIdList });
	});
});

taskList.push((args, next) => {
	if (firstValue('manifestId')) {
		next('', { ...args, manifestId: firstValue('manifestId') });
		return;
	}
	const request = {
		...{ actionName: 'makeManifest', name: `gb_${firstValue('graphLabel')}`, description: 'a bench test' },
		...{ recipeHash: 'f'.repeat(64), recipeFileName: '', additive: false },
		schemaBlockRefIdList: args.schemaBlockRefIdList,
	};
	makeManifestEditor({ stores: args.stores }).run(request, (err, made) => {
		next(err, { ...args, ...(!err && { manifestId: made.manifestId, isOurs: !made.alreadySaved }) });
	});
});

taskList.push((args, next) => {
	openPluginCaller(settings.plugins, (err, pluginCaller) => next(err, { ...args, ...pluginCaller }));
});

taskList.push((args, next) => {
	const { stores, callPlugin, manifestId } = args;
	const { run } = makeReplay({ stores, callPlugin, graphAccess, settings });
	run({ actionName: 'replay', manifestId }, (err, result) => {
		if (!err) {
			say(JSON.stringify(result, null, '\t'));
		}
		next(err, { ...args, run, result });
	});
});

// an error here waits until the graph is gone
taskList.push((args, next) => {
	const { stores, manifestId, result } = args;
	stores.getManifest({ manifestId }, (manifestErr, manifest) => {
		graphAccess.openGraph({ graphName: result.graphName }, (openErr, graphHandle) => {
			if (manifestErr || openErr) {
				next('', { ...args, compareErr: manifestErr || openErr });
				return;
			}
			compareGraph({ stores, graphHandle, memberList: manifest.memberList }, (err, compared) => {
				const savedFilePath = firstValue('savedRecordsFilePath');
				if (err || !savedFilePath) {
					graphHandle.close(() => next('', { ...args, compared, compareErr: err }));
					return;
				}
				compareRecords({ graphHandle, savedFilePath }, (recordErr, recordsByLabel) => {
					say(JSON.stringify(recordsByLabel, null, '\t'));
					graphHandle.close(() => next('', { ...args, compared, compareErr: recordErr }));
				});
			});
		});
	});
});

taskList.push((args, next) => {
	if (switches.keep) {
		next('', args);
		return;
	}
	args.run({ actionName: 'tearDown', graphName: args.result.graphName }, (err) => next(err, args));
});

taskList.push((args, next) => {
	const { stores, manifestId, isOurs } = args;
	if (!isOurs || switches.keep) {
		next('', args);
		return;
	}
	stores.deleteManifest({ manifestId }, (err) => next(err, args));
});

pipeRunner(taskList.getList(), {}, (err, args) => {
	if (err || args.compareErr) {
		say(err || args.compareErr);
		process.exit(1);
	}
	const { compared, result } = args;
	const counted = `${result.nodeCount},${result.edgeCount}`;
	const expected = values.expect ? values.expect.join(',') : counted;
	say(JSON.stringify(compared, null, '\t'));
	const isRight = compared.problemList.length === 0 && counted === expected && `${compared.nodeCount},${compared.edgeCount}` === counted;
	say(isRight ? `all right: ${counted}` : `WRONG: the graph has ${counted}, and ${expected} was expected`);
	process.exit(isRight ? 0 : 1);
});
