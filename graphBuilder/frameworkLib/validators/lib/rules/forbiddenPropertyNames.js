'use strict';

const rule = ({ settings: { forbiddenPropertyNameList, forbiddenNameHeldByPropertyName }, report }) => {
	const checkLine = ({ line, where }) => {
		if (line.kind !== 'node') {
			return;
		}
		const [nameHeldByNode] = line.properties[forbiddenNameHeldByPropertyName] || [];
		[...forbiddenPropertyNameList, nameHeldByNode]
			.filter((name) => name !== undefined && Object.hasOwn(line.properties, name))
			.forEach((name) => report({ detail: `The name is ${name}.`, where }));
	};

	return { checkLine };
};

module.exports = rule;
