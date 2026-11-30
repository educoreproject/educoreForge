#!/usr/bin/env node
'use strict';

// test-openapiForgeKit.js — lib/openapi-forge on a SYNTHETIC OpenAPI document and a synthetic bundle (family Toy), so what is
// proven here is the kit's own contract, independent of any one standard (the ctdl-family-forge test's form): the profile seam,
// one fixture per construct the design names (direct $ref, items $ref, oneOf / anyOf / allOf branch $ref, items-level oneOf, a
// direct enum and an enum inside an anyOf branch, x- extensions, required), the round trip over the harness graph double with its
// twins observed RED, and one refusal per declared refusal, each on a perturbed COPY of the fixture. The bundles' end-to-end
// proofs (real snapshots, measured counts) live in forges/<bundle>/test/. Writes only under os.tmpdir(); no Docker, no network.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = `
NAME
     ${moduleName} -- the OpenAPI kit (lib/openapi-forge): seam, constructs, round trip, refusals (no Docker)

SYNOPSIS
     node lib/openapi-forge/test/${moduleName}.js [-verbose] [-help]

DESCRIPTION
     Forges a synthetic OpenAPI 3 document through the framework with a synthetic bundle built on the kit, asserts how each
     construct is carried, round-trips it over the harness graph double (and observes the round trip RED on perturbed graphs),
     and forges perturbed copies to observe every walk, loader and profile refusal by name. Writes only under os.tmpdir().

EXIT STATUS
     0 every assertion passed;  1 otherwise.
