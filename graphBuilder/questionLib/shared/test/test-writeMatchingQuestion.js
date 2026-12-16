'use strict';

const { createHash } = require('crypto');

const wording = require('../matchingQuestion.wording.json');
const writeMatchingQuestion = require('../writeMatchingQuestion');
const { checkEqual, checkTrue, finish } = require('../../../test/testKit');

const subject = {
	stableId: 'made:Person.birthday',
	fieldList: [
		{ fieldName: 'name', value: 'birthday' },
		{ fieldName: 'exampleList', value: ['1 May', '2 June'] },
		{ fieldName: 'note', value: '' },
	],
	owningDefinition: 'A human being.',
};
const birthCard = {
	stableId: 'card:b',
	fieldList: [
		{ fieldName: 'name', value: 'Birth Date' },
		{ fieldName: 'domainName', value: 'Person' },
	],
	owningDefinition: null,
};
const deathCard = {
	stableId: 'card:a',
	fieldList: [{ fieldName: 'name', value: 'Death Date' }],
	owningDefinition: null,
};

// --------------------------------------------------
// THE WHOLE TEXT

const question = writeMatchingQuestion({
	questionFormName: 'matchingInstructionsState',
	subject,
	candidateList: [birthCard, deathCard],
	guidanceList: [],
});

const typedUserPrompt = `Find the best possible match for this SOURCE ELEMENT:

SOURCE ELEMENT (what you are matching FROM):
  exampleList: ["1 May","2 June"]
  name: birthday

Selected from this CANDIDATE ELEMENTS list:

CANDIDATE ELEMENTS (2), in hub order:
  CANDIDATE INDEX NUMBER: [1]
      name: Death Date
  CANDIDATE INDEX NUMBER: [2]
      domainName: Person
      name: Birth Date
Answer with one of: 1, 2, or NONE, as well as a RATIONALE.`;

checkEqual('the user prompt', question.userPrompt, typedUserPrompt);
checkEqual('the system prompt', question.systemPrompt, wording.systemPrompt);
checkEqual('the cards by number', question.cardByNumber, {
	1: { name: 'Death Date' },
	2: { name: 'Birth Date', domainName: 'Person' },
});
checkEqual('the IDs by number', question.stableIdListByNumber, { 1: ['card:a'], 2: ['card:b'] });

const addressText = [
	'bridgeEvidenceRenderer-derivedJudgeSlot-v1',
	wording.systemPrompt,
	typedUserPrompt,
	'Which candidate element has the same meaning, in the same context, as the source element?',
	'None of the candidate elements has the same meaning as the source element.',
].join('\n');
checkEqual('the address', question.promptHash, createHash('sha256').update(addressText).digest('hex'));

// --------------------------------------------------
// IDENTICAL CARDS ARE SHOWN ONCE

const twinQuestion = writeMatchingQuestion({
	questionFormName: 'matchingInstructionsState',
	subject,
	candidateList: [{ ...birthCard, stableId: 'card:z' }, birthCard, deathCard],
	guidanceList: [],
});
checkEqual('one number for both', twinQuestion.stableIdListByNumber, {
	1: ['card:a'],
	2: ['card:b', 'card:z'],
});
checkEqual('the text is the same', twinQuestion.userPrompt, typedUserPrompt);

// --------------------------------------------------
// GUIDANCE, AND THE OWNER'S DEFINITION

const guided = writeMatchingQuestion({
	questionFormName: 'matchingInstructionsState',
	subject,
	candidateList: [birthCard],
	guidanceList: ['Be kind.', 'Be quick.'],
});
checkEqual(
	'guidance follows the system prompt',
	guided.systemPrompt,
	`${wording.systemPrompt}\nGUIDANCE (rules you must follow if possible):\n  - Be kind.\n  - Be quick.`,
);

const hashOwned = (owningDefinition) =>
	writeMatchingQuestion({
		questionFormName: 'owningConstructDefinitionState',
		subject: { ...subject, owningDefinition },
		candidateList: [birthCard],
		guidanceList: [],
	}).promptHash;
checkTrue('the owner is part of that address', hashOwned('A human being.') !== hashOwned(null));

finish();
