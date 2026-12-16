'use strict';

const { readTerm } = require('./readTerm');
const { joinTerms } = require('./joinTerms');
const { rootElementName, ontologyElementName, versionStatementName } = require('./ontologyRules.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

const faultText = (faultList) =>
	faultList.length === 0 ? '' : [`${faultList.length} faults in the source:`, ...faultList.slice(0, shownFaultCount)].join('\n');

const readVersion = (root) =>
	root.children
		.filter(({ tag }) => tag === ontologyElementName)
		.flatMap(({ children }) => children)
		.filter(({ tag }) => tag === versionStatementName)
		.map(({ text }) => text);

// Reads the CEDS ontology: { versionList, termList }
const moduleFunction =
	({ moduleName } = {}) =>
	({ readXml }) =>
	({ filePath }, callback) => {
		readXml({ filePath }, (err, result) => {
			if (err) {
				callback(`${moduleName}: ${err}`);
				return;
			}
			const { root } = result;
			if (root.tag !== rootElementName) {
				callback(`${moduleName}: ${filePath}: its root is ${root.tag}, not ${rootElementName}`);
				return;
			}
			const readList = root.children.filter(({ tag }) => tag !== ontologyElementName).map(readTerm);
			const termFaultList = readList.flatMap(({ faultList }) => faultList);
			const joined = termFaultList.length > 0 ? {} : joinTerms({ termList: readList.map(({ term }) => term) });
			const problem = faultText([...termFaultList, ...(joined.faultList || [])]);
			callback(problem && `${moduleName}: ${problem}`, { versionList: readVersion(root), termList: joined.termList });
		});
	};

module.exports = moduleFunction({ moduleName });
