'use strict';

// One row of downloads.json, in the old tool's format (educoreStandardDownloads/2), so the website reads it unchanged.
//
//     downloadEntryOf({ standard, offeredRow, facetName, hold, roundTripRow, sourceUrlRecord, madeZip })  ->  entry
//     downloadsManifestOf({ graphName, graphContractSha256, generatedDate, entryList })  ->  the file's content
//
// standard is promotion's: standardKey, sourceName, standardFamily, version. hold is the standard's licence hold when it
// names this facet (then there is no file, and madeZip is absent). roundTripRow is promotion's roundTripList row.
//
// contentGapTotal: the old verdict counted a statement that came back in other words as a content gap; the new one counts
// it as lost. The website still shows the column, so it is written as 0, and the format's page says why.

const crypto = require('crypto');

const { facetTitleOf, fillText } = require('./readmeText');

const manifestFormat = 'educoreStandardDownloads/2';

const roundTripOf = ({ facetName, roundTripRow }) => {
	if (facetName !== 'graph') {
		return null;
	}
	const { inventedTotal, lostTotal, explicitlyOmittedTotal, roundTripClean } = roundTripRow;
	return { inventedTotal, lostTotal, contentGapTotal: 0, explicitlyOmittedTotal, roundTripClean };
};

const fileFactsOf = ({ standardKey, facetName, madeZip }) =>
	madeZip
		? {
				fileName: `${standardKey}-${facetName}.zip`,
				byteSize: madeZip.zipBuffer.length,
				sha256: crypto.createHash('sha256').update(madeZip.zipBuffer).digest('hex'),
			}
		: { fileName: null, byteSize: null, sha256: null };

const downloadEntryOf = ({ standard, offeredRow, facetName, hold, roundTripRow, sourceUrlRecord, madeZip }) => {
	const { standardKey, sourceName, standardFamily, version } = standard;
	const { manifestDescriptionText } = facetTitleOf(facetName);
	return {
		...{ downloadId: `${standardKey}-${facetName}`, family: standardFamily, group: offeredRow.groupName },
		...{ standardKey, standardName: sourceName, version, facet: facetName },
		...fileFactsOf({ standardKey, facetName, madeZip }),
		roundTrip: roundTripOf({ facetName, roundTripRow }),
		description: fillText(manifestDescriptionText, { descriptionText: offeredRow.descriptionText }).text,
		available: !hold,
		unavailableReason: hold ? hold.unavailableReason : null,
		...{ sourceUrl: sourceUrlRecord.sourceUrl, sourceUrlRelation: sourceUrlRecord.sourceUrlRelation },
		...{ sourceUrlRelationText: sourceUrlRecord.sourceUrlRelationText, sourceUrlPage: sourceUrlRecord.sourceUrlPage },
		sourceUrlNote: sourceUrlRecord.sourceUrlNote,
	};
};

const byUtf8 = (a, b) => Buffer.compare(Buffer.from(a.downloadId, 'utf8'), Buffer.from(b.downloadId, 'utf8'));

const downloadsManifestOf = ({ graphName, graphContractSha256, generatedDate, entryList }) => ({
	...{ manifestFormat, graphName, graphContractSha256, generatedAt: generatedDate },
	entryList: [...entryList].sort(byUtf8),
});

module.exports = { downloadEntryOf, downloadsManifestOf, manifestFormat };
