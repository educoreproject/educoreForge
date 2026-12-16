'use strict';

// Turns Jev's numbers into a judge answer: how strong, which relation, and the reason in words.

const { writeJudgeKind } = require('./judgeIdentity');

const chooseCategory = ({ identity, choice, confidence }) => {
	if (choice === 'NONE') {
		return 'none';
	}
	if (confidence >= identity.strongMinConfidence) {
		return 'strong';
	}
	return confidence >= identity.moderateMinConfidence ? 'moderate' : 'weakButReal';
};

const listRunnersUp = ({ choice, probabilities }) =>
	Object.keys(probabilities)
		.filter((otherChoice) => otherChoice !== choice)
		.sort((left, right) => probabilities[right] - probabilities[left]);

const summarize = ({ choiceReply, relationReply }) => {
	const { choice, confidence, probabilities } = choiceReply;
	const [nextChoice] = listRunnersUp(choiceReply);
	return {
		judgePickConfidence: confidence,
		judgeTopProbability: probabilities[choice],
		judgeRunnerUpMargin: probabilities[choice] - probabilities[nextChoice],
		judgeProbabilityByChoice: probabilities,
		judgeRelationConfidence: relationReply ? relationReply.confidence : null,
		judgeRelationProbabilityByPredicate: relationReply ? relationReply.probabilities : null,
	};
};

// --------------------------------------------------
// THE REASON IN WORDS

const writeNumbers = ({ choice, confidence, probabilities }) =>
	`with probability ${probabilities[choice]} and confidence ${confidence}.`;

const writeRunnersUp = ({ reply, nameChoice }) =>
	listRunnersUp(reply)
		.slice(0, 2)
		.map((choice) => `${nameChoice(choice)} (${reply.probabilities[choice]})`)
		.join(', ');

const writeRationale = ({ judgeKind, question, choiceReply, relationReply }) => {
	const nameCard = (choice) =>
		choice === 'NONE' ? 'NONE' : `"${question.cardByNumber[choice].name}"`;
	const { choice } = choiceReply;
	const choiceText = choice === 'NONE' ? 'abstained: NONE of the candidates' : `chose ${nameCard(choice)}`;

	const sentenceList = [
		`${judgeKind} ${choiceText} ${writeNumbers(choiceReply)}`,
		`Next: ${writeRunnersUp({ reply: choiceReply, nameChoice: nameCard })}.`,
		'Jev reports probabilities, not reasons; this rationale is written by jevJudgeClient from those numbers.',
	];
	if (relationReply) {
		const runnersUpText = writeRunnersUp({
			reply: relationReply,
			nameChoice: (predicate) => predicate,
		});
		sentenceList.push(
			`Relation: ${relationReply.choice} ${writeNumbers(relationReply)}`,
			`Next: ${runnersUpText}.`,
		);
	}
	return sentenceList.join(' ');
};

// --------------------------------------------------
// THE ANSWER

const writeJudgeAnswer = ({ settings, question, choiceReply, relationReply }) => {
	const { identity } = settings;
	const { choice, confidence } = choiceReply;
	const judgeKind = writeJudgeKind({ settings, questionFormName: question.questionFormName });

	return {
		choice,
		category: chooseCategory({ identity, choice, confidence }),
		rationale: writeRationale({ judgeKind, question, choiceReply, relationReply }),
		chosenStableId: choice === 'NONE' ? null : question.stableIdListByNumber[choice][0],
		judgeSummary: summarize({ choiceReply, relationReply }),
		predicate: relationReply ? relationReply.choice : 'none',
	};
};

module.exports = { writeJudgeAnswer };
