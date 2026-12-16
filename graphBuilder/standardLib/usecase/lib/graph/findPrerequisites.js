'use strict';

// Finds which steps must come before which: findPrerequisites({ stepList }) gives, for each step,
// the codedNotation of every other step that produces something this one consumes.
//
//     stepList    [{ codedNotation, consumes, produces }]

const nameOfData = ({ kind, ref, identifier, standard, name }) => `${kind} ${ref || identifier || standard || name}`;

const findPrerequisites = ({ stepList }) =>
	stepList.map(({ codedNotation, consumes = [] }) => {
		const producerList = consumes.flatMap((consumed) =>
			stepList
				.filter(({ produces = [] }) => produces.some((produced) => nameOfData(produced) === nameOfData(consumed)))
				.map((producer) => producer.codedNotation),
		);
		return [...new Set(producerList)].filter((producer) => producer !== codedNotation);
	});

module.exports = { findPrerequisites };
