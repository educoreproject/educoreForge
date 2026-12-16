'use strict';

// Five tools, a store and a plugin caller that make nothing. They note what they were asked and
// answer in the right shape, so that a test can see what the router hands from one to the next.

const toolNameList = ['forge', 'bridge', 'manifestEditor', 'replay', 'promotion'];

const base = (standardKey) => `new base of ${standardKey}`;

// What each tool answers, unless the test gives an answer of its own.
const usualAnswers = {
	forge: ({ standardKey }) => ({
		baseBlockRefId: base(standardKey),
		layerBlockRefIdList: [`new layer of ${standardKey}`],
		alreadySavedList: [base(standardKey)],
		report: { standardKey, nodeCount: 5, edgeCount: 4 },
	}),
	bridge: ({ sourceKey, targetKey }) => ({
		pairingReportList: [
			{ pairingName: 'withLinks', schemaBlockRefId: `new ${sourceKey} to ${targetKey}`, edgeCount: 3 },
			{ pairingName: 'withoutLinks', schemaBlockRefId: null, edgeCount: 0 },
		],
	}),
	manifestEditor: ({ actionName, manifestId }) =>
		({
			makeManifest: { manifestId: 'new manifest', alreadySaved: false },
			list: { blockList: [], manifestList: [] },
			showManifest: { manifestId, newerBlockList: ['a newer block'] },
			deleteManifest: { manifestId, deleted: true },
		})[actionName],
	replay: ({ actionName, graphName }) =>
		({
			replay: { graphName: 'DEV_new' },
			tearDown: { graphName, removed: true },
			listGraphs: { graphList: [] },
		})[actionName],
	promotion: ({ actionName, newGraphName }) =>
		({
			promote: { passed: true, graphName: newGraphName, manifestId: 'its manifest' },
			mayTearDown: { allowed: true, reason: '' },
		})[actionName],
};

// makeStandIns({ manifest, answerByToolName }) -> what a command is given, and noteList: [toolName, request]
const makeStandIns = ({ manifest, answerByToolName = {} }) => {
	const noteList = [];
	const answers = { ...usualAnswers, ...answerByToolName };

	const makeTool = (toolName) => ({
		run: (request, callback) => {
			noteList.push([toolName, request]);
			const answer = answers[toolName](request);
			// a text is an error, as in callback(err, result)
			typeof answer === 'string' ? callback(answer) : callback('', answer);
		},
	});

	const blockTypeOf = (schemaBlockRefId) =>
		({ base: 'standardBase', layer: 'layer' })[schemaBlockRefId.split(' ')[1]] || 'relationship';

	const stores = {
		findId: ({ shortId }, callback) => callback('', `whole ${shortId}`),
		getManifest: (request, callback) => callback('', manifest),
		getBlockRowList: ({ schemaBlockRefIdList }, callback) =>
			callback(
				'',
				schemaBlockRefIdList.map((schemaBlockRefId) => ({
					schemaBlockRefId,
					blockType: blockTypeOf(schemaBlockRefId),
					subject: `<${schemaBlockRefId}>`,
				})),
			),
		blockShelf: {
			openBlock: ({ schemaBlockRefId }, callback) =>
				callback('', {
					header: { standardKey: schemaBlockRefId.split(' ').pop(), layerKey: 'extra', layerVersion: '1.0' },
				}),
		},
	};

	return {
		noteList,
		stores,
		toolByName: Object.fromEntries(toolNameList.map((toolName) => [toolName, makeTool(toolName)])),
		spendGuard: { getTotals: () => ({ spendLimit: 0, spentDollars: 0, heldDollars: 0 }) },
	};
};

module.exports = { makeStandIns };
