'use strict';

// Every -publish records the judge's layer versions for the decision blocks its manifest uses (TQ's ruling
// of 2026-12-16, PLAN-mappingLayers decisions 1 and 2). Inside the publish's own transaction:
//
//   1. The decision blocks the manifest's published rows cite, as the file holds them, read one at a time
//      (a judged block can be hundreds of megabytes): each judged block's judgeKind, its standard's and
//      hub's names, and its counts. A block whose judgeKind says no judge (authored) is no judge's.
//   2. One group per judgeKind. The layer is named from the judgeKind alone (judgeKindPattern: its first
//      segment and its cfg- last segment), so no judge is named in this code.
//   3. A group whose member set is a version of that layer already records nothing. Otherwise a new version,
//      tagged with the manifest's public label, Candidate: its members in pair-key order, its content ID the
//      sha256 of the sorted member hashes joined by a line feed (the website's layerRegistry.js rule), its
//      standard and hub lists worked out from the members (never copied from an older version: the old
//      hand-made lists were wrong), its counts, and the judge as an agent if the file lacks it.
//
//     recordJudgeLayerVersions({ addressFile, writer, manifestId, publicLabel, publishedAt }, callback)
//         gives { judgeLayerVersionList: [{ layerName, versionTag, memberCount, recorded, sameAsVersionTag? }] }

const crypto = require('crypto');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { layerVersionCountRows, countsOfDecisionText } = require('./derivedRows/derivedRows');
const { readJson } = require('./derivedRows/rowValues');
const rules = require('../publishingRules.json');

const layerRules = rules.layer;
const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const onFreshStack = (next) => (err, args) => setImmediate(() => next(err, args));
const fillTemplate = (templateText, valueByName) => templateText.replace(/\{([A-Za-z]+)\}/g, (whole, valueName) => valueByName[valueName]);
// a pair-key part is key@version; a part with no version gives no key, and the block is refused for it
const keyBeforeVersion = (pairKeyPart) => (pairKeyPart.indexOf('@') > 0 ? pairKeyPart.slice(0, pairKeyPart.indexOf('@')) : '');

// what one block tells: { judgeKind, standardKey, standardName, hubKey, hubName, counted }, or { notJudged: true }
const readOneBlock = ({ addressFile, decisionBlockHash, pairKey }, callback) => {
	addressFile.readDecisionBlockText({ decisionBlockHash }, (err, row) => {
		if (err || !row || typeof row.frozenText !== 'string') {
			callback(err || `decision block ${decisionBlockHash} is cited and not held`);
			return;
		}
		const { frozenText } = row;
		if (frozenText.charAt(0) !== '{') {
			callback('', { notJudged: true });
			return;
		}
		const { error, parsed } = readJson({ jsonText: frozenText, doing: `decision block ${decisionBlockHash}` });
		const header = parsed && parsed.header;
		if (error || !header || typeof header.judgeKind !== 'string') {
			callback(error || `decision block ${decisionBlockHash} has no header judgeKind`);
			return;
		}
		if (layerRules.judgeKindNotAJudgeList.includes(header.judgeKind)) {
			callback('', { notJudged: true });
			return;
		}
		const counted = countsOfDecisionText({ decisionBlockHash, frozenText });
		const [hubPart = '', standardPart = ''] = pairKey.split(rules.decisionBlockProducerKindSeparator);
		const fact = {
			judgeKind: header.judgeKind,
			standardKey: keyBeforeVersion(standardPart),
			standardName: header.sourceStandardName,
			hubKey: keyBeforeVersion(hubPart),
			hubName: header.hubName,
			counted,
		};
		const absentName = ['standardKey', 'standardName', 'hubKey', 'hubName'].find((factName) => typeof fact[factName] !== 'string' || fact[factName].length === 0);
		callback(counted.error || (absentName ? `decision block ${decisionBlockHash} (${pairKey}) gives no ${absentName}` : ''), fact);
	});
};

// one entry per key, its name the same in every block that names it
const sourceListOf = ({ memberFactList, sourceKeyFieldName, sourceNameFieldName, sourceIriTemplate, listKeyFieldName, listNameFieldName }) => {
	const nameBySourceKey = new Map();
	for (const fact of memberFactList) {
		const heldName = nameBySourceKey.get(fact[sourceKeyFieldName]);
		if (heldName !== undefined && heldName !== fact[sourceNameFieldName]) {
			return { error: `${sourceKeyFieldName} ${fact[sourceKeyFieldName]} is named both '${heldName}' and '${fact[sourceNameFieldName]}' by the blocks` };
		}
		nameBySourceKey.set(fact[sourceKeyFieldName], fact[sourceNameFieldName]);
	}
	const sourceList = [...nameBySourceKey.keys()].sort().map((sourceKey) => ({
		[listKeyFieldName]: sourceKey,
		[listNameFieldName]: nameBySourceKey.get(sourceKey),
		sourceIri: fillTemplate(sourceIriTemplate, { [listKeyFieldName]: sourceKey, [listNameFieldName]: nameBySourceKey.get(sourceKey) }),
	}));
	return { error: '', sourceList };
};

