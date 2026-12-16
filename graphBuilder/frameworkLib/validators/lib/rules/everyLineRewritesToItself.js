'use strict';

// The line is what the writer would write from its parsed values: fields in the order of the
// specification, names and labels sorted, and no character more than JSON.stringify gives.

const { isSortedWithoutRepeats, hasSortedNames, hasNamesInFieldOrder } = require('../nameOrder');

const rule = ({ specification, report }) => {
	const { headerFieldList, nodeLineFieldList, edgeLineFieldList } = specification;
	const fieldListByKind = { header: headerFieldList, node: nodeLineFieldList, edge: edgeLineFieldList };

	const checkObject = ({ value, fieldList, where }) => {
		if (!hasNamesInFieldOrder({ value, fieldList })) {
			report({ detail: 'The fields are out of order.', where });
		}
		fieldList
			.filter(({ fieldName, fieldList: innerFieldList }) => innerFieldList && value[fieldName])
			.forEach(({ fieldName, fieldList: innerFieldList }) =>
				checkObject({ value: value[fieldName], fieldList: innerFieldList, where }),
			);
	};

	const checkLine = ({ line, lineText, where }) => {
		if (JSON.stringify(line) !== lineText) {
			report({ detail: 'It is not written as JSON.stringify writes it.', where });
		}
		checkObject({ value: line, fieldList: fieldListByKind[line.kind], where });
		if (line.labels && !isSortedWithoutRepeats(line.labels)) {
			report({ detail: 'The labels are not sorted, or one is repeated.', where });
		}
		if (line.properties && !hasSortedNames(line.properties)) {
			report({ detail: 'The property names are not sorted.', where });
		}
	};

	return { checkLine };
};

module.exports = rule;
