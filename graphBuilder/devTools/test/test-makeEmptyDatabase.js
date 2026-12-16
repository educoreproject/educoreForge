'use strict';

// The database that a newcomer begins with: every setting is there, and the program can open it.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { checkEqual, checkIncludes, finish } = require('../../test/testKit');
const { readSettings } = require('../../frameworkLib/router/lib/readSettings');
const { openStores, openAddressFile } = require('../../frameworkLib/stores/stores');

const parentFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'graphBuilder empty-'));
process.on('exit', () => fs.rmSync(parentFolder, { recursive: true, force: true }));
const newFolder = path.join(parentFolder, 'mine');
const toolFilePath = path.join(__dirname, '../prepareDatabase/makeEmptyDatabase.js');
const runTool = (...argumentList) => {
	const { status, stdout, stderr } = spawnSync(process.execPath, [toolFilePath, ...argumentList], { encoding: 'utf8' });
	return { status, printed: stdout + stderr };
};

const settingsFilePath = path.join(newFolder, 'graphBuilderSettings.ini');
checkEqual('what it prints', runTool(`--newFolder=${newFolder}`), {
	status: 0,
	printed: `export GRAPHBUILDER_SETTINGS=${settingsFilePath}\n`,
});

const second = runTool(`--newFolder=${newFolder}`);
checkEqual('a second time it fails', second.status, 1);
checkIncludes('and says why', second.printed, 'there is already');
checkIncludes('no folder', runTool().printed, 'give --newFolder');

readSettings({ environment: { GRAPHBUILDER_SETTINGS: settingsFilePath } }, (err, settings) => {
	checkEqual('every setting is there', err, '');
	openStores(settings.stores, (openError, stores) => {
		checkEqual('the program opens it', openError, '');
		stores.isManifestPublished({ manifestId: 'a'.repeat(64) }, (askError, answer) => {
			checkEqual('nothing is published', [askError, answer], ['', { published: false }]);
			stores.close();
			openAddressFile({ addressFilePath: settings.stores.publishedAddressFilePath, accessMode: 'read' }, (addressError, addressFile) => {
				checkEqual('its address file is in the agreed format', addressError, '');
				addressFile && addressFile.close();
				finish();
			});
		});
	});
});
