'use strict';

const { makeReferenceResolver } = require('../makeReferenceResolver');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const typeNamed = (name) => ({ kind: 'complexType', name });
const simpleTypeNamed = (name, enumerationValues) => ({ kind: 'simpleType', name, content: { derivations: [{ enumerationValues }] } });
const core = { fileName: 'core.xsd', targetNamespace: 'urn:core', namespaceByPrefix: {}, definitions: [typeNamed('Place')] };
const books = {
	fileName: 'books.xsd',
	targetNamespace: 'urn:books',
	namespaceByPrefix: { '': 'urn:books', c: 'urn:core', xs: 'http://www.w3.org/2001/XMLSchema', gone: 'urn:gone' },
	definitions: [typeNamed('Place'), { kind: 'element', name: 'Place' }, { kind: 'group', name: 'Paint' }, simpleTypeNamed('Hue', [{ value: 'Red' }]), simpleTypeNamed('Size', [])],
};

const { faultList, definitionList, resolveReference } = makeReferenceResolver({ schemaFileList: [books, core] });
const resolve = (writtenName, symbolSpace = 'type', schemaFile = books) =>
	resolveReference({ schemaFile, writtenName, symbolSpace });
const targetOf = (...parts) => {
	const { schemaFile, definition } = resolve(...parts).reference.target;
	return [schemaFile.fileName, definition.kind, definition.name];
};

checkEqual('every definition, none twice', [faultList, definitionList.length], [[], 6]);
checkEqual('what each is, and its ID', definitionList.map(({ idInRelease }) => idInRelease), [
	'type/urn:books#Place',
	'element/urn:books#Place',
	'group/urn:books#Paint',
	'codeList/urn:books#Hue',
	'dataType/urn:books#Size',
	'type/urn:core#Place',
]);
checkEqual('by prefix', targetOf('c:Place'), ['core.xsd', 'complexType', 'Place']);
checkEqual('by the default namespace', targetOf('Place'), ['books.xsd', 'complexType', 'Place']);
checkEqual('a type and an element of one name', targetOf('Place', 'element'), ['books.xsd', 'element', 'Place']);
checkEqual('a group', targetOf('Paint', 'group'), ['books.xsd', 'group', 'Paint']);
checkEqual('a type of XML Schema', resolve('xs:string').reference, {
	localName: 'string',
	typeQName: 'http://www.w3.org/2001/XMLSchema#string',
	target: null,
});

checkIncludes('a prefix bound only elsewhere', resolve('c:Place', 'type', core).err, "core.xsd: type 'c:Place': the file doesn't bind");
checkIncludes('no default namespace', resolve('Place', 'type', core).err, "doesn't bind the prefix ''");
checkIncludes('a namespace outside the release', resolve('gone:Place').err, 'nothing in the release defines it in urn:gone');
checkIncludes('a name nobody defines', resolve('c:Plaice').err, "type 'c:Plaice': nothing");
checkIncludes('no such type in XML Schema', resolve('xs:strnig').err, 'nothing in the release');

const twice = { ...core, definitions: [typeNamed('Place'), simpleTypeNamed('Place', [])] };
checkEqual('a name defined twice', makeReferenceResolver({ schemaFileList: [twice] }).faultList, [
	'core.xsd: urn:core#type/Place is defined twice',
]);

finish();
