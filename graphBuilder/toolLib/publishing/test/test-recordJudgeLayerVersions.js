'use strict';

// recordJudgeLayerVersions: first against stand-ins for the address file and its writer (made-up judges, made-up
// standards), so each refusal is reached by name; then on a copy of the synthetic sample with its judge's
// version taken out, which must come back as it was, and be recorded once only.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { openAddressFile, makeEmptyAddressFile } = require('../../../frameworkLib/stores/stores');
const { recordJudgeLayerVersions } = require('../lib/recordJudgeLayerVersions');

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const publishedAt = '2030-01-02T03:04:05.000Z';

const machineText = ({ judgeKind, sourceStandardName = 'WIDGET', hubName = 'HUBBY', objectList = ['h:1', ''] }) =>
	JSON.stringify({ header: { judgeKind, sourceStandardName, hubName }, decisionRecordList: objectList.map((objectStableId) => ({ objectStableId })) });

const judgeA = 'judgy:2:data:cfg-aaaaaaaaaaaa';
const judgeB = 'judgy:2:data:cfg-bbbbbbbbbbbb';
const blockByHash = {
	h3: { pairKey: 'hubby@1::widget@2::w::inferred', frozenText: machineText({ judgeKind: judgeA }) },
	h1: { pairKey: 'hubby@1::gadget@5::g::inferred', frozenText: machineText({ judgeKind: judgeA, sourceStandardName: 'GADGET', objectList: ['h:2', 'h:3', ''] }) },
	h2: { pairKey: 'hubby@1::widget@2::v::authored', frozenText: machineText({ judgeKind: 'none' }) },
	h4: { pairKey: 'hubby@1::widget@2::x::inferred', frozenText: machineText({ judgeKind: judgeB }) },
	h5: { pairKey: 'hubby@1::widget@2::layer.someone::curated', frozenText: '#mapping_set_id: "x"\nsubject_id\tobject_id\n' },
};

// a stand-in address file holding blockByHash, the layer versions given, and the agents given
const makeStandIns = ({ blocks = blockByHash, versionRowList = [], agentIriList = [] } = {}) => {
	const writtenByTable = {};
	const addressFile = {
		findManifestCitedDecisionBlockList: (request, callback) =>
			callback(
				'',
				Object.keys(blocks)
					.map((decisionBlockHash) => ({ decisionBlockHash, pairKey: blocks[decisionBlockHash].pairKey }))
					.sort((left, right) => left.pairKey.localeCompare(right.pairKey)),
			),
		readDecisionBlockText: ({ decisionBlockHash }, callback) => callback('', blocks[decisionBlockHash] && blocks[decisionBlockHash].frozenText !== undefined ? { frozenText: blocks[decisionBlockHash].frozenText } : undefined),
		findLayerVersionList: ({ layerKey }, callback) => callback('', versionRowList.filter((versionRow) => versionRow.layerKey === layerKey)),
		findAgent: ({ agentIri }, callback) => callback('', { isKnown: agentIriList.includes(agentIri) }),
	};
	const keep = (tableName, rowList) => {
		writtenByTable[tableName] = [...(writtenByTable[tableName] || []), ...rowList];
	};
	const writer = {
		writeRecordRow: ({ tableName, row }, callback) => {
			keep(tableName, [row]);
			callback('');
		},
		writeDerivedSource: ({ completenessTableName, sourceKind, sourceIdentity, rowGroupList }, callback) => {
			keep(completenessTableName, [{ sourceKind, sourceIdentity }]);
			rowGroupList.forEach(({ tableName, rowList }) => keep(tableName, rowList));
			callback('');
		},
	};
	return { addressFile, writer, writtenByTable };
};

const record = (standIns, callback) => recordJudgeLayerVersions({ ...standIns, manifestId: 'm1', publicLabel: 'label-1', publishedAt }, callback);

const taskList = new taskListPlus();

