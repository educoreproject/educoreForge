'use strict';

// Publishes a stored manifest into the address file, in one transaction: every block, the decision
// blocks their links cite, their derived rows, the vectors their nodes point to, and the manifest's
// own rows and first status. All of it, or nothing. A manifest published already under the same label
// is answered as such, and nothing is written.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openAddressFile } = require('../../../frameworkLib/stores/stores');
const { writeManifestAddress, writeManifestByContentAddress } = require('../../../frameworkLib/addresses/writeManifestAddress');
const { schemaBlockRows, decisionBlockRows } = require('./derivedRows/derivedRows');
const { readJson } = require('./derivedRows/rowValues');
const { pairMemberListOf } = require('./derivedRows/declaredCorrespondenceRow');
const { rowKindByBlockType } = require('./derivedRows/derivedRowRules.json');
const { makeGraphCount } = require('./countGraph');
const { makeAnswerConflictFinder } = require('./findAnswerConflicts');
const { checkPublishRequest } = require('./checkRequest');
const { readLicenceHoldRulesHash } = require('./readLicenceHoldRulesHash');
const { writeByCopy } = require('./writeByCopy');
const rules = require('../publishingRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const lineFeed = 10;

// SQLite answers at once, so a long list of steps would call back inside itself until the stack runs out.
// Each block, decision block and batch of vectors goes on from a fresh stack.
const onFreshStack = (next) => (err, args) => setImmediate(() => next(err, args));

// A block's first line is its header.
const readHeaderOf = ({ schemaBlockRefId, blockBuffer }) => {
	const headerEnd = blockBuffer.indexOf(lineFeed);
	const jsonText = blockBuffer.toString('utf8', 0, headerEnd === -1 ? blockBuffer.length : headerEnd);
	return readJson({ jsonText, doing: `block ${schemaBlockRefId}: the header` });
};

// --------------------------------------------------
// THE NAMES OF A RELATIONSHIP BLOCK'S TWO STANDARDS
// Read from the element rows already in the file, which hold every base block published before it, and
// those of this publish written so far. A member under two names is refused; a member under none is left
// out, and the block is refused later only if a stated correspondence needs it.

const nameStandards = ({ addressFile, schemaBlockRefId, blockBuffer }, callback) => {
	const { error, parsed: header } = readHeaderOf({ schemaBlockRefId, blockBuffer });
	if (error || rowKindByBlockType[header.blockType] !== 'answersAndCorrespondences') {
		callback(error, {});
		return;
	}
	const standardNameByStandardKey = {};
	const taskList = new taskListPlus();
	pairMemberListOf({ header }).forEach(({ standardKey, standardVersion }) => {
		taskList.push((args, next) => {
			addressFile.findStandardNameList({ standardKey, standardVersion }, (err, nameList) => {
				if (err || nameList.length > 1) {
					next(err || `block ${schemaBlockRefId}: the pair member ${standardKey} ${standardVersion} is published under ${nameList.length} names (${nameList.join(', ')})`);
					return;
				}
				if (nameList.length === 1) {
					standardNameByStandardKey[standardKey] = nameList[0];
				}
				next('', args);
			});
		});
	});
	pipeRunner(taskList.getList(), {}, (err) => callback(err, standardNameByStandardKey));
};

// --------------------------------------------------
// ONE BLOCK: its row, its derived rows, and what it brings with it

const publishBlock = ({ stores, addressFile, writer, member, gathered }, callback) => {
	const { schemaBlockRefId } = member;
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		stores.getBlock({ schemaBlockRefId }, (err, blockRow) => next(err, { ...args, blockRow }));
	});

	taskList.push((args, next) => {
		const { blockBuffer } = args.blockRow;
		nameStandards({ addressFile, schemaBlockRefId, blockBuffer }, (err, standardNameByStandardKey) => {
			const derived = err ? undefined : schemaBlockRows({ schemaBlockRefId, blockBuffer, standardNameByStandardKey });
			next(err || derived.error, { ...args, derived });
		});
	});

	taskList.push((args, next) => {
		const { blockType, subject, version, requiredSchemaBlockRefIdList, producedBy, blockBuffer } = args.blockRow;
		const row = {
			refId: schemaBlockRefId,
			kind: blockType,
			subject,
			version,
			requiresJson: requiredSchemaBlockRefIdList === null ? null : JSON.stringify(requiredSchemaBlockRefIdList),
			text: blockBuffer,
			producedBy,
		};
		writer.writeRecordRow({ tableName: 'schemaBlocks', row, identityColumnNameList: ['refId'] }, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		const request = {
			completenessTableName: 'derivedDeclaredCorrespondenceSources',
			sourceKind: 'schemaBlockDeclaredCorrespondences',
			sourceIdentity: schemaBlockRefId,
			rowGroupList: [{ tableName: 'derivedDeclaredCorrespondences', rowList: args.derived.declaredCorrespondenceRowList }],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		const { elementRowList, hubCardRowList, answerEdgeRowList } = args.derived;
		const request = {
			completenessTableName: 'derivedIndexedSources',
			sourceKind: 'schemaBlock',
			sourceIdentity: schemaBlockRefId,
			rowGroupList: [
				{ tableName: 'derivedElementIndex', rowList: elementRowList },
				{ tableName: 'derivedHubCards', rowList: hubCardRowList },
				{ tableName: 'derivedAnswerEdges', rowList: answerEdgeRowList },
			],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		const { derived, blockRow } = args;
		const countError = gathered.graphCount.countBlock({ schemaBlockRefId, blockBuffer: blockRow.blockBuffer });
		gathered.answerConflictFinder.addAnswerRowList({ answerEdgeRowList: derived.answerEdgeRowList });
		derived.citedDecisionBlockHashList.forEach((decisionBlockHash) => gathered.citedHashSet.add(decisionBlockHash));
		derived.embeddingRefList.forEach((embeddingRef) => gathered.embeddingRefSet.add(embeddingRef));
		next(countError, {});
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err && `${member.subject}: ${err}`));
};

// --------------------------------------------------
// ONE DECISION BLOCK, unless the file holds it already

const publishDecisionBlock = ({ stores, addressFile, writer, decisionBlockHash }, callback) => {
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		addressFile.findDecisionBlock({ decisionBlockHash }, (err, { isHeld } = {}) => next(err, { ...args, isHeld }));
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		stores.getDecisions({ decisionBlockHash }, (err, decisionRow) => {
			if (err) {
				next(`a link cites decision block ${decisionBlockHash}, which neither the address file nor the store holds: ${err}`);
				return;
			}
			const { pairKey, decisionBuffer } = decisionRow;
			const producerKind = pairKey.split(rules.decisionBlockProducerKindSeparator).slice(-1)[0];
			const row = { decisionSchemaBlockHash: decisionBlockHash, pairKey, producerKind, frozenText: decisionBuffer };
			writer.writeRecordRow({ tableName: 'decisionSchemaBlocks', row, identityColumnNameList: ['decisionSchemaBlockHash'] }, (writeErr) => {
				const derived = writeErr ? undefined : decisionBlockRows({ decisionBlockHash, decisionBuffer });
				next(writeErr || derived.error, { ...args, derived });
			});
		});
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		const { blockFormRow, assertionRowList } = args.derived;
		const request = {
			completenessTableName: 'derivedAssertionSources',
			sourceKind: 'decisionBlock',
			sourceIdentity: decisionBlockHash,
			rowGroupList: [
				{ tableName: 'derivedAssertionBlocks', rowList: [blockFormRow] },
				{ tableName: 'derivedAssertions', rowList: assertionRowList },
			],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		if (args.isHeld) {
			next('', args);
			return;
		}
		const request = {
			completenessTableName: 'derivedAbstentionSources',
			sourceKind: 'decisionBlockAbstentions',
			sourceIdentity: decisionBlockHash,
			rowGroupList: [{ tableName: 'derivedAbstentionRecords', rowList: args.derived.abstentionRowList }],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

// --------------------------------------------------
// THE VECTORS, a few thousand at a time

const bytesPerFloat = { float32: 4 };

const findVectorFault = ({ vectorId, dims, dtype, vector }) => {
	const floatBytes = bytesPerFloat[dtype];
	if (!floatBytes || vector.length !== dims * floatBytes) {
		return `vector ${vectorId}: ${vector.length} bytes of ${dtype} for ${dims} numbers`;
	}
	return '';
};

const publishVectors = ({ stores, writer, embeddingRefList }, callback) => {
	const taskList = new taskListPlus();
	for (let start = 0; start < embeddingRefList.length; start += rules.vectorsPerRead) {
		taskList.push((args, next) => {
			const vectorIdList = embeddingRefList.slice(start, start + rules.vectorsPerRead);
			stores.getVectorRecordList({ vectorIdList }, (err, vectorRecordList) => {
				const fault = err || vectorRecordList.map(findVectorFault).find(Boolean);
				if (fault) {
					next(fault);
					return;
				}
				const request = { tableName: 'frozenVectors', rowList: vectorRecordList, identityColumnNameList: ['vectorId'] };
				writer.writeRecordRowList(request, (writeErr) => onFreshStack(next)(writeErr, args));
			});
		});
	}
	pipeRunner(taskList.getList(), {}, (err) => callback(err));
};

// --------------------------------------------------
// THE MANIFEST'S OWN ROWS

const publishManifestRows = ({ writer, request, manifest, record, counted, publishedAt }, callback) => {
	const { manifestId, publicLabel, registrationStatus, note } = request;
	const { manifestRecord, ancestorRecordList } = record;
	const manifestRow = {
		manifestRefId: manifestId,
		publicLabel,
		uri: writeManifestAddress({ publicLabel }),
		uriByContent: writeManifestByContentAddress({ manifestId }),
		defaultLayerByHubJson: null,
		basedOnManifestRefId: manifestRecord.basedOnManifestRefId,
		recordedNodeCount: counted.nodeCount,
		recordedEdgeCount: counted.edgeCount,
		manifestRecordJson: JSON.stringify(manifestRecord),
		ancestorRecordListJson: JSON.stringify(ancestorRecordList),
		publishedAt,
		publishedByAgentIri: rules.publisherAgentIri,
	};
	const memberRowList = manifest.memberList.map(({ position, schemaBlockRefId, description, producedByRecipeName }) => ({
		manifestRefId: manifestId,
		position,
		schemaBlockRefId,
		memberDescription: description === undefined ? null : description,
		producedByRecipeName: producedByRecipeName === undefined ? null : producedByRecipeName,
	}));
	const statusRow = {
		manifestRefId: manifestId,
		registrationStatus,
		registrationAuthority: rules.registrationAuthorityIri,
		changedAt: publishedAt,
		changedByAgentIri: rules.publisherAgentIri,
		note: note === undefined ? null : note,
	};
	const taskList = new taskListPlus();
	const rowGroupList = [
		{ tableName: 'publishedManifests', rowList: [manifestRow] },
		{ tableName: 'publishedManifestMembers', rowList: memberRowList },
		{ tableName: 'manifestStatusChanges', rowList: [statusRow] },
	];
	rowGroupList.forEach(({ tableName, rowList }) => {
		taskList.push((args, next) => {
			writer.writeRecordRowList({ tableName, rowList, identityColumnNameList: [] }, (err) => next(err, args));
		});
	});
	pipeRunner(taskList.getList(), {}, (err) => callback(err, { address: manifestRow.uri, addressByContent: manifestRow.uriByContent }));
};

// --------------------------------------------------
// ALL OF IT, IN ONE TRANSACTION

const publishInOneTransaction = ({ stores, addressFile, request, manifest, record }, callback) => {
	const gathered = {
		graphCount: makeGraphCount(),
		answerConflictFinder: makeAnswerConflictFinder(),
		citedHashSet: new Set(),
		embeddingRefSet: new Set(),
	};

	const work = (writer, done) => {
		const taskList = new taskListPlus();

		manifest.memberList.forEach((member) => {
			taskList.push((args, next) =>
				publishBlock({ stores, addressFile, writer, member, gathered }, (err) => onFreshStack(next)(err, args)),
			);
		});

		taskList.push((args, next) => {
			const counted = gathered.graphCount.finish();
			const conflicts = gathered.answerConflictFinder.finish();
			if (counted.danglingCount > 0) {
				next(`${counted.danglingCount} links have an end that is no node of the manifest, among them ${counted.danglingExampleList.join('; ')}`);
				return;
			}
			if (conflicts.conflictCount > 0) {
				next(`${conflicts.conflictCount} subjects have answers from two decision blocks toward one hub, among them ${conflicts.conflictExampleList.join('; ')}`);
				return;
			}
			next('', { ...args, counted, answerSlotCount: conflicts.answerSlotCount });
		});

		// the cited set fills as the blocks are read, so its tasks are made when this step runs
		taskList.push((args, next) => {
			const decisionTaskList = new taskListPlus();
			gathered.citedHashSet.forEach((decisionBlockHash) => {
				decisionTaskList.push((decisionArgs, decisionNext) =>
					publishDecisionBlock({ stores, addressFile, writer, decisionBlockHash }, (err) => onFreshStack(decisionNext)(err, decisionArgs)),
				);
			});
			pipeRunner(decisionTaskList.getList(), {}, (err) => next(err, args));
		});

		// Answer and correspondence rows come from the edges, not from the gathered set, so this asks again,
		// apart from the gathering: does every hash they cite now have its decision block in the file?
		taskList.push((args, next) => {
			addressFile.findUnheldCitationList({}, (err, unheldHashList) => {
				const refusal = unheldHashList && unheldHashList.length > 0 && `${unheldHashList.length} decision blocks are cited by published rows and not in the file: ${unheldHashList.slice(0, 3).join(', ')}`;
				next(err || refusal || '', args);
			});
		});

		taskList.push((args, next) => {
			publishVectors({ stores, writer, embeddingRefList: [...gathered.embeddingRefSet] }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			const publishedAt = new Date().toISOString();
			publishManifestRows({ writer, request, manifest, record, counted: args.counted, publishedAt }, (err, addressPair) =>
				next(err, { ...args, ...addressPair }),
			);
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				done(err);
				return;
			}
			done('', {
				alreadyPublished: false,
				address: args.address,
				addressByContent: args.addressByContent,
				blockCount: manifest.memberList.length,
				decisionBlockCount: gathered.citedHashSet.size,
				vectorCount: gathered.embeddingRefSet.size,
				nodeCount: args.counted.nodeCount,
				linkCount: args.counted.edgeCount,
				answerSlotCount: args.answerSlotCount,
			});
		});
	};

	addressFile.writeInOneTransaction({ doing: `${moduleName}: publishing manifest ${request.manifestId}`, work }, callback);
};

// --------------------------------------------------
// INTO ONE FILE: the clone writeByCopy gives

// gives { changedFile, alreadyPublished, ...what was written }
const writeIntoFile = ({ stores, addressFilePath, request, manifest, record }, callback) => {
	const { manifestId, publicLabel, registrationStatus, note } = request;
	const taskList = new taskListPlus();
	let addressFile;

	taskList.push((args, next) => {
		openAddressFile({ addressFilePath, accessMode: 'write' }, (err, opened) => {
			addressFile = opened;
			next(err, args);
		});
	});

	[rules.publisherAgentIri, rules.registrationAuthorityIri].forEach((agentIri) => {
		taskList.push((args, next) => {
			addressFile.findAgent({ agentIri }, (err, { isKnown } = {}) =>
				next(err || (isKnown ? '' : `the agent ${agentIri} is not in the address file's agents; it is added before it publishes`), args),
			);
		});
	});

	taskList.push((args, next) => {
		addressFile.findPublishedManifest({ manifestId, publicLabel }, (err, heldRow) => {
			if (err || !heldRow) {
				next(err, args);
				return;
			}
			const isSame = heldRow.manifestRefId === manifestId && heldRow.publicLabel === publicLabel;
			const heldText = `'${heldRow.publicLabel}' / ${heldRow.manifestRefId}`;
			next(isSame ? '' : `the label or the manifest is published already, as ${heldText}; a label is never given again, and a manifest is published once`, {
				...args,
				alreadyPublished: isSame,
			});
		});
	});

	// Published already: the status and note asked for must be the ones it has, or nothing would record them.
	taskList.push((args, next) => {
		if (!args.alreadyPublished) {
			next('', args);
			return;
		}
		addressFile.findLatestStatus({ manifestId }, (err, latestRow) => {
			const askedNote = note === undefined ? null : note;
			const isSameStatus = latestRow && latestRow.registrationStatus === registrationStatus && latestRow.note === askedNote;
			const heldText = latestRow && `'${latestRow.registrationStatus}'${latestRow.note === null ? '' : ` with the note ${JSON.stringify(latestRow.note)}`}`;
			next(err || (isSameStatus ? '' : `manifest ${manifestId} is published already, and its status is ${heldText}; nothing is recorded by publishing it again. A new status is given with -appendStatus`), args);
		});
	});

	taskList.push((args, next) => {
		if (args.alreadyPublished) {
			next('', { ...args, published: { changedFile: false, alreadyPublished: true } });
			return;
		}
		publishInOneTransaction({ stores, addressFile, request, manifest, record }, (err, published) => next(err, { ...args, published: { changedFile: true, ...published } }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (addressFile) {
			addressFile.close();
		}
		callback(err, err ? undefined : args.published);
	});
};

// --------------------------------------------------
// THE STEPS

const publishManifest =
	({ stores, addressFilePath }) =>
	(request, callback) => {
		const { manifestId, publicLabel } = request;
		const taskList = new taskListPlus();

		taskList.push((args, next) => next(checkPublishRequest(request), args));

		taskList.push((args, next) => {
			stores.getManifest({ manifestId }, (err, manifest) => next(err, { ...args, manifest }));
		});

		taskList.push((args, next) => {
			stores.getManifestRecord({ manifestId }, (err, record) => next(err, { ...args, record }));
		});

		taskList.push((args, next) => {
			readLicenceHoldRulesHash((err, licenceHoldRules) => next(err, { ...args, licenceHoldRules }));
		});

		// Everything from here is done to a clone of the file (writeByCopy).
		taskList.push((args, next) => {
			const write = ({ copyFilePath }, done) => writeIntoFile({ stores, addressFilePath: copyFilePath, request, manifest: args.manifest, record: args.record }, done);
			const readBack = ({ addressFile }, done) =>
				addressFile.findPublishedManifest({ manifestId, publicLabel }, (err, heldRow) =>
					done(err || (heldRow && heldRow.manifestRefId === manifestId && heldRow.publicLabel === publicLabel ? '' : `manifest ${manifestId} is not there under '${publicLabel}'`)),
				);
			writeByCopy({ addressFilePath, dryRun: request.dryRun === true, write, readBack }, (err, published) => next(err, { ...args, published }));
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', { manifestId, publicLabel, dryRun: request.dryRun === true, ...args.published, licenceHoldRules: args.licenceHoldRules });
		});
	};

module.exports = { publishManifest };
