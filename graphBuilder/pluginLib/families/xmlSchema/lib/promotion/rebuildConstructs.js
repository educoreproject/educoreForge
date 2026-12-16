'use strict';

// A node of the graph back as the constructs it was made from: its own, and those of its structure list.
//
//     rebuildConstructs({ node }) -> { fault, record: { stableId, role, name, filePath, node, entryList, commentList } }
//
// The record's node has the form it has in listRecords.js: { construct, localTag, locator, attributeList }.

const { constructByName } = require('../schemaConstructs.json');

const readList = (jsonText) => (jsonText === undefined ? [] : JSON.parse(jsonText));

// A definition's name= and a code's value= are the node's name. The rest have properties of their own.
const listWrittenAttributes = ({ propertyByName }) => {
	const { requiredAttribute, propertyByAttribute } = constructByName[propertyByName.xsdConstruct];
	return Object.entries(propertyByAttribute)
		.map(([attributeName, propertyName]) => ({
			attributeName,
			attributeValue: attributeName === requiredAttribute ? propertyByName.name : propertyByName[propertyName],
		}))
		.filter(({ attributeValue }) => attributeValue !== undefined);
};

const rebuildConstructs = ({ node: { stableId, role, propertyByName } }) => {
	const { xsdConstruct: construct, xsdLocator: locator, schemaFile: filePath } = propertyByName;
	if (!constructByName[construct] || !locator || !filePath) {
		return { fault: `${stableId} doesn't say which construct it is, or where it stands` };
	}
	const structureList = readList(propertyByName.xsdStructureList);
	return {
		record: {
			stableId,
			role,
			name: propertyByName.name,
			filePath,
			node: {
				construct,
				localTag: locator.split('/').pop().replace(/\[\d+\]$/, ''),
				locator,
				attributeList:
					construct === 'schema' ? readList(propertyByName.schemaAttributeList) : listWrittenAttributes({ propertyByName }),
			},
			entryList: structureList.filter((entry) => entry.construct !== 'comment'),
			commentList: structureList.filter((entry) => entry.construct === 'comment'),
		},
	};
};

module.exports = { rebuildConstructs };
