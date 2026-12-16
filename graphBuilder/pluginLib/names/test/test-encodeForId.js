'use strict';

const encodeForId = require('../encodeForId');
const { checkEqual, finish } = require('../../../test/testKit');

checkEqual('what stays', encodeForId('aZ09@_$.:-'), 'aZ09@_$.:-');
checkEqual('what encodeURIComponent leaves', encodeForId("!'()*"), '%21%27%28%29%2A');
checkEqual('a space, a slash and a percent sign', encodeForId('a /%'), 'a%20%2F%25');
checkEqual('letters beyond ASCII', encodeForId('é😀'), '%C3%A9%F0%9F%98%80');
checkEqual('a number', encodeForId(5), '5');

finish();
