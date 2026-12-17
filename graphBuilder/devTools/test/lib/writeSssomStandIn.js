'use strict';

// A stand-in for sssom-py in the tests that make the synthetic sample: `validate` passes and `parse` keeps every
// row. The sample's rows do not depend on sssom-py's verdict, and the suite must not need a Python install;
// the committed sample is made with the real program (README_syntheticHubSample.md).

const fs = require('fs');
const path = require('path');

const writeSssomStandIn = ({ folder }) => {
	const programPath = path.join(folder, 'sssomStandIn.sh');
	fs.writeFileSync(programPath, '#!/bin/sh\nif [ "$1" = parse ]; then cp "$2" "$4"; fi\nexit 0\n', { mode: 0o755 });
	return programPath;
};

module.exports = { writeSssomStandIn };
