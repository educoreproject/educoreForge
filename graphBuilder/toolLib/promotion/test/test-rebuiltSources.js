'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const rebuiltSources = require('../lib/checks/rebuiltSources');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// --------------------------------------------------
// A STANDARD AND A LAYER, WITH SOURCE FILES

const madeUpFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'rebuiltSources-'));
const sourceText = 'one line\n';
const checksum = crypto.createHash('sha256').update(sourceText).digest('hex');
const makeSnapshot = (pluginName, checksumText) => {
	const folderPath = path.join(madeUpFolder, 'standardLib', pluginName, 'sourceFiles', '01');
	fs.mkdirSync(folderPath, { recursive: true });
	fs.writeFileSync(path.join(folderPath, 'source.txt'), sourceText);
	fs.writeFileSync(path.join(folderPath, 'SHA256SUMS'), `${checksumText}  source.txt\n`);
	fs.writeFileSync(path.join(folderPath, 'standardSourceLocation'), 'upstreamUrl: none\n');
};
makeSnapshot('madeUpPets', checksum);
makeSnapshot('madeUpPets/layers/notes', checksum);
makeSnapshot('madeUpFarms', 'f'.repeat(64));

// what each was given as the nodes of its standard
const baseByFolder = {};

// The plugin says what it was given: the source's side from the folder, the graph's from the nodes.
const callPlugin = ({ pluginName, methodName, request }, callback) => {
	if (methodName === 'readSourceStatements') {
		const { sourceFolder, baseNodeList } = request;
		baseByFolder[path.relative(madeUpFolder, sourceFolder)] = baseNodeList;
	}
	const answerByMethod = {
		describeComparison: () => ({ omittedKindList: ['outside'], omissionText: 'What is outside.' }),
		readSourceStatements: ({ sourceFolder }) => ({
			statementByKey: new Map([
				[path.relative(madeUpFolder, sourceFolder), {}],
				['service', { omittedKind: 'outside' }],
			]),
		}),
		readGraphStatements: ({ nodeList }) => ({
			statementByKey: new Map(nodeList.map(({ stableId }) => [stableId, {}])),
			rebuiltFileList: [],
		}),
	};
	callback(pluginName === 'madeUpNobody' ? 'there is no such plugin' : '', answerByMethod[methodName](request));
};

const petsFolder = 'standardLib/madeUpPets/sourceFiles/01';
const layerFolder = 'standardLib/madeUpPets/layers/notes/sourceFiles/01';
const makeAccess = ({ petsId }) => ({
	readStandard: ({ layerKey }, callback) =>
		callback('', { nodeList: [{ stableId: layerKey ? layerFolder : petsId }], edgeList: [], endpointByStableId: new Map() }),
});

const pets = { sourceName: 'Pets', standardKey: 'madeUpPets', snapshotKey: '01' };
const writtenList = [];
const ask = ({ standardRootList, layerRootList = [], petsId = petsFolder }, callback) =>
	rebuiltSources(
		{
			graphHandle: {},
			graphFacts: { standardRootList, layerRootList },
			graphAccess: makeAccess({ petsId }),
			callPlugin,
			settings: { plugins: { extraPluginFolderList: [madeUpFolder] } },
			writeRoundTrip: ({ subjectKey }, writeCallback) => {
				writtenList.push(subjectKey);
				writeCallback('');
			},
		},
		callback
	);

const taskList = new taskListPlus();
const addCase = (request, check) => {
	taskList.push((args, next) => {
		ask(request, (err, answer) => {
			check(answer);
			next(err, args);
		});
	});
};

const layerRootList = [{ sourceName: 'Pets', layerKey: 'notes', snapshotKey: '01' }];
addCase({ standardRootList: [pets], layerRootList }, ({ reasonList, roundTripList }) => {
	checkEqual('a standard and its layer', reasonList, []);
	checkEqual('a layer is given its standard', baseByFolder, {
		[petsFolder]: undefined,
		[layerFolder]: [{ stableId: petsFolder }],
	});
	checkEqual('both are written', writtenList, ['madeUpPets', 'madeUpPets:notes']);
	checkEqual('their numbers', roundTripList[1], {
		...{ subjectKey: 'madeUpPets:notes', snapshotKey: '01', isLayer: true, omissionText: 'What is outside.' },
		...{ sourceStatementCount: 2, graphStatementCount: 1, inventedTotal: 0, lostTotal: 0, explicitlyOmittedTotal: 1 },
		...{ explicitlyOmittedByKind: { outside: 1 }, roundTripClean: true },
	});
});
addCase({ standardRootList: [pets], petsId: 'other' }, ({ reasonList }) => {
	checkEqual('something lost and something invented', reasonList, [
		`madeUpPets: 1 lost and 1 invented, such as ${petsFolder}, other`,
	]);
});
addCase({ standardRootList: [pets, { ...pets, snapshotKey: '09' }] }, ({ reasonList, roundTripList }) => {
	checkIncludes('two roots', reasonList[0], 'Pets has two roots');
	checkIncludes('a source that is not there', reasonList[1], 'madeUpPets has no folder sourceFiles/09');
	checkEqual('the other is still compared', roundTripList.length, 1);
});
addCase({ standardRootList: [{ ...pets, standardKey: 'madeUpFarms' }] }, ({ reasonList }) => {
	checkIncludes('a changed file', reasonList.join(), "source.txt isn't the file its checksum was taken of");
});
addCase({ standardRootList: [] }, ({ reasonList }) => {
	checkEqual('an empty graph', reasonList, ['there is no standard in this graph']);
});

taskList.push((args, next) => {
	makeSnapshot('madeUpNobody', checksum);
	ask({ standardRootList: [{ ...pets, standardKey: 'madeUpNobody' }] }, (err, { reasonList }) => {
		checkIncludes('a standard without a plugin', reasonList.join(), 'there is no such plugin');
		next(err, args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => {
	fs.rmSync(madeUpFolder, { recursive: true });
	finish(err);
});
