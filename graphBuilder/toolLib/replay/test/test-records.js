'use strict';

// The records of a made-up graph of two hubs and one standard. No Neo4j: what the graph would answer is
// typed by hand.

const { checkEqual, checkTrue, checkIncludes, finish } = require('../../../test/testKit');
const { makeSchemaView, schemaView } = require('../lib/writeRecords/schemaView');
const { makeManifestRecipe } = require('../lib/writeRecords/manifestRecipe');
const { makeStandardDefinitions } = require('../lib/writeRecords/standardDefinition');
const { buildAttestation } = require('../lib/writeRecords/buildAttestation');
const { judgeRuns } = require('../lib/writeRecords/usagePattern');
const { judgeTrust } = require('../lib/writeRecords/passport');

const find = ({ nodeList }, stableId) => nodeList.find(({ recordRef }) => recordRef.propertyValue === stableId);
const valuesOf = (made, stableId) => find(made, stableId).propertyByName;

// --------------------------------------------------
// SchemaView

const profileWith = (...tierList) => JSON.stringify({ fieldList: [{ fieldName: 'one', tierList }] });
const hubA = { hubName: 'OAK', slotProfile: profileWith('property', 'value'), descriptionBySlot: { DOMAIN: 'its own words' } };
const hubB = { hubName: 'ELM', slotProfile: profileWith('property', 'value', 'term'), descriptionBySlot: {} };

const noHub = makeSchemaView({ hubList: [] });
const oneHub = makeSchemaView({ hubList: [hubA] });
const twoHubs = makeSchemaView({ hubList: [hubA, hubB] });
const added = (made) => made.nodeList.length - noHub.nodeList.length;

checkEqual('without a hub: the fixed words and the root', noHub.nodeList.length, 398);
checkEqual('a hub without term cards adds five', added(oneHub), 5);
checkEqual('one with them adds six, and the link from card to card', added(twoHubs), 12);
checkEqual('one edge for each word', twoHubs.edgeList.length, twoHubs.nodeList.length - 1);
checkEqual("the hub's own sentence", valuesOf(twoHubs, 'schemaView:edgeType:HAS_OAK_DOMAIN').description, 'its own words');
checkIncludes('the usual sentence', valuesOf(twoHubs, 'schemaView:edgeType:HAS_ELM_RANGE').description, "in the ELM hub");
checkEqual('no name twice', new Set(twoHubs.nodeList.map(({ recordRef }) => recordRef.propertyValue)).size, twoHubs.nodeList.length);

const fakeHandle = {
	runQuery: (request, callback) => callback('', { rowList: [{ hubName: 'OAK', slotProfile: hubA.slotProfile, standardKey: 'oak' }] }),
};
schemaView({ graphHandle: fakeHandle, callPlugin: (request, callback) => callback(`no ${request.pluginName}`) }, (err) =>
	checkIncludes('a plugin that fails stops it', err, 'no oak'),
);

// --------------------------------------------------
// ManifestRecipe and RecipeBlock

const idA = 'a1';
const idB = 'b1';
const idR = 'r1';
const member = (schemaBlockRefId, blockType, subject, position, description) => ({
	...{ schemaBlockRefId, blockType, subject, position, description },
	requiredSchemaBlockRefIdList: blockType === 'standardBase' ? undefined : [idA, idB],
});
const manifest = {
	...{ manifestId: 'm3', name: 'three', description: 'the third', recipeName: 'r', recipeHash: 'h', recipeFileName: '', createdAt: 'now' },
	basedOnManifestId: 'm2',
	memberList: [
		member(idA, 'standardBase', 'oak@1_base', 0, "standardBase schema block for oak@1_base, forged by recipe 'r'"),
		member(idB, 'standardBase', 'elm@2_base', 1, "standardBase schema block for elm@2_base, REUSED (not forged) by recipe 'r'"),
		member(idR, 'relationship', 'oak@1_rel_elm@2_close', 2, "relationship schema block for oak@1_rel_elm@2_close, bridged by bridge 'b' from recipe 'r'"),
	],
};
const headerByBlockId = new Map([
	[idA, { blockType: 'standardBase', standardKey: 'oak', version: '1' }],
	[idB, { blockType: 'standardBase', standardKey: 'elm', version: '2' }],
	[idR, { blockType: 'relationship', pairA: 'oak', pairAVersion: '1', pairB: 'elm', pairBVersion: '2' }],
]);
// m1 and m2 name each other
const manifestList = [manifest, { ...manifest, manifestId: 'm2', basedOnManifestId: 'm1' }, { ...manifest, manifestId: 'm1', basedOnManifestId: 'm2' }];
const recipes = makeManifestRecipe({ manifest, manifestList, headerByBlockId });

checkEqual('three manifests and three blocks', recipes.nodeList.length, 6);
checkEqual('a circle ends', recipes.edgeList.filter(({ edgeType }) => edgeType === 'BASED_ON').length, 2);
checkEqual('only one is this graph', recipes.nodeList.filter(({ propertyByName }) => propertyByName.isRootOfThisGraph).length, 1);
checkEqual('no recipe file', valuesOf(recipes, 'manifestRecipe:m3').recipeFileName, 'none');
checkEqual('where each sentence is from', [idA, idB, idR].map((id) => valuesOf(recipes, `recipeBlock:${id}`).purposeSource), [
	...['mechanical:forged', 'mechanical:reused', 'mechanical:bridged'],
]);
const { pairA, pairAVersion, pairB, pairBVersion, version } = valuesOf(recipes, `recipeBlock:${idR}`);
checkEqual('the pair', [pairA, pairAVersion, pairB, pairBVersion, version], ['oak', '1', 'elm', '2', '1']);
checkTrue('a base has no pair', !('pairA' in valuesOf(recipes, `recipeBlock:${idA}`)));

