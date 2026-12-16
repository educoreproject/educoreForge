'use strict';

// What each check said about this graph. A check that replay doesn't make has a record too, so that its
// silence isn't taken for a pass.

const { makeRecord, makeRef } = require('./recordShapes');
const { attestationGateListByChannel, attestationLabelSetByChannel } = require('../../../../frameworkLib/validators/graph/graphContract.json');

const notRun = {
	verdict: 'notRun',
	verdictSupplied: false,
	detail: "Replay doesn't make this check, so this says nothing about the graph. Promotion makes it.",
};

const noteByChannel = {
	channelA: 'Written by replay, after the blocks were loaded.',
	channelB: 'Written by replay, after the passport, because the example queries need it.',
};

// --------------------------------------------------
// WHAT REPLAY CAN SAY

// loading stops on any vector that is missing, so a graph that got this far has them all
const describeVectors = ({ embeddingModelVersion, embeddingDims }) =>
	embeddingDims
		? {
				...{ verdict: 'pass', verdictSupplied: true, missingVectorTotal: 0 },
				detail: `Every vector the blocks name was loaded: ${embeddingModelVersion}, ${embeddingDims} numbers each.`,
			}
		: { verdict: 'notRun', verdictSupplied: true, detail: 'The blocks have no vectors.' };

const describeCensus = ({ nodeCount, edgeCount, leftOutCount, leftOutList }) => {
	const loadedText = `The graph has the ${nodeCount} nodes and ${edgeCount} edges of its blocks.`;
	const leftOutText = `${leftOutCount} edges were left out, because one end is in a block this manifest doesn't list: ${leftOutList
		.map(({ subject, count }) => `${subject} ${count}`)
		.join(', ')}.`;
	return leftOutCount === 0
		? { verdict: 'pass', verdictSupplied: true, detail: loadedText }
		: { verdict: 'passWithAllowedLoss', verdictSupplied: true, detail: `${loadedText} ${leftOutText}` };
};

// --------------------------------------------------
// THE RECORDS

const commonFields = ({ gate, channelName }) => ({
	...{ gate, expected: true, writtenOnChannel: channelName },
	writtenOnChannelNote: noteByChannel[channelName],
});

// `loaded` is what loadBlocks gave
const buildAttestation = ({ loaded }) => {
	const sayingByGate = { embeddingCoverage: describeVectors(loaded), forgeCensus: describeCensus(loaded) };
	const nodeList = [...attestationGateListByChannel.channelA].sort().map((gate) =>
		makeRecord({
			label: 'BuildAttestation',
			stableId: `buildAttestation:${gate}`,
			propertyByName: { ...notRun, ...sayingByGate[gate], ...commonFields({ gate, channelName: 'channelA' }) },
		}),
	);
	return { nodeList, edgeList: [] };
};

// the one that comes after the passport: it isn't a ForgedNode
const lateAttestation = ({ gate, saying }) => {
	const stableId = `buildAttestation:${gate}`;
	const recordRef = makeRef('BuildAttestation', 'stableId')(stableId);
	const propertyByName = { ...saying, verdictSupplied: true, ...commonFields({ gate, channelName: 'channelB' }) };
	return { recordRef, labels: attestationLabelSetByChannel.channelB, propertyByName };
};

module.exports = { buildAttestation, lateAttestation };
