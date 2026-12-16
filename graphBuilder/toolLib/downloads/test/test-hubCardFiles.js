'use strict';

const { hubCardFilesOf } = require('../lib/publications/hubCardFiles');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

// Made-up cards of a made-up hub.
const addressOf = (signature) => `https://w3id.org/EDUcore/MadeUpHub/hub/R1/${signature}`;
const cardList = [
	{ uri: addressOf('bb'), hubName: 'MadeUp', hubVersion: 'R 1', referenceTier: 'property', domainId: 'x:Pet', domainName: 'Pet', propertyKey: 'x:says', propertyName: 'Says', rangeClassNameList: ['Sound', 'Noise'], propertyDefinition: 'What it says, "loudly", or not' },
	{ uri: addressOf('aa'), hubName: 'MadeUp', hubVersion: 'R 1', referenceTier: 'value', valueKey: 'meow', valueName: 'Meow', valueDefinition: 'A cat\'s word', propertyDefinition: 'not this one' },
];

const hubList = [{ standardKey: 'madeuphub', cardList }];
const made = hubCardFilesOf({ hubList, heldStandardKeyList: [] });
checkEqual('one release', made.hubFileList.map(({ standardKey, hubSegment, hubReleaseSegment, hubName, hubVersion, cardCount }) => [standardKey, hubSegment, hubReleaseSegment, hubName, hubVersion, cardCount]), [
	['madeuphub', 'MadeUpHub', 'R1', 'MadeUp', 'R 1', 2],
]);
checkEqual('the CSV, sorted by address, quoted where it must be, the first field with a value winning', made.hubFileList[0].csvText, [
	'meaningUri,referenceTier,domainId,domainName,propertyKey,propertyName,range,valueKey,valueName,termIri,termName,definition',
	`${addressOf('aa')},value,,,,,,meow,Meow,,,A cat's word`,
	`${addressOf('bb')},property,x:Pet,Pet,x:says,Says,Sound|Noise,,,,,"What it says, ""loudly"", or not"`,
	'',
].join('\r\n'));
const jsonLd = JSON.parse(made.hubFileList[0].jsonLdText);
checkEqual('the JSON-LD leaves empty cells out', jsonLd['@graph'][0], { '@id': addressOf('aa'), referenceTier: 'value', valueKey: 'meow', valueName: 'Meow', definition: 'A cat\'s word' });
checkEqual('and names the definition in SKOS', [jsonLd['@context'].definition, jsonLd['@context'].range], ['skos:definition', 'edcx:range']);

checkIncludes('a held hub is refused', hubCardFilesOf({ hubList, heldStandardKeyList: ['madeuphub'] }).fault, 'is held back');
checkIncludes('one release in two standards is refused', hubCardFilesOf({ hubList: [...hubList, { standardKey: 'other', cardList }], heldStandardKeyList: [] }).fault, 'has cards in two standards');
checkIncludes('a card without a meaning address is refused', hubCardFilesOf({ hubList: [{ standardKey: 'madeuphub', cardList: [{ ...cardList[0], uri: 'https://example.org/x' }] }], heldStandardKeyList: [] }).fault, 'has no meaning address');
checkIncludes('no hubs is refused', hubCardFilesOf({ hubList: [], heldStandardKeyList: [] }).fault, 'no hub cards');

finish();
