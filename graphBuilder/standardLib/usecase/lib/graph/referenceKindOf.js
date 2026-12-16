'use strict';

// What a citation cites: referenceKindOf({ kind, linkageStatus }) gives element, standardWholesale,
// orphan, intermediate, artifact or subject. An orphan is written as an element that no standard has.

const referenceKindOf = ({ kind, linkageStatus }) => {
	if (kind === 'standard-wholesale') {
		return 'standardWholesale';
	}
	return kind === 'element' && linkageStatus === 'orphan' ? 'orphan' : kind;
};

module.exports = { referenceKindOf };
