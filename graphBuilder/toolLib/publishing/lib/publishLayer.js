'use strict';

// A person's (or an imported) mapping set, frozen as a version of a mapping layer: -publishLayer. The old
// lib/layer-registry/publishLayer.js, with the address file as the registry.
//
// In order, each step refusing by name, and nothing opened until the set has passed both readers:
//   1. the request; the set's bytes; our parser; sssom-py (validate exits 0, and parse keeps every row).
//   2. Into a clone of the address file (writeByCopy): the layer. A layer the file holds is taken from its
//      latest version, and a declaration is refused; a new layer needs one (--layerDeclarationFile), which
//      also brings its new person agents. A judge layer is refused here: -publish records it.
//   3. The bytes' sha256 is the version's content ID. The same tag with the same bytes is published already
//      (nothing written); the same tag with other bytes, or the same bytes under another tag, is refused.
//   4. A curated set's #mapping_provider is its author. The set is split into one block per pair (splitLayerSet).
//   5. One transaction: the new agents, each pair block then the whole set (the file keeps a block it holds,
//      under its first pair key), the version row, its status at publication (Candidate), its counts and,
//      for a set without record_id, each row's address. Then the clone is read back and put in place.
//
// A layer version's declaration (JSON): { layerKind, displayName, layerAuthorAgentIri, standardList:
// [{ standardKey, standardName, sourceIri }], hubList: [{ hubKey, hubName, sourceIri }], newAgentList:
// [{ agentIri, agentKind: 'person', displayName, description?, aliasIriList?, note? }] }. Every field named.

const crypto = require('crypto');
const fs = require('fs');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openAddressFile } = require('../../../frameworkLib/stores/stores');
const { parseSssomText } = require('../../../frameworkLib/sssom/parseSssomText');
const { layerVersionCountRows, curatedAssertionIdRows } = require('./derivedRows/derivedRows');
const { readJson } = require('./derivedRows/rowValues');
const { checkLayerRequest } = require('./checkRequest');
const { checkWithSssomPy } = require('../../../frameworkLib/sssom/checkWithSssomPy');
const { splitLayerSet } = require('./splitLayerSet');
const { writeDecisionBlock } = require('./writeDecisionBlock');
const { writeByCopy } = require('./writeByCopy');
const rules = require('../publishingRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const layerRules = rules.layer;

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const isFilledText = (candidate) => typeof candidate === 'string' && candidate.length > 0;
const isPlainObject = (candidate) => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate);
const onFreshStack = (next) => (err, args) => setImmediate(() => next(err, args));

// --------------------------------------------------
// THE DECLARATION OF A NEW LAYER

const closedFieldFault = ({ candidate, fieldList, requiredFieldList, label }) => {
	if (!isPlainObject(candidate)) {
		return `${label} is not an object`;
	}
	const unknownField = Object.keys(candidate).find((fieldName) => !fieldList.includes(fieldName));
	const missingField = requiredFieldList.find((fieldName) => candidate[fieldName] === undefined);
	return unknownField ? `${label} has the field ${unknownField}, which is not one of ${fieldList.join(', ')}` : missingField ? `${label} has no ${missingField}` : '';
};

// each entry rebuilt in the rules' field order, so its JSON is spelled as the published rows are
const inFieldOrder = ({ entry, fieldList }) => Object.fromEntries(fieldList.filter((fieldName) => entry[fieldName] !== undefined).map((fieldName) => [fieldName, entry[fieldName]]));

