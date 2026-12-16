'use strict';

const { definitionDigest } = require('../definitionDigest');
const { checkEqual, checkTrue, finish } = require('../../../../../test/testKit');

const note = { name: 'Note', documentPosition: 4, elements: [{ name: 'Text', documentation: 'A text' }] };
const noteDigest = definitionDigest(note);

// shasum -a 256 of {"elements":[{"documentation":"A text","name":"Text"}],"name":"Note"}
checkEqual('the digest itself', noteDigest, '38f883b42fc2120534b7f31a82af258c8dccb9696233b5ce7d8a0c96d0a5cc9a');
checkEqual('elsewhere in the file', definitionDigest({ ...note, documentPosition: 9 }), noteDigest);
checkEqual('spaces around a text', definitionDigest({ ...note, name: ' Note\n' }), noteDigest);
checkEqual('another order of fields', definitionDigest({ elements: note.elements, name: 'Note' }), noteDigest);
checkTrue('another text', definitionDigest({ ...note, name: 'Notes' }) !== noteDigest);

finish();
