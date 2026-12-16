'use strict';

// The statements, as the parts of their keys. Both sides write them with these, so that the same
// fact gets the same key:
//
//     entity|<entity>|declared
//     element|<entity>|<category>|<name>|declared              …|etlTemplate|<column>|Y
//     element|<entity>|<category>|<name>|<property>|<text>     …|option|<code>|<name>
//     item|<kind>|<identity>|declared                          …|partOf|<locator>|<identity>
//     item|<kind>|<identity>|<field>|<value>                   …|reference|<locator>|<kind>|<identity>
//     optionSet|<name>|declared                                …|<option name>|<field>|<text>

const entityParts = ({ entityName }) => ['entity', entityName];
const elementParts = ({ entityName, category, elementName }) => ['element', entityName, category || '', elementName];
const itemParts = ({ supportKind, identityList }) => ['item', supportKind, identityList.join('/')];
const optionSetParts = ({ optionSetName }) => ['optionSet', optionSetName];

// The graph has lists and objects as JSON text, and the file has them as they are.
const asText = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

module.exports = { entityParts, elementParts, itemParts, optionSetParts, asText };
