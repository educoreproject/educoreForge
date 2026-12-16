'use strict';

// The names of definitions that one construct's attributes write: [{ rule, writtenName }]

const { attributeOf } = require('./readNames');
const { referenceList: referenceRuleList } = require('./schemaConstructs.json');

const listReferences = ({ node }) =>
	referenceRuleList
		.filter(({ construct }) => construct === node.construct)
		.flatMap((rule) => {
			const writtenText = attributeOf(node, rule.attributeName) || '';
			// only a union names several types
			const writtenNameList = writtenText.split(/\s+/).filter((writtenName) => writtenName);
			return writtenNameList.map((writtenName) => ({ rule, writtenName }));
		});

module.exports = { listReferences };
