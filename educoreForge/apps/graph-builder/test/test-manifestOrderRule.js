#!/usr/bin/env node
'use strict';

// test-manifestOrderRule.js — gates for manifest-order-rule.js and its three call sites (educoreOntologyForge Phase 4,
// MODEST_TRINKET for NIMBLE_MANTEL, 2026-12-12). Work order D11: where a manifest holds the ontology's base block, it holds
// the lowest position; refused by name otherwise, never reordered.
//
// HERMETIC: no docker, no voyage, no judge, never the canonical store.
//
// PROVES (the judge, manifest-order-rule.js):
//   a_ontologyFirstAdmitted       ontology at position 0 (recipe standards[0]; manifest member 0) is admitted
//   b_ontologySecondRefused       ontology at standards[1] / member 1 is refused naming rule, standard key and position
//   c_withoutOntologyAdmitted     a list without the ontology is admitted (completeness is a deploy choice)
//   d_onlyTheBaseCounts           an ontology LAYER or a relationship naming the ontology never counts as the ontology
//   e_unparseableBaseRefused      a standardBase member whose subject does not parse is refused by name, not guessed at
//   f_malformedRulesThrow         a rules document lacking a field, carrying a stranger, or ruling one standard twice throws
//   g_compositionShapes           the composition case as a member list: ontology-only base + many additions admitted;
//                                 a base without the ontology with the ontology added after it refused
// PROVES (the call sites):
//   h_recipeCallSite              recipe.js validateRecipe: ontology at standards[1] is a referential error naming the rule;
//                                 standards[0] and a recipe without the ontology are valid
//   i_composeAdmitsOntologyOnlyBase  compose-manifest.js: base = a one-member ontology manifest, 23 blocks added from another
//                                 manifest: planned, applied, and the stored manifest's position 0 is the ontology
//   j_composeRefusesOntologyAddedLate  the ontology added to a base without it is refused at PLAN time, by name
//   k_composeRefusesRemovedAndReAdded  the ontology removed from a base and added back (so it lands late) is refused
//   l_buildCallSite               build.js, through its test seam (no validateRecipe): with the ontology second the build
//                                 is refused at compose naming the rule; with it first it passes the judge (and stops
//                                 at the replay double's create, by design: no docker here)
//   m_shippedRecipe               recipes/educoredmeontologyWithCeds.recipe.jsonc is the ontology then CEDS, no hub, no
//                                 bridge, and valid; the same recipe swapped is refused naming the rule
// RED TWINS (the module compiled in memory with one named mutation each): see TWIN_LIST.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
const helpText = () => `
NAME
     ${moduleName} -- gates for manifest-order-rule.js and its call sites (recipe.js, build.js, compose-manifest.js)
SYNOPSIS
     ${moduleName} [-verbose] [-quiet] [-help]
DESCRIPTION
     Judges member lists, recipes and compositions against manifestOrderRules.json. Every refusal is watched firing; every
     gate has a twin observed red.
EXIT STATUS
     0 all assertions passed and every twin observed red;  1 otherwise.
`;
require('../../../test/testLib/testAppStartup')({ moduleName, helpText: helpText() });
const harness = require('../../../test/testLib/harness')(moduleName);

const fs = require('fs');
const os = require('os');
const path = require('path');
const contentAddress = require('../../../lib/content-address/content-address')();
const standardsDatabaseModule = require('../../../lib/standards-database/standards-database')();
const manifestEditorFactory = require('../apps/manifest-editor');
const { loadBuildJsDouble } = require('../../../lib/bridge-framework/test/testSupport/bridgeTwinFactories');

const RULE_MODULE_PATH = path.join(__dirname, '..', 'lib', 'manifest-order-rule.js');
const RECIPE_MODULE_PATH = path.join(__dirname, '..', 'lib', 'recipe.js');
const COMPOSE_MODULE_PATH = path.join(__dirname, '..', 'lib', 'compose-manifest.js');
const BUILD_MODULE_PATH = path.join(__dirname, '..', 'lib', 'build.js');
const SHIPPED_RECIPE_PATH = path.join(__dirname, '..', '..', '..', 'recipes', 'educoredmeontologyWithCeds.recipe.jsonc');
const scratchDirPath = fs.mkdtempSync(path.join(os.tmpdir(), 'manifestOrderRule-'));