const checkDeclaration = ({ declaration }) => {
	const fault = closedFieldFault({ candidate: declaration, fieldList: layerRules.declarationFieldList, requiredFieldList: layerRules.declarationFieldList, label: 'the layer declaration' });
	if (fault) {
		return fault;
	}
	if (!Object.keys(layerRules.producerKindByLayerKind).includes(declaration.layerKind)) {
		return layerRules.refusalByLayerKind[declaration.layerKind] || `the layer kind ${JSON.stringify(declaration.layerKind)} is not one of ${Object.keys(layerRules.producerKindByLayerKind).join(', ')}`;
	}
	if (![declaration.displayName, declaration.layerAuthorAgentIri].every(isFilledText)) {
		return 'the layer declaration needs a displayName and a layerAuthorAgentIri';
	}
	const listFault = [
		['standardList', layerRules.standardFieldList],
		['hubList', layerRules.hubFieldList],
	]
		.map(([listName, fieldList]) =>
			!Array.isArray(declaration[listName]) || declaration[listName].length === 0
				? `the layer declaration's ${listName} is not a list with something in it`
				: declaration[listName].map((entry, entryIndex) => closedFieldFault({ candidate: entry, fieldList, requiredFieldList: fieldList, label: `${listName} entry ${entryIndex}` })).find(Boolean) || '',
		)
		.find(Boolean);
	if (listFault) {
		return listFault;
	}
	if (!Array.isArray(declaration.newAgentList)) {
		return "the layer declaration's newAgentList is not a list (it may be empty)";
	}
	const personTextPattern = new RegExp(layerRules.personTextRefusalPattern);
	return (
		declaration.newAgentList
			.map((agent, agentIndex) => {
				const label = `new agent ${agentIndex}`;
				const agentFault = closedFieldFault({ candidate: agent, fieldList: layerRules.newAgentFieldList, requiredFieldList: ['agentIri', 'agentKind', 'displayName'], label });
				if (agentFault) {
					return agentFault;
				}
				if (!layerRules.newAgentKindList.includes(agent.agentKind)) {
					return `${label} is a ${agent.agentKind}; a layer declaration brings only ${layerRules.newAgentKindList.join(', ')} agents`;
				}
				const emailField = ['displayName', 'description', 'note'].find((fieldName) => typeof agent[fieldName] === 'string' && personTextPattern.test(agent[fieldName]));
				return emailField ? `${label}'s ${emailField} carries an e-mail address; persons are pseudonymous` : '';
			})
			.find(Boolean) || ''
	);
};

const agentRowOf = (agent) => ({
	agentIri: agent.agentIri,
	agentKind: agent.agentKind,
	displayName: agent.displayName,
	description: agent.description === undefined ? null : agent.description,
	homepageIri: null,
	aliasIriListJson: agent.aliasIriList === undefined ? null : JSON.stringify(agent.aliasIriList),
	judgeConfigurationJson: null,
	note: agent.note === undefined ? null : agent.note,
});

// --------------------------------------------------
// INTO ONE FILE: the clone writeByCopy gives

const findLayer = ({ addressFile, layerKey, declaration }, callback) => {
	addressFile.findLayerVersionList({ layerKey }, (err, versionRowList) => {
		if (err) {
			callback(err);
			return;
		}
		if (versionRowList.length === 0) {
			const fault = declaration === undefined ? `the layer '${layerKey}' is not in the address file; its first version needs --layerDeclarationFile` : checkDeclaration({ declaration });
			const layer = fault
				? undefined
				: {
						layerKey,
						layerKind: declaration.layerKind,
						displayName: declaration.displayName,
						layerAuthorAgentIri: declaration.layerAuthorAgentIri,
						standardListJson: JSON.stringify(declaration.standardList.map((entry) => inFieldOrder({ entry, fieldList: layerRules.standardFieldList }))),
						hubListJson: JSON.stringify(declaration.hubList.map((entry) => inFieldOrder({ entry, fieldList: layerRules.hubFieldList }))),
					};
			callback(fault, { layer, versionRowList, newAgentList: fault ? [] : declaration.newAgentList });
			return;
		}
		if (declaration !== undefined) {
			callback(`the layer '${layerKey}' is in the address file already; a later version takes the layer as its latest version has it, so no declaration is given`);
			return;
		}
		const { layerKind, displayName, layerAuthorAgentIri, standardListJson, hubListJson } = versionRowList[versionRowList.length - 1];
		callback('', { layer: { layerKey, layerKind, displayName, layerAuthorAgentIri, standardListJson, hubListJson }, versionRowList, newAgentList: [] });
	});
};

