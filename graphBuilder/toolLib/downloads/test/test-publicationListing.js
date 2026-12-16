'use strict';

// publicationDownloads.json on made-up files. The whole listing of 783aef40 equals the old one but for the 14 sets' sums
// (comparePublications); here, the refusals.

const { publicationListingOf } = require('../lib/publications/publicationListing');
const { checkEqual, checkIncludes, finish } = require('../../../test/testKit');

const factOf = (relativePath) => ({ relativePath, byteSize: 3, sha256: 'ab' });
const request = {
	...{ graphName: 'DEMO_madeUp', publicLabel: 'made-up', manifestId: 'm1', generatedAt: '2026-12-16' },
	fileFactList: [factOf('mappingLayers/layer/made/v1/set.sssom.tsv'), factOf('hubCards/MadeHub/R1/cards.csv')],
	layerVersionList: [{ layerKey: 'made', versionTag: 'v1', layerTitle: 'Made', registrationStatus: 'Candidate' }],
	hubFileList: [{ hubSegment: 'MadeHub', hubReleaseSegment: 'R1', hubName: 'Made', hubVersion: 'R 1', cardCount: 2 }],
};

const { listing } = publicationListingOf(request);
checkEqual('the head', { ...listing, entryList: listing.entryList.length }, { manifestFormat: 'educorePublicationDownloads/1', graphName: 'DEMO_madeUp', publicLabel: 'made-up', manifestRefId: 'm1', generatedAt: '2026-12-16', entryList: 2 });
checkEqual('sorted by path, each with its facts', listing.entryList.map(({ relativePath, kind, layerTitle, registrationStatus, cardCount }) => [relativePath, kind, layerTitle, registrationStatus, cardCount]), [
	['hubCards/MadeHub/R1/cards.csv', 'hubCardsCsv', undefined, undefined, 2],
	['mappingLayers/layer/made/v1/set.sssom.tsv', 'mappingSet', 'Made', 'Candidate', undefined],
]);
checkIncludes('a file of no kind is refused', publicationListingOf({ ...request, fileFactList: [factOf('mappingLayers/stray.txt')] }).error, 'is of no kind');
checkIncludes('a layer version not rendered is refused', publicationListingOf({ ...request, layerVersionList: [] }).error, 'which was not rendered');
checkIncludes('a hub release not rendered is refused', publicationListingOf({ ...request, hubFileList: [] }).error, 'which was not rendered');
checkIncludes('no public label is refused', publicationListingOf({ ...request, publicLabel: null }).error, 'needs publicLabel');

finish();