const ONTOLOGY_STANDARD_KEY = 'educoredmeontology';
const ONTOLOGY_BASE_SUBJECT = 'educoredmeontology@0_1_base';
const RULE_REFUSAL_PATTERN = /rule 'ontologyFirst' \(manifestOrderRules\.json\): standard 'educoredmeontology' must hold the lowest position/;

// ---- the module under test, real or doubled ----
const moduleSetFor = (twinList) => {
	const twinListFor = (modulePath) => twinList.filter((oneTwin) => oneTwin.modulePath === modulePath);
	const moduleFor = (modulePath) => (twinListFor(modulePath).length === 0 ? require(modulePath) : loadBuildJsDouble({ buildJsPath: modulePath, mutationList: twinListFor(modulePath) }));
	return {
		orderRuleJudge: moduleFor(RULE_MODULE_PATH),
		recipeLib: moduleFor(RECIPE_MODULE_PATH)(),
		composeFactory: moduleFor(COMPOSE_MODULE_PATH),
		buildLib: moduleFor(BUILD_MODULE_PATH)(),
	};
};

// ---- fixtures ----
const recipeOf = (tokenList) => ({ recipeName: `fixture_${tokenList.join('_')}`, standards: tokenList.map((oneToken) => ({ token: oneToken, version: 'current' })) });
const baseMember = (standardKey, position) => ({ subject: `${standardKey}@1_0_base`, kind: 'standardBase', position });
const ontologyMember = (position) => ({ subject: ONTOLOGY_BASE_SUBJECT, kind: 'standardBase', position });
const relationshipMember = (position) => ({ subject: 'ceds@14_0_0_0_rel_educoredmeontology@0_1_bridge', kind: 'relationship', position });
const ontologyLayerMember = (position) => ({ subject: 'educoredmeontology@0_1_layer_shapes@0_1', kind: 'layer', position });
const verdictOf = (pass, detail) => ({ pass, detail });
const isRefusal = (refusalText) => typeof refusalText === 'string' && refusalText !== '';

// ---- a throwaway store for the composition cases, seeded through the REAL manifestEditor ----
const storeBlock = ({ subject, kind, nodeId, requires }) => {
	const text = `${JSON.stringify({ kind: 'header', blockType: kind })}\n${JSON.stringify({ kind: 'node', id: nodeId })}\n`;
	return { subject, kind, version: '1', text, refId: contentAddress.blockIdForText(text), ...(requires ? { requires } : {}) };
};
const ONTOLOGY_BLOCK = storeBlock({ subject: ONTOLOGY_BASE_SUBJECT, kind: 'standardBase', nodeId: 'ontology' });
// the source of "many additions": twelve bases and a relationship over each adjacent pair (the demo-graph shape, small)
const SOURCE_BASE_BLOCK_LIST = 'abcdefghijkl'.split('').map((oneLetter) => storeBlock({ subject: `std${oneLetter}@1_base`, kind: 'standardBase', nodeId: `std${oneLetter}` }));
const SOURCE_RELATIONSHIP_BLOCK_LIST = SOURCE_BASE_BLOCK_LIST.slice(1).map((oneBase, baseIndex) => {
	const earlierBase = SOURCE_BASE_BLOCK_LIST[baseIndex];
	return storeBlock({ subject: `${earlierBase.subject.replace('_base', '')}_rel_${oneBase.subject.replace('_base', '')}_exact`, kind: 'relationship', nodeId: `rel${baseIndex}`, requires: [earlierBase.refId, oneBase.refId].sort() });
});
const SOURCE_BLOCK_LIST = SOURCE_BASE_BLOCK_LIST.concat(SOURCE_RELATIONSHIP_BLOCK_LIST);

