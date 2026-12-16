'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const checkSnapshot = require('../../../../frameworkLib/checkSnapshot');
const makeCompareStandard = require('../compareStandard');
const { findSourceFolder } = require('../findSourceFolder');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// --------------------------------------------------
// WHAT THERE IS TO COMPARE

const listSubjects = ({ standardRootList, layerRootList }) => {
	const standardKeyBySource = new Map(standardRootList.map(({ sourceName, standardKey }) => [sourceName, standardKey]));
	return [
		...standardRootList.map((root) => ({ ...root, subjectKey: root.standardKey, pluginName: root.standardKey })),
		...layerRootList.map((root) => {
			const standardKey = standardKeyBySource.get(root.sourceName) || root.sourceName;
			return {
				...root,
				subjectKey: `${standardKey}:${root.layerKey}`,
				pluginName: `${standardKey}/layers/${root.layerKey}`,
			};
		}),
	];
};

// Two releases of one standard share its _source, and their nodes can't be told apart.
const findTwins = ({ subjectList }) => {
	const placeOf = ({ sourceName, layerKey }) => `${sourceName}${layerKey ? ` layer ${layerKey}` : ''}`;
	const placeList = subjectList.map(placeOf);
	return [...new Set(placeList.filter((place, index) => placeList.indexOf(place) !== index))];
};

// --------------------------------------------------
// ONE STANDARD, OR ONE LAYER

const describeVerdict = ({ subjectKey, verdict }) => {
	const { roundTripClean, lostTotal, inventedTotal, lostList, inventedList } = verdict;
	if (roundTripClean) {
		return [];
	}
	const exampleList = [...lostList, ...inventedList].slice(0, 3).map(({ statementKey }) => statementKey);
	return [`${subjectKey}: ${lostTotal} lost and ${inventedTotal} invented, such as ${exampleList.join(', ')}`];
};

const makeCompareSubject =
	({ graphHandle, graphAccess, callPlugin, settings }) =>
	({ subject }, callback) => {
		const { sourceName, layerKey, snapshotKey, pluginName } = subject;
		const sourceFolder = findSourceFolder({ settings, pluginName, snapshotKey });
		const taskList = new taskListPlus();

		if (!sourceFolder) {
			callback(`${pluginName} has no folder sourceFiles/${snapshotKey}`);
			return;
		}

		// Without a sourceFileName, every file that SHA256SUMS lists is checked.
		taskList.push((args, next) => {
			checkSnapshot({ standardFacts: { sourceFileName: null }, snapshotPath: sourceFolder }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			graphAccess.readStandard({ graphHandle, sourceName, layerKey }, (err, result) => next(err, { ...args, ...result }));
		});

		taskList.push((args, next) => {
			if (!layerKey) {
				next('', args);
				return;
			}
			graphAccess.readStandard({ graphHandle, sourceName }, (err, result) => {
				next(err, { ...args, baseNodeList: err ? undefined : result.nodeList });
			});
		});

		taskList.push((args, next) => {
			const { nodeList, edgeList, endpointByStableId, baseNodeList } = args;
			const request = { pluginName, sourceFolder, nodeList, edgeList, endpointByStableId, baseNodeList };
			makeCompareStandard({ callPlugin })(request, (err, compared) => next(err, { compared }));
		});

		pipeRunner(taskList.getList(), {}, (err, { compared } = {}) => callback(err, compared));
	};

// --------------------------------------------------
// THE CHECK

const countNameList = [
	...['sourceStatementCount', 'graphStatementCount', 'inventedTotal', 'lostTotal', 'explicitlyOmittedTotal'],
	...['explicitlyOmittedByKind', 'roundTripClean'],
];

// Each publisher's source can be rebuilt from the graph. One standard is in memory at a time. One that can't be compared, for
// want of its plugin or its files, fails, and the others are still asked.
const rebuiltSources = ({ graphHandle, graphFacts, graphAccess, callPlugin, settings, writeRoundTrip }, callback) => {
	const subjectList = listSubjects(graphFacts);
	const compareSubject = makeCompareSubject({ graphHandle, graphAccess, callPlugin, settings });
	const taskList = new taskListPlus();

	subjectList.forEach((subject) => {
		const { subjectKey, snapshotKey, layerKey } = subject;
		taskList.push((args, next) => {
			compareSubject({ subject }, (compareErr, compared) => {
				if (compareErr) {
					next('', { ...args, reasonList: [...args.reasonList, `${subjectKey}: ${compareErr}`] });
					return;
				}
				const { verdict } = compared;
				writeRoundTrip({ subjectKey, ...compared }, (err) => {
					const { omissionText } = verdict.comparison;
					const roundTrip = {
						...{ subjectKey, snapshotKey, isLayer: Boolean(layerKey), omissionText },
						...Object.fromEntries(countNameList.map((countName) => [countName, verdict[countName]])),
					};
					next(err, {
						reasonList: [...args.reasonList, ...describeVerdict({ subjectKey, verdict })],
						roundTripList: [...args.roundTripList, roundTrip],
					});
				});
			});
		});
	});

	const twinReasonList = findTwins({ subjectList }).map((place) => `${place} has two roots, so its releases can't be told apart`);
	const emptyReasonList = subjectList.length === 0 ? ['there is no standard in this graph'] : [];
	const firstArgs = { reasonList: [...twinReasonList, ...emptyReasonList], roundTripList: [] };
	pipeRunner(taskList.getList(), firstArgs, (err, args) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		callback('', args);
	});
};

module.exports = rebuiltSources;
