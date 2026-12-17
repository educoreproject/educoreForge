'use strict';

// SIBLING CODE, ON PURPOSE. The educore website answers these addresses (educore/system/code/server/lib/edc-resolver/).
// A spelling written here is for ever.

// The two public addresses of a published manifest: by the label a person chose, and by its content.

const { manifestAddressStart, manifestByContentAddressStart } = require('./addressPrefixes.json');

const writeManifestAddress = ({ publicLabel }) => `${manifestAddressStart}${publicLabel}`;

const writeManifestByContentAddress = ({ manifestId }) => `${manifestByContentAddressStart}${manifestId}`;

module.exports = { writeManifestAddress, writeManifestByContentAddress };
