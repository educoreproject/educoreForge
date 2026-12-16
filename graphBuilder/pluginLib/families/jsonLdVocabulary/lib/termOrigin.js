'use strict';

const prefixOf = (termId) => termId.split(':')[0];

// Whose a term is. A vocabulary may own only some terms of a prefix, so those are listed one by one.
const makeTermOrigin = ({ nativePrefixList, nativeTermIdList, correspondencePrefixList }) => ({
	isNative: (termId) => nativePrefixList.includes(prefixOf(termId)) || nativeTermIdList.includes(termId),
	isCorrespondence: (termId) => correspondencePrefixList.includes(prefixOf(termId)),
});

module.exports = { makeTermOrigin, prefixOf };
