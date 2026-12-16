'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownLinkCount = 10;

const cypher = `
	MATCH (a)-[r]->(b) WHERE r.mappingSource = 'bridge-debug'
	WITH a, r, b ORDER BY a.stableId, type(r), b.stableId
	WITH collect(a.stableId + ' ' + type(r) + ' ' + b.stableId) AS linkList
	RETURN size(linkList) AS linkCount, linkList[0..${shownLinkCount}] AS shownLinkList`;

// No link was chosen by a judge that only serves tests.
const testJudge = ({ graphHandle }, callback) => {
	graphHandle.runQuery({ cypher, readOnly: true }, (err, result) => {
		if (err) {
			callback(`${moduleName}: ${err}`);
			return;
		}
		const [{ linkCount, shownLinkList }] = result.rowList;
		callback('', {
			reasonList: linkCount === 0 ? [] : [`${linkCount} links are a test judge's: ${shownLinkList.join('; ')}`],
		});
	});
};

module.exports = testJudge;
