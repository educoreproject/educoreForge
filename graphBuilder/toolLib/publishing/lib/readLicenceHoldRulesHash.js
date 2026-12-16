'use strict';

// The website answers a withheld standard's addresses with 451, from its own copy of the licence holds.
// Each publish says which list it was made beside: the sha256 of the raw bytes of the downloads tool's
// rules file, so the two copies can be compared. When the file is not there, it says that instead; the
// publish itself does not depend on it.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { attempt } = require('../../../frameworkLib/stores/lib/attempt');
const { licenceHoldRulesPath } = require('../publishingRules.json');

const rulesFilePath = path.join(__dirname, '..', licenceHoldRulesPath);

// gives { rulesFilePath, sha256 } or { rulesFilePath, absent: true }
const readLicenceHoldRulesHash = (callback) => {
	if (!fs.existsSync(rulesFilePath)) {
		callback('', { rulesFilePath, absent: true });
		return;
	}
	attempt({ doing: `reading ${rulesFilePath}`, work: () => fs.readFileSync(rulesFilePath) }, (err, rulesBuffer) => {
		callback(err, err ? undefined : { rulesFilePath, sha256: crypto.createHash('sha256').update(rulesBuffer).digest('hex') });
	});
};

module.exports = { readLicenceHoldRulesHash };
