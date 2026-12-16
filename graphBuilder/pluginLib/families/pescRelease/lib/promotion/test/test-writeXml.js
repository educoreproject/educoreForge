'use strict';

const { writeTag, writeComment } = require('../writeXml');
const { checkEqual, finish } = require('../../../../../../test/testKit');

checkEqual('an empty tag', writeTag({ tag: 'a' }), '<a/>');
checkEqual('an absent attribute', writeTag({ tag: 'a', attributes: { b: undefined, c: null, d: '' } }), '<a d=""/>');
checkEqual('what an XML reader would change', writeTag({ tag: 'a', attributes: { b: '"&<\n\r\t' } }), '<a b="&quot;&amp;&lt;&#10;&#13;&#9;"/>');
checkEqual('tags in it', writeTag({ tag: 'a', inner: writeTag({ tag: 'b' }) }), '<a><b/></a>');
checkEqual('a comment is as it was', writeComment(' a & b '), '<!-- a & b -->');

finish();
