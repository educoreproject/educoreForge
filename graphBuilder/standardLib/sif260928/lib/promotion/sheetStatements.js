'use strict';

// The statements of the specification file, and what the file is made of. Both sides write them with
// these:
//
//     file|<name>              the digest of the text
//     table|<object path>      the title and its line
//     row|<xpath>              the line, the eight cells, and the two readings of Description
//     container|<path>         an element without a row

const crypto = require('crypto');

const columnList = require('./columns.json');

const lineEnd = '\r\n';
const columnLine = columnList.map(({ columnName }) => columnName).join('\t');
const titleEnd = ': Table 1';

// The first two parts of an xpath are the collection and the object.
const objectPartCount = 2;
const splitPath = (xpath) => xpath.split('/').slice(1);
const joinPath = (partList) => `/${partList.join('/')}`;
const objectPathOf = (xpath) => joinPath(splitPath(xpath).slice(0, objectPartCount));

const sayFile = ({ fileName, text }) => ({
	statementKey: `file|${fileName}`,
	statement: { valueText: crypto.createHash('sha256').update(text).digest('hex') },
});

const sayTable = ({ objectPath, title, lineNumber }) => ({
	statementKey: `table|${objectPath}`,
	statement: { valueText: JSON.stringify([lineNumber, title]) },
});

const sayRow = ({ lineNumber, cellList, description, descriptionQuoted }) => ({
	statementKey: `row|${cellList[columnList.findIndex(({ propertyName }) => propertyName === 'xpath')]}`,
	statement: { valueText: JSON.stringify([lineNumber, ...cellList, { description, descriptionQuoted }]) },
});

// Every element between an object and a field, unless it has a row itself.
const findContainerPaths = (xpathList) => {
	const xpaths = new Set(xpathList);
	const pathList = xpathList.flatMap((xpath) => {
		const partList = splitPath(xpath);
		return partList
			.map((part, index) => partList.slice(0, index))
			.filter(({ length }) => length > objectPartCount)
			.map(joinPath);
	});
	return new Set(pathList.filter((path) => !xpaths.has(path)));
};

module.exports = {
	...{ columnList, lineEnd, columnLine, titleEnd, objectPathOf, findContainerPaths },
	...{ sayFile, sayTable, sayRow },
};
