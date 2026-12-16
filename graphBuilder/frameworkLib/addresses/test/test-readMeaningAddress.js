'use strict';

const { readMeaningAddress } = require('../readMeaningAddress');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const signature = '00030f30caa2ce1c12011d5172e6a719d8781d83d9629e087dbec333081e16c7';

checkEqual(
	'a CEDS card address is read into its parts',
	readMeaningAddress({ address: `https://w3id.org/EDUcore/CEDStandards/hub/14.0.0.0/${signature}` }),
	{ error: '', hubSegment: 'CEDStandards', hubReleaseSegment: '14.0.0.0', addressSignature: signature },
);
checkEqual(
	'the short form is read the same way',
	readMeaningAddress({ address: 'edc:CTDL/hub/Release_20260927/abc' }).hubReleaseSegment,
	'Release_20260927',
);
checkEqual(
	'an escaped signature is decoded',
	readMeaningAddress({ address: 'edc:CTDL/hub/R1/a%20b' }).addressSignature,
	'a b',
);
checkEqual(
	'a hub definition address reads as a meaning too, so a card is known by its label, not by its address',
	readMeaningAddress({ address: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS' }).error,
	'',
);
checkIncludes(
	'a path of five parts is not a meaning',
	readMeaningAddress({ address: 'https://w3id.org/EDUcore/CEDStandards/hub/hubDefinition/CEDS/x' }).error,
	'is not a meaning address',
);
checkIncludes(
	'a reserved word is refused',
	readMeaningAddress({ address: 'edc:layer/hub/R1/abc' }).error,
	'layer is a reserved word',
);
checkIncludes(
	'an escaped plain letter is not the one right spelling',
	readMeaningAddress({ address: 'edc:CTDL/hub/R1/a%41' }).error,
	'one right spelling',
);
checkIncludes('a lower-case escape is refused', readMeaningAddress({ address: 'edc:CTDL/hub/R1/a%2fb' }).error, 'is not a meaning address');
checkIncludes(
	'an address under another start is refused',
	readMeaningAddress({ address: 'https://w3id.org/CEDStandards/hub/14/abc' }).error,
	'is not a meaning address',
);
checkIncludes('a value that is not text is refused', readMeaningAddress({ address: undefined }).error, 'is not a meaning address');

finish();