const seedManifest = ({ standardsDatabase, manifestName, blockList }, done) => {
	const manifest = manifestEditorFactory({ standardsDatabase }).init({ name: manifestName, description: `${manifestName} fixture`, recipe: { recipeName: manifestName } });
	const addNext = (blockIndex) => {
		if (blockIndex >= blockList.length) {
			manifest.save((saveErr, saveReport) => done(saveErr || '', saveReport && saveReport.manifestRefId));
			return;
		}
		const oneBlock = blockList[blockIndex];
		manifest.add({ subject: oneBlock.subject, kind: oneBlock.kind, version: oneBlock.version, requires: oneBlock.requires, description: `${oneBlock.subject} in ${manifestName}`, schemaBlock: { text: oneBlock.text, refId: oneBlock.refId } }, (addErr) => (addErr ? done(addErr) : addNext(blockIndex + 1)));
	};
	addNext(0);
};

// seedStore — ontologyOnly [ontology]; source [twelve bases, eleven relationships]; plainBase [a, b, a_rel_b];
// ontologyFirst [ontology, a, b]. Answers { standardsDatabase, manifestRefIdByName }.
let storeSequence = 0;
const seedStore = (done) => {
	storeSequence += 1;
	standardsDatabaseModule.open({ databaseFilePath: path.join(scratchDirPath, `store${storeSequence}.sqlite3`) }, (openErr, standardsDatabase) => {
		if (openErr) {
			done(openErr);
			return;
		}
		const manifestSpecList = [
			{ manifestName: 'ontologyOnly', blockList: [ONTOLOGY_BLOCK] },
			{ manifestName: 'source', blockList: SOURCE_BLOCK_LIST },
			{ manifestName: 'plainBase', blockList: [SOURCE_BASE_BLOCK_LIST[0], SOURCE_BASE_BLOCK_LIST[1], SOURCE_RELATIONSHIP_BLOCK_LIST[0]] },
			{ manifestName: 'ontologyFirst', blockList: [ONTOLOGY_BLOCK, SOURCE_BASE_BLOCK_LIST[0], SOURCE_BASE_BLOCK_LIST[1]] },
		];
		const manifestRefIdByName = {};
		const seedNext = (specIndex) => {
			if (specIndex >= manifestSpecList.length) {
				done('', { standardsDatabase, manifestRefIdByName });
				return;
			}
			seedManifest({ standardsDatabase, ...manifestSpecList[specIndex] }, (seedErr, manifestRefId) => {
				if (seedErr) {
					done(seedErr);
					return;
				}
				manifestRefIdByName[manifestSpecList[specIndex].manifestName] = manifestRefId;
				seedNext(specIndex + 1);
			});
		};
		seedNext(0);
	});
};

// planFor — seed a fresh store and plan one composition over it; answers (seedErr, { planErr, plan, seeded })
const planFor = ({ composeFactory, compositionOf }, done) => {
	seedStore((seedErr, seeded) => {
		if (seedErr) {
			done(seedErr);
			return;
		}
		const composer = composeFactory({ standardsDatabase: seeded.standardsDatabase, manifestEditor: manifestEditorFactory({ standardsDatabase: seeded.standardsDatabase }) });
		composer.planComposition({ compositionDocument: compositionOf(seeded.manifestRefIdByName) }, (planErr, plan) => done('', { planErr, plan, seeded, composer }));
	});
};
const compositionShell = (overrides) => ({ compositionName: 'orderFixture', description: 'manifest order rule fixture', removeSubjectList: [], addList: [], ...overrides });

