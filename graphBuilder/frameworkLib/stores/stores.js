'use strict';

// Opens the database once and hands out every method that uses it. No other code of
// the program opens SQLite. The published address file is opened apart, by openAddressFile,
// because only publishing writes it.

const { openDatabase } = require('./lib/openDatabase');
const makeBlockStore = require('./lib/blockStore');
const makeVectorStore = require('./lib/vectorStore');
const makeSaveResults = require('./lib/saveResults');
const makeDecisionStore = require('./lib/decisionStore');
const makeManifestStore = require('./lib/manifestStore');
const makeAnswerStore = require('./lib/answerStore');
const makePublishedCheck = require('./lib/addressFile/publishedCheck');
const makePublishedLayers = require('./lib/addressFile/publishedLayers');
const { openAddressFile } = require('./lib/addressFile/openAddressFile');
const { makeEmptyAddressFile } = require('./lib/addressFile/makeEmptyAddressFile');
const makeFindId = require('./lib/findId');
const makeBlockShelf = require('./lib/blockShelf');

const openStores = ({ databaseFilePath, publishedAddressFilePath }, callback) => {
	openDatabase({ databaseFilePath }, (err, database) => {
		if (err) {
			callback(err);
			return;
		}
		const blockStore = makeBlockStore({ database });
		const blockShelf = makeBlockShelf({ getBlock: blockStore.getBlock });
		const publishedCheck = makePublishedCheck({ publishedAddressFilePath });

		const close = () => {
			blockShelf.emptyShelf();
			database.close();
		};

		callback('', {
			...blockStore,
			...makeVectorStore({ database }),
			...makeSaveResults({ database, putOnShelf: blockShelf.putBlock }),
			...makeDecisionStore({ database }),
			...makeManifestStore({ database, isManifestPublished: publishedCheck.isManifestPublished }),
			...makeAnswerStore({ database }),
			...publishedCheck,
			...makePublishedLayers({ publishedAddressFilePath }),
			...makeFindId({ database }),
			blockShelf,
			close,
		});
	});
};

module.exports = { openStores, openAddressFile, makeEmptyAddressFile };
