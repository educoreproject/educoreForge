'use strict';

// The whole tool on two made-up standards, with a judge that answers from a table.
// The store's calls and the table judge finish before they return, so the checks stand one after another.

const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');
const makeSpendGuard = require('../../../frameworkLib/spendGuard/spendGuard');
const { readWholeBlock } = require('../../../frameworkLib/validators/lib/blockText/blockText');
const { makeToyBridge } = require('./makeToyBridge');

process.global = { xLog: { status: () => {} } };

const freeGuard = () => makeSpendGuard({ spendLimit: 1 });

const runTests = ({ stores, runBridge, count, baseBlockRefIdByStandardKey }) => {
	const run = (request) => {
		let outcome;
		runBridge({ spendGuard: freeGuard(), ...request }, (err, result) => {
			outcome = { err, report: result && result.pairingReportList[0] };
		});
		return outcome;
	};
	const openBlock = (schemaBlockRefId) => {
		let block;
		stores.getBlock({ schemaBlockRefId }, (err, blockRow) => {
			block = readWholeBlock({ blockRow });
		});
		return block;
	};
	const readDecisions = ({ edgeList }) => {
		let decisionBuffer;
		const { decisionBlockHash } = edgeList[0].propertyByName;
		stores.getDecisions({ decisionBlockHash }, (err, result) => {
			decisionBuffer = result.decisionBuffer || result;
		});
		return JSON.parse(decisionBuffer.toString('utf8'));
	};

	// --------------------------------------------------
	// A QUESTION THAT HOLDS ITS ANSWER, AND NO MONEY. Nothing is asked and nothing saved

	const hidden = run({ pairingName: 'toyJudged', pairingChanges: { hiddenNameList: ['description'] } });
	checkIncludes('a hidden field is shown: refused', hidden.err, 'toysource:door: the question shows description');

	const ownId = run({ pairingName: 'toyJudged', pairingChanges: { guidanceList: ['Toy123 is right.'] } });
	checkIncludes("the target's ID is in the question: refused", ownId.err, 'holds Toy123');

	const askPenniless = (judgeName) =>
		run({ pairingName: 'toyJudged', pairingChanges: { judgeName }, spendGuard: makeSpendGuard({ spendLimit: 0 }) });
	const penniless = askPenniless('paidTableJudge');
	checkIncludes('limit 0: how many', penniless.err, 'toyJudged: 3 questions have no saved answer');
	checkIncludes('limit 0: which', penniless.err, 'toysource:door, toysource:lamp, toysource:sky');
	checkIncludes('a judge that names no cost', askPenniless('unpricedTableJudge').err, 'mostDollars');
	checkIncludes('a cost below nothing', askPenniless('negativeTableJudge').err, 'mostDollars is -1');
	checkEqual('nothing was asked', [count('judgmentCacheEntries'), count('paidCalls')], [0, 0]);

	// --------------------------------------------------
	// LINKS BY A JUDGE

	// This judge costs nothing, so a limit of 0 doesn't stop it.
	const { err, report } = askPenniless('tableJudge');
	checkEqual('a free judge at limit 0: no error', err, '');
	const { schemaBlockRefId, ...counts } = report;
	checkEqual('the report', counts, {
		pairingName: 'toyJudged',
		alreadySaved: false,
		keptOlderBlock: false,
		subjectCount: 4,
		pickedCount: 2,
		noneCount: 1,
		unresolvedCount: 1,
		edgeCount: 2,
		savedAnswerCount: 0,
		askedCount: 3,
		dollars: 0,
	});

	const block = openBlock(schemaBlockRefId);
	checkEqual(
		'the links',
		block.edgeList.map(({ fromStableId, edgeType, toStableId }) => [fromStableId, edgeType, toStableId]),
		[
			['toysource:door', 'BROAD_MATCH', 'card:4'],
			['toysource:lamp', 'EXACT_MATCH', 'card:1'],
		],
	);
	checkEqual('the nodes they touch', [...block.nodeByStableId.keys()].sort(), [
		'card:1',
		'card:4',
		'toysource:door',
		'toysource:lamp',
	]);
	checkTrue(
		'each copy has its vector and says which bridge it is of',
		[...block.nodeByStableId.values()].every(
			({ vectorBuffer, labels }) =>
				vectorBuffer.length === 4096 && labels.includes('BridgedRelation_TOYSOURCE_TOYTARGET'),
		),
	);

	const { header, decisionRecordList, refusalList } = readDecisions(block);
	checkEqual('the judge, the search and the counts', [header.judgeKind, header.candidateRetrieval, header.cardinalityCensus], [
		block.edgeList[0].propertyByName.judgeIdentity,
		{ embeddingModelVersion: 'model-a', k: 2, method: 'cosineTopK-v1', minScore: 0.3 },
		{ noneCount: 1, pickedCount: 2, subjectCount: 4, unresolvedCount: 1 },
	]);
	checkEqual('nothing was refused', refusalList, []);
	checkEqual(
		'every element has its record',
		decisionRecordList.map((record) => [
			record.subjectStableId,
			record.classification,
			record.objectStableId,
			record.predicate,
			record.filteredPoolStableIdList,
		]),
		[
			['toysource:door', 'judged', 'card:4', 'broadMatch', ['card:3', 'card:4']],
			['toysource:ghost', 'orphan', null, null, []],
			['toysource:lamp', 'judged', 'card:1', 'exactMatch', ['card:1', 'card:2']],
			['toysource:sky', 'judged', null, null, ['card:5']],
		],
	);

	const { judge, ...doorRecord } = decisionRecordList[0];
	checkEqual('the record of one link', doorRecord, {
		abstained: false,
		assertingSubjectList: [],
		attestationChannelList: ['retrieval:ToyProperty'],
		classification: 'judged',
		confidence: 0.7,
		filteredPoolStableIdList: ['card:3', 'card:4'],
		judgedReason: 'retrieval',
		keyPoolStableIdList: [],
		lossyEcho: false,
		mappingMethod: 'semapv:SemanticSimilarityThresholdMatching',
		objectStableId: 'card:4',
		predicate: 'broadMatch',
		predicateAssertedBy: 'judge',
		remodelApplied: null,
		renderedPoolStableIdList: ['card:3', 'card:4'],
		resolution: 'judged',
		sourceDomainSuperseded: null,
		sourceLabel: null,
		sourceLabelList: [],
		sourceSideMismatch: null,
		subjectStableId: 'toysource:door',
		suppliedTupleByTarget: {},
		targetCanonicalKeyList: [],
		targetKey: 'retrieval:toysource:door',
	});
	checkEqual('what the judge said', [judge.choice, judge.category, judge.rationale], ['2', 'moderate', 'The table says 2.']);

	// --------------------------------------------------
	// THE SAME AGAIN, AND ONE LINK CHANGED

	const again = run({ pairingName: 'toyJudged', spendGuard: makeSpendGuard({ spendLimit: 0 }) }).report;
	checkEqual('again: the answers are found and the block is kept', again, {
		...report,
		alreadySaved: true,
		keptOlderBlock: true,
		savedAnswerCount: 3,
		askedCount: 0,
	});

	const fewerCards = run({ pairingName: 'toyJudged', pairingChanges: { searchSettings: { k: 1, minScore: 0.3 } } });
	checkEqual('one link less: a new block', [fewerCards.report.keptOlderBlock, fewerCards.report.edgeCount], [false, 1]);
	checkTrue('with another ID', fewerCards.report.schemaBlockRefId !== schemaBlockRefId);

	const noCards = run({ pairingName: 'toyJudged', pairingChanges: { searchSettings: { k: 1, minScore: 1.1 } } });
	checkIncludes('a setting the search refuses', noCards.err, 'minScore');

	// --------------------------------------------------
	// LINKS THE SOURCE STATES

	const stated = run({ pairingName: 'toyStated' }).report;
	checkEqual('one target is there and one is not', [stated.subjectCount, stated.edgeCount, stated.unresolvedCount], [2, 1, 1]);
	const statedBlock = openBlock(stated.schemaBlockRefId);
	const { edgeType, propertyByName } = statedBlock.edgeList[0];
	const { matchId, assertionId, decisionBlockHash, ...statedProperties } = propertyByName;
	checkEqual('the stated link', [edgeType, statedProperties], [
		'DECLARED_CORRESPONDENCE',
		{
			attestationChannelList: ['sameAs:0'],
			declaredBy: 'ToySource',
			mappingKind: 'authored',
			mappingMethod: 'semapv:ManualMappingCuration',
			mappingSource: 'declared-toyStated',
			matchBasis: 'declared',
			objectSource: 'ToyTarget',
			objectVersion: '1',
			provenanceTier: 'spec-authoritative',
			resolution: 'specified',
			sourcePredicate: 'owl:sameAs',
			subjectSource: 'ToySource',
			subjectVersion: '1',
		},
	]);
	checkEqual(
		'the one without a target is recorded',
		readDecisions(statedBlock).decisionRecordList.map(({ subjectStableId, classification, reason }) => [
			subjectStableId,
			classification,
			reason,
		]),
		[
			['toysource:door', 'specified', undefined],
			['toysource:ghost', 'orphan', 'noCardUnderKey'],
		],
	);

	// --------------------------------------------------
	// A DOLLAR A QUESTION

	const paid = (spendGuard) =>
		run({ pairingName: 'toyJudged', pairingChanges: { judgeName: 'paidTableJudge' }, spendGuard });
	const answersBefore = count('judgmentCacheEntries');
	const callsBefore = count('paidCalls');
	const tooLittle = makeSpendGuard({ spendLimit: 2 });
	const stopped = paid(tooLittle);
	checkIncludes('limit 2: it stops', stopped.err, 'the spend limit is reached');
	checkIncludes('and says what is left', stopped.err, '1 questions are left, 2 were answered and saved');
	checkEqual('two dollars are spent and none held', tooLittle.getTotals(), { spendLimit: 2, spentDollars: 2, heldDollars: 0 });
	checkEqual('both answers are saved', count('judgmentCacheEntries') - answersBefore, 2);
	checkEqual('each has a row, and so has the call before it that was lost', count('paidCalls') - callsBefore, 4);

	const { report: finished } = paid(makeSpendGuard({ spendLimit: 2 }));
	checkEqual('with more money it goes on from there', [finished.savedAnswerCount, finished.askedCount, finished.dollars], [2, 1, 1]);

	// --------------------------------------------------
	// AN ANSWER THAT IS WRONG. It isn't saved, and what it cost is

	const answersSoFar = count('judgmentCacheEntries');
	const callsSoFar = count('paidCalls');
	const wrong = run({ pairingName: 'toyJudged', pairingChanges: { judgeName: 'wrongTableJudge' } });
	checkIncludes('a category nobody knows: refused', wrong.err, "toysource:door: the judge's answer is wrong");
	checkEqual('the answer is not saved', count('judgmentCacheEntries'), answersSoFar);
	checkEqual('its cost is, and the lost call', count('paidCalls'), callsSoFar + 2);

	// --------------------------------------------------
	// A JUDGE THAT MAY COST MONEY AND LISTS NO CALL

	const answersBeforeSecret = count('judgmentCacheEntries');
	const secretive = run({ pairingName: 'toyJudged', pairingChanges: { judgeName: 'secretiveTableJudge' } });
	checkIncludes('refused', secretive.err, 'the judge secretiveTableJudge answered, and lists no call');
	checkEqual('and not saved', count('judgmentCacheEntries'), answersBeforeSecret);

	// --------------------------------------------------
	// ANOTHER JUDGE AND ANOTHER WORDING THAN THE STANDARD'S OWN, NAMED BY THE CALLER

	const callsBeforeOther = count('paidCalls');
	const otherJudge = { judgeName: 'plainTableJudge', discriminator: 'plain' };
	const { err: otherErr, report: other } = run({ pairingName: 'toyJudged', ...otherJudge });
	checkEqual('no error', otherErr, '');
	checkEqual(
		'its own answers and links',
		[other.pairingName, other.askedCount, other.edgeCount],
		['toyJudged~plain', 3, 1],
	);
	checkEqual('it called nobody, so no call is written down', count('paidCalls'), callsBeforeOther);

const otherBlock = openBlock(other.schemaBlockRefId);
	stores.getBlock({ schemaBlockRefId: other.schemaBlockRefId }, (blockErr, { subject }) =>
		checkTrue('the block is named apart', subject.endsWith('_close~plain')),
	);
	checkEqual(
		'the link says nothing of probabilities',
		Object.keys(otherBlock.edgeList[0].propertyByName).filter((name) => /Probability|Margin|PickConfidence/.test(name)),
		[],
	);

	const otherWording = { ...otherJudge, questionFormName: 'plainWording', discriminator: 'plainest' };
	const reworded = run({ pairingName: 'toyJudged', ...otherWording });
	checkEqual('a wording and an answer form from an extra folder', [reworded.err, reworded.report?.edgeCount], ['', 1]);

	const unable = run({ pairingName: 'toyJudged', questionFormName: 'plainWording', discriminator: 'plain' });
	checkIncludes("a judge that can't answer the wording", unable.err, "tableJudge can't answer the wording plainWording");

	const unjudged = run({ pairingName: 'toyStated', ...otherJudge });
	checkIncludes('nothing here is judged', unjudged.err, 'no judge decides the links of toysource to toytarget');

	// --------------------------------------------------
	// THE WRONG BASE BLOCK

	const { toysource, toytarget } = baseBlockRefIdByStandardKey;
	const changedOver = run({
		pairingName: 'toyJudged',
		baseBlockRefIdByStandardKey: { toysource: toytarget, toytarget: toysource },
	});
	checkIncludes('the two blocks changed over', changedOver.err, `the block ${toytarget} is not a base block of toysource`);
};

makeToyBridge((err, toyBridge) => {
	if (!err) {
		runTests(toyBridge);
	}
	finish(err);
});