// buildOver — build() through its test seam (no validateRecipe) over a store holding a base block for each token, with
// --reuseForgedBlocks: phase A REUSES each stored block (no forge, no graph), there are no bridges, and the finish reaches
// the order judge. Past it, materialize asks the replay double for a graph, which refuses by name: that is how an
// admitted order is seen. Answers (err) — the build's own error text.
const buildOver = ({ buildLib, tokenList }, done) => {
	standardsDatabaseModule.open({ databaseFilePath: path.join(scratchDirPath, `build${tokenList.join('_')}.sqlite3`) }, (openErr, standardsDatabase) => {
		if (openErr) {
			done(`open: ${openErr}`);
			return;
		}
		const saveNext = (tokenIndex) => {
			if (tokenIndex < tokenList.length) {
				const oneBlock = storeBlock({ subject: `${tokenList[tokenIndex]}@1_base`, kind: 'standardBase', nodeId: tokenList[tokenIndex] });
				standardsDatabase.saveBlock({ text: oneBlock.text, kind: oneBlock.kind, subject: oneBlock.subject, version: '1', producedBy: moduleName }, (saveErr) => (saveErr ? done(`seed: ${saveErr}`) : saveNext(tokenIndex + 1)));
				return;
			}
			const forger = Object.assign(() => ({}), {
				resolveBundle: ({ standard }) => ({ standardName: String(standard).toUpperCase(), bundleDir: '/no/bundle/for/this/gate', roundTripValidatorFileName: null }),
				getVersionStamp: () => ({ value: { versionSource: 'published', publishedVersion: '1', snapshotKey: '01' } }),
			});
			const replayRefusalOf = (operationName) => (unusedSpec, callback) => callback(`replay double: ${operationName} reached`);
			const silentXLog = { status: () => {}, error: () => {}, result: () => {}, verbose: () => {} };
			const recipe = { recipeName: `orderFixture_${tokenList.join('_')}`, description: 'manifest order rule fixture', kind: 'dev', hubs: [], bridges: [], standards: tokenList.map((oneToken) => ({ token: oneToken, version: 'current' })) };
			buildLib.build(
				recipe,
				{
					xLog: silentXLog,
					standardsDatabase,
					reuseForgedBlocks: true,
					buildLogsDirPath: path.join(scratchDirPath, 'buildLogs'),
					components: { forger, replayManager: () => ({ create: replayRefusalOf('create'), init: replayRefusalOf('init'), harvest: replayRefusalOf('harvest'), delete: (unusedGraph, callback) => callback('') }), bridgeMaker: () => ({}) },
					fidelityGateRunner: (unusedSpec, callback) => callback('', {}),
					embeddingCoverageGateRunner: (unusedSpec, callback) => callback('', {}),
					roundTripStageRunner: (unusedSpec, callback) => callback('', {}),
				},
				(buildErr) => done(buildErr || ''),
			);
		};
		saveNext(0);
	});
};