`;

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const TREE_ROOT = path.join(__dirname, '..', '..', '..');
require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText });
const harness = require(path.join(TREE_ROOT, 'test', 'testLib', 'harness'))(moduleName);
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const { DME_ROLES, STANDARD_KIND, STANDARD_FAMILY } = require(path.join(TREE_ROOT, 'lib', 'vocabulary', 'vocabulary'));
const { MAPPING_INSTRUCTION_KEY_ORDER } = require(path.join(TREE_ROOT, 'lib', 'forge-framework', 'forgeDeclarationContract'));
const forgeFramework = require(path.join(TREE_ROOT, 'lib', 'forge-framework', 'forge-framework'));
const roundTripHarness = require(path.join(TREE_ROOT, 'lib', 'forge-framework', 'roundTripHarness', 'roundTripHarness'))();
const { validateOpenapiProfile } = require(path.join(__dirname, '..', 'openapiProfileContract'));
const openapiIdentity = require(path.join(__dirname, '..', 'openapiIdentity'));
const openapiHooksFactory = require(path.join(__dirname, '..', 'openapiHooks'));
const openapiRoundTripPairFactory = require(path.join(__dirname, '..', 'openapiRoundTripPair'));

// -----------------------------------------------------------------
// the synthetic bundle
// -----------------------------------------------------------------
const SOURCE_FILE_NAME = 'synth_oas.json';
const syntheticProfile = Object.freeze({
	profileNote: 'A synthetic OpenAPI profile for the kit test.',
	sourceLayout: 'referencedSingleFile',
	sourceFileName: SOURCE_FILE_NAME,
	sourceFormat: 'json',
	stableIdPrefix: 'synthapi:',
	rootStableId: 'synthapi:root',
	perStandardLabelByRole: { [DME_ROLES.CLASS]: 'SynthApiSchema', [DME_ROLES.PROPERTY]: 'SynthApiProperty', [DME_ROLES.OPTION_SET]: 'SynthApiEnum', [DME_ROLES.OPTION_VALUE]: 'SynthApiEnumValue' },
	schemaExclusionList: ['Envelope'],
	listValuedVendorExtensionNameList: [],
	enumMemberTextDeclarationList: [],
});
const STABLE_URI_PROPERTY_NAME = 'synthapiStableId';
const EMPTY_MAPPING_INSTRUCTION_VALUE_LIST = [{}, {}, [], STABLE_URI_PROPERTY_NAME];
const syntheticDeclaration = Object.freeze({
	standardKey: 'synthapi',
	standardSource: 'SynthApi',
	standardDisplayName: 'Synthetic OpenAPI standard (kit test)',
	standardKind: STANDARD_KIND.DATA_STANDARD,
	standardUsageTips: null,
	descriptionSource: 'each schema and property OpenAPI description, verbatim',
	nativeIdentifierPropertyName: null,
	standardFamily: STANDARD_FAMILY.TOY,
	releaseLabel: 'SynthApi',
	stableUriPropertyName: STABLE_URI_PROPERTY_NAME,
	stableIdPattern: openapiIdentity.stableIdPatternFor(syntheticProfile),
	rootStableIdFrom: 'declared',
	rootStableId: syntheticProfile.rootStableId,
	rootLabel: 'SynthApiRoot',
	parserVersion: '1',
	mappingInstruction: MAPPING_INSTRUCTION_KEY_ORDER.reduce((instruction, instructionPropertyName, propertyIndex) => ({ ...instruction, [instructionPropertyName]: EMPTY_MAPPING_INSTRUCTION_VALUE_LIST[propertyIndex] }), {}),
	nonEmbeddableRoleList: [],
	embedTextDeclaration: null,
	additionalSourceInputList: [{ inputName: 'sourceLocation', relativePathFromSourcePath: 'standardSourceLocation' }],
	compatibilityDeclarationList: [],
});
const bundleFor = (openapiProfile) => forgeFramework({ embedder: null }).injectStandardHooks({ forgeDeclaration: syntheticDeclaration, hooks: openapiHooksFactory({ openapiProfile }) });
const bundle = bundleFor(syntheticProfile);
const roundTripPair = openapiRoundTripPairFactory({ openapiProfile: syntheticProfile, stableUriPropertyName: STABLE_URI_PROPERTY_NAME, ruleModulePath: 'lib/openapi-forge/openapiRoundTripPair.js' });
const validator = roundTripHarness.validatorFrom({ forgeDeclaration: syntheticDeclaration, ...roundTripPair, verdictVersion: 'openapiKitTestVerdict-1' });

// -----------------------------------------------------------------
// the fixture: one schema per construct the design names
// -----------------------------------------------------------------
const FIXTURE_DOCUMENT = Object.freeze({
	openapi: '3.0.1',
	info: { title: 'Synth', description: 'A synthetic data model', version: '9.9' },
	paths: { '/things': { get: { responses: { 200: { description: 'ok' } } } } },
	components: {
		schemas: {
			Thing: {
				type: 'object',
				description: 'A thing.',
				required: ['name', 'kind'],
				additionalProperties: false,
				'x-class-pid': 'org.synth.thing.class',
				properties: {
					name: { type: 'string', description: 'The name.', 'x-srcprop-pid': 'org.synth.primitive.string.class' },
					status: { type: 'string', description: 'A closed status.', enum: ['Open', 'Closed'] },
					kind: { description: 'An extensible kind.', anyOf: [{ type: 'string', enum: ['Alpha', 'Beta', 'ns:Gamma'] }, { type: 'string', pattern: '(ext:)[a-z]+' }] },
					owner: { $ref: '#/components/schemas/Party' },
					parts: { type: 'array', minItems: 0, description: 'Its parts.', items: { $ref: '#/components/schemas/Part' } },
					issuer: { description: 'A URI or a party.', oneOf: [{ type: 'string', description: 'A URI.' }, { $ref: '#/components/schemas/Party' }] },
					'@context': { type: 'array', minItems: 1, description: 'Contexts.', items: { description: 'A context.', oneOf: [{ type: 'string' }, { $ref: '#/components/schemas/Part' }] } },
					both: { description: 'All of a part.', allOf: [{ $ref: '#/components/schemas/Part' }] },
					when: { type: 'string', format: 'date-time' },
				},
			},
			Party: { type: 'object', description: 'A party.', additionalProperties: true, properties: { id: { type: 'string', description: 'Its id.' } } },
			Part: { type: 'object', description: 'A part.', additionalProperties: true, properties: { label: { type: 'string' } } },
			Envelope: { type: 'object', description: 'API plumbing, excluded.', additionalProperties: true, properties: { code: { type: 'string', enum: ['ok'] } } },
		},
		securitySchemes: { oauth: { type: 'oauth2' } },
	},
});
const EXPECTED = Object.freeze({
	nodeCountByRole: { DmeStandardRoot: 1, DmeClass: 3, DmeProperty: 11, DmeOptionSet: 2, DmeOptionValue: 5 },
	edgeCountByType: { HAS_CLASS: 3, HAS_PROPERTY: 11, REFERENCES: 5, HAS_OPTION_SET: 2, HAS_VALUE: 5 },
	referenceList: [
		'synthapi:Thing/owner|$ref|/$ref|synthapi:Party',
		'synthapi:Thing/parts|items|/items/$ref|synthapi:Part',
		'synthapi:Thing/issuer|oneOf|/oneOf/1/$ref|synthapi:Party',
		'synthapi:Thing/@context|oneOf|/items/oneOf/1/$ref|synthapi:Part',
		'synthapi:Thing/both|allOf|/allOf/0/$ref|synthapi:Part',
	],
	// paths, info, openapi, securitySchemes.oauth; Envelope's seven leaves (declared, its property declared, type, description,
	// additionalProperties, the property's type, its one enum member)
	explicitlyOmittedByKind: { outOfScopeByDeclaration: 4, excludedSchema: 7 },
});

const countBy = (itemList, nameOf) => itemList.reduce((counts, oneItem) => ({ ...counts, [nameOf(oneItem)]: (counts[nameOf(oneItem)] || 0) + 1 }), {});
const sortedText = (counts) => JSON.stringify(counts, Object.keys(counts).sort());
const copyOf = (jsonValue) => JSON.parse(JSON.stringify(jsonValue));
const copyOfForgeResult = (forgeResult) => ({ nodes: forgeResult.nodes.map((oneNode) => ({ ...oneNode, properties: { ...oneNode.properties } })), edges: forgeResult.edges.map((oneEdge) => ({ ...oneEdge, properties: { ...oneEdge.properties } })) });
const scratchRootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'openapiForgeKitTest-'));

// snapshotOf — a snapshot directory (standardSourceData/01) holding the document, its location file and SHA256SUMS
const snapshotOf = ({ caseName, document }) => {
	const snapshotDirPath = path.join(scratchRootPath, caseName, 'standardSourceData', '01');
	fs.mkdirSync(snapshotDirPath, { recursive: true });
	fs.writeFileSync(path.join(snapshotDirPath, SOURCE_FILE_NAME), JSON.stringify(document, null, '\t'));
	fs.writeFileSync(path.join(snapshotDirPath, 'standardSourceLocation'), 'standard: synth\npublishedVersion: 9.9\nupstreamUrl: https://example.invalid/synth_oas.json\n');
	const checksumText = [SOURCE_FILE_NAME, 'standardSourceLocation'].map((oneName) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(snapshotDirPath, oneName))).digest('hex')}  ${oneName}`).join('\n');
	fs.writeFileSync(path.join(snapshotDirPath, 'SHA256SUMS'), `${checksumText}\n`);
	return snapshotDirPath;
};
const FIXTURE_SNAPSHOT_PATH = snapshotOf({ caseName: 'fixture', document: FIXTURE_DOCUMENT });
const forgeDocument = ({ caseName, document }, callback) => bundle.forge({ sourcePath: path.join(snapshotOf({ caseName, document }), SOURCE_FILE_NAME), owner: 'test', skipEmbedding: true }, callback);
const validateDouble = ({ forgeResult, caseName }, callback) => {
	const outputPath = path.join(scratchRootPath, `verdict-${caseName}`);
	fs.mkdirSync(outputPath, { recursive: true });
	validator.validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: FIXTURE_SNAPSHOT_PATH, outputPath }, callback);
};

const taskList = new taskListPlus();

