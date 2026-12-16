'use strict';

// A promotion result folder for the made-up standards, written by promotion's own writer, so a downloads test reads what
// promotion really writes and not a copy of it that could drift.
//
//     makeMadeUpPromotion({ promotionResultFolder, graphName, verdictChangeBySubject }, callback)  ->  callback(err, { promotionCheck })
//
// madeUpPets has three statements and its layer fleas one; madeUpFarms has two statements and a rebuilt file; madeUpSecrets
// has one statement whose text is the secret marker. verdictChangeBySubject lets a test change one verdict's fields.

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { openResultFolder } = require('../../../promotion/lib/resultFolder');

const secretMarkerText = 'MADE-UP-SECRET-BYTES';

const subjectList = [
	{
		...{ subjectKey: 'madeUpPets', snapshotKey: '01', isLayer: false },
		statementList: [['class|Cat', { label: 'Cat' }], ['class|Dog', { label: 'Dog' }], ['property|Cat.says', { text: 'meow' }]],
		rebuiltFileList: [],
	},
	{ subjectKey: 'madeUpPets:fleas', snapshotKey: '01', isLayer: true, statementList: [['flea|small', {}]], rebuiltFileList: [] },
	{
		...{ subjectKey: 'madeUpFarms', snapshotKey: '01', isLayer: false },
		statementList: [['triple|a|b', { object: 'c' }], ['triple|d|e', { object: 'f' }]],
		rebuiltFileList: [{ fileName: 'farms.rebuilt.ttl', text: '<a> <b> <c> .\n' }],
	},
	{ subjectKey: 'madeUpSecrets', snapshotKey: '01', isLayer: false, statementList: [['secret|one', { text: secretMarkerText }]], rebuiltFileList: [] },
];

const standardList = [
	{ standardKey: 'madeUpFarms', sourceName: 'Farms', standardName: 'Farms 2.0', standardFamily: 'FarmFamily', version: '2.0', snapshotKey: '01' },
	{ standardKey: 'madeUpPets', sourceName: 'Pets', standardName: 'Pets 1.0', standardFamily: 'PetFamily', version: '1.0', snapshotKey: '01' },
	{ standardKey: 'madeUpSecrets', sourceName: 'Secrets', standardName: 'Secrets 3', standardFamily: 'Secrets', version: '3', snapshotKey: '01' },
];

const verdictOf = ({ subjectKey, statementList }, verdictChange) => ({
	...{ roundTripClean: true, sourceStatementCount: statementList.length, graphStatementCount: statementList.length },
	...{ matchedTotal: statementList.length, inventedTotal: 0, lostTotal: 0, explicitlyOmittedTotal: 0, explicitlyOmittedByKind: {} },
	...{ inventedList: [], lostList: [] },
	comparison: { comparisonVersion: 'madeUp-1', comparisonLimitText: `what the ${subjectKey} round trip compares`, omittedKindList: [], omissionText: '' },
	...verdictChange,
});

const makeMadeUpPromotion = ({ promotionResultFolder, graphName, verdictChangeBySubject = {}, checkChange = {} }, callback) => {
	const settings = { promotion: { promotionResultFolder } };
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		openResultFolder({ settings, newGraphName: graphName }, (err, resultFolder) => next(err, { ...args, resultFolder }));
	});

	subjectList.forEach((subject) => {
		taskList.push((args, next) => {
			const verdict = verdictOf(subject, verdictChangeBySubject[subject.subjectKey]);
			const graphStatementByKey = new Map(subject.statementList);
			args.resultFolder.writeRoundTrip({ subjectKey: subject.subjectKey, verdict, graphStatementByKey, rebuiltFileList: subject.rebuiltFileList }, (err) => next(err, args));
		});
	});

	taskList.push((args, next) => {
		const roundTripList = subjectList.map(({ subjectKey, snapshotKey, isLayer, statementList }) => ({
			...{ subjectKey, snapshotKey, isLayer, omissionText: '' },
			...{ sourceStatementCount: statementList.length, graphStatementCount: statementList.length },
			...{ inventedTotal: 0, lostTotal: 0, explicitlyOmittedTotal: 0, explicitlyOmittedByKind: {}, roundTripClean: true },
		}));
		const promotionCheck = {
			...{ passed: true, graphName: 'DEV_madeUp', newGraphName: graphName, finishedAt: '2026-12-16T12:00:00.000Z', manifestId: 'madeUpManifest' },
			...{ graphContractSha256: 'c0ffee', standardList, roundTripList },
			...checkChange,
		};
		args.resultFolder.finish({ promotionCheck }, (err) => next(err, { ...args, promotionCheck }));
	});

	pipeRunner(taskList.getList(), {}, (err, { promotionCheck } = {}) => callback(err, { promotionCheck }));
};

module.exports = { makeMadeUpPromotion, secretMarkerText };