// ---- the conjuncts: each judges with the module set it is handed and answers { pass, detail } ----
const conjunctJudgeByRefId = {
	a_ontologyFirstAdmitted: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf([ONTOLOGY_STANDARD_KEY, 'ceds']) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0), baseMember('ceds', 1), relationshipMember(2)], judgedText: 'fixture manifest' });
		done(verdictOf(recipeRefusal === '' && manifestRefusal === '', `recipe: ${JSON.stringify(recipeRefusal)}; manifest: ${JSON.stringify(manifestRefusal)}`));
	},
	b_ontologySecondRefused: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf(['ceds', ONTOLOGY_STANDARD_KEY]) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), ontologyMember(1)], judgedText: 'fixture manifest' });
		const recipeNamed = isRefusal(recipeRefusal) && RULE_REFUSAL_PATTERN.test(recipeRefusal) && /standards\[1\] 'educoredmeontology' is at position 1/.test(recipeRefusal);
		const manifestNamed = isRefusal(manifestRefusal) && RULE_REFUSAL_PATTERN.test(manifestRefusal) && /base block 'educoredmeontology@0_1_base' is at position 1; the lowest position, 0, is held by base block 'ceds@1_0_base'/.test(manifestRefusal);
		done(verdictOf(recipeNamed && manifestNamed, `recipe: ${recipeRefusal}\nmanifest: ${manifestRefusal}`));
	},
	c_withoutOntologyAdmitted: ({ orderRuleJudge }, done) => {
		const recipeRefusal = orderRuleJudge.recipeOrderRefusalOf({ recipe: recipeOf(['ceds', 'ctdl']) });
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), baseMember('ctdl', 1), relationshipMember(2)], judgedText: 'fixture manifest' });
		done(verdictOf(recipeRefusal === '' && manifestRefusal === '', `recipe: ${JSON.stringify(recipeRefusal)}; manifest: ${JSON.stringify(manifestRefusal)}`));
	},
	d_onlyTheBaseCounts: ({ orderRuleJudge }, done) => {
		// the ontology's own layer and a bridge naming the ontology sit late; only the base block is judged
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0), baseMember('ceds', 1), ontologyLayerMember(2), relationshipMember(3)], judgedText: 'fixture manifest' });
		// and a relationship alone (no ontology base) is no ontology at all
		const relationshipOnlyRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), relationshipMember(1)], judgedText: 'fixture manifest' });
		done(verdictOf(manifestRefusal === '' && relationshipOnlyRefusal === '', `with layer: ${JSON.stringify(manifestRefusal)}; relationship only: ${JSON.stringify(relationshipOnlyRefusal)}`));
	},
	e_unparseableBaseRefused: ({ orderRuleJudge }, done) => {
		const manifestRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), { subject: 'educoredmeontology.base', kind: 'standardBase', position: 1 }], judgedText: 'fixture manifest' });
		done(verdictOf(isRefusal(manifestRefusal) && /'educoredmeontology\.base' is a standardBase whose subject does not parse/.test(manifestRefusal), manifestRefusal));
	},
	f_malformedRulesThrow: ({ orderRuleJudge }, done) => {
		const goodRule = { ruleName: 'ontologyFirst', standardKey: ONTOLOGY_STANDARD_KEY, reasonText: 'fixture' };
		const faultCaseList = [
			{ caseName: 'no list', manifestOrderRules: {}, pattern: /lowestPositionRuleList, a list/ },
			{ caseName: 'blank reasonText', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, reasonText: ' ' }] }, pattern: /lacks non-blank reasonText/ },
			{ caseName: 'stranger field', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, position: 0 }] }, pattern: /undeclared field\(s\) position/ },
			{ caseName: 'upper-case standardKey', manifestOrderRules: { lowestPositionRuleList: [{ ...goodRule, standardKey: 'EDUcoreDmeOntology' }] }, pattern: /not a lower-case standard token/ },
			{ caseName: 'one standard ruled twice', manifestOrderRules: { lowestPositionRuleList: [goodRule, { ...goodRule, ruleName: 'again' }] }, pattern: /ruled twice: educoredmeontology/ },
		];
		const missList = faultCaseList
			.map((oneCase) => {
				const thrownMessage = (() => {
					try {
						orderRuleJudge.makeManifestOrderJudge({ manifestOrderRules: oneCase.manifestOrderRules });
						return '';
					} catch (constructionError) {
						return constructionError.message;
					}
				})();
				return oneCase.pattern.test(thrownMessage) ? '' : `${oneCase.caseName}: ${thrownMessage ? `threw '${thrownMessage}'` : 'did not throw'}`;
			})
			.filter(Boolean);
		done(verdictOf(missList.length === 0, missList.join('; ')));
	},
	g_compositionShapes: ({ orderRuleJudge }, done) => {
		// as planComposition lays a plan out: the base's members, then the additions (bases, layers, relationships)
		const manyAdditionList = Array.from({ length: 97 }, (unused, additionIndex) =>
			additionIndex < 60 ? baseMember(`std${String.fromCharCode(97 + (additionIndex % 26))}${additionIndex}`.replace(/[0-9]/g, (digit) => String.fromCharCode(97 + Number(digit))), additionIndex + 1) : relationshipMember(additionIndex + 1),
		);
		const admitRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [ontologyMember(0)].concat(manyAdditionList), judgedText: 'composition fixture (ontology-only base + 97 additions)' });
		const addedLateRefusal = orderRuleJudge.manifestOrderRefusalOf({ memberList: [baseMember('ceds', 0), baseMember('ctdl', 1), ontologyMember(2)], judgedText: 'composition fixture (ontology added to a base without it)' });
		done(
			verdictOf(
				admitRefusal === '' && isRefusal(addedLateRefusal) && /base block 'educoredmeontology@0_1_base' is at position 2/.test(addedLateRefusal),
				`admit: ${JSON.stringify(admitRefusal)}; added late: ${addedLateRefusal}`,
			),
		);
	},
	h_recipeCallSite: ({ recipeLib }, done) => {
		// validateRecipe's referential layer, the one -validate and -build both gate on (actions.js readAndValidate)
		const fullRecipeOf = (tokenList) => ({ schemaVersion: '1.0.0', kind: 'dev', description: 'fixture', hubs: [], bridges: [], ...recipeOf(tokenList) });
		const verdictFor = (tokenList) => recipeLib.validateRecipe(fullRecipeOf(tokenList), { contentValidation: true, availableForges: [ONTOLOGY_STANDARD_KEY, 'ceds'] });
		const firstVerdict = verdictFor([ONTOLOGY_STANDARD_KEY, 'ceds']);
		const swappedVerdict = verdictFor(['ceds', ONTOLOGY_STANDARD_KEY]);
		const withoutVerdict = verdictFor(['ceds']);
		const swappedNamed = !swappedVerdict.valid && swappedVerdict.layers.referential.errors.some((oneError) => /^referential: manifest-order-rule: recipe 'fixture_ceds_educoredmeontology' REFUSED: /.test(oneError) && RULE_REFUSAL_PATTERN.test(oneError));
		done(verdictOf(firstVerdict.valid && withoutVerdict.valid && swappedNamed, `first: ${JSON.stringify(firstVerdict.errors)}; swapped: ${JSON.stringify(swappedVerdict.errors)}; without: ${JSON.stringify(withoutVerdict.errors)}`));
	},
	i_composeAdmitsOntologyOnlyBase: ({ composeFactory }, done) => {
		// THE NEXT WORK'S CASE: a one-member ontology manifest as base, many blocks from another manifest added after it
		planFor(
			{
				composeFactory,
				compositionOf: (manifestRefIdByName) =>
					compositionShell({ basedOnManifestRefId: manifestRefIdByName.ontologyOnly, addList: [{ fromManifestRefId: manifestRefIdByName.source, subjectList: SOURCE_BLOCK_LIST.map((oneBlock) => oneBlock.subject) }] }),
			},
			(seedErr, planned) => {
				if (seedErr || planned.planErr) {
					done(verdictOf(false, `seed: ${seedErr}; plan: ${planned && planned.planErr}`));
					return;
				}
				planned.composer.applyComposition({ plan: planned.plan, compositionText: '{}', compositionFileName: 'orderFixture.compose.json' }, (applyErr, applyReport) => {
					if (applyErr) {
						done(verdictOf(false, `apply: ${applyErr}`));
						return;
					}
					planned.seeded.standardsDatabase.getManifest({ refId: applyReport.manifestRefId }, (readErr, storedManifest) => {
						const lowestMember = storedManifest && storedManifest.members[0];
						const pass = !readErr && storedManifest.members.length === 1 + SOURCE_BLOCK_LIST.length && lowestMember.position === 0 && lowestMember.subject === ONTOLOGY_BASE_SUBJECT;
						done(verdictOf(pass, `read: ${readErr}; members ${storedManifest && storedManifest.members.length}; lowest ${JSON.stringify(lowestMember)}`));
					});
				});
			},
		);
	},
	j_composeRefusesOntologyAddedLate: ({ composeFactory }, done) => {
		planFor(
			{ composeFactory, compositionOf: (manifestRefIdByName) => compositionShell({ basedOnManifestRefId: manifestRefIdByName.plainBase, addList: [{ fromManifestRefId: manifestRefIdByName.ontologyOnly, subjectList: [ONTOLOGY_BASE_SUBJECT] }] }) },
			(seedErr, planned) => {
				const refusalText = planned ? planned.planErr : '';
				done(verdictOf(!seedErr && isRefusal(refusalText) && /composition 'orderFixture' REFUSED/.test(refusalText) && RULE_REFUSAL_PATTERN.test(refusalText) && /'educoredmeontology@0_1_base' is at position 3/.test(refusalText), `seed: ${seedErr}; plan: ${refusalText}`));
			},
		);
	},
	k_composeRefusesRemovedAndReAdded: ({ composeFactory }, done) => {
		planFor(
			{
				composeFactory,
				compositionOf: (manifestRefIdByName) =>
					compositionShell({ basedOnManifestRefId: manifestRefIdByName.ontologyFirst, removeSubjectList: [ONTOLOGY_BASE_SUBJECT], addList: [{ fromManifestRefId: manifestRefIdByName.ontologyOnly, subjectList: [ONTOLOGY_BASE_SUBJECT] }] }),
			},
			(seedErr, planned) => {
				const refusalText = planned ? planned.planErr : '';
				done(verdictOf(!seedErr && isRefusal(refusalText) && RULE_REFUSAL_PATTERN.test(refusalText) && /'educoredmeontology@0_1_base' is at position 2/.test(refusalText), `seed: ${seedErr}; plan: ${refusalText}`));
			},
		);
	},
	l_buildCallSite: ({ buildLib }, done) => {
		buildOver({ buildLib, tokenList: ['ceds', ONTOLOGY_STANDARD_KEY] }, (secondErr) => {
			buildOver({ buildLib, tokenList: [ONTOLOGY_STANDARD_KEY, 'ceds'] }, (firstErr) => {
				const secondRefused = /^compose failed: manifest-order-rule: the build of recipe 'orderFixture_ceds_educoredmeontology' REFUSED: /.test(secondErr) && RULE_REFUSAL_PATTERN.test(secondErr) && /'educoredmeontology@1_base' is at position 1/.test(secondErr);
				const firstPassedTheJudge = /replay double: create reached/.test(firstErr) && !/manifest-order-rule/.test(firstErr);
				done(verdictOf(secondRefused && firstPassedTheJudge, `second: ${secondErr}\nfirst: ${firstErr}`));
			});
		});
	},
	m_shippedRecipe: ({ recipeLib }, done) => {
		// the checked-in acceptance recipe, and the same recipe with its two standards swapped (in memory, never checked in)
		const loaded = recipeLib.loadRecipe(SHIPPED_RECIPE_PATH, { forgesDirPath: path.join(__dirname, '..', '..', '..', 'forges') });
		if (loaded.error) {
			done(verdictOf(false, `load: ${loaded.error}`));
			return;
		}
		const validationOptions = { contentValidation: true, availableForges: [ONTOLOGY_STANDARD_KEY, 'ceds'] };
		const shippedVerdict = recipeLib.validateRecipe(loaded.recipe, validationOptions);
		const swappedVerdict = recipeLib.validateRecipe({ ...loaded.recipe, standards: loaded.recipe.standards.slice().reverse() }, validationOptions);
		const shippedShape = loaded.recipe.standards.map((oneStandard) => oneStandard.token).join(',') === `${ONTOLOGY_STANDARD_KEY},ceds` && loaded.recipe.hubs.length === 0 && loaded.recipe.bridges.length === 0;
		const swappedNamed = !swappedVerdict.valid && swappedVerdict.errors.some((oneError) => RULE_REFUSAL_PATTERN.test(oneError) && /standards\[1\] 'educoredmeontology' is at position 1/.test(oneError));
		done(verdictOf(shippedShape && shippedVerdict.valid && swappedNamed, `shape ${shippedShape}; shipped: ${JSON.stringify(shippedVerdict.errors)}; swapped: ${JSON.stringify(swappedVerdict.errors)}`));
	},
};

