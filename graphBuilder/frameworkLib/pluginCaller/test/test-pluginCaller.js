'use strict';

const path = require('path');

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();

const { openPluginCaller } = require('../pluginCaller');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');

const partsFolder = path.join(__dirname, '..', '..', '..', 'test', 'parts', 'wrongPlugins');
const errorTextList = [];
process.global = { xLog: { error: (text) => errorTextList.push(text), status: () => {} } };

const taskList = new taskListPlus();

taskList.push((args, next) => {
	openPluginCaller({ extraPluginFolderList: [partsFolder] }, next);
});

// --------------------------------------------------
// ONE CALL OF EACH MADE-UP PLUGIN, AND WHAT MUST BE SAID

const findRequest = {
	elementStableIdList: ['element1', 'element2'],
	targetBlock: { nodeByStableId: new Map([['card1', {}]]) },
};

const callTable = [
	['methodMissing', 'describeSearch', {}, ['methodMissing search: ', 'it has no method findCandidates']],
	['methodExtra', 'describeSearch', {}, ['it has an extra method findMore']],
	['throwsWhenLoaded', 'describeSearch', {}, ['could not be loaded', 'notThere is not defined', 'throwsWhenLoaded/search.js:3']],
	['throwsWhenCalled', 'describeSearch', { searchSettings: {} }, ['throwsWhenCalled search.describeSearch: threw TypeError', 'throwsWhenCalled/search.js:4']],
	['throwsWhenCalled', 'findCandidates', findRequest, ['throwsWhenCalled search.findCandidates: nothing can be found today']],
	['answersTwice', 'describeSearch', {}, ['called back 2 times']],
	['wrongResults', 'describeSearch', {}, ['wrongResults search.describeSearch: gave a wrong result: speed is not a known field']],
	[
		'wrongResults',
		'findCandidates',
		findRequest,
		['element1 has the card card1 twice', 'cardNowhere, which is not in the target block', 'element2 was asked about, and has no list'],
	],
	['notThereAtAll', 'describeSearch', {}, ['there is none with this name', 'answersTwice', 'methodExtra', 'rightSearch']],
];

callTable.forEach(([pluginName, methodName, request, expectedPartList]) => {
	taskList.push((args, next) => {
		const localCallback = (err) => {
			expectedPartList.forEach((part) => checkIncludes(`${pluginName}.${methodName}`, err, part));
			next('', args);
		};
		args.callPlugin({ pluginKind: 'search', pluginName, methodName, request }, localCallback);
	});
});

// --------------------------------------------------
// A GOOD ONE, AND ONE THAT ANSWERS AGAIN LATER

taskList.push((args, next) => {
	const localCallback = (err, result) => {
		checkEqual('a good plugin', [err, result], [
			'',
			{ candidateListByStableId: { element1: ['card1'], element2: ['card1'] } },
		]);
		next('', args);
	};
	args.callPlugin(
		{ pluginKind: 'search', pluginName: 'rightSearch', methodName: 'findCandidates', request: findRequest },
		localCallback,
	);
});

taskList.push((args, next) => {
	let callCount = 0;
	const request = { ...findRequest, elementStableIdList: [] };
	args.callPlugin(
		{ pluginKind: 'search', pluginName: 'answersTwice', methodName: 'findCandidates', request },
		(err, result) => {
			callCount += 1;
			checkEqual('the first answer counts', [err, result], ['', { candidateListByStableId: {} }]);
		},
	);
	setTimeout(() => {
		checkEqual('our callback ran once', callCount, 1);
		checkIncludes('the second answer is named', errorTextList.join(), 'answersTwice search.findCandidates: called back again');
		next('', args);
	}, 20);
});

// --------------------------------------------------
// TWO FOLDERS WITH ONE NAME

taskList.push((args, next) => {
	openPluginCaller({ extraPluginFolderList: [partsFolder, partsFolder] }, (err, { callPlugin }) => {
		callPlugin({ pluginKind: 'search', pluginName: 'rightSearch', methodName: 'describeSearch' }, (callErr) => {
			checkIncludes('one name in two folders', callErr, 'two have this name');
			next('', args);
		});
	});
});

taskList.push((args, next) => {
	openPluginCaller({ extraPluginFolderList: ['/no/such/folder'] }, (err) => {
		checkIncludes('a folder that is not there', err, "names what isn't there: /no/such/folder");
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	checkTrue(`no error: ${err}`, !err);
	finish();
});
