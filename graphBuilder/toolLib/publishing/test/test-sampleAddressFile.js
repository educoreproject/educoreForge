'use strict';

// The shared sample address file educore copies must still open as the website opens it, in today's format, with its
// one manifest. If the format moves, this fails, and the sample must be published again (see its README).

const path = require('path');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, finish } = require('../../../test/testKit');
const { openAddressFile } = require('../../../frameworkLib/stores/stores');

const sampleFilePath = path.join(__dirname, '../../../test/samples/addressFile/scdDctermsSample.sqlite');
const sampleManifestId = 'a2f288fe14fce3cb660ed21f7438dd7a698c6e188373794b70819230204345a5';

const taskList = new taskListPlus();

taskList.push((args, next) => {
	openAddressFile({ addressFilePath: sampleFilePath, accessMode: 'read' }, (err, addressFile) => {
		checkEqual('the sample opens read-only, in the format', err, '');
		next(err, { ...args, addressFile });
	});
});

taskList.push((args, next) => {
	args.addressFile.findPublishedManifest({ manifestId: sampleManifestId, publicLabel: 'scd-dcterms-sample' }, (err, heldRow) => {
		checkEqual('it holds its manifest under its label', [err, heldRow && heldRow.publicLabel], ['', 'scd-dcterms-sample']);
		args.addressFile.close();
		next('', args);
	});
});

pipeRunner(taskList.getList(), {}, (err) => finish(err));