const noParent = makeManifestRecipe({ manifest, manifestList: [manifest], headerByBlockId });
checkEqual('a parent that is gone ends the line', noParent.edgeList.filter(({ edgeType }) => edgeType === 'BASED_ON'), []);

// --------------------------------------------------
// StandardDefinition

const root = { stableId: 'oak:root', _source: 'Oak', standardKey: 'oak', version: '1', publishedVersion: '1', sourceUrl: null };
const match = (stableId, edgeType, hubName) => ({ ...{ sourceName: 'Oak', stableId, edgeType, hubName }, mappingKind: 'inferred', mappingSource: 'b' });
const definitionRequest = {
	rootList: [{ stableId: 'oak:root', sourceName: 'Oak' }],
	rootPropertyList: [root],
	roleCountList: [{ sourceName: 'Oak', role: 'DmeProperty', nodeCount: 7 }, { sourceName: 'Elm', role: 'DmeClass', nodeCount: 3 }],
	matchRowList: [match('p1', 'EXACT_MATCH', 'OAK'), match('p1', 'EXACT_MATCH', 'ELM'), match('p2', 'CLOSE_MATCH', 'ELM')],
	hubNameList: ['OAK', 'ELM'],
};
const definition = valuesOf(makeStandardDefinitions(definitionRequest), 'standardDefinition:Oak');
checkEqual('counts', [definition.propertyCount, definition.classCount, definition.optionValueCount], [7, 0, 0]);
checkEqual('a node counts once', [definition.exactMappedProperties, definition.closeMappedProperties], [1, 1]);
checkEqual('by hub', definition.mappedPropertyCountByHub, '{"ELM":{"exactMappedProperties":1,"closeMappedProperties":1},"OAK":{"exactMappedProperties":1,"closeMappedProperties":0}}');
checkEqual('edge types', definition.mappingEdgeTypes, ['CLOSE_MATCH', 'EXACT_MATCH']);
checkTrue('no value, no field', !('sourceUrl' in definition) && !('versionNote' in definition));
checkEqual('the versions agree', definition.versionDisagreement, false);

const oneHubMade = valuesOf(makeStandardDefinitions({ ...definitionRequest, hubNameList: ['ELM'] }), 'standardDefinition:Oak');
checkTrue('one hub needs no table', !('mappedPropertyCountByHub' in oneHubMade));
const newer = valuesOf(makeStandardDefinitions({ ...definitionRequest, rootPropertyList: [{ ...root, publishedVersion: '2' }] }), 'standardDefinition:Oak');
checkIncludes('they disagree', newer.versionDisagreement && newer.versionNote, "'2'");

// --------------------------------------------------
// BuildAttestation, and what the example queries and the links say

const loaded = { nodeCount: 10, edgeCount: 12, leftOutCount: 0, leftOutList: [], embeddingDims: 4, embeddingModelVersion: 'm' };
const verdicts = (request) => Object.fromEntries(buildAttestation({ loaded: request }).nodeList.map(({ propertyByName }) => [propertyByName.gate, propertyByName.verdict]));
checkEqual('all is there', verdicts(loaded), {
	...{ embeddingCoverage: 'pass', fidelity: 'notRun', forgeCensus: 'pass', goldEvalCheck: 'notRun', roundTrip: 'notRun' },
});
const lessLoaded = { ...loaded, embeddingDims: undefined, leftOutCount: 2, leftOutList: [{ subject: 's', count: 2 }] };
const { embeddingCoverage, forgeCensus } = verdicts(lessLoaded);
checkEqual('no vectors, and links left out', [embeddingCoverage, forgeCensus], ['notRun', 'passWithAllowedLoss']);

const ran = (rowCount, entryCount, zeroRowMeaning) => ({ patternName: 'q', rowCount, entryCount, zeroRowMeaning });
checkEqual('rows', judgeRuns({ ranList: [ran(3, 1, 'defect')] }).verdict, 'pass');
checkEqual('no rows, and there should be', judgeRuns({ ranList: [ran(0, 1, 'defect')] }).verdict, 'fail');
checkEqual('no rows, and nothing to find', judgeRuns({ ranList: [ran(0, 0, 'defect')] }).verdict, 'pass');

const link = (mappingSource, tierCount) => ({ edgeType: 'CLOSE_MATCH', mappingKind: 'inferred', mappingSource, tierCount });
checkEqual('no links', judgeTrust([]).trustBasis, 'noMeaningBearingEdges');
checkEqual('real links', judgeTrust([link('a judge', 5)]).trustworthyForMeaning, true);
const { trustBasis, trustworthyForMeaning } = judgeTrust([link('a judge', 5), link('bridge-debug', 1)]);
checkEqual('one link from the test judge is enough', [trustBasis, trustworthyForMeaning], ['invalidDebugPresent', false]);

finish();