// -----------------------------------------------------------------
// SECTION 1 — the profile seam
// -----------------------------------------------------------------
taskList.push((args, next) => {
	harness.section('SECTION 1 — the profile is the seam: every field required, unknown refused, yaml read (K2a)');
	const refusalOf = (candidateProfile) => {
		try {
			validateOpenapiProfile(candidateProfile);
			return [];
		} catch (refusalError) {
			// test boundary: the contract's refusal IS a throw, read here as data
			return [refusalError.message];
		}
	};
	harness.accepts('the synthetic profile validates', refusalOf(syntheticProfile));
	harness.rejects('an unknown field is refused by name', refusalOf({ ...syntheticProfile, schemaExclusionLsit: [] }), /field 'schemaExclusionLsit' is not in the contract/);
	const { schemaExclusionList, ...withoutExclusion } = syntheticProfile;
	harness.rejects('an absent field is refused, never defaulted', refusalOf(withoutExclusion), /required field 'schemaExclusionList' is absent/);
	// ⟪K2a, lane E⟫ the K0 twin that refused yaml by name is inverted: yaml is read now
	harness.accepts('sourceFormat yaml validates (K2a)', refusalOf({ ...syntheticProfile, sourceFormat: 'yaml' }));
	const { listValuedVendorExtensionNameList, ...withoutListDeclaration } = syntheticProfile;
	harness.rejects('K2c: an absent listValuedVendorExtensionNameList is refused, never defaulted', refusalOf(withoutListDeclaration), /required field 'listValuedVendorExtensionNameList' is absent/);
	harness.rejects('K2c: a list-valued vendor declaration naming a non-vendor keyword is refused', refusalOf({ ...syntheticProfile, listValuedVendorExtensionNameList: ['privacy'] }), /field 'listValuedVendorExtensionNameList' is \["privacy"\], not a valid vendorExtensionNameList/);
	const { enumMemberTextDeclarationList, ...withoutMemberDeclaration } = syntheticProfile;
	harness.rejects('K2d: an absent enumMemberTextDeclarationList is refused, never defaulted', refusalOf(withoutMemberDeclaration), /required field 'enumMemberTextDeclarationList' is absent/);
	harness.rejects('K2d: a member declaration whose carriedText is not the stated scalar\'s own text is refused', refusalOf({ ...syntheticProfile, enumMemberTextDeclarationList: [{ enumObjectPointer: 'Doc/properties/caseVersion', statedValue: 1.1, carriedText: '1.10' }] }), /field 'enumMemberTextDeclarationList' .* not a valid enumMemberTextDeclarationList/);
	harness.rejects('K2d: a member declaration for a stated STRING is refused (text needs no declaration)', refusalOf({ ...syntheticProfile, enumMemberTextDeclarationList: [{ enumObjectPointer: 'Doc/properties/caseVersion', statedValue: '1.1', carriedText: '1.1' }] }), /not a valid enumMemberTextDeclarationList/);
	harness.rejects('an unknown sourceFormat is refused', refusalOf({ ...syntheticProfile, sourceFormat: 'xml' }), /field 'sourceFormat' is "xml", not a valid sourceFormat/);
	harness.rejects('a rootStableId outside the prefix is refused', refusalOf({ ...syntheticProfile, rootStableId: 'other:root' }), /does not begin with stableIdPrefix/);
	harness.rejects('a label table missing a role is refused', refusalOf({ ...syntheticProfile, perStandardLabelByRole: { DmeClass: 'A', DmeProperty: 'B', DmeOptionSet: 'C' } }), /perStandardLabelByRole/);
	next('', args);
});

// -----------------------------------------------------------------
// SECTION 2 — the fixture forged: one carriage per construct
// -----------------------------------------------------------------
taskList.push((args, next) => forgeDocument({ caseName: 'fixtureForge', document: FIXTURE_DOCUMENT }, (forgeError, forgeResult) => {
	harness.section('SECTION 2 — the fixture forged: every construct carried as designed');
	harness.accepts('the fixture forges', forgeError ? [forgeError] : []);
	if (forgeError) {
		next(forgeError, args);
		return;
	}
	const nodeById = forgeResult.nodes.reduce((byId, oneNode) => ({ ...byId, [oneNode.stableId]: oneNode }), {});
	harness.equal('node count by role (Envelope excluded)', sortedText(countBy(forgeResult.nodes, (oneNode) => oneNode.role)), sortedText(EXPECTED.nodeCountByRole));
	harness.equal('edge count by type', sortedText(countBy(forgeResult.edges, (oneEdge) => oneEdge.type)), sortedText(EXPECTED.edgeCountByType));
	const referenceTextList = forgeResult.edges.filter((oneEdge) => oneEdge.type === 'REFERENCES')
		.map((oneEdge) => `${oneEdge.fromRef.id}|${oneEdge.properties.referenceConstruct}|${oneEdge.properties.locator}|${oneEdge.toRef.id}`);
	EXPECTED.referenceList.forEach((referenceText) => harness.ok(`REFERENCES ${referenceText}`, referenceTextList.indexOf(referenceText) !== -1, referenceTextList.join('\n')));
	const thing = nodeById['synthapi:Thing'].properties;
	harness.equal('schema description, dataType, additionalPropertiesAllowed, x-class-pid as xClassPid', `${thing.description}|${thing.dataType}|${thing.additionalPropertiesAllowed}|${thing.xClassPid}`, 'A thing.|object|false|org.synth.thing.class');
	const nameNode = nodeById['synthapi:Thing/name'].properties;
	harness.equal('property x-srcprop-pid carried verbatim as xSrcpropPid; isRequired true', `${nameNode.xSrcpropPid}|${nameNode.isRequired}`, 'org.synth.primitive.string.class|true');
	harness.equal('a property not in required carries isRequired false', nodeById['synthapi:Thing/when'].properties.isRequired, false);
	harness.equal('format carried as dataFormat', nodeById['synthapi:Thing/when'].properties.dataFormat, 'date-time');
	harness.equal('items scalars carried under items names; minItems an integer', `${nodeById['synthapi:Thing/@context'].properties.itemsDescription}|${nodeById['synthapi:Thing/@context'].properties.minItems}`, 'A context.|1');
	harness.equal('the direct enum: option set at /enum, two values', `${nodeById['synthapi:Thing/status/enum'].properties.enumLocator}|${Boolean(nodeById['synthapi:Thing/status/enum/Open'])}|${Boolean(nodeById['synthapi:Thing/status/enum/Closed'])}`, '/enum|true|true');
	harness.equal('the anyOf enum branch: option set at /anyOf/0/enum, a CURIE member admitted', `${nodeById['synthapi:Thing/kind/enum'].properties.enumLocator}|${Boolean(nodeById['synthapi:Thing/kind/enum/ns:Gamma'])}`, '/anyOf/0/enum|true');
	harness.equal('the anyOf branch scalars carried in compositionBranches (the pattern branch whole)', nodeById['synthapi:Thing/kind'].properties.compositionBranches,
		JSON.stringify([{ locator: '/anyOf/0', construct: 'anyOf', dataType: 'string' }, { locator: '/anyOf/1', construct: 'anyOf', dataType: 'string', valuePattern: '(ext:)[a-z]+' }]));
	harness.equal('a bare $ref property carries no description', nodeById['synthapi:Thing/owner'].properties.description, undefined);
	harness.equal('referencedSchemaNames: the referenced schema named as text (bare $ref, items, and a oneOf with one $ref branch)', ['owner', 'parts', 'issuer', 'name'].map((propertyName) => nodeById[`synthapi:Thing/${propertyName}`].properties.referencedSchemaNames).join('|'), 'Party|Part|Party|');
	harness.equal('stats: references by construct', sortedText(forgeResult.stats.referenceEdgeCountByConstruct), sortedText({ $ref: 1, items: 1, oneOf: 2, allOf: 1 }));
	harness.equal('stats: schemas, excluded, properties, required, enums, values, branches, vendor', ['schemaCount', 'excludedSchemaCount', 'propertyCount', 'requiredPropertyCount', 'enumCount', 'enumValueCount', 'compositionBranchCount', 'vendorExtensionCount'].map((statName) => forgeResult.stats[statName]).join(','), '3,1,11,2,2,5,7,2');
	harness.equal('the root states info.description', nodeById['synthapi:root'].properties.description, 'A synthetic data model');
	next('', { ...args, forgeResult });
}));

