'use strict';

// The text of one schema file as statements. It reads the publisher's files and those written from the
// graph. It uses nothing of the forge's reader: what that overlooks must show as lost.
//
//     <file>|<path>               { tag, attributes, text }, the text of a documentation tag only
//     <file>|<path>/comment[2]    { before, text }: which tag it stands before, or the end
//     <file>|order                the schema's children in their order
//
// A step of a path is a tag's name with its number among its brothers of that name. Where order counts,
// which is in a sequence or a choice, the number is that among all of them. A definition has its name
// instead, and an import its namespace.

const sax = require('sax');

const xmlSchemaNamespace = 'http://www.w3.org/2001/XMLSchema';
const qualifiedAttributeList = ['type', 'base', 'ref', 'substitutionGroup'];
const compositorList = ['sequence', 'choice'];

const inNamespace = ({ uri, local }) => (uri ? `{${uri}}${local}` : local);

// What a written name means where it stands: {namespace}name.
const resolveName = ({ writtenName, namespaceByPrefix }) => {
	const [localName, prefix = ''] = writtenName.split(':').reverse();
	return `{${namespaceByPrefix[prefix]}}${localName}`;
};

const describeAttributes = ({ attributes, ns }) =>
	Object.values(attributes)
		.filter(({ name, prefix }) => name !== 'xmlns' && prefix !== 'xmlns')
		.map(({ name, uri, local, value }) => [
			inNamespace({ uri, local }),
			qualifiedAttributeList.includes(name) ? resolveName({ writtenName: value, namespaceByPrefix: ns }) : value,
		])
		.sort(([left], [right]) => (left < right ? -1 : 1));

const readSchemaStatements = ({ fileName, xmlText }) => {
	const parser = sax.parser(true, { xmlns: true });
	const statementList = [];
	const openTagList = [];
	const omittedCountByKind = {};
	const outside = { path: 'outside', countByName: {}, childCount: 0, waitingCommentList: [] };
	const schemaChildList = [];
	let err = '';

	const addStatement = ({ place, value, ...statement }) =>
		statementList.push({
			statementKey: `${fileName}|${place}`,
			statement: { ...(value !== undefined && { valueText: JSON.stringify(value) }), ...statement },
		});

	const addOmitted = (omittedKind) => {
		omittedCountByKind[omittedKind] = (omittedCountByKind[omittedKind] || 0) + 1;
		addStatement({ place: `${omittedKind}[${omittedCountByKind[omittedKind]}]`, omittedKind, sourceLocation: `line ${parser.line + 1}` });
	};

	const countName = ({ parent, name }) => {
		parent.countByName[name] = (parent.countByName[name] || 0) + 1;
		return parent.countByName[name];
	};

	const addWaitingComments = ({ parent, before }) => {
		parent.waitingCommentList.forEach((text) => {
			addStatement({ place: `${parent.path}/comment[${countName({ parent, name: 'comment' })}]`, value: { before, text } });
		});
		parent.waitingCommentList = [];
	};

	// --------------------------------------------------
	// THE PARSER'S EVENTS

	// sax throws on its next write unless the error is cleared. The first one says what is wrong.
	parser.onerror = (parseError) => {
		err = err || `${fileName} line ${parser.line + 1}: ${parseError.message.split('\n')[0]}`;
		parser.error = null;
	};

	const nameStep = ({ parent, tag, attributes }) => {
		const name = parent.tag === 'schema' && (attributes.name || (tag === 'import' && attributes.namespace));
		if (name) {
			return `${tag}:${name.value}`;
		}
		return compositorList.includes(parent.tag)
			? `${parent.childCount}:${tag}`
			: `${tag}[${countName({ parent, name: tag })}]`;
	};

	parser.onopentag = ({ uri, local, attributes, ns }) => {
		const parent = openTagList.at(-1) || outside;
		const tag = uri === xmlSchemaNamespace ? local : inNamespace({ uri, local });
		parent.childCount += 1;
		const step = nameStep({ parent, tag, attributes });
		addWaitingComments({ parent, before: step });
		if (parent.tag === 'schema') {
			schemaChildList.push(step);
		}
		openTagList.push({
			tag,
			path: parent === outside ? step : `${parent.path}/${step}`,
			attributes: describeAttributes({ attributes, ns }),
			text: '',
			sourceLocation: `line ${parser.line + 1}`,
			countByName: {},
			childCount: 0,
			waitingCommentList: [],
		});
	};

	parser.onclosetag = () => {
		const { path, tag, attributes, text, sourceLocation, ...rest } = openTagList.pop();
		addWaitingComments({ parent: { path, ...rest }, before: 'the end' });
		addStatement({ place: path, value: { tag, attributes, ...(tag === 'documentation' && { text }) }, sourceLocation });
	};

	parser.ontext = (text) => {
		const openTag = openTagList.at(-1);
		if (openTag?.tag === 'documentation') {
			openTag.text += text;
		} else if (text.trim() === '') {
			addOmitted('whitespace');
		} else {
			const parent = openTag || outside;
			addStatement({ place: `${parent.path}/text[${countName({ parent, name: 'text' })}]`, value: { text } });
		}
	};
	parser.oncdata = parser.ontext;
	parser.oncomment = (text) => (openTagList.at(-1) || outside).waitingCommentList.push(text);
	parser.onprocessinginstruction = () => addOmitted('processingInstruction');

	parser.write(xmlText).close();
	addWaitingComments({ parent: outside, before: 'the end' });
	addStatement({ place: 'order', value: schemaChildList });

	return { err, statementList };
};

module.exports = { readSchemaStatements };