// gives { changedFile, alreadyPublished, ...what was written }
const writeIntoFile = ({ addressFilePath, request, setText, parsed, declaration }, callback) => {
	const { layerName: layerKey, versionTag, sssomFilePath } = request;
	const contentId = sha256(setText);
	const taskList = new taskListPlus();
	let addressFile;

	taskList.push((args, next) => {
		openAddressFile({ addressFilePath, accessMode: 'write' }, (err, opened) => {
			addressFile = opened;
			next(err, args);
		});
	});

	taskList.push((args, next) => findLayer({ addressFile, layerKey, declaration }, (err, found) => next(err, { ...args, ...found })));

	taskList.push((args, next) => {
		const { layer, versionRowList } = args;
		const producerKind = layerRules.producerKindByLayerKind[layer.layerKind];
		if (!producerKind) {
			next(layerRules.refusalByLayerKind[layer.layerKind] || `layer '${layerKey}' is a ${layer.layerKind} layer, which -publishLayer does not publish`);
			return;
		}
		const sameTagRow = versionRowList.find((versionRow) => versionRow.versionTag === versionTag);
		const sameBytesRow = versionRowList.find((versionRow) => versionRow.contentId === contentId && versionRow.versionTag !== versionTag);
		if (sameTagRow && sameTagRow.contentId !== contentId) {
			next(`the tag '${versionTag}' of layer '${layerKey}' already names other bytes (${sameTagRow.contentId}; these are ${contentId}); a tag is never given again: publish the change under a new tag`);
			return;
		}
		if (sameBytesRow) {
			next(`these bytes are already layer '${layerKey}' version '${sameBytesRow.versionTag}'; one version, one tag`);
			return;
		}
		next('', { ...args, producerKind, alreadyPublished: sameTagRow !== undefined });
	});

	// the publisher, the registration authority and the layer's author must be known, or arrive with it
	taskList.push((args, next) => {
		if (args.alreadyPublished) {
			next('', args);
			return;
		}
		const arrivingIriSet = new Set(args.newAgentList.map(({ agentIri }) => agentIri));
		const neededIriList = [rules.publisherAgentIri, rules.registrationAuthorityIri, rules.registrarIri, args.layer.layerAuthorAgentIri];
		const agentTaskList = new taskListPlus();
		neededIriList.forEach((agentIri) => {
			agentTaskList.push((agentArgs, agentNext) => {
				addressFile.findAgent({ agentIri }, (err, { isKnown } = {}) =>
					agentNext(err || (isKnown || arrivingIriSet.has(agentIri) ? '' : `the agent ${agentIri} is not in the address file, and the declaration does not bring it`), agentArgs),
				);
			});
		});
		pipeRunner(agentTaskList.getList(), {}, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		if (args.alreadyPublished) {
			next('', args);
			return;
		}
		const mappingProvider = parsed.headerScalarOf(layerRules.mappingProviderSlotName);
		if (layerRules.providerMustBeAuthorKindList.includes(args.producerKind) && mappingProvider !== args.layer.layerAuthorAgentIri) {
			next(`a ${args.producerKind} set's #mapping_provider is ${JSON.stringify(mappingProvider)}, not its author ${args.layer.layerAuthorAgentIri}`);
			return;
		}
		const layerLists = { layerKey, standardList: JSON.parse(args.layer.standardListJson), hubList: JSON.parse(args.layer.hubListJson) };
		const split = splitLayerSet({ setText, parsed, layer: layerLists, producerKind: args.producerKind });
		next(split.error, { ...args, ...layerLists, pairBlockList: split.pairBlockList });
	});

	taskList.push((args, next) => {
		if (args.alreadyPublished) {
			next('', { ...args, written: { changedFile: false, alreadyPublished: true, layerName: layerKey, versionTag, contentId } });
			return;
		}
		writeVersion({ addressFile, request, setText, contentId, ...args }, (err, written) => next(err, { ...args, written: { changedFile: true, alreadyPublished: false, ...written } }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (addressFile) {
			addressFile.close();
		}
		callback(err, err ? undefined : args.written);
	});
};

// the whole version, in one transaction
const writeVersion = ({ addressFile, request, setText, contentId, layer, producerKind, newAgentList, pairBlockList, standardList, hubList }, callback) => {
	const { layerName: layerKey, versionTag, sssomFilePath } = request;
	const publishedAt = new Date().toISOString();
	const wholeSetBlock = { pairKey: `${layerRules.wholeSetPairKeyStart}${layerKey}`, decisionBlockHash: contentId };
	const memberList = pairBlockList.map(({ pairKey, frozenText }) => ({ pairKey, decisionBlockHash: sha256(frozenText) }));
	const blockList = [...pairBlockList, { pairKey: wholeSetBlock.pairKey, frozenText: setText }];
	const frozenTextByHash = Object.fromEntries(blockList.map(({ frozenText }) => [sha256(frozenText), frozenText]));

	const work = (writer, done) => {
		const taskList = new taskListPlus();

		taskList.push((args, next) =>
			writer.writeRecordRowList({ tableName: 'agents', rowList: newAgentList.map(agentRowOf), identityColumnNameList: ['agentIri'] }, (err) => next(err, args)),
		);

		blockList.forEach(({ pairKey, frozenText }) => {
			taskList.push((args, next) => {
				const readBlock = (blockDone) => blockDone('', { pairKey, producerKind, frozenText });
				writeDecisionBlock({ addressFile, writer, decisionBlockHash: sha256(frozenText), readBlock }, (err) => onFreshStack(next)(err, args));
			});
		});

		taskList.push((args, next) => {
			const versionRow = {
				layerKey,
				versionTag,
				contentId,
				layerKind: layer.layerKind,
				displayName: layer.displayName,
				layerAuthorAgentIri: layer.layerAuthorAgentIri,
				standardListJson: layer.standardListJson,
				hubListJson: layer.hubListJson,
				authorAgentIri: layer.layerAuthorAgentIri,
				registrationAuthorityIri: rules.registrationAuthorityIri,
				registrarIri: rules.registrarIri,
				submitterAgentIri: layer.layerAuthorAgentIri,
				publishedAt,
				contentIdBasis: layerRules.contentIdBasis,
				memberListJson: JSON.stringify(memberList),
				wholeSetBlockJson: JSON.stringify(wholeSetBlock),
				sssomPath: sssomFilePath,
				importRecordJson: null,
				copiedFromLayerVersion: null,
				note: null,
			};
			writer.writeRecordRow({ tableName: 'layerVersions', row: versionRow, identityColumnNameList: ['layerKey', 'versionTag'] }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			const statusRow = {
				layerKey,
				versionTag,
				statusChangeKind: 'atPublication',
				registrationStatus: layerRules.initialRegistrationStatus,
				supersededByVersionTag: null,
				scoreListJson: null,
				changedAt: publishedAt,
				changedByAgentIri: layer.layerAuthorAgentIri,
				note: null,
			};
			writer.writeRecordRow({ tableName: 'layerStatusChanges', row: statusRow, identityColumnNameList: [] }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			const counted = layerVersionCountRows({ layerKey, versionTag, hubList, memberList, frozenTextByHash });
			if (counted.error) {
				next(counted.error);
				return;
			}
			const countRequest = {
				completenessTableName: 'derivedIndexedSources',
				sourceKind: 'layerVersion',
				sourceIdentity: `${layerKey}\u0000${versionTag}`,
				rowGroupList: [{ tableName: 'derivedLayerVersionCounts', rowList: counted.countRowList }],
			};
			writer.writeDerivedSource(countRequest, (err) => next(err, { ...args, countRowList: counted.countRowList }));
		});

		taskList.push((args, next) => {
			const curated = curatedAssertionIdRows({ layerKey, versionTag, decisionBlockHash: contentId, frozenText: setText, standardList, hubList });
			if (curated.error) {
				next(curated.error);
				return;
			}
			const curatedRequest = {
				completenessTableName: 'derivedAssertionSources',
				sourceKind: 'curatedVersion',
				sourceIdentity: `${layerKey}\u0000${versionTag}`,
				rowGroupList: [{ tableName: 'derivedCuratedAssertionIds', rowList: curated.curatedAssertionIdRowList }],
			};
			writer.writeDerivedSource(curatedRequest, (err) => next(err, { ...args, curated }));
		});

		pipeRunner(taskList.getList(), {}, (err, args) =>
			done(err, err ? undefined : {
				layerName: layerKey,
				versionTag,
				contentId,
				publishedAt,
				registrationStatus: layerRules.initialRegistrationStatus,
				memberCount: memberList.length,
				rowCount: args.countRowList.filter(({ countScope }) => countScope === 'hub').reduce((total, { rowCount }) => total + rowCount, 0),
				newAgentCount: newAgentList.length,
				curatedAddressCount: args.curated.curatedAssertionIdRowList.length,
				rowsWithoutAddressList: args.curated.leftOutRowList,
			}),
		);
	};

	addressFile.writeInOneTransaction({ doing: `${moduleName}: publishing layer ${layerKey} version ${versionTag}`, work }, callback);
};

// --------------------------------------------------
// THE STEPS

const publishLayer =
	({ addressFilePath, sssomProgram }) =>
	(request, callback) => {
		const { layerName, versionTag, sssomFilePath, layerDeclarationFilePath } = request;
		const taskList = new taskListPlus();

		taskList.push((args, next) => next(checkLayerRequest(request), args));

		taskList.push((args, next) => next(isFilledText(sssomProgram) ? '' : 'the setting [sssom] sssomProgram names no program; a set is checked by sssom-py before it is published', args));

		taskList.push((args, next) => {
			fs.readFile(sssomFilePath, 'utf8', (err, setText) => next(err ? `reading ${sssomFilePath}: ${err.message}` : '', { ...args, setText }));
		});

		taskList.push((args, next) => {
			if (layerDeclarationFilePath === undefined) {
				next('', args);
				return;
			}
			fs.readFile(layerDeclarationFilePath, 'utf8', (err, declarationText) => {
				const read = err ? { error: `reading ${layerDeclarationFilePath}: ${err.message}` } : readJson({ jsonText: declarationText, doing: `reading ${layerDeclarationFilePath}` });
				next(read.error, { ...args, declaration: read.parsed });
			});
		});

		taskList.push((args, next) => {
			const parsed = parseSssomText(args.setText);
			const fault = parsed.error ? `${sssomFilePath} is not a mapping set we can read: ${parsed.error}` : parsed.rowList.length === 0 ? `${sssomFilePath} has no mapping rows` : '';
			next(fault, { ...args, parsed });
		});

		taskList.push((args, next) => checkWithSssomPy({ sssomProgram, sssomFilePath, rowCount: args.parsed.rowList.length }, (err) => next(err, args)));

		taskList.push((args, next) => {
			const { setText, parsed, declaration } = args;
			const write = ({ copyFilePath }, done) => writeIntoFile({ addressFilePath: copyFilePath, request, setText, parsed, declaration }, done);
			const readBack = ({ addressFile }, done) =>
				addressFile.findLayerVersionList({ layerKey: layerName }, (err, versionRowList) =>
					done(err || (versionRowList.some((versionRow) => versionRow.versionTag === versionTag && versionRow.contentId === sha256(setText)) ? '' : `layer '${layerName}' version '${versionTag}' is not there`)),
				);
			writeByCopy({ addressFilePath, dryRun: request.dryRun === true, write, readBack }, (err, published) => next(err, { ...args, published }));
		});

		pipeRunner(taskList.getList(), {}, (err, args) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			callback('', { dryRun: request.dryRun === true, ...args.published });
		});
	};

module.exports = { publishLayer };
