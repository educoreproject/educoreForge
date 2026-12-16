'use strict';

const { parseXmlTree } = require('../parseXmlTree');
const { checkEqual, checkIncludes, finish } = require('../../../../../../test/testKit');

const xmlText = `<?xml version="1.0"?>
<!-- before -->
<a one="1" x:two="">
	<!-- in -->
	<b>R&amp;D,  kept <![CDATA[<as>]]> it is
</b>
</a>
<!--after-->`;

const { err, root, commentBeforeRootList, commentAfterRootList } = parseXmlTree({ xmlText });

checkEqual('no error', err, '');
checkEqual('attributes', { ...root.attributes }, { one: '1', 'x:two': '' });
checkEqual('text as it is written', root.children[0].text, 'R&D,  kept <as> it is\n');
checkEqual('line', root.children[0].line, 5);
checkEqual('a comment inside', root.commentList, [{ beforeChildIndex: 0, text: ' in ' }]);
checkEqual('comments outside', [commentBeforeRootList, commentAfterRootList], [[' before '], ['after']]);

checkIncludes('a tag left open', parseXmlTree({ xmlText: '<a>\n<b>\n</a>' }).err, 'line 3');
checkEqual('nothing in it', parseXmlTree({ xmlText: '<!-- only -->' }).err, 'no element in it');

finish();
