'use strict';

// The publishing tool on a store and an address file of its own: two made-up standards, the link a judge
// made between them, and its decision block. Every refusal is tried on a file that must stay as it was.

const path = require('path');
const fs = require('fs');
const childProcess = require('child_process');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { makeTestStores } = require('../../../frameworkLib/stores/test/makeTestStores');
const madeUpThings = require('../../../frameworkLib/validators/test/madeUpThings');
const { sha256 } = require('../../../frameworkLib/stores/lib/sha256');
const { makeEmptyAddressFile, openAddressFile } = require('../../../frameworkLib/stores/stores');
const { copySuffix } = require('../lib/writeByCopy');
const { attempt } = require('../../../frameworkLib/stores/lib/attempt');
const makePublishing = require('../publishing');
const rules = require('../publishingRules.json');

const { makeBaseBlock, makeRelationshipBlock, makeDecisionBuffer, makeVectorBuffer, embeddingModelVersion, embeddingDims } = madeUpThings;

const producedBy = "graphBuilder 'toy'";
const antBase = makeBaseBlock({ standardKey: 'ant', searchText: 'a text' });
const beeBase = makeBaseBlock({ standardKey: 'bee' });
const { embeddingRef } = antBase.nodeByStableId.get('ant:root');
const vector = { vectorId: embeddingRef, embeddingModelVersion, embeddingDims, sourceText: 'a text', vectorBuffer: makeVectorBuffer(3) };
const decisionBuffer = makeDecisionBuffer();
const decisionBlockHash = sha256(decisionBuffer);
const relationship = makeRelationshipBlock({ firstBase: antBase, secondBase: beeBase, decisionBlockHash });
const decisions = { decisionBuffer, pairKey: 'bee@1::ant@1::name::inferred' };

// a block whose link cites a decision block the store never got
const unheldHash = 'ef'.repeat(32);
const strayRelationship = makeRelationshipBlock({ firstBase: antBase, secondBase: beeBase, decisionBlockHash: unheldHash });

const manifestOf = ({ name, memberList }) => ({
	name,
	description: name,
	recipeName: name,
	recipeHash: 'cd'.repeat(32),
	recipeFileName: '',
	memberList: memberList.map((block, position) => ({ schemaBlockRefId: block.schemaBlockRefId, position, description: `member ${position}` })),
});

const countRows = ({ filePath, tableName }) => {
	const database = new Database(filePath, { readonly: true });
	const rowCount = database.prepare(`SELECT count(*) FROM ${tableName}`).pluck().get();
	database.close();
	return rowCount;
};

const countAll = ({ filePath }) =>
	['schemaBlocks', 'frozenVectors', 'decisionSchemaBlocks', 'derivedElementIndex', 'derivedAssertions', 'derivedAbstentionRecords', 'publishedManifests', 'manifestStatusChanges'].map((tableName) =>
		countRows({ filePath, tableName }),
	);

