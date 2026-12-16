'use strict';

// The separate words of some names: StudentSchoolAssociation gives student, school, association.

const {
	nameIdeaNoiseWordList,
} = require('../../questionLib/shared/matchingQuestion.wording.json');

const splitNameIntoIdeas = ({ nameList }) => {
	const wordList = nameList
		.flatMap((name) =>
			name
				.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
				.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
				.split(/[^A-Za-z0-9]+/),
		)
		.map((word) => word.toLowerCase())
		.filter((word) => word !== '' && !nameIdeaNoiseWordList.includes(word));

	return { ideaList: [...new Set(wordList)] };
};

module.exports = splitNameIntoIdeas;
