'use strict';

// derivedElementIndex: one row for each node of a standard's base block. Where an element's address
// resolves, its parent, its definition, and the node itself as JSON.

const { firstValueOf, isFilledText, filledTextOrNull } = require('./rowValues');
const { definitionPropertyNameList, nodeJsonLeftOutFieldList } = require('./derivedRowRules.json');

// The node as it is in the block, without its kind and its embedding: the website shows it as it is.
const nodeJsonOf = ({ record }) =>
	JSON.stringify(
		Object.keys(record)
			.filter((fieldName) => !nodeJsonLeftOutFieldList.includes(fieldName))
			.reduce((soFar, fieldName) => ({ ...soFar, [fieldName]: record[fieldName] }), {}),
	);

const elementIndexRow = ({ schemaBlockRefId, header, record }) => {
	const properties = record.properties || {};
	const definitionName = definitionPropertyNameList.find((propertyName) => isFilledText(firstValueOf(properties[propertyName])));
	return {
		schemaBlockRefId,
		standardName: record.ref.source,
		standardVersion: String(header.version),
		standardKey: header.standardKey,
		elementStableId: record.stableId,
		parentStableId: filledTextOrNull(firstValueOf(properties.parentId)),
		definitionText: definitionName === undefined ? null : firstValueOf(properties[definitionName]),
		nodeJson: nodeJsonOf({ record }),
	};
};

module.exports = { elementIndexRow };