taskList.push((args, next) => {
	const standIns = makeStandIns();
	record(standIns, (err, { judgeLayerVersionList = [] } = {}) => {
		checkEqual('two judges, two new versions, the authored and curated blocks in neither', [err, judgeLayerVersionList], [
			'',
			[
				{ layerName: 'judgy-cfg-aaaaaaaaaaaa', versionTag: 'label-1', memberCount: 2, recorded: true, newJudgeAgent: true },
				{ layerName: 'judgy-cfg-bbbbbbbbbbbb', versionTag: 'label-1', memberCount: 1, recorded: true, newJudgeAgent: true },
			],
		]);
		const versionRow = standIns.writtenByTable.layerVersions[0];
		checkEqual('members in pair-key order', JSON.parse(versionRow.memberListJson), [
			{ pairKey: 'hubby@1::gadget@5::g::inferred', decisionBlockHash: 'h1' },
			{ pairKey: 'hubby@1::widget@2::w::inferred', decisionBlockHash: 'h3' },
		]);
		checkEqual('the content ID is the sorted member hashes, a line feed between', versionRow.contentId, sha256('h1\nh3'));
		checkEqual('the standards come from the members, named by their blocks', JSON.parse(versionRow.standardListJson), [
			{ standardKey: 'gadget', standardName: 'GADGET', sourceIri: 'urn:educore:gadget:' },
			{ standardKey: 'widget', standardName: 'WIDGET', sourceIri: 'urn:educore:widget:' },
		]);
		checkEqual('and the hub', JSON.parse(versionRow.hubListJson), [{ hubKey: 'hubby', hubName: 'HUBBY', sourceIri: 'urn:educore:hub:HUBBY:' }]);
		checkEqual('a judge layer, by the judge, published with the manifest, copied from nothing', [versionRow.layerKind, versionRow.authorAgentIri, versionRow.publishedAt, versionRow.copiedFromLayerVersion], ['judge', `https://w3id.org/EDUcore/agent/judge/${judgeA}`, publishedAt, null]);
		checkEqual('Candidate at publication', standIns.writtenByTable.layerStatusChanges.map(({ registrationStatus, statusChangeKind, changedAt }) => [registrationStatus, statusChangeKind, changedAt]), [
			['Candidate', 'atPublication', publishedAt],
			['Candidate', 'atPublication', publishedAt],
		]);
		checkEqual('the judges become agents, named from their parts as the old program named them', standIns.writtenByTable.agents.map(({ agentIri, agentKind, displayName }) => [agentIri, agentKind, displayName]), [
			[`https://w3id.org/EDUcore/agent/judge/${judgeA}`, 'judge', 'Judgy 2 (cfg-aaaaaaaaaaaa)'],
			[`https://w3id.org/EDUcore/agent/judge/${judgeB}`, 'judge', 'Judgy 2 (cfg-bbbbbbbbbbbb)'],
		]);
		checkEqual("a new layer's name, from the same parts", versionRow.displayName, 'Judgy 2 under judge configuration cfg-aaaaaaaaaaaa (recorded by -publish for each manifest that cites its decisions)');
		checkEqual('counted per standard and hub', standIns.writtenByTable.derivedLayerVersionCounts.filter(({ layerKey }) => layerKey === 'judgy-cfg-aaaaaaaaaaaa').map(({ countScope, scopeName, rowCount, mappedCount, abstainedCount }) => [countScope, scopeName, rowCount, mappedCount, abstainedCount]), [
			['hub', 'HUBBY', 5, 3, 2],
			['standard', 'gadget', 3, 2, 1],
			['standard', 'widget', 2, 1, 1],
		]);
		checkEqual('with a completeness row each', standIns.writtenByTable.derivedIndexedSources.map(({ sourceIdentity }) => sourceIdentity), ['judgy-cfg-aaaaaaaaaaaa\u0000label-1', 'judgy-cfg-bbbbbbbbbbbb\u0000label-1']);
		next('', { ...args, firstWrittenByTable: standIns.writtenByTable });
	});
});

taskList.push((args, next) => {
	const standIns = makeStandIns({ versionRowList: args.firstWrittenByTable.layerVersions.map((versionRow) => ({ ...versionRow, versionTag: 'older' })), agentIriList: args.firstWrittenByTable.agents.map(({ agentIri }) => agentIri) });
	record(standIns, (err, { judgeLayerVersionList = [] } = {}) => {
		checkEqual('the same members again: nothing recorded, and it says which version holds them', [err, judgeLayerVersionList.map(({ recorded, sameAsVersionTag }) => [recorded, sameAsVersionTag])], ['', [[false, 'older'], [false, 'older']]]);
		checkEqual('and nothing is written', standIns.writtenByTable, {});
		next('', args);
	});
});