// ---- the twins: one named mutation each, and the conjunct that must go red under it ----
const TWIN_LIST = [
	{ twinName: 'judge never refuses', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: "return refusalList.length ? `${moduleName}: ${judgedText} REFUSED: ${refusalList.join('; ')}` : '';", replace: "return '';" },
	{ twinName: 'misplacement never detected', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: 'const misplacedList = ruledMemberList.filter((oneMember) => oneMember !== lowestMember);', replace: 'const misplacedList = ruledMemberList.filter((oneMember) => oneMember.position > rankedMemberList.length);' },
	{ twinName: 'absence refused (completeness demanded)', conjunctRefId: 'c_withoutOntologyAdmitted', modulePath: RULE_MODULE_PATH, find: 'if (misplacedList.length === 0) {', replace: 'if (ruledMemberList.length === 0) { return `rule ${oneRule.ruleName}: absent`; }\n\t\t\t\tif (misplacedList.length === 0) {' },
	{ twinName: 'every kind counts (a layer is taken for the ontology)', conjunctRefId: 'd_onlyTheBaseCounts', modulePath: RULE_MODULE_PATH, find: 'if (memberRow.kind !== vocabulary.SCHEMA_BLOCK_KIND.STANDARD_BASE) {', replace: "if (memberRow.kind === 'relationship') {" },
	{ twinName: 'unparseable base guessed past', conjunctRefId: 'e_unparseableBaseRefused', modulePath: RULE_MODULE_PATH, find: 'if (unparsedList.length) {', replace: 'if (false) {' },
	{ twinName: 'duplicate standardKey check dropped', conjunctRefId: 'f_malformedRulesThrow', modulePath: RULE_MODULE_PATH, find: "return repeatedList.length ? `standardKey(s) ruled twice: ${repeatedList.join(', ')}` : '';", replace: "return '';" },
	{ twinName: 'recipe judged from the last standard', conjunctRefId: 'b_ontologySecondRefused', modulePath: RULE_MODULE_PATH, find: 'position: standardIndex };', replace: 'position: recipe.standards.length - 1 - standardIndex };' },
	{ twinName: 'recipe.js call removed', conjunctRefId: 'h_recipeCallSite', modulePath: RECIPE_MODULE_PATH, find: '[manifestOrderRule.recipeOrderRefusalOf({ recipe })].filter(Boolean)', replace: '[].filter(Boolean)' },
	{ twinName: 'compose-manifest.js call disarmed', conjunctRefId: 'j_composeRefusesOntologyAddedLate', modulePath: COMPOSE_MODULE_PATH, find: 'if (orderRefusal) {', replace: 'if (false) {' },
	{ twinName: 'compose-manifest.js call disarmed', conjunctRefId: 'k_composeRefusesRemovedAndReAdded', modulePath: COMPOSE_MODULE_PATH, find: 'if (orderRefusal) {', replace: 'if (false) {' },
	{ twinName: 'build.js call disarmed', conjunctRefId: 'l_buildCallSite', modulePath: BUILD_MODULE_PATH, find: 'callback(`compose failed: ${orderRefusal}`);\n\t\t\t\treturn;', replace: '/* disarmed: falls through to save and materialize */' },
	{ twinName: 'recipe.js call removed', conjunctRefId: 'm_shippedRecipe', modulePath: RECIPE_MODULE_PATH, find: '[manifestOrderRule.recipeOrderRefusalOf({ recipe })].filter(Boolean)', replace: '[].filter(Boolean)' },
];