makeTestStores(({ stores, databaseFilePath }) => {
	const folder = path.dirname(databaseFilePath);
	const addressFilePath = path.join(folder, 'address.sqlite');
	const agentlessFilePath = path.join(folder, 'agentless.sqlite');
	const publishing = makePublishing({ stores, settings: { stores: { publishedAddressFilePath: addressFilePath } } });
	const agentlessPublishing = makePublishing({ stores, settings: { stores: { publishedAddressFilePath: agentlessFilePath } } });
	const ids = {};
	const taskList = new taskListPlus();

	// --------------------------------------------------
	// THE STORE AND TWO EMPTY FILES, ONE WITH THE PUBLISHER AMONG ITS AGENTS

	taskList.push((args, next) => {
		stores.saveForgeResult({ blockList: [antBase, beeBase], vectorList: [vector], producedBy }, (err) => next(err, args));
	});
	taskList.push((args, next) => stores.saveBridgeResult({ block: relationship, decisions, producedBy }, (err) => next(err, args)));
	// The store refuses a block whose links cite a decision block it does not hold, so this one is written into
	// the test's store by hand: it is the only way to reach publishing's own refusal of it.
	taskList.push((args, next) => {
		const database = new Database(databaseFilePath);
		database
			.prepare('INSERT INTO blocks (refId, kind, subject, version, requires, text, producedBy) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.run(
				strayRelationship.schemaBlockRefId,
				'relationship',
				'ant@1_rel_bee@1_stray',
				'1',
				JSON.stringify(strayRelationship.header.requiredSchemaBlockRefIdList || [antBase.schemaBlockRefId, beeBase.schemaBlockRefId].sort()),
				strayRelationship.blockBuffer,
				producedBy,
			);
		database.close();
		next('', args);
	});
	[
		['whole', [antBase, beeBase, relationship]],
		['stray', [antBase, beeBase, strayRelationship]],
		['bases', [antBase, beeBase]],
	].forEach(([name, memberList]) => {
		taskList.push((args, next) =>
			stores.saveManifest(manifestOf({ name, memberList }), (err, { manifestId } = {}) => {
				ids[name] = manifestId;
				next(err, args);
			}),
		);
	});
	[addressFilePath, agentlessFilePath].forEach((filePath) => {
		taskList.push((args, next) => makeEmptyAddressFile({ addressFilePath: filePath }, (err) => next(err, args)));
	});
	taskList.push((args, next) => {
		const database = new Database(addressFilePath);
		database
			.prepare('INSERT INTO agents (agentIri, agentKind, displayName) VALUES (?, ?, ?)')
			.run(rules.publisherAgentIri, 'organisation', 'the publisher');
		database.close();
		next('', args);
	});

	// --------------------------------------------------
	// REFUSED BEFORE ANYTHING IS OPENED

	const refusedRequestList = [
		['no label', { publicLabel: undefined }, 'the label undefined must match'],
		['a reserved label', { publicLabel: 'sha256' }, 'is never sha256'],
		['a label with a capital', { publicLabel: 'Two' }, 'the label "Two" must match'],
		['no status', { registrationStatus: undefined }, 'the status undefined is not one of'],
		['an unknown status', { registrationStatus: 'Good' }, 'the status "Good" is not one of'],
		['an empty note', { note: '' }, 'must be left out, or say something'],
		['no manifest', { manifestId: '' }, 'no manifest was named'],
	];
	refusedRequestList.forEach(([what, change, expectedText]) => {
		taskList.push((args, next) => {
			const request = { actionName: 'publishManifest', manifestId: ids.whole, publicLabel: 'two', registrationStatus: 'Candidate', ...change };
			publishing.run(request, (err) => {
				checkIncludes(`refused: ${what}`, err, expectedText);
				next('', args);
			});
		});
	});
	taskList.push((args, next) => {
		publishing.run({ actionName: 'unpublish' }, (err) => {
			checkIncludes('an unknown action', err, 'there is no action unpublish');
			next('', args);
		});
	});

	// --------------------------------------------------
	// REFUSED BY THE FILE, WHICH STAYS AS IT WAS

	taskList.push((args, next) => {
		agentlessPublishing.run({ actionName: 'publishManifest', manifestId: ids.whole, publicLabel: 'two', registrationStatus: 'Candidate' }, (err) => {
			checkIncludes('the publisher is not among the agents', err, `the agent ${rules.publisherAgentIri} is not in the address file's agents`);
			checkEqual('and nothing was written', countAll({ filePath: agentlessFilePath }), [0, 0, 0, 0, 0, 0, 0, 0]);
			next('', args);
		});
	});
	taskList.push((args, next) => {
		publishing.run({ actionName: 'publishManifest', manifestId: ids.stray, publicLabel: 'stray', registrationStatus: 'Candidate' }, (err) => {
			checkIncludes('a cited decision block nobody holds', err, `a link cites decision block ${unheldHash}, which neither the address file nor the store holds`);
			checkEqual('the blocks written before it are gone again', countAll({ filePath: addressFilePath }), [0, 0, 0, 0, 0, 0, 0, 0]);
			checkTrue('and no journal is left', !fs.existsSync(`${addressFilePath}-journal`));
			next('', args);
		});
	});

	// --------------------------------------------------
	// PUBLISHED, ONCE

	taskList.push((args, next) => {
		const request = { actionName: 'publishManifest', manifestId: ids.whole, publicLabel: 'two', registrationStatus: 'Candidate', note: 'first' };
		publishing.run(request, (err, { licenceHoldRules, readableReadOnly, ...result } = {}) => {
			checkEqual('published', [err, result], [
				'',
				{
					manifestId: ids.whole,
					publicLabel: 'two',
					alreadyPublished: false,
					address: 'https://w3id.org/EDUcore/manifest/two',
					addressByContent: `https://w3id.org/EDUcore/manifest/sha256/${ids.whole}`,
					blockCount: 3,
					decisionBlockCount: 1,
					vectorCount: 1,
					nodeCount: 6,
					linkCount: 5,
					answerSlotCount: 0,
					// its one decision block is cited by no answer or correspondence row, so it joins no judge's layer
					judgeLayerVersionList: [],
					dryRun: false,
					replacedLiveFile: true,
					readerNotice: `restart any website that reads ${addressFilePath}: until it does, it answers from the file it opened before this write`,
				},
			]);
			checkTrue('it names the licence-hold rules it was made beside, or says there are none', licenceHoldRules && licenceHoldRules.rulesFilePath);
			checkEqual('it read the file back as the website reads it', readableReadOnly, true);
			checkEqual('every row is there', countAll({ filePath: addressFilePath }), [3, 1, 1, 6, 2, 1, 1, 1]);
			next('', args);
		});
	});

	taskList.push((args, next) => {
		const database = new Database(addressFilePath, { readonly: true });
		const manifestRow = database.prepare('SELECT * FROM publishedManifests').get();
		const statusRow = database.prepare('SELECT * FROM manifestStatusChanges').get();
		const producerKind = database.prepare('SELECT producerKind FROM decisionSchemaBlocks').pluck().get();
		const requiresJson = database.prepare('SELECT requiresJson FROM schemaBlocks WHERE refId = ?').pluck().get(relationship.schemaBlockRefId);
		database.close();
		checkEqual('the manifest row', [manifestRow.recordedNodeCount, manifestRow.recordedEdgeCount, manifestRow.defaultLayerByHubJson, manifestRow.ancestorRecordListJson], [6, 5, null, '[]']);
		checkEqual('the record is the store\'s row', Object.keys(JSON.parse(manifestRow.manifestRecordJson)), ['refId', 'name', 'description', 'recipeName', 'recipeHash', 'recipeFileName', 'basedOnManifestRefId', 'createdAt']);
		checkEqual('the first status', [statusRow.registrationStatus, statusRow.note, statusRow.changedAt], ['Candidate', 'first', manifestRow.publishedAt]);
		checkEqual('the producer kind is the end of the pair key', producerKind, 'inferred');
		checkEqual('requires is held as the store holds it', requiresJson, JSON.stringify([antBase.schemaBlockRefId, beeBase.schemaBlockRefId].sort()));
		next('', args);
	});

	taskList.push((args, next) => {
		const fileBefore = fs.readFileSync(addressFilePath);
		const again = { actionName: 'publishManifest', manifestId: ids.whole, publicLabel: 'two', registrationStatus: 'Candidate', note: 'first' };
		publishing.run(again, (err, result = {}) => {
			checkEqual('the same again is published already', [err, result.alreadyPublished, result.replacedLiveFile], ['', true, false]);
			checkEqual('and it records no judge version: its decision block is cited by no row', result.judgeLayerVersionList, []);
			checkTrue('and the file is untouched', fileBefore.equals(fs.readFileSync(addressFilePath)));
			publishing.run({ ...again, registrationStatus: 'Standard' }, (statusErr) => {
				checkIncludes('again with another status: refused, naming the one it has', statusErr, "its status is 'Candidate' with the note \"first\"; nothing is recorded");
				publishing.run({ ...again, note: 'second' }, (noteErr) => {
					checkIncludes('again with another note: refused too', noteErr, 'nothing is recorded by publishing it again');
					checkEqual('and wrote nothing', countAll({ filePath: addressFilePath }), [3, 1, 1, 6, 2, 1, 1, 1]);
					next('', args);
				});
			});
		});
	});
	// the manifest IDs are known only once the store has saved them, so each request is made when its step runs
	[
		['the same manifest under a new label', () => ({ manifestId: ids.whole, publicLabel: 'again' })],
		['another manifest under the same label', () => ({ manifestId: ids.bases, publicLabel: 'two' })],
	].forEach(([what, changeOf]) => {
		taskList.push((args, next) => {
			publishing.run({ actionName: 'publishManifest', registrationStatus: 'Candidate', ...changeOf() }, (err) => {
				checkIncludes(`refused: ${what}`, err, `published already, as 'two' / ${ids.whole}`);
				next('', args);
			});
		});
	});

	// a second manifest whose blocks are held already: only its own rows are new
	taskList.push((args, next) => {
		publishing.run({ actionName: 'publishManifest', manifestId: ids.bases, publicLabel: 'bases', registrationStatus: 'Recorded' }, (err, result = {}) => {
			checkEqual('a manifest of blocks already held', [err, result.blockCount, result.vectorCount], ['', 2, 1]);
			checkEqual('adds only its manifest rows', countAll({ filePath: addressFilePath }), [3, 1, 1, 6, 2, 1, 2, 2]);
			next('', args);
		});
	});

	// --------------------------------------------------
	// A NEW STATUS

	const statusCaseList = [
		['the status it has', () => ({ manifestId: ids.whole, registrationStatus: 'Candidate' }), () => "'Candidate' is already the status"],
		['a manifest not published', () => ({ manifestId: ids.stray, registrationStatus: 'Standard' }), () => `manifest ${ids.stray} is not published`],
		['an unknown status', () => ({ manifestId: ids.whole, registrationStatus: 'Best' }), () => 'the status "Best" is not one of'],
	];
	statusCaseList.forEach(([what, requestOf, expectedTextOf]) => {
		taskList.push((args, next) => {
			publishing.run({ actionName: 'appendStatus', ...requestOf() }, (err) => {
				checkIncludes(`a status refused: ${what}`, err, expectedTextOf());
				next('', args);
			});
		});
	});
	taskList.push((args, next) => {
		publishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Standard', note: 'endorsed' }, (err, result = {}) => {
			checkEqual('a new status', [err, result.formerStatus, result.registrationStatus], ['', 'Candidate', 'Standard']);
			const database = new Database(addressFilePath, { readonly: true });
			const statusList = database.prepare('SELECT registrationStatus, note FROM manifestStatusChanges WHERE manifestRefId = ? ORDER BY rowId').all(ids.whole);
			database.close();
			checkEqual('the first row stays, the new one is added', statusList, [
				{ registrationStatus: 'Candidate', note: 'first' },
				{ registrationStatus: 'Standard', note: 'endorsed' },
			]);
			next('', args);
		});
	});

	// --------------------------------------------------
	// THE TRAP OF P9: A WRITE KILLED HALFWAY
	// Publishing writes into a clone, so a publish killed halfway leaves the live file as it was and readable
	// by the website; the clone it leaves refuses the next publish by name until someone removes it. A file
	// written in place and killed (as the old program did) is unreadable to a read-only reader until a writer
	// opens it; publishing refuses to clone it, by name.

	const readAsTheWebsiteDoes = () => {
		const websiteLikeReader = new Database(addressFilePath, { readonly: true, fileMustExist: true });
		let readOutcome;
		attempt({ doing: 'a read-only read', work: () => websiteLikeReader.prepare('SELECT count(*) FROM agents').pluck().get() }, (err, agentCount) => {
			readOutcome = { err, agentCount };
		});
		websiteLikeReader.close();
		return readOutcome;
	};
	const copyFilePath = `${addressFilePath}${copySuffix}`;

	taskList.push((args, next) => {
		const agentCount = countRows({ filePath: addressFilePath, tableName: 'agents' });
		const fileBefore = fs.readFileSync(addressFilePath);
		const killed = childProcess.spawnSync(process.execPath, [path.join(__dirname, 'lib', 'killMidWrite.js'), 'byCopy', addressFilePath]);
		checkEqual('a publish killed in the clone', [killed.signal, `${killed.stderr}`], ['SIGKILL', '']);
		checkTrue('left the clone and its journal', fs.existsSync(copyFilePath) && fs.existsSync(`${copyFilePath}-journal`));
		checkTrue('and the live file byte for byte as it was', fileBefore.equals(fs.readFileSync(addressFilePath)) && !fs.existsSync(`${addressFilePath}-journal`));
		checkEqual('which the website reads', readAsTheWebsiteDoes(), { err: '', agentCount });
		publishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Qualified' }, (statusErr) => {
			checkIncludes('the next write is refused, naming the clone', statusErr, `${copyFilePath} is there: a publish is running, or one was stopped`);
			checkTrue('and the clone is left for a person', fs.existsSync(copyFilePath));
			fs.rmSync(copyFilePath);
			fs.rmSync(`${copyFilePath}-journal`);
			next('', { ...args, agentCount });
		});
	});

	taskList.push((args, next) => {
		const killed = childProcess.spawnSync(process.execPath, [path.join(__dirname, 'lib', 'killMidWrite.js'), 'direct', addressFilePath]);
		checkEqual('a write in the live file killed', killed.signal, 'SIGKILL');
		checkIncludes('leaves it unreadable to a read-only reader', readAsTheWebsiteDoes().err, 'attempt to write a readonly database');
		publishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Qualified' }, (statusErr) => {
			checkIncludes('and publishing refuses to clone it, by name', statusErr, 'has a journal beside it');
			openAddressFile({ addressFilePath, accessMode: 'write' }, (openErr, addressFile) => {
				addressFile.close();
				checkEqual('opened to write once, it is as it was', [openErr, readAsTheWebsiteDoes()], ['', { err: '', agentCount: args.agentCount }]);
				next('', args);
			});
		});
	});

	taskList.push((args, next) => {
		const fileBefore = fs.readFileSync(addressFilePath);
		publishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Qualified', dryRun: true }, (dryErr, dryResult = {}) => {
			checkEqual('a dry run reads its clone back and replaces nothing', [dryErr, dryResult.readableReadOnly, dryResult.replacedLiveFile, dryResult.dryRun], ['', true, false, true]);
			checkTrue('the live file is as it was, and no clone is left', fileBefore.equals(fs.readFileSync(addressFilePath)) && !fs.existsSync(copyFilePath));
			publishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Qualified' }, (statusErr, result = {}) => {
				checkEqual('then the write itself takes the live file\'s place', [statusErr, result.readableReadOnly, result.replacedLiveFile], ['', true, true]);
				checkEqual('and the website reads the new status', readAsTheWebsiteDoes().err, '');
				checkTrue('no clone is left', !fs.existsSync(copyFilePath));
				const linkFilePath = path.join(folder, 'linkToAddress.sqlite');
				fs.symlinkSync(addressFilePath, linkFilePath);
				const linkPublishing = makePublishing({ stores, settings: { stores: { publishedAddressFilePath: linkFilePath } } });
				linkPublishing.run({ actionName: 'appendStatus', manifestId: ids.whole, registrationStatus: 'Candidate' }, (linkErr) => {
					checkIncludes('an address file given as a link is refused: the rename would replace the link', linkErr, 'is a link; give the path of the file itself');
					checkTrue('and the link is still a link', fs.lstatSync(linkFilePath).isSymbolicLink());
					next('', args);
				});
			});
		});
	});

	// --------------------------------------------------
	// A CITATION OF NOTHING
	// The format has no foreign key from an answer row to its decision block; the question publishing asks
	// before it commits finds one. (Publishing itself is seen to refuse by a mutant that drops a citation.)

	const unheldFilePath = path.join(folder, 'unheld.sqlite');
	taskList.push((args, next) => makeEmptyAddressFile({ addressFilePath: unheldFilePath }, (err) => next(err, args)));
	taskList.push((args, next) => {
		const database = new Database(unheldFilePath);
		database.prepare('INSERT INTO schemaBlocks (refId, kind, text) VALUES (?, ?, ?)').run('bb'.repeat(32), 'relationship', 'a block');
		database
			.prepare(
				'INSERT INTO derivedAnswerEdges (schemaBlockRefId, subjectStableId, subjectStandardName, subjectStandardVersion, meaningIri, hubSegment, hubName, hubVersion, relationType, decisionBlockHash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
			)
			.run('bb'.repeat(32), 'ant:a', 'ANT', '1', 'https://w3id.org/EDUcore/Toy/hub/1/a', 'Toy', 'Toy', '1', 'EXACT_MATCH', 'ff'.repeat(32));
		database.close();
		openAddressFile({ addressFilePath: unheldFilePath, accessMode: 'read' }, (openErr, addressFile) => {
			addressFile.findUnheldCitationList({}, (err, unheldHashList) => {
				checkEqual('an answer row citing a decision block the file lacks is found', [openErr, err, unheldHashList], ['', '', ['ff'.repeat(32)]]);
				addressFile.close();
				next('', args);
			});
		});
	});

	// --------------------------------------------------
	// A STANDARD THE FILE KNOWS UNDER ANOTHER NAME
	// The relationship block's pair members are named from the element rows, this publish's and the file's.
	// Here the file already holds ant 1 under another name, so ant 1 would have two.

	const twoNamesFilePath = path.join(folder, 'twoNames.sqlite');
	taskList.push((args, next) => makeEmptyAddressFile({ addressFilePath: twoNamesFilePath }, (err) => next(err, args)));
	taskList.push((args, next) => {
		const database = new Database(twoNamesFilePath);
		database.prepare('INSERT INTO agents (agentIri, agentKind, displayName) VALUES (?, ?, ?)').run(rules.publisherAgentIri, 'organisation', 'the publisher');
		database.prepare('INSERT INTO schemaBlocks (refId, kind, text) VALUES (?, ?, ?)').run('aa'.repeat(32), 'standardBase', 'an older ant');
		database
			.prepare('INSERT INTO derivedElementIndex (schemaBlockRefId, standardName, standardVersion, standardKey, elementStableId, nodeJson) VALUES (?, ?, ?, ?, ?, ?)')
			.run('aa'.repeat(32), 'OLDANT', '1', 'ant', 'ant:root', '{}');
		database.close();
		next('', args);
	});
	taskList.push((args, next) => {
		const twoNamesPublishing = makePublishing({ stores, settings: { stores: { publishedAddressFilePath: twoNamesFilePath } } });
		twoNamesPublishing.run({ actionName: 'publishManifest', manifestId: ids.whole, publicLabel: 'two', registrationStatus: 'Candidate' }, (err) => {
			checkIncludes('a pair member under two names', err, 'the pair member ant 1 is published under 2 names');
			checkEqual('and the file is as it was', countRows({ filePath: twoNamesFilePath, tableName: 'schemaBlocks' }), 1);
			next('', args);
		});
	});

	pipeRunner(taskList.getList(), {}, (err) => finish(err));
});
