'use strict';

// The nodes and edges of the release in noteSample.js.

const { libraryNamespace, kindAttribute, libraryFileWith, donorFile, buildWith } = require('./noteSample');
const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../../test/testKit');

const { err, nodeById, edgeList: madeEdgeList, sequenceGroups } = buildWith({ donorSchemaFileList: [donorFile] });
const edgeList = madeEdgeList.map(({ edgeType, fromStableId, toStableId }) => `${fromStableId} ${edgeType} ${toStableId}`);
checkEqual('no error', err, '');

const person = `note:type/${libraryNamespace}#PersonType`;
const stateCodeList = `note:codeList/${libraryNamespace}#StateCodeType`;
const stateElement = `${person}/el/1:StateCode`;
const shadeList = `${person}/el/2:Shade/anon`;
const noteType = 'note:type/urn:org:pesc:message:Note:v1.0.0#NoteType';

// --------------------------------------------------
// THE RELEASE AND ITS FILES

const release = nodeById.get('note:release');
checkEqual('the label and role of the release', [release.perStandardLabel, release.role], ['NoteRelease', 'DmeSupport']);
checkEqual('the change log is the message file\'s', release.carriedProperties.rootChangeLogLineList, [' first log line ']);
checkTrue('an empty list is left out', !('librariesNamed' in release.carriedProperties));
checkTrue('a file is below the root', edgeList.includes(`note:root HAS_SUPPORT note:file/${libraryNamespace}`));

checkEqual(
	'an attribute with a prefix has its namespace',
	JSON.parse(nodeById.get('note:file/urn:org:pesc:message:Note:v1.0.0').carriedProperties.schemaAttributeList)['{urn:v}minVersion'],
	'1.1',
);

// --------------------------------------------------
// AN ELEMENT

const stateNode = nodeById.get(stateElement);
const stateProperties = stateNode.carriedProperties;
checkEqual('its parent and path', stateNode.structural, { parentId: person, path: stateElement.slice('note:'.length) });
checkEqual(
	'a borrowed text comes before the type\'s',
	[stateProperties.effectiveDocumentation, stateProperties.documentationSource],
	['Where a person lives.', 'borrowed'],
);
checkTrue('a borrowed text is no description', !('description' in stateNode));
checkEqual(
	'without a donor the type\'s text is used',
	buildWith({ donorSchemaFileList: [] }).nodeById.get(stateElement).carriedProperties.documentationSource,
	'type',
);
const senderNode = nodeById.get(`${noteType}/el/1:Sender`);
checkEqual(
	'its own text comes first',
	[senderNode.description, senderNode.carriedProperties.effectiveDocumentation, senderNode.carriedProperties.documentationSource],
	['Who wrote it.', 'Who wrote it.', 'own'],
);
checkEqual('its code list', [stateProperties.codeListName, stateProperties.codeListDocumentation], ['StateCodeType', 'The states.']);
checkEqual('where it stands', stateProperties.occurrenceSectionList, ['Note/Reader/StateCode', 'Note/Sender/StateCode']);
checkEqual('how often', stateProperties.contextPathCount, 2);
checkTrue('its type', edgeList.includes(`${stateElement} HAS_OPTION_SET ${stateCodeList}`));

// --------------------------------------------------
// TYPES AND CODES

checkTrue('a derived type', edgeList.includes(`${stateCodeList} SUBCLASS_OF note:dataType/${libraryNamespace}#ShortType`));
checkEqual('the description of a type is its text', nodeById.get(stateCodeList).description, 'The states.');
checkEqual('a type without a name', [nodeById.get(shadeList).role, nodeById.get(shadeList).structural.owningName], ['DmeOptionSet', 'Shade']);
checkTrue('nor has it a name property', !('name' in nodeById.get(shadeList)));
checkEqual('a code that ends in a space', nodeById.get(`${shadeList}/code/1:dark%20`).name, 'dark ');
checkEqual('the empty code', nodeById.get(`${shadeList}/code/2:`).carriedProperties.valueIsEmptyString, true);
checkTrue('has no name', !('name' in nodeById.get(`${shadeList}/code/2:`)));
checkEqual('an attribute', nodeById.get(`note:type/${libraryNamespace}#LetterType/attr/1:kind`).carriedProperties.useAsWritten, 'required');
checkIncludes(
	'an attribute the document reaches',
	buildWith({ donorSchemaFileList: [], libraryFile: libraryFileWith({ personAttribute: kindAttribute }) }).err,
	'#PersonType/attr/1:kind, and it would get no occurrence',
);
checkEqual('a data type nothing reaches', nodeById.get(`note:dataType/${libraryNamespace}#ShortType`).carriedProperties.reachableFromRoot, false);

checkTrue(
	'a type that uses a group',
	edgeList.includes(`note:type/${libraryNamespace}#LetterType REFERENCES note:group/${libraryNamespace}#DateGroup`),
);
checkTrue(
	'an element that may stand for another',
	edgeList.includes(`note:element/${libraryNamespace}#Postcard REFERENCES note:element/${libraryNamespace}#Letter`),
);

// --------------------------------------------------
// OCCURRENCES AND ORDER

const occurrenceList = [...nodeById.values()].filter(({ role }) => role === 'DmeInstance');
checkEqual(
	'every place an element can stand',
	occurrenceList.map(({ structural }) => structural.path).sort(),
	['Note/Reader', 'Note/Reader/Shade', 'Note/Reader/StateCode', 'Note/Sender', 'Note/Sender/Shade', 'Note/Sender/StateCode'],
);
const statePlace = `${stateElement}/at/Note/Sender/StateCode`;
checkTrue('an element has its occurrences', edgeList.includes(`${stateElement} HAS_INSTANCE ${statePlace}`));
checkTrue('a place has its parts', edgeList.includes(`${noteType}/el/1:Sender/at/Note/Sender HAS_CHILD ${statePlace}`));
checkEqual('the order of a sequence counts', sequenceGroups[`${noteType}#elements`].orderSemantics, 'normative');
checkEqual('that of a choice doesn\'t', sequenceGroups[`${person}#elements`], {
	members: [stateElement, `${person}/el/2:Shade`],
	orderSemantics: 'document',
});
checkTrue('no node is made without its parent', [...nodeById.values()].every(({ structural: { parentId } }) => parentId === 'note:root' || nodeById.has(parentId)));

finish();