// the judgeKind's parts by name (judgeKindPartNameList), and JudgeName, its name with a capital, for display
const layerNameOf = (judgeKind) => {
	const matched = new RegExp(layerRules.judgeKindPattern).exec(judgeKind);
	if (!matched) {
		return { error: `the judgeKind ${JSON.stringify(judgeKind)} does not match ${layerRules.judgeKindPattern}, so it names no layer` };
	}
	const partByName = Object.fromEntries(layerRules.judgeKindPartNameList.map((partName, position) => [partName, matched[position + 1]]));
	partByName.JudgeName = partByName.judgeName.charAt(0).toUpperCase() + partByName.judgeName.slice(1);
	const layerName = fillTemplate(layerRules.judgeLayerNameTemplate, partByName);
	return new RegExp(layerRules.layerNamePattern).test(layerName) ? { error: '', layerName, partByName } : { error: `the layer name ${layerName} made from ${judgeKind} does not match ${layerRules.layerNamePattern}` };
};

// one judgeKind's version: nothing when its member set is a version already
const recordOneVersion = ({ addressFile, writer, judgeKind, memberFactList, manifestId, publicLabel, publishedAt }, callback) => {
	const named = layerNameOf(judgeKind);
	if (named.error) {
		callback(named.error);
		return;
	}
	const { layerName, partByName } = named;
	const versionTag = publicLabel;
	const memberList = memberFactList.map(({ pairKey, decisionBlockHash }) => ({ pairKey, decisionBlockHash }));
	const contentId = sha256(memberList.map(({ decisionBlockHash }) => decisionBlockHash).sort().join(layerRules.judgeContentIdSeparator));
	const judgeAgentIri = `${layerRules.judgeAgentIriStart}${judgeKind}`;
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		addressFile.findLayerVersionList({ layerKey: layerName }, (err, versionRowList) => {
			if (err) {
				next(err);
				return;
			}
			const otherKindRow = versionRowList.find((versionRow) => versionRow.layerKind !== 'judge');
			const sameContentRow = versionRowList.find((versionRow) => versionRow.contentId === contentId);
			const sameTagRow = versionRowList.find((versionRow) => versionRow.versionTag === versionTag);
			if (otherKindRow) {
				next(`layer '${layerName}' is a ${otherKindRow.layerKind} layer; a judge's decisions cannot join it`);
				return;
			}
			if (!sameContentRow && sameTagRow) {
				next(`layer '${layerName}' has a version '${versionTag}' already, with other members; a tag is never given again`);
				return;
			}
			const latestRow = versionRowList[versionRowList.length - 1];
			next('', { ...args, sameContentRow, latestRow });
		});
	});

	taskList.push((args, next) => {
		if (args.sameContentRow) {
			next('', args);
			return;
		}
		addressFile.findAgent({ agentIri: judgeAgentIri }, (err, { isKnown } = {}) => {
			if (err || isKnown) {
				next(err, { ...args, newJudgeAgent: false });
				return;
			}
			const agentRow = { agentIri: judgeAgentIri, agentKind: 'judge', displayName: fillTemplate(layerRules.judgeAgentDisplayNameTemplate, partByName), description: null, homepageIri: null, aliasIriListJson: null, judgeConfigurationJson: null, note: null };
			writer.writeRecordRow({ tableName: 'agents', row: agentRow, identityColumnNameList: ['agentIri'] }, (writeErr) => next(writeErr, { ...args, newJudgeAgent: true }));
		});
	});

	taskList.push((args, next) => {
		if (args.sameContentRow) {
			next('', args);
			return;
		}
		const standardListMade = sourceListOf({ memberFactList, sourceKeyFieldName: 'standardKey', sourceNameFieldName: 'standardName', sourceIriTemplate: layerRules.standardSourceIriTemplate, listKeyFieldName: 'standardKey', listNameFieldName: 'standardName' });
		const hubListMade = sourceListOf({ memberFactList, sourceKeyFieldName: 'hubKey', sourceNameFieldName: 'hubName', sourceIriTemplate: layerRules.hubSourceIriTemplate, listKeyFieldName: 'hubKey', listNameFieldName: 'hubName' });
		if (standardListMade.error || hubListMade.error) {
			next(`judge layer '${layerName}': ${standardListMade.error || hubListMade.error}`);
			return;
		}
		const versionRow = {
			layerKey: layerName,
			versionTag,
			contentId,
			layerKind: 'judge',
			displayName: args.latestRow ? args.latestRow.displayName : fillTemplate(layerRules.judgeLayerDisplayNameTemplate, partByName),
			layerAuthorAgentIri: rules.publisherAgentIri,
			standardListJson: JSON.stringify(standardListMade.sourceList),
			hubListJson: JSON.stringify(hubListMade.sourceList),
			authorAgentIri: judgeAgentIri,
			registrationAuthorityIri: rules.registrationAuthorityIri,
			registrarIri: rules.registrarIri,
			submitterAgentIri: rules.publisherAgentIri,
			publishedAt,
			contentIdBasis: layerRules.judgeContentIdBasis,
			memberListJson: JSON.stringify(memberList),
			wholeSetBlockJson: null,
			sssomPath: null,
			importRecordJson: null,
			copiedFromLayerVersion: null,
			note: fillTemplate(layerRules.judgeVersionNoteTemplate, { manifestId, publicLabel }),
		};
		writer.writeRecordRow({ tableName: 'layerVersions', row: versionRow, identityColumnNameList: ['layerKey', 'versionTag'] }, (err) => next(err, { ...args, hubList: hubListMade.sourceList }));
	});

	taskList.push((args, next) => {
		if (args.sameContentRow) {
			next('', args);
			return;
		}
		const statusRow = {
			layerKey: layerName,
			versionTag,
			statusChangeKind: 'atPublication',
			registrationStatus: layerRules.initialRegistrationStatus,
			supersededByVersionTag: null,
			scoreListJson: null,
			changedAt: publishedAt,
			changedByAgentIri: rules.publisherAgentIri,
			note: null,
		};
		writer.writeRecordRow({ tableName: 'layerStatusChanges', row: statusRow, identityColumnNameList: [] }, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		if (args.sameContentRow) {
			next('', args);
			return;
		}
		const countedByHash = Object.fromEntries(memberFactList.map(({ decisionBlockHash, counted }) => [decisionBlockHash, counted]));
		const counts = layerVersionCountRows({ layerKey: layerName, versionTag, hubList: args.hubList, memberList, countedByHash });
		if (counts.error) {
			next(counts.error);
			return;
		}
		const request = {
			completenessTableName: 'derivedIndexedSources',
			sourceKind: 'layerVersion',
			sourceIdentity: `${layerName}\u0000${versionTag}`,
			rowGroupList: [{ tableName: 'derivedLayerVersionCounts', rowList: counts.countRowList }],
		};
		writer.writeDerivedSource(request, (err) => next(err, args));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => {
		if (err) {
			callback(err);
			return;
		}
		const sameAs = args.sameContentRow ? { sameAsVersionTag: args.sameContentRow.versionTag } : { newJudgeAgent: args.newJudgeAgent };
		callback('', { layerName, versionTag, memberCount: memberList.length, recorded: !args.sameContentRow, ...sameAs });
	});
};

const recordJudgeLayerVersions = ({ addressFile, writer, manifestId, publicLabel, publishedAt }, callback) => {
	const taskList = new taskListPlus();
	const memberFactListByJudgeKind = new Map();

	taskList.push((args, next) => addressFile.findManifestCitedDecisionBlockList({ manifestId }, (err, citedList) => next(err, { ...args, citedList })));

	// one block at a time, from a fresh stack, keeping only what it tells
	taskList.push((args, next) => {
		const blockTaskList = new taskListPlus();
		args.citedList.forEach(({ decisionBlockHash, pairKey }) => {
			blockTaskList.push((blockArgs, blockNext) =>
				readOneBlock({ addressFile, decisionBlockHash, pairKey }, (err, fact) => {
					if (!err && !fact.notJudged) {
						const factList = memberFactListByJudgeKind.get(fact.judgeKind) || [];
						memberFactListByJudgeKind.set(fact.judgeKind, [...factList, { decisionBlockHash, pairKey, ...fact }]);
					}
					onFreshStack(blockNext)(err, blockArgs);
				}),
			);
		});
		pipeRunner(blockTaskList.getList(), {}, (err) => next(err, args));
	});

	taskList.push((args, next) => {
		const versionTaskList = new taskListPlus();
		const judgeLayerVersionList = [];
		[...memberFactListByJudgeKind.keys()].sort().forEach((judgeKind) => {
			versionTaskList.push((versionArgs, versionNext) =>
				recordOneVersion({ addressFile, writer, judgeKind, memberFactList: memberFactListByJudgeKind.get(judgeKind), manifestId, publicLabel, publishedAt }, (err, recorded) => {
					if (!err) {
						judgeLayerVersionList.push(recorded);
					}
					versionNext(err, versionArgs);
				}),
			);
		});
		pipeRunner(versionTaskList.getList(), {}, (err) => next(err, { ...args, judgeLayerVersionList }));
	});

	pipeRunner(taskList.getList(), {}, (err, args) => callback(err, err ? undefined : { judgeLayerVersionList: args.judgeLayerVersionList }));
};

module.exports = { recordJudgeLayerVersions };
