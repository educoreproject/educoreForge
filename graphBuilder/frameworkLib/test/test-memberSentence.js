'use strict';

// The expected sentences have the form of the gold manifest's own.

const { memberSentence } = require('../memberSentence');
const { checkEqual, finish } = require('../../test/testKit');

const recipeName = 'theRecipe';

checkEqual(
	'a base',
	memberSentence({ blockType: 'standardBase', subject: 'a@1_0_base', recipeName }),
	"standardBase schema block for a@1_0_base, forged by recipe 'theRecipe'",
);
checkEqual(
	'a layer',
	memberSentence({
		blockType: 'layer',
		subject: 'a@1_0_layer_extra@2_0',
		recipeName,
		header: { standardKey: 'a', layerKey: 'extra', layerVersion: '2.0' },
	}),
	"layer schema block for a@1_0_layer_extra@2_0 (layer 'extra' version 2.0 of a), forged by recipe 'theRecipe'",
);
checkEqual(
	'a relationship',
	memberSentence({ blockType: 'relationship', subject: 'a@1_0_rel_b@3_close', recipeName, bridgeName: 'bToA' }),
	"relationship schema block for a@1_0_rel_b@3_close, bridged by bridge 'bToA' from recipe 'theRecipe'",
);

finish();