// ---- runner ----
const runSequence = (stepList, finalDone) => {
	const runStep = (stepIndex) => {
		if (stepIndex >= stepList.length) {
			finalDone();
			return;
		}
		stepList[stepIndex](() => runStep(stepIndex + 1));
	};
	runStep(0);
};

const refIdList = Object.keys(conjunctJudgeByRefId);
let reportedCount = 0;
// a conjunct whose callback is dropped would let the event loop drain with exit 0 and no tally: refuse that by name
let reportIssued = false;
process.on('beforeExit', () => {
	if (!reportIssued) {
		reportIssued = true;
		harness.ok('the run reached its report (a conjunct or twin dropped its callback)', false, `reported ${reportedCount} of ${refIdList.length + TWIN_LIST.length}`);
		harness.report();
	}
});
harness.section('THE CONJUNCTS — real modules');
runSequence(
	refIdList.map((oneRefId) => (stepDone) =>
		conjunctJudgeByRefId[oneRefId](moduleSetFor([]), (verdict) => {
			reportedCount += 1;
			harness.ok(`${oneRefId} PASS`, verdict.pass, verdict.detail);
			stepDone();
		})),
	() => {
		harness.section('THE TWIN SWEEP — each twin OBSERVED RED under a doubled module (in memory)');
		runSequence(
			TWIN_LIST.map((oneTwin) => (stepDone) =>
				conjunctJudgeByRefId[oneTwin.conjunctRefId](moduleSetFor([oneTwin]), (twinVerdict) => {
					reportedCount += 1;
					harness.ok(`${oneTwin.conjunctRefId} observed RED under '${oneTwin.twinName}'`, !twinVerdict.pass, twinVerdict.detail);
					stepDone();
				})),
			() => {
				harness.equal('every conjunct and every twin reported (a dropped callback fails here)', reportedCount, refIdList.length + TWIN_LIST.length);
				fs.rmSync(scratchDirPath, { recursive: true, force: true });
				reportIssued = true;
				harness.report();
			},
		);
	},
);
