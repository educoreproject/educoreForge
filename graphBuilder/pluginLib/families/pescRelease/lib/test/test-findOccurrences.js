'use strict';

const { findOccurrences } = require('../findOccurrences');
const { makeReferenceResolver } = require('../references/makeReferenceResolver');
const { schemaFileFrom } = require('./schemaFileFrom');
const { checkEqual, finish } = require('../../../../../test/testKit');

const coreNamespace = 'urn:org:pesc:core:Core:v1.0.0';
const messageNamespace = 'urn:org:pesc:message:Order:v1.0.0';
const typeOf = (name, elementText) => `<xs:complexType name="${name}"><xs:sequence>${elementText}</xs:sequence></xs:complexType>`;
const extensionOf = (name, base, elementText) => `<xs:complexType name="${name}"><xs:complexContent><xs:extension base="${base}">
	<xs:sequence>${elementText}</xs:sequence></xs:extension></xs:complexContent></xs:complexType>`;

const findIn = ({ messageText, coreText = '' }) =>
	findOccurrences(
		makeReferenceResolver({
			schemaFileList: [
				schemaFileFrom({ fileName: 'core.xsd', namespace: coreNamespace, definitionText: coreText }),
				schemaFileFrom({
					fileName: 'order.xsd',
					namespace: messageNamespace,
					extraAttributeText: `xmlns:core="${coreNamespace}"`,
					definitionText: `<xs:element name="Order" type="OrderType"/>${messageText}`,
				}),
			],
		}),
	);
const pathsIn = (request) =>
	findIn(request).occurrenceList.map(({ nameList, reachableVia, xsiTypeName }) =>
		[nameList.join('/'), reachableVia, ...(xsiTypeName ? [xsiTypeName] : [])].join(' '),
	);

// --------------------------------------------------
// CONTENT: NESTED CHOICES, A GROUP, A TYPE WITHOUT A NAME, A WILDCARD

const contentRequest = {
	messageText: typeOf(
		'OrderType',
		`<xs:choice><xs:element name="Buyer" type="core:PersonType"/></xs:choice><xs:group ref="core:NoteGroup"/>
		<xs:element name="Line"><xs:complexType><xs:sequence><xs:element name="Count" type="xs:int"/></xs:sequence></xs:complexType></xs:element>
		<xs:any/>`,
	),
	coreText: `<xs:element name="Loose" type="PersonType"/>${typeOf('PersonType', '<xs:element name="Name" type="xs:string"/>')}
		${typeOf('UnusedType', '<xs:element name="Never"/>')}
		<xs:group name="NoteGroup"><xs:sequence><xs:element name="Note"/></xs:sequence></xs:group>`,
};
checkEqual('in document order', pathsIn(contentRequest), [
	'Order/Buyer content',
	'Order/Buyer/Name content',
	'Order/Note content',
	'Order/Line content',
	'Order/Line/Count content',
]);
const { occurrenceList, reachedDefinitionIds } = findIn(contentRequest);
checkEqual('definitions reached', [...reachedDefinitionIds].sort(), [
	`group/${coreNamespace}#NoteGroup`,
	`type/${coreNamespace}#PersonType`,
	`type/${messageNamespace}#OrderType`,
]);
checkEqual('an occurrence', occurrenceList[4], {
	idInRelease: `type/${messageNamespace}#OrderType/el/2:Line/anon/el/1:Count/at/Order/Line/Count`,
	declarationId: `type/${messageNamespace}#OrderType/el/2:Line/anon/el/1:Count`,
	nameList: ['Order', 'Line', 'Count'],
	parentId: `type/${messageNamespace}#OrderType/el/2:Line/at/Order/Line`,
	reachableVia: 'content',
	xsiTypeName: null,
});
checkEqual('the topmost hang on the root element', occurrenceList[0].parentId, `element/${messageNamespace}#Order`);

// --------------------------------------------------
// BASES, AND TYPES THAT EXTEND

const payment = typeOf('PaymentType', '<xs:element name="Sum"/>');
const card = extensionOf('CardType', 'PaymentType', '<xs:element name="Issuer"/>');
const goldCard = extensionOf('GoldCardType', 'CardType', '<xs:element name="Limit"/>');

checkEqual(
	'a base comes first, and what is below it is content',
	pathsIn({
		messageText: `${extensionOf('OrderType', 'BasicType', '<xs:element name="Own"/>')}
			${typeOf('BasicType', '<xs:element name="Part" type="PartType"/>')}${typeOf('PartType', '<xs:element name="Size"/>')}`,
	}),
	['Order/Part base', 'Order/Part/Size content', 'Order/Own content'],
);
checkEqual(
	'extensions, and theirs, named with xsi:type',
	pathsIn({ messageText: typeOf('OrderType', '<xs:element name="Pay" type="PaymentType"/>') + payment + card + goldCard }),
	['Order/Pay content', 'Order/Pay/Sum content', 'Order/Pay/Issuer xsiType CardType', 'Order/Pay/Limit xsiType GoldCardType'],
);
checkEqual(
	'not an extension that an element has by itself',
	pathsIn({
		messageText:
			typeOf('OrderType', '<xs:element name="Pay" type="PaymentType"/><xs:element name="Card" type="CardType"/>') + payment + card,
	}),
	['Order/Pay content', 'Order/Pay/Sum content', 'Order/Card content', 'Order/Card/Sum base', 'Order/Card/Issuer content'],
);

// --------------------------------------------------
// A TYPE INSIDE ITSELF

checkEqual(
	'it is entered once',
	pathsIn({
		messageText:
			typeOf('OrderType', '<xs:element name="Box" type="BoxType"/>') +
			typeOf('BoxType', '<xs:element name="Inner" type="BoxType"/><xs:element name="Lid"/>'),
	}),
	['Order/Box content', 'Order/Box/Inner content', 'Order/Box/Lid content'],
);

finish();
