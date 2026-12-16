'use strict';

const { findFault } = require('../../../frameworkLib/validators/lib/findFault');
const { validateBlock } = require('../../../frameworkLib/validators/lib/validateBlock');

// Asks the validators about every block. The store asks them again when it saves; here it is so that a wrong block is
// found before a vector is paid for.
const checkBlocks = ({ baseBlock, layerBlockList }) => ({
	faultList: [baseBlock, ...layerBlockList]
		.map(({ subject, blockType, blockBuffer }) => findFault({ what: subject, validate: validateBlock, request: { blockType, blockBuffer } }))
		.filter(Boolean),
});

module.exports = { checkBlocks };
