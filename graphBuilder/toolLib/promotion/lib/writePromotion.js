'use strict';

const { pipeRunner, taskListPlus } = require('qtools-asynchronous-pipe-plus')();
const { attestationLabelSetByChannel } = require('../../../frameworkLib/validators/graph/graphContract.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const passportRef = { label: 'GraphProvenance', propertyName: 'passportKey', propertyValue: 'graphProvenance' };

// --------------------------------------------------
// WHAT THE CHECKS SAID, AS RECORDS

const describeOmission = ({ subjectKey, explicitlyOmittedTotal, explicitlyOmittedByKind, omissionText }) => {
	const kindText = Object.entries(explicitlyOmittedByKind)
		.map(([omittedKind, count]) => `${omittedKind} ${count}`)
		.join(', ');
	return explicitlyOmittedTotal === 0
		? `${subjectKey}: nothing left out`
		: `${subjectKey}: left out on purpose: ${kindText}. ${omissionText}`;
};

const makeAttestations = ({ roundTripList, newGraphName, checkFilePath, checkFileSha256 }) => {
	const sum = (countName) => roundTripList.reduce((total, roundTrip) => total + roundTrip[countName], 0);
	const standardCount = roundTripList.filter(({ isLayer }) => !isLayer).length;
	const inventedTotal = sum('inventedTotal');
	const lostTotal = sum('lostTotal');
	const countText = `${standardCount} standards and ${roundTripList.length - standardCount} layers: ${sum('sourceStatementCount')} statements in the sources, ${sum('graphStatementCount')} in the graph, ${lostTotal} lost, ${inventedTotal} invented`;

	return [
		{
			gate: 'goldEvalCheck',
			channelName: 'promotionStamp',
			propertyByName: {
				detail: `Every check of promotion passed for ${newGraphName}: a sound graph, sources that can be rebuilt, no test judge, and nothing missing.`,
				evidencePath: checkFilePath,
				evidenceSha256: checkFileSha256,
			},
		},
		{
			gate: 'roundTrip',
			channelName: 'channelA',
			propertyByName: {
				...{ detail: `${countText}.`, roundTripClean: true, inventedTotal, lostTotal, standardCount },
				explicitlyOmittedTotal: sum('explicitlyOmittedTotal'),
				explicitOmissionDeclarationList: roundTripList.map(describeOmission),
			},
		},
		{
			gate: 'fidelity',
			channelName: 'channelA',
			propertyByName: { detail: `The same comparison as roundTrip. ${countText}.`, inventedTotal },
		},
	].map(({ gate, channelName, propertyByName }) => ({
		recordRef: { label: 'BuildAttestation', propertyName: 'stableId', propertyValue: `buildAttestation:${gate}` },
		labels: attestationLabelSetByChannel[channelName],
		propertyByName: {
			...propertyByName,
			...{ gate, verdict: 'pass', verdictSupplied: true, expected: true, writtenOnChannel: channelName },
			writtenOnChannelNote: 'Written by promotion, after its checks and before the graph got its name.',
		},
	}));
};

// The check of a gold belongs to another channel than the row that replay left for it, and has that channel's labels.
const changeChannelCypher = `
	MATCH (a:BuildAttestation {stableId: 'buildAttestation:goldEvalCheck'})
	REMOVE a:ForgedNode REMOVE a._id`;

// --------------------------------------------------
// WRITE

// Writes on the records of a graph that has passed: its new name, its indexes under that name, and for a gold the certificate.
const writePromotion =
	({ graphAccess }) =>
	({ graphHandle, graphFacts, newGraphName, writesCertificate, roundTripList, checkFilePath, checkFileSha256 }, callback) => {
		const { passport } = graphFacts;
		const taskList = new taskListPlus();

		taskList.push((args, next) => {
			graphAccess.dropSearchIndexes({ graphHandle }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			const request = { graphHandle, graphName: newGraphName, embeddingDims: passport.embeddingDims };
			graphAccess.makeSearchIndexes(request, (err, made) => next(err, { ...args, ...made }));
		});

		taskList.push((args, next) => {
			if (!writesCertificate) {
				next('', args);
				return;
			}
			graphHandle.runQuery({ cypher: changeChannelCypher }, (err) => next(err, args));
		});

		taskList.push((args, next) => {
			const passportRecord = {
				recordRef: passportRef,
				labels: ['GraphProvenance', 'GraphMeta'],
				propertyByName: {
					graphName: newGraphName,
					scratchGraphName: passport.scratchGraphName || passport.graphName,
					vectorIndexNameList: [...args.vectorIndexNameList].sort(),
				},
			};
			const attestationList = writesCertificate
				? makeAttestations({ roundTripList, newGraphName, checkFilePath, checkFileSha256 })
				: [];
			graphAccess.writeRecords({ graphHandle, nodeList: [passportRecord, ...attestationList], edgeList: [] }, (err) => next(err, args));
		});

		pipeRunner(taskList.getList(), {}, (err) => callback(err && `${moduleName}: ${err}`));
	};

module.exports = { writePromotion };
