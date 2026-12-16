'use strict';

const { createHash } = require('crypto');

const wording = require('../../../questionLib/shared/matchingQuestion.wording.json');
const makeMatchingWording = require('../makeMatchingWording');
const { checkEqual, checkIncludes, checkTrue, finish } = require('../../../test/testKit');

const plainForm = {
	rendererVersion: 'plain-v1',
	answerFormName: 'matching',
	stateFieldNameList: ['matchingInstructions', 'sourceElement'],
	owningDefinitionFieldName: null,
	stateIsHashed: false,
};
const ownerForm = {
	...plainForm,
	rendererVersion: 'owner-v1',
	stateFieldNameList: ['sourceElement'],
	owningDefinitionFieldName: 'owner',
	stateIsHashed: true,
};

const writeQuestion = ({ questionForm = plainForm, ...request }) => {
	let written;
	makeMatchingWording({ questionFormName: 'toy', wording, questionForm }).writeQuestion(request, (err, result) => {
		written = result.question;
	});
	return written;
};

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

const question = writeQuestion({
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
	'plain-v1',
	wording.systemPrompt,
	typedUserPrompt,
	'Which candidate element has the same meaning, in the same context, as the source element?',
	'None of the candidate elements has the same meaning as the source element.',
].join('\n');
checkEqual('the address', question.promptHash, createHash('sha256').update(addressText).digest('hex'));

// --------------------------------------------------
// IDENTICAL CARDS ARE SHOWN ONCE

const twinQuestion = writeQuestion({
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

const guided = writeQuestion({
	subject,
	candidateList: [birthCard],
	guidanceList: ['Be kind.', 'Be quick.'],
});
checkEqual(
	'guidance follows the system prompt',
	guided.systemPrompt,
	`${wording.systemPrompt}\nGUIDANCE (rules you must follow if possible):\n  - Be kind.\n  - Be quick.`,
);

const writeOwned = (owningDefinition) =>
	writeQuestion({
		questionForm: ownerForm,
		subject: { ...subject, owningDefinition },
		candidateList: [birthCard],
		guidanceList: [],
	});
checkTrue('the owner is part of that address', writeOwned('A human being.').promptHash !== writeOwned(null).promptHash);

// --------------------------------------------------
// WHAT A JUDGE IS SHOWN BESIDE THE CARDS

const shownFields = { name: 'birthday', exampleList: ['1 May', '2 June'], note: '' };
checkEqual('the instructions and the element', question.judgeState, {
	matchingInstructions: wording.systemPrompt,
	sourceElement: shownFields,
});
checkEqual('the element with its owner', writeOwned('A human being.').judgeState, {
	sourceElement: { ...shownFields, owner: 'A human being.' },
});
checkEqual('and without one', writeOwned(null).judgeState, { sourceElement: shownFields });

const askWording = ({ methodName, questionForm }) => {
	let outcome;
	const methods = makeMatchingWording({ questionFormName: 'toy', wording, questionForm });
	methods[methodName]({ subject, candidateList: [birthCard], guidanceList: [] }, (err) => {
		outcome = err;
	});
	return outcome;
};
const { stateIsHashed, ...formThatForgot } = ownerForm;
[
	['a field nobody can write', { ...plainForm, stateFieldNameList: ['sourceElement', 'weather'] }, 'stateFieldNameList has weather'],
	['nothing said of the hash', formThatForgot, 'toy: stateIsHashed must be true or false'],
	['an owner that is not hashed', { ...ownerForm, stateIsHashed: false }, 'the owning definition is only in the state'],
].forEach(([what, questionForm, expectedPart]) =>
	['describeQuestion', 'writeQuestion'].forEach((methodName) =>
		checkIncludes(`${what}: ${methodName}`, askWording({ methodName, questionForm }), expectedPart),
	),
);

finish();
