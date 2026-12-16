'use strict';

const { describePaths } = require('../describePaths');
const { checkEqual, finish } = require('../../../../../../test/testKit');

const placeOf = (contextPath, reachableVia = 'content') => ({ nameList: contextPath.split('/'), reachableVia });

const described = describePaths({
	occurrenceList: [
		placeOf('Note/Sender/Home/City', 'xsiType'),
		placeOf('Note/Sender/Home/Old/City'),
		placeOf('Note/Sender/Home/New/City'),
		placeOf('Note/Reader/City'),
	],
});

checkEqual('the sections, sorted', described.occurrenceSectionList, ['Note/Reader/City', 'Note/Sender/Home']);
checkEqual('two samples of a section at most, in the order found', described.contextPathSampleList.length, 3);
checkEqual('the first place is the context', described.contextText, described.contextPathSampleList[0]);
checkEqual('every place is counted', described.contextPathCount, 4);
checkEqual('each way once, in a fixed order', described.reachableVia, ['content', 'xsiType']);

finish();
