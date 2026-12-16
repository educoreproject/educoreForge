'use strict';

const { vectorIdFor } = require('../vectorId');

const rule = ({ settings, header, report }) => {
	const { sourceTextPropertyNameHeldBy, sourceTextPropertyNameWhenAbsent } = settings;

	const checkLine = ({ line, where }) => {
		if (line.embeddingRef === undefined) {
			return;
		}
		const [textPropertyName = sourceTextPropertyNameWhenAbsent] = line.properties[sourceTextPropertyNameHeldBy] || [];
		const [sourceText] = line.properties[textPropertyName] || [];
		if (typeof sourceText !== 'string') {
			report({ detail: `It has no text in ${textPropertyName}.`, where });
			return;
		}
		const rightPointer = vectorIdFor({ ...header, sourceText });
		if (line.embeddingRef !== rightPointer) {
			report({ detail: `It is ${line.embeddingRef}, and should be ${rightPointer}.`, where });
		}
	};

	return { checkLine };
};

module.exports = rule;