// -----------------------------------------------------------------
// SECTION 3 — the round trip over the graph double, and its twins RED
// -----------------------------------------------------------------
taskList.push((args, next) => validateDouble({ forgeResult: args.forgeResult, caseName: 'clean' }, (validateError, verdict) => {
	harness.section('SECTION 3 — the round trip: clean on the forged graph');
	harness.accepts('the validator runs', validateError ? [validateError] : []);
	if (validateError) {
		next(validateError, args);
		return;
	}
	harness.equal('inventedTotal 0, lostTotal 0, roundTripClean', `${verdict.inventedTotal}|${verdict.lostTotal}|${verdict.roundTripClean}`, '0|0|true');
	harness.equal('explicitly omitted, by declared kind (paths, info, openapi, securitySchemes.oauth; Envelope)', sortedText(countBy(verdict.explicitlyOmittedList, (oneItem) => oneItem.kind)), sortedText(EXPECTED.explicitlyOmittedByKind));
	next('', args);
}));
// a vectorised graph's reader returns each content node's 'embedding' (the harness double drops it, so it is put back by hand here):
// the vector is not a statement and must not count as invented
taskList.push((args, next) => {
	const outputPath = path.join(scratchRootPath, 'verdict-vectorised');
	fs.mkdirSync(outputPath, { recursive: true });
	const vectorisedReader = { readAll: (callback) => roundTripHarness.graphDoubleFrom({ forgeResult: args.forgeResult }).readAll((readError, graph) => callback(readError, readError ? graph : { ...graph, nodes: graph.nodes.map((oneNode) => ({ ...oneNode, properties: { ...oneNode.properties, embedding: [0.25, -0.5] } })) })), close: (callback) => callback('') };
	validator.validateWithReader({ reader: vectorisedReader, snapshotPath: FIXTURE_SNAPSHOT_PATH, outputPath }, (validateError, verdict) => {
		harness.equal('a node vector (embedding) read back is not an invented statement', validateError ? `${validateError}` : `${verdict.inventedTotal}|${verdict.lostTotal}`, '0|0');
		next('', args);
	});
});

