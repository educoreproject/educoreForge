'use strict';

const rule = ({ header, report }) => {
	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		const hasVector = line.embeddingRef !== undefined || line.embedding !== undefined;
		const expectedModel = hasVector ? header.embeddingModelVersion : undefined;
		const modelList = line.properties.embeddingModelVersion || [];

		if (line.embeddingModelVersion !== expectedModel) {
			report({ detail: `The line has ${line.embeddingModelVersion}.`, where });
		}
		if (modelList[0] !== expectedModel || modelList.length > 1) {
			report({ detail: `The properties have ${modelList.join(', ') || 'none'}.`, where });
		}
	};

	return { checkLine };
};

module.exports = rule;