// a later version of a layer the file has: the judge is known already, and the new members come under another hub
// first, so the standards are not in member order
taskList.push((args, next) => {
	const olderRow = { ...args.firstWrittenByTable.layerVersions[0], versionTag: 'older', contentId: 'other', displayName: 'as the layer was named before' };
	const blocks = {
		h1: blockByHash.h1,
		h7: { pairKey: 'abbey@3::widget@2::w::inferred', frozenText: machineText({ judgeKind: judgeA, hubName: 'ABBEY' }) },
	};
	const standIns = makeStandIns({ blocks, versionRowList: [olderRow], agentIriList: [olderRow.authorAgentIri] });
	record(standIns, (err, { judgeLayerVersionList = [] } = {}) => {
		checkEqual('a new version of a known layer, its judge known', [err, judgeLayerVersionList], ['', [{ layerName: 'judgy-cfg-aaaaaaaaaaaa', versionTag: 'label-1', memberCount: 2, recorded: true, newJudgeAgent: false }]]);
		checkEqual('so no agent is written', standIns.writtenByTable.agents, undefined);
		const versionRow = standIns.writtenByTable.layerVersions[0];
		checkEqual('members in pair-key order', JSON.parse(versionRow.memberListJson).map(({ decisionBlockHash }) => decisionBlockHash), ['h7', 'h1']);
		checkEqual('standards in key order, not member order', JSON.parse(versionRow.standardListJson).map(({ standardKey }) => standardKey), ['gadget', 'widget']);
		checkEqual('hubs in key order', JSON.parse(versionRow.hubListJson).map(({ hubKey }) => hubKey), ['abbey', 'hubby']);
		checkEqual('the layer keeps the name it has', versionRow.displayName, 'as the layer was named before');
		next('', args);
	});
});

const refusalList = [
	['a judgeKind the pattern does not read', makeStandIns({ blocks: { ...blockByHash, h6: { pairKey: 'hubby@1::widget@2::y::inferred', frozenText: machineText({ judgeKind: 'oddJudge-noConfiguration' }) } } }), 'names no layer'],
	['one standard named two ways', makeStandIns({ blocks: { ...blockByHash, h6: { pairKey: 'hubby@1::widget@2::y::inferred', frozenText: machineText({ judgeKind: judgeA, sourceStandardName: 'Widget' }) } } }), "named both 'WIDGET' and 'Widget'"],
	['the tag given already, to other members', makeStandIns({ versionRowList: [{ layerKey: 'judgy-cfg-aaaaaaaaaaaa', versionTag: 'label-1', layerKind: 'judge', contentId: 'other' }] }), 'a tag is never given again'],
	['a layer of another kind with the judge layer name', makeStandIns({ versionRowList: [{ layerKey: 'judgy-cfg-aaaaaaaaaaaa', versionTag: 'r1', layerKind: 'human', contentId: 'other' }] }), 'is a human layer'],
	['a cited block the file lacks', makeStandIns({ blocks: { ...blockByHash, h6: { pairKey: 'hubby@1::widget@2::y::inferred' } } }), 'is cited and not held'],
	['a judged block whose pair key gives no standard version', makeStandIns({ blocks: { ...blockByHash, h6: { pairKey: 'hubby@1::widget::y::inferred', frozenText: machineText({ judgeKind: judgeA }) } } }), 'gives no standardKey'],
	['a judged block with no hub name', makeStandIns({ blocks: { ...blockByHash, h6: { pairKey: 'hubby@1::widget@2::y::inferred', frozenText: machineText({ judgeKind: judgeA, hubName: '' }) } } }), 'gives no hubName'],
];
refusalList.forEach(([doing, standIns, expectedText]) => {
	taskList.push((args, next) =>
		record(standIns, (err) => {
			checkIncludes(`refused: ${doing}`, err, expectedText);
			next('', args);
		}),
	);
});