// F-10 (Build 5a-2): every source node is used exactly once. plantedCopy adds a copy of a node under a new stableId: with
// withEdges, copies of the edges into it and of the REFERENCES edges it leaves by (not of the children it owns): a same-content
// duplicate; without, an orphan. Before the fix each was clean or refused for a side effect, never named.
const PLANT_SUFFIX = 'Build5a2Planted';
const EVERY_NODE_FAULT_PATTERN = /uses every graph node exactly once/;
const plantedCopy = ({ modelStableId, plantedStableId, propertyChange, withEdges }) => (graph) => {
	const modelNode = graph.nodes.find((oneNode) => oneNode.stableId === modelStableId);
	const swapped = (ref) => (ref.id === modelStableId ? { ...ref, id: plantedStableId } : ref);
	const copiedEdgeList = withEdges !== true ? [] : graph.edges.filter((oneEdge) => oneEdge.toRef.id === modelStableId || (oneEdge.fromRef.id === modelStableId && oneEdge.type === 'REFERENCES')).map((oneEdge) => ({ ...oneEdge, fromRef: swapped(oneEdge.fromRef), toRef: swapped(oneEdge.toRef), properties: { ...oneEdge.properties } }));
	return { ...graph, nodes: graph.nodes.concat([{ ...modelNode, stableId: plantedStableId, properties: { ...modelNode.properties, ...(propertyChange || {}) } }]), edges: graph.edges.concat(copiedEdgeList) };
};
const everyNodeTwin = ({ twinName, modelStableId, plantedStableId, propertyChange, withEdges, faultPattern }) => {
	const plantedId = plantedStableId || `${modelStableId}${PLANT_SUFFIX}`;
	return { twinName, expectation: 'fault', faultPattern: faultPattern || new RegExp(`${EVERY_NODE_FAULT_PATTERN.source}.*${plantedId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), perturb: plantedCopy({ modelStableId, plantedStableId: plantedId, propertyChange, withEdges }) };
};
const ROUND_TRIP_TWIN_LIST = [
	// a dropped REFERENCES edge no longer agrees with the property's derived referencedSchemaNames, so the emitter refuses it by name
	{ twinName: 'oneOfReferenceEdgeDropped', expectation: 'fault', faultPattern: /synthapi:Thing\/issuer' carries referencedSchemaNames "Party" but its REFERENCES edges reach ""/, perturb: (graph) => ({ ...graph, edges: graph.edges.filter((oneEdge) => oneEdge.properties.locator !== '/oneOf/1/$ref') }) },
	{ twinName: 'itemsReferenceLocatorMoved', expectation: 'both', perturb: (graph) => ({ ...graph, edges: graph.edges.map((oneEdge) => (oneEdge.properties.locator === '/items/$ref' ? { ...oneEdge, properties: { ...oneEdge.properties, locator: '/items/oneOf/0/$ref', referenceConstruct: 'oneOf' } } : oneEdge)) }) },
	{ twinName: 'propertyInvented', expectation: 'invented', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/name' ? { ...oneNode, properties: { ...oneNode.properties, maxLength: 9 } } : oneNode)) }) },
	{ twinName: 'enumLocatorMoved', expectation: 'both', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/kind/enum' ? { ...oneNode, properties: { ...oneNode.properties, enumLocator: '/enum' } } : oneNode)) }) },
	{ twinName: 'branchPatternDropped', expectation: 'lost', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/kind' ? { ...oneNode, properties: { ...oneNode.properties, compositionBranches: JSON.stringify([{ locator: '/anyOf/0', construct: 'anyOf', dataType: 'string' }, { locator: '/anyOf/1', construct: 'anyOf', dataType: 'string' }]) } } : oneNode)) }) },
	{ twinName: 'requiredFlagFlipped', expectation: 'lost', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/kind' ? { ...oneNode, properties: { ...oneNode.properties, isRequired: false } } : oneNode)) }) },
	{ twinName: 'referencedSchemaNamesDisagreesWithEdges', expectation: 'fault', faultPattern: /carries referencedSchemaNames "Part" but its REFERENCES edges reach "Party"/, perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/owner' ? { ...oneNode, properties: { ...oneNode.properties, referencedSchemaNames: 'Part' } } : oneNode)) }) },
	{ twinName: 'vendorExtensionAltered', expectation: 'both', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing' ? { ...oneNode, properties: { ...oneNode.properties, xClassPid: 'org.synth.other' } } : oneNode)) }) },
	// referenced layout: a stableId IS the place (<prefix><Schema>/<property>/enum/<member>), so a same-content copy under a new
	// stableId does not read as its place: refused by the identity check already (green by design, pinned here)
	everyNodeTwin({ twinName: 'sameContentPropertyCopy', modelStableId: 'synthapi:Thing/name', withEdges: true, faultPattern: /does not read as <prefix><Schema>\/<property> named for its property/ }),
	// an option set or value is read only off HAS_VALUE edges, so one no edge reaches produced nothing
	everyNodeTwin({ twinName: 'orphanOptionValue', modelStableId: 'synthapi:Thing/status/enum/Open', plantedStableId: 'synthapi:Thing/status/enum/Ajar', propertyChange: { name: 'Ajar' } }),
	// R21-3 (Build 5a-2): an option set's and an option value's own properties are read; one no reading names is invented
	{ twinName: 'optionValuePropertyInvented', expectation: 'invented', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/status/enum/Open' ? { ...oneNode, properties: { ...oneNode.properties, inventedNote: 'no source states this' } } : oneNode)) }) },
	{ twinName: 'optionSetPropertyInvented', expectation: 'invented', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Thing/status/enum' ? { ...oneNode, properties: { ...oneNode.properties, inventedNote: 'no source states this' } } : oneNode)) }) },
	everyNodeTwin({ twinName: 'orphanOptionSet', modelStableId: 'synthapi:Thing/status/enum', plantedStableId: 'synthapi:Thing/name/enum' }),
];
ROUND_TRIP_TWIN_LIST.forEach((oneTwin) => taskList.push((args, next) => validateDouble({ forgeResult: oneTwin.perturb(copyOfForgeResult(args.forgeResult)), caseName: oneTwin.twinName }, (validateError, verdict) => {
	if (oneTwin === ROUND_TRIP_TWIN_LIST[0]) {
		harness.section('SECTION 3b — round-trip twins, each observed RED');
	}
	// a 'fault' twin is refused by the emitter (an emission fault is FATAL in the harness): red is the named refusal
	const isRed = oneTwin.expectation === 'fault' ? oneTwin.faultPattern.test(`${validateError}`) : !validateError && verdict.roundTripClean === false
		&& (oneTwin.expectation === 'invented' ? verdict.inventedTotal >= 1 : true)
		&& (oneTwin.expectation === 'lost' ? verdict.lostTotal >= 1 : true)
		&& (oneTwin.expectation === 'both' ? verdict.lostTotal >= 1 && verdict.inventedTotal >= 1 : true);
	harness.ok(`RED-OBSERVED: ${oneTwin.twinName} → lost ${verdict && verdict.lostTotal}, invented ${verdict && verdict.inventedTotal}`, isRed, validateError);
	next('', args);
})));

// -----------------------------------------------------------------
// SECTION 4 — every declared refusal, by name, on a perturbed copy
// -----------------------------------------------------------------
const withThingProperty = (propertyName, shapeObject) => (document) => {
	document.components.schemas.Thing.properties[propertyName] = shapeObject;
	return document;
};
const REFUSAL_CASE_LIST = [
	{ caseName: 'nonLocalReference', perturb: withThingProperty('far', { $ref: 'https://example.invalid/other.json#/Party' }), refusalPattern: /'\/\$ref' is "https:\/\/example.invalid\/other.json#\/Party", not '#\/components\/schemas\/<name>'/ },
	{ caseName: 'danglingReference', perturb: withThingProperty('lost', { $ref: '#/components/schemas/Nowhere' }), refusalPattern: /names 'Nowhere', which is not in components.schemas/ },
	{ caseName: 'excludedReference', perturb: withThingProperty('envelope', { $ref: '#/components/schemas/Envelope' }), refusalPattern: /names 'Envelope', which is excluded by the profile/ },
	{ caseName: 'schemaLevelComposition', perturb: (document) => { document.components.schemas.Party.allOf = [{ $ref: '#/components/schemas/Part' }]; return document; }, refusalPattern: /keyword 'allOf' at the top \(position 'schema'\) is not carried/ },
	{ caseName: 'nestedComposition', perturb: withThingProperty('nested', { oneOf: [{ anyOf: [{ type: 'string' }] }] }), refusalPattern: /keyword 'anyOf' at '\/oneOf\/0' \(position 'branch'\) is not carried/ },
	{ caseName: 'undeclaredKeyword', perturb: withThingProperty('sized', { type: 'object', maxProperties: 3 }), refusalPattern: /keyword 'maxProperties' at the top \(position 'property'\) is not carried/ },
	{ caseName: 'inlineObject', perturb: withThingProperty('inline', { type: 'object', properties: { a: { type: 'string' } } }), refusalPattern: /keyword 'properties' at the top \(position 'property'\) is not carried/ },
	{ caseName: 'twoEnums', perturb: withThingProperty('twice', { enum: ['a'], items: { enum: ['b'] } }), refusalPattern: /states 2 enums \(\/enum, \/items\/enum\)/ },
	{ caseName: 'requiredNameWithoutProperty', perturb: (document) => { document.components.schemas.Thing.required.push('ghost'); return document; }, refusalPattern: /required names 'ghost', which its properties do not hold/ },
	{ caseName: 'emptyRequired', perturb: (document) => { document.components.schemas.Party.required = []; return document; }, refusalPattern: /Party.required is not a non-empty list of names/ },
	{ caseName: 'vendorExtensionNotString', perturb: (document) => { document.components.schemas.Party['x-class-pid'] = 7; return document; }, refusalPattern: /vendor extension 'x-class-pid' holds 7, not a string/ },
	{ caseName: 'vendorExtensionNotInvertible', perturb: (document) => { document.components.schemas.Party['x-ClassPid'] = 'a'; return document; }, refusalPattern: /vendor extension 'x-ClassPid' is not lower-case words joined by hyphens/ },
	{ caseName: 'schemaTypeNotObject', perturb: (document) => { document.components.schemas.Party.type = 'string'; return document; }, refusalPattern: /'\/type' is "string", not "object"/ },
	{ caseName: 'emptyBranch', perturb: withThingProperty('empty', { anyOf: [{}] }), refusalPattern: /'\/anyOf\/0' is an empty schema/ },
	{ caseName: 'enumMemberRepeated', perturb: withThingProperty('again', { enum: ['a', 'a'] }), refusalPattern: /'\/enum' lists 'a' twice/ },
	{ caseName: 'unknownExclusion', bundleProfile: { ...syntheticProfile, schemaExclusionList: ['Envelope', 'Phantom'] }, perturb: (document) => document, refusalPattern: /schemaExclusionList names 'Phantom'/ },
	{ caseName: 'noComponentsSchemas', perturb: (document) => { delete document.components.schemas; return document; }, refusalPattern: /has no components.schemas object/ },
	{ caseName: 'notOpenapiThree', perturb: (document) => { document.openapi = '2.0'; return document; }, refusalPattern: /states no OpenAPI 3 version/ },
];
REFUSAL_CASE_LIST.forEach((oneCase) => taskList.push((args, next) => {
	if (oneCase === REFUSAL_CASE_LIST[0]) {
		harness.section('SECTION 4 — each declared refusal observed by name');
	}
	const caseBundle = oneCase.bundleProfile === undefined ? bundle : bundleFor(oneCase.bundleProfile);
	caseBundle.forge({ sourcePath: path.join(snapshotOf({ caseName: oneCase.caseName, document: oneCase.perturb(copyOf(FIXTURE_DOCUMENT)) }), SOURCE_FILE_NAME), owner: 'test', skipEmbedding: true }, (forgeError) => {
		harness.rejects(`REFUSED: ${oneCase.caseName}`, forgeError ? [forgeError] : [], oneCase.refusalPattern);
		next('', args);
	});
}));

// -----------------------------------------------------------------
// SECTION 5 — determinism: the fixture forged twice is byte-identical
// -----------------------------------------------------------------
taskList.push((args, next) => forgeDocument({ caseName: 'fixtureAgain', document: FIXTURE_DOCUMENT }, (forgeError, forgeResult) => {
	harness.section('SECTION 5 — determinism');
	const textOf = (result) => JSON.stringify({ nodes: result.nodes.map((oneNode) => [oneNode.stableId, oneNode.labels, oneNode.properties]), edges: result.edges });
	harness.ok('a second forge is identical', !forgeError && textOf(forgeResult) === textOf(args.forgeResult), forgeError);
	next('', args);
}));

// -----------------------------------------------------------------
// SECTION 6 — K2 (wave 2 lane E, CASE 1.1): a YAML source; vendor names with a digit-led word (x-1edtech-…); list-valued vendor
// extensions declared by name; an enum member YAML types as a number, carried as the text the profile declares
// -----------------------------------------------------------------
const YAML_SOURCE_FILE_NAME = 'synth_oas.yaml';
const yamlProfile = Object.freeze({
	...syntheticProfile,
	sourceFileName: YAML_SOURCE_FILE_NAME,
	sourceFormat: 'yaml',
	schemaExclusionList: [],
	listValuedVendorExtensionNameList: ['x-1edtech-privacy'],
	enumMemberTextDeclarationList: [{ enumObjectPointer: 'Doc/properties/caseVersion', statedValue: 1.1, carriedText: '1.1' }],
});
// written as YAML text by js-yaml's own dump, so the member 1.1 is an unquoted YAML number, as CASE's file states it
const YAML_FIXTURE_DOCUMENT = Object.freeze({
	openapi: '3.0.0',
	info: { title: 'Synth YAML', version: '1.1' },
	paths: {},
	components: {
		schemas: {
			Doc: {
				type: 'object',
				description: 'A document.\n',
				'x-1edtech-confidentiality': 'unrestricted',
				'x-1edtech-privacy': ['extensions', 'notes'],
				additionalProperties: false,
				properties: {
					caseVersion: { type: 'string', description: 'MUST be 1.1.', enum: [1.1] },
					extensions: { $ref: '#/components/schemas/DocExtension' },
				},
			},
			DocExtension: { type: 'object', description: 'Extensions.', 'x-1edtech-privacy': ['extensions'], properties: {}, additionalProperties: true },
		},
	},
});
const yamlTextOf = (document) => require('js-yaml').dump(document, { lineWidth: -1 });
// yamlSnapshotOf — a snapshot directory holding YAML text (any text: a malformed one is a refusal case), its location file and SHA256SUMS
const yamlSnapshotOf = ({ caseName, sourceText }) => {
	const snapshotDirPath = path.join(scratchRootPath, caseName, 'standardSourceData', '01');
	fs.mkdirSync(snapshotDirPath, { recursive: true });
	fs.writeFileSync(path.join(snapshotDirPath, YAML_SOURCE_FILE_NAME), sourceText);
	fs.writeFileSync(path.join(snapshotDirPath, 'standardSourceLocation'), 'standard: synth\npublishedVersion: 1.1\nupstreamUrl: https://example.invalid/synth_oas.yaml\n');
	const checksumText = [YAML_SOURCE_FILE_NAME, 'standardSourceLocation'].map((oneName) => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(snapshotDirPath, oneName))).digest('hex')}  ${oneName}`).join('\n');
	fs.writeFileSync(path.join(snapshotDirPath, 'SHA256SUMS'), `${checksumText}\n`);
	return snapshotDirPath;
};
const YAML_FIXTURE_SNAPSHOT_PATH = yamlSnapshotOf({ caseName: 'yamlFixture', sourceText: yamlTextOf(YAML_FIXTURE_DOCUMENT) });
const yamlValidator = roundTripHarness.validatorFrom({
	forgeDeclaration: syntheticDeclaration,
	...openapiRoundTripPairFactory({ openapiProfile: yamlProfile, stableUriPropertyName: STABLE_URI_PROPERTY_NAME, ruleModulePath: 'lib/openapi-forge/openapiRoundTripPair.js' }),
	verdictVersion: 'openapiKitTestVerdict-1',
});
const validateYamlDouble = ({ forgeResult, caseName }, callback) => {
	const outputPath = path.join(scratchRootPath, `verdict-${caseName}`);
	fs.mkdirSync(outputPath, { recursive: true });
	yamlValidator.validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: YAML_FIXTURE_SNAPSHOT_PATH, outputPath }, callback);
};

