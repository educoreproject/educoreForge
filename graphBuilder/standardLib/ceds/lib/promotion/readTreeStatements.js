'use strict';

const crypto = require('crypto');
const { aboutAttributeName, resourceAttributeName, ontologyElementName } = require('../ontologyRules.json');
const { namespaceByAttributeName } = require('./rebuildRules.json');

const textAttributeNameList = ['rdf:datatype', 'xml:lang'];

const normalizeText = (text) => text.replace(/\s+/g, ' ').trim();

// Something without an address of its own is known by what it says, in any order.
const contentOf = ({ tag, attributes, children, text }) =>
	JSON.stringify([
		tag,
		attributes[resourceAttributeName],
		...textAttributeNameList.map((attributeName) => attributes[attributeName]),
		children.length > 0 ? '' : normalizeText(text),
		...children.map(contentOf).sort(),
	]);
const hashOf = (element) => crypto.createHash('sha256').update(contentOf(element)).digest('hex').slice(0, 16);

// An RDF document's tree as statements. Both the publisher's file and the one rebuilt from the graph are read here:
//
//     <subject>|is|<element name>                  <subject>|<statement>|literal|<datatype>|<language>|<text>
//     <subject>|<statement>|resource|<address>     <subject>|<statement>|inner|<subject of what is inside>
//
// `isRepeatAllowed`: a publisher may say a thing twice, and it is one fact. A graph may not, but for equal records.
const readTreeStatements = ({ root, addStatement, isRepeatAllowed }) => {
	const statementByKey = new Map();
	const faultList = [];

	const add = ({ partList, mayRepeat }) => {
		const statementKey = partList.join('|');
		if (mayRepeat && statementByKey.has(statementKey)) {
			return;
		}
		const fault = addStatement({ statementByKey, statementKey, statement: {} });
		if (fault) {
			faultList.push(fault);
		}
	};

	const readInside = ({ subject, element, isInner }) => {
		element.children.forEach((child) => {
			const mayRepeat = isRepeatAllowed || isInner || child.children.length > 0;
			const { tag, attributes, children, text } = child;
			if (attributes[resourceAttributeName]) {
				add({ partList: [subject, tag, 'resource', attributes[resourceAttributeName]], mayRepeat });
				return;
			}
			if (children.length > 0) {
				const innerSubject = `${subject}#inner/${hashOf(child)}`;
				add({ partList: [subject, tag, 'inner', innerSubject], mayRepeat });
				readInside({ subject: innerSubject, element: child, isInner: true });
				return;
			}
			const [datatype = '', language = ''] = textAttributeNameList.map((attributeName) => attributes[attributeName]);
			add({ partList: [subject, tag, 'literal', datatype, language, normalizeText(text)], mayRepeat });
		});
	};

	// Names are compared as they are written, so each prefix must mean what it means in the rebuilt file.
	Object.entries(root.attributes)
		.filter(([attributeName, namespace]) => namespaceByAttributeName[attributeName] !== namespace)
		.forEach(([attributeName, namespace]) => faultList.push(`${attributeName} is ${namespace}, not ${namespaceByAttributeName[attributeName]}`));

	root.children.forEach((element) => {
		const subject = element.attributes[aboutAttributeName];
		if (!subject) {
			faultList.push(`a ${element.tag} has no address`);
			return;
		}
		// Two elements may describe one thing, each with statements of its own.
		add({ partList: [subject, 'is', element.tag], mayRepeat: isRepeatAllowed && element.tag !== ontologyElementName });
		readInside({ subject, element, isInner: false });
	});
	return { statementByKey, faultList };
};

module.exports = { readTreeStatements };
