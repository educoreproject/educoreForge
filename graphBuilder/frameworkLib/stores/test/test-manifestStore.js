'use strict';

const Database = require('better-sqlite3');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');
const { makeTestStores, countRows } = require('./makeTestStores');
const { makeBaseBlock } = require('../../validators/test/madeUpThings');
const { sha256 } = require('../lib/sha256');

makeTestStores(({ stores, databaseFilePath, publishedAddressFilePath }) => {
	const blockList = [makeBaseBlock({ standardKey: 'ant' }), makeBaseBlock({ standardKey: 'bee' })];
	stores.saveForgeResult({ blockList, vectorList: [], producedBy: 'x' }, (err) => checkEqual('the blocks', err, ''));
	const [antId, beeId] = blockList.map(({ schemaBlockRefId }) => schemaBlockRefId);

	const manifest = {
		name: 'two',
		description: 'two blocks',
		recipeName: 'two',
		recipeHash: 'cd'.repeat(32),
		recipeFileName: '',
		memberList: [
			{ schemaBlockRefId: beeId, position: 0, description: 'the bee' },
			{ schemaBlockRefId: antId, position: 1, description: 'the ant', producedByRecipeName: 'two' },
		],
	};
	const expectedId = sha256([`${antId}:1`, `${beeId}:0`].sort().join('\n'));

	// --------------------------------------------------
	// SAVE AND OPEN

	stores.saveManifest({ ...manifest, memberList: [{ schemaBlockRefId: 'gone', position: 0, description: 'd' }] }, (err) => {
		checkIncludes('a block is missing: refused', err, 'there is no block gone');
		checkEqual('nothing was saved', countRows({ databaseFilePath, tableName: 'manifests' }), 0);
	});
	stores.saveManifest({ ...manifest, recipeHash: 'short' }, (err) => checkIncludes('a wrong field', err, 'two: pattern'));
	stores.saveManifest({ ...manifest, memberList: manifest.memberList.slice(1) }, (err) => {
		checkIncludes('a gap in the positions', err, 'positionsRunFromZero');
		checkEqual('still nothing was saved', countRows({ databaseFilePath, tableName: 'manifests' }), 0);
	});
	stores.saveManifest(manifest, (err, result) =>
		checkEqual('saved', [err, result], ['', { manifestId: expectedId, alreadySaved: false }]),
	);
	stores.saveManifest({ ...manifest, name: 'other', memberList: [...manifest.memberList].reverse() }, (err, result) =>
		checkEqual('the members alone decide the ID', result, { manifestId: expectedId, alreadySaved: true }),
	);
	stores.getManifest({ manifestId: expectedId }, (err, { createdAt, ...opened }) => {
		const withBlockFacts = (member, subject) => ({ ...member, blockType: 'standardBase', subject });
		checkEqual('opened', opened, {
			...manifest,
			manifestId: expectedId,
			memberList: [
				withBlockFacts(manifest.memberList[0], 'bee@1_base'),
				withBlockFacts(manifest.memberList[1], 'ant@1_base'),
			],
		});
	});
	stores.getManifest({ manifestId: 'gone' }, (err) => checkIncludes('not there', err, 'there is no manifest gone'));

	// --------------------------------------------------
	// A SECOND ONE, STARTED FROM THE FIRST

	let laterId;
	stores.saveManifest(
		{ ...manifest, basedOnManifestId: expectedId, memberList: [{ ...manifest.memberList[0], description: 'the bee again' }] },
		(err, result) => {
			laterId = result.manifestId;
		},
	);
	stores.getManifestList({}, (err, manifestList) =>
		checkEqual(
			'the newest first, with counts',
			manifestList.map(({ manifestId, blockCount, basedOnManifestId }) => [manifestId, blockCount, basedOnManifestId]),
			[
				[laterId, 1, expectedId],
				[expectedId, 2, undefined],
			],
		),
	);

	stores.findFirstMembers({ schemaBlockRefIdList: [antId, 'gone', beeId] }, (err, memberList) =>
		checkEqual('the sentences of the oldest manifest', memberList, [
			{ schemaBlockRefId: antId, description: 'the ant', producedByRecipeName: 'two' },
			{ schemaBlockRefId: beeId, description: 'the bee' },
		]),
	);

	// --------------------------------------------------
	// DELETE

	stores.deleteManifest({ manifestId: expectedId }, (err) => {
		checkIncludes('another started from it: refused', err, `other manifests started from it: ${laterId}`);
		checkEqual('its members are still there', countRows({ databaseFilePath, tableName: 'manifestBlocks' }), 3);
	});
	stores.deleteManifest({ manifestId: laterId }, (err, result) => checkEqual('deleted', [err, result], ['', { deleted: true }]));
	stores.deleteManifest({ manifestId: laterId }, (err) => checkIncludes('it is gone', err, 'there is no such manifest'));

	const database = new Database(databaseFilePath);
	database.prepare('UPDATE manifestBlocks SET position = 7 WHERE position = 1').run();
	stores.getManifest({ manifestId: expectedId }, (err) => checkIncludes('members that do not give the ID', err, 'idMatchesMembers'));
	database.close();

	const publishedAddressDatabase = new Database(publishedAddressFilePath);
	publishedAddressDatabase.prepare('INSERT INTO publishedManifests VALUES (?)').run(expectedId);
	publishedAddressDatabase.close();
	stores.deleteManifest({ manifestId: expectedId }, (err) => checkIncludes('published: refused', err, 'it is published'));
	stores.isManifestPublished({ manifestId: expectedId }, (err, answer) => checkEqual('published', answer, { published: true }));
	stores.isManifestPublished({ manifestId: laterId }, (err, answer) => checkEqual('not published', answer, { published: false }));
	checkEqual('the published one and the blocks are there', [
		countRows({ databaseFilePath, tableName: 'manifests' }),
		countRows({ databaseFilePath, tableName: 'blocks' }),
	], [1, 2]);

	stores.close();
});

finish();