// the synthetic sample, its judge's version taken out and recorded again
const samplePath = path.join(__dirname, '../../../test/samples/addressFile/syntheticHubSample.sqlite');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'recordJudge-'));
process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
const copyPath = path.join(folder, 'sample.sqlite');
const judgeLayerName = 'tableJudge-cfg-5b87377a7ee7';
const judgeRowsOf = (filePath) => {
	const database = new Database(filePath, { readonly: true });
	const rows = {
		layerVersions: database.prepare('SELECT * FROM layerVersions WHERE layerKey = ?').all(judgeLayerName).map(({ publishedAt: left, ...row }) => row),
		layerStatusChanges: database.prepare('SELECT * FROM layerStatusChanges WHERE layerKey = ?').all(judgeLayerName).map(({ changedAt, rowId, ...row }) => row),
		derivedLayerVersionCounts: database.prepare('SELECT * FROM derivedLayerVersionCounts WHERE layerKey = ?').all(judgeLayerName),
		derivedIndexedSources: database.prepare("SELECT * FROM derivedIndexedSources WHERE sourceKind = 'layerVersion' AND sourceIdentity LIKE ?").all(`${judgeLayerName}%`),
		agents: database.prepare("SELECT * FROM agents WHERE agentKind = 'judge'").all(),
	};
	database.close();
	return rows;
};

// an empty file of the agreed format, filled with every row of the sample but the judge's version and agent
const judgeRowFilterByTable = {
	layerVersions: `layerKey <> '${judgeLayerName}'`,
	layerStatusChanges: `layerKey <> '${judgeLayerName}'`,
	derivedLayerVersionCounts: `layerKey <> '${judgeLayerName}'`,
	derivedIndexedSources: `NOT (sourceKind = 'layerVersion' AND sourceIdentity LIKE '${judgeLayerName}%')`,
	agents: "agentKind <> 'judge'",
};
taskList.push((args, next) => makeEmptyAddressFile({ addressFilePath: copyPath }, (err) => next(err, args)));
taskList.push((args, next) => {
	const database = new Database(copyPath);
	database.pragma('foreign_keys = OFF');
	database.prepare('ATTACH DATABASE ? AS sample').run(samplePath);
	const tableNameList = database.prepare("SELECT name FROM sample.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'").pluck().all();
	tableNameList.forEach((tableName) => database.exec(`INSERT INTO main.${tableName} SELECT * FROM sample.${tableName} WHERE ${judgeRowFilterByTable[tableName] || '1'} ORDER BY rowid`));
	const manifestId = database.prepare('SELECT manifestRefId FROM main.publishedManifests').pluck().get();
	database.close();
	checkEqual('the copy has no judge version left', judgeRowsOf(copyPath).layerVersions, []);
	next('', { ...args, manifestId });
});

const recordOnFile = ({ manifestId }, callback) =>
	openAddressFile({ addressFilePath: copyPath, accessMode: 'write' }, (err, addressFile) => {
		if (err) {
			callback(err);
			return;
		}
		const work = (writer, done) => recordJudgeLayerVersions({ addressFile, writer, manifestId, publicLabel: 'synthetic-hub-sample', publishedAt }, done);
		addressFile.writeInOneTransaction({ doing: 'recording the judge version again', work }, (writeErr, result) => {
			addressFile.close();
			callback(writeErr, result);
		});
	});

taskList.push((args, next) =>
	recordOnFile(args, (err, result) => {
		checkEqual('recorded on the file', [err, result && result.judgeLayerVersionList.map(({ layerName, recorded }) => [layerName, recorded])], ['', [[judgeLayerName, true]]]);
		checkEqual('every row as the sample has it, but the times', judgeRowsOf(copyPath), judgeRowsOf(samplePath));
		next('', args);
	}),
);

taskList.push((args, next) =>
	recordOnFile(args, (err, result) => {
		checkEqual('and a second time records nothing', [err, result && result.judgeLayerVersionList.map(({ recorded, sameAsVersionTag }) => [recorded, sameAsVersionTag])], ['', [[false, 'synthetic-hub-sample']]]);
		next('', args);
	}),
);

pipeRunner(taskList.getList(), {}, (err) => {
	checkEqual('the run ends with no error', err || '', '');
	finish();
});