taskList.push((args, next) => bundleFor(yamlProfile).forge({ sourcePath: path.join(YAML_FIXTURE_SNAPSHOT_PATH, YAML_SOURCE_FILE_NAME), owner: 'test', skipEmbedding: true }, (forgeError, forgeResult) => {
	harness.section('SECTION 6 — K2: a YAML source, digit-led vendor words, list-valued vendor extensions, a declared member text');
	harness.accepts('K2a: the YAML fixture forges', forgeError ? [forgeError] : []);
	if (forgeError) {
		next('', args);
		return;
	}
	const nodeById = forgeResult.nodes.reduce((byId, oneNode) => ({ ...byId, [oneNode.stableId]: oneNode }), {});
	const doc = nodeById['synthapi:Doc'].properties;
	harness.equal('K2a: a YAML block scalar description carried verbatim, its final newline kept', JSON.stringify(doc.description), JSON.stringify('A document.\n'));
	harness.equal('K2a: the root names the YAML source format', nodeById['synthapi:root'].properties.sourceFormat, 'openapi-yaml');
	harness.equal('K2b: x-1edtech-confidentiality carried as x_1edtechConfidentiality (a digit-led word is marked with _)', doc.x_1edtechConfidentiality, 'unrestricted');
	harness.equal('K2c: a declared list-valued vendor extension carried as JSON text, in source order', doc.x_1edtechPrivacy, JSON.stringify(['extensions', 'notes']));
	harness.equal('K2d: the YAML number 1.1 carried as the declared text 1.1', `${Boolean(nodeById['synthapi:Doc/caseVersion/enum/1.1'])}|${nodeById['synthapi:Doc/caseVersion/enum/1.1'] && nodeById['synthapi:Doc/caseVersion/enum/1.1'].properties.name}`, 'true|1.1');
	harness.equal('K2: stats (vendor extensions, declared member texts)', `${forgeResult.stats.vendorExtensionCount}|${forgeResult.stats.declaredMemberTextCount}`, '3|1');
	next('', { ...args, yamlForgeResult: forgeResult });
}));
taskList.push((args, next) => {
	if (args.yamlForgeResult === undefined) {
		harness.ok('K2: the YAML round trip needs the YAML forge', false);
		next('', args);
		return;
	}
	validateYamlDouble({ forgeResult: args.yamlForgeResult, caseName: 'yamlClean' }, (validateError, verdict) => {
		harness.accepts('K2: the YAML validator runs', validateError ? [validateError] : []);
		harness.equal('K2: the YAML round trip is clean, the member retyping declared (openapi, info, paths; declaredMemberText 1)',
			validateError ? `${validateError}` : `${verdict.inventedTotal}|${verdict.lostTotal}|${sortedText(countBy(verdict.explicitlyOmittedList, (oneItem) => oneItem.kind))}`,
			`0|0|${sortedText({ outOfScopeByDeclaration: 3, declaredMemberText: 1 })}`);
		next('', args);
	});
});
const YAML_ROUND_TRIP_TWIN_LIST = [
	// the K0 spelling of a digit-led vendor word: what K0 forged, and what its pair could not read back (CASE's 65 statements)
	{ twinName: 'digitLedVendorNameK0Spelling', expectation: 'both', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => { if (oneNode.stableId !== 'synthapi:Doc') { return oneNode; } const { x_1edtechConfidentiality, ...otherProperties } = oneNode.properties; return { ...oneNode, properties: { ...otherProperties, x1edtechConfidentiality: x_1edtechConfidentiality } }; }) }) },
	{ twinName: 'listVendorMemberDropped', expectation: 'lost', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Doc' ? { ...oneNode, properties: { ...oneNode.properties, x_1edtechPrivacy: JSON.stringify(['extensions']) } } : oneNode)) }) },
	{ twinName: 'listVendorMembersReordered', expectation: 'both', perturb: (graph) => ({ ...graph, nodes: graph.nodes.map((oneNode) => (oneNode.stableId === 'synthapi:Doc' ? { ...oneNode, properties: { ...oneNode.properties, x_1edtechPrivacy: JSON.stringify(['notes', 'extensions']) } } : oneNode)) }) },
	// the set's only member's HAS_VALUE edge dropped: the member and its set now state nothing, refused by name (F-10, Build 5a-2;
	// before, read as one lost statement)
	{ twinName: 'declaredMemberValueDropped', expectation: 'fault', faultPattern: /uses every graph node exactly once, and 2 source node\(s\) produced no statement \(first 'synthapi:Doc\/caseVersion\/enum', DmeOptionSet\)/, perturb: (graph) => ({ ...graph, edges: graph.edges.filter((oneEdge) => oneEdge.toRef.id !== 'synthapi:Doc/caseVersion/enum/1.1') }) },
];
YAML_ROUND_TRIP_TWIN_LIST.forEach((oneTwin) => taskList.push((args, next) => {
	if (args.yamlForgeResult === undefined) {
		harness.ok(`RED-OBSERVED: ${oneTwin.twinName} needs the YAML forge`, false);
		next('', args);
		return;
	}
	validateYamlDouble({ forgeResult: oneTwin.perturb(copyOfForgeResult(args.yamlForgeResult)), caseName: oneTwin.twinName }, (validateError, verdict) => {
		const isRed = oneTwin.expectation === 'fault' ? oneTwin.faultPattern.test(`${validateError}`) : !validateError && verdict.roundTripClean === false
			&& (oneTwin.expectation === 'lost' ? verdict.lostTotal >= 1 : true)
			&& (oneTwin.expectation === 'both' ? verdict.lostTotal >= 1 && verdict.inventedTotal >= 1 : true);
		harness.ok(`RED-OBSERVED (K2): ${oneTwin.twinName} → lost ${verdict && verdict.lostTotal}, invented ${verdict && verdict.inventedTotal}`, isRed, validateError);
		next('', args);
	});
}));
const withDocShape = (perturbDoc) => (document) => {
	perturbDoc(document.components.schemas.Doc);
	return document;
};
const YAML_REFUSAL_CASE_LIST = [
	{ caseName: 'yamlUnlistedListVendor', perturb: withDocShape((doc) => { doc['x-1edtech-other'] = ['a']; }), refusalPattern: /vendor extension 'x-1edtech-other' holds \["a"\], not a string/ },
	{ caseName: 'yamlListedVendorHoldsString', bundleProfile: { ...yamlProfile, listValuedVendorExtensionNameList: ['x-1edtech-privacy', 'x-1edtech-confidentiality'] }, perturb: (document) => document, refusalPattern: /vendor extension 'x-1edtech-confidentiality' is declared list-valued \(listValuedVendorExtensionNameList\) but holds "unrestricted"/ },
	{ caseName: 'yamlStaleListDeclaration', bundleProfile: { ...yamlProfile, listValuedVendorExtensionNameList: ['x-1edtech-privacy', 'x-1edtech-absent'] }, perturb: (document) => document, refusalPattern: /listValuedVendorExtensionNameList names 'x-1edtech-absent', which the source never states/ },
	{ caseName: 'yamlUndeclaredNumberMember', bundleProfile: { ...yamlProfile, enumMemberTextDeclarationList: [] }, perturb: (document) => document, refusalPattern: /'\/enum' member 1.1 is a number, not text, and enumMemberTextDeclarationList declares no text for it at 'Doc\/properties\/caseVersion'/ },
	{ caseName: 'yamlStaleMemberDeclaration', bundleProfile: { ...yamlProfile, enumMemberTextDeclarationList: yamlProfile.enumMemberTextDeclarationList.concat([{ enumObjectPointer: 'Doc/properties/absent', statedValue: 2, carriedText: '2' }]) }, perturb: (document) => document, refusalPattern: /enumMemberTextDeclarationList names 2 at 'Doc\/properties\/absent', which the source does not state there/ },
	{ caseName: 'yamlMalformed', sourceText: 'openapi: [unclosed\n', refusalPattern: /is not parseable yaml/ },
	{ caseName: 'yamlTwoDocuments', sourceText: `${yamlTextOf(YAML_FIXTURE_DOCUMENT)}---\nopenapi: 3.0.0\n`, refusalPattern: /is not parseable yaml \(expected a single document/ },
];
YAML_REFUSAL_CASE_LIST.forEach((oneCase) => taskList.push((args, next) => {
	if (oneCase === YAML_REFUSAL_CASE_LIST[0]) {
		harness.section('SECTION 6b — K2 refusals, each observed by name');
	}
	const sourceText = oneCase.sourceText === undefined ? yamlTextOf(oneCase.perturb(copyOf(YAML_FIXTURE_DOCUMENT))) : oneCase.sourceText;
	bundleFor(oneCase.bundleProfile === undefined ? yamlProfile : oneCase.bundleProfile).forge({ sourcePath: path.join(yamlSnapshotOf({ caseName: oneCase.caseName, sourceText }), YAML_SOURCE_FILE_NAME), owner: 'test', skipEmbedding: true }, (forgeError) => {
		harness.rejects(`REFUSED (K2): ${oneCase.caseName}`, forgeError ? [forgeError] : [], oneCase.refusalPattern);
		next('', args);
	});
}));

// -----------------------------------------------------------------
// SECTION 7 — K4a (wave 3 lane H, OneRoster Gradebook, ruled by BRONZE_CROWN 2026-10-24): an enum member holding a character outside
// [A-Za-z0-9@_$.:-] (Gradebook's 'fully graded') is minted percent-encoded by memberSegmentOf, so the referencedSingleFile stableIdPattern
// must admit '%' in a member segment, as the dereferenced layout's always has. The node's name stays verbatim and the round trip is clean.
// -----------------------------------------------------------------
const ENCODED_MEMBER_DOCUMENT = Object.freeze({
	...FIXTURE_DOCUMENT,
	components: {
		...FIXTURE_DOCUMENT.components,
		schemas: {
			...FIXTURE_DOCUMENT.components.schemas,
			Party: { ...FIXTURE_DOCUMENT.components.schemas.Party, properties: { ...FIXTURE_DOCUMENT.components.schemas.Party.properties, scoreStatus: { description: 'A status with spaced members.', anyOf: [{ type: 'string', enum: ['fully graded', 'not submitted', 'exempt'] }, { type: 'string', pattern: '(ext:)[a-z]+' }] } } },
		},
	},
});
const ENCODED_MEMBER_SNAPSHOT_PATH = snapshotOf({ caseName: 'encodedMember', document: ENCODED_MEMBER_DOCUMENT });
taskList.push((args, next) => bundle.forge({ sourcePath: path.join(ENCODED_MEMBER_SNAPSHOT_PATH, SOURCE_FILE_NAME), owner: 'test', skipEmbedding: true }, (forgeError, forgeResult) => {
	harness.section('SECTION 7 — K4a: a member needing percent-encoding forges under referencedSingleFile');
	harness.accepts('K4a: a document with spaced enum members forges', forgeError ? [forgeError] : []);
	if (forgeError) {
		next('', args);
		return;
	}
	const nodeById = forgeResult.nodes.reduce((byId, oneNode) => ({ ...byId, [oneNode.stableId]: oneNode }), {});
	const encodedNode = nodeById['synthapi:Party/scoreStatus/enum/fully%20graded'];
	harness.equal('K4a: the member id is percent-encoded and its name verbatim', `${Boolean(encodedNode)}|${encodedNode && encodedNode.properties.name}`, 'true|fully graded');
	const outputPath = path.join(scratchRootPath, 'verdict-encodedMember');
	fs.mkdirSync(outputPath, { recursive: true });
	validator.validateWithReader({ reader: roundTripHarness.graphDoubleFrom({ forgeResult }), snapshotPath: ENCODED_MEMBER_SNAPSHOT_PATH, outputPath }, (validateError, verdict) => {
		harness.equal('K4a: the round trip over the encoded members is clean', validateError ? `${validateError}` : `${verdict.inventedTotal}|${verdict.lostTotal}|${verdict.roundTripClean}`, '0|0|true');
		next('', args);
	});
}));
taskList.push((args, next) => {
	const pattern = new RegExp(openapiIdentity.stableIdPatternFor(syntheticProfile).pattern);
	harness.ok('K4a: an encoded member id outside the safe set is still refused (no raw space)', pattern.test('synthapi:Party/scoreStatus/enum/fully%20graded') && !pattern.test('synthapi:Party/scoreStatus/enum/fully graded'));
	next('', args);
});

pipeRunner(taskList.getList(), {}, (pipeError) => {
	if (pipeError) {
		harness.ok('the suite ran to the end', false, pipeError);
	}
	fs.rmSync(scratchRootPath, { recursive: true, force: true });
	harness.report();
});
