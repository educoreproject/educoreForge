#!/usr/bin/env node
'use strict';

// compareWithOntology.js — the registry compared with the Turtle (educoreOntologyForge Phase 7, 2026-12-12; the comparing half of
// step 4 of the ontology specification's bootstrap). Five fixed lists of lib/vocabulary/vocabulary.js are compared with the
// ontology's Turtle by skos:notation, in BOTH directions:
//   codeValueWithoutNotation   a value in the code that no notation in the Turtle states
//   notationWithoutCodeValue   a notation in the Turtle that no value in the code carries
// Every disagreement is REFUSED BY NAME unless ../ontologyComparisonAllowances.json allows it with a reason, the ontology version
// due to settle it, and who ruled; an allowance that matches no disagreement is refused as STALE. Nothing moves out of the code
// and nothing is written anywhere: this only compares (brief ruling 1: standalone, not in the build, nothing attested).
//
// THE PAIRINGS are COMPARED_LIST_DECLARATION_LIST below, one declared entry each (code sources, Turtle selector, filter), so a
// ruling changes an entry and never the comparison logic. Each was ruled by JOCULAR_EASEL via NIMBLE_MANTEL, 2026-12-12.
//
// THE TURTLE is read through the shared reader lib/turtle-reader (Phase 2), never a copy. By default it is the ontology file of
// the snapshot forges/educoredmeontology/parserDescriptor.ini pins (defaultSnapshot), the file its source profile names as
// carrying the version header (versionIriFileName); --turtleFilePath points the tool at another file, a test fixture.
//
// Module use:  compareWithOntology({ turtleFilePath?, allowanceFilePath? }, callback(errString, comparisonReport))
//              errString is a refusal that stopped the comparison (unreadable Turtle, empty side, malformed allowance);
//              comparisonReport.refusalTextList holds the refused disagreements and stale allowances of a comparison that ran.
//              renderComparisonReport(comparisonReport) -> the printed text.

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const fs = require('fs');
const path = require('path');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const TREE_ROOT = path.join(__dirname, '..', '..', '..');
const turtleReader = require(path.join(TREE_ROOT, 'lib', 'turtle-reader', 'turtle-reader'));
// the tree's throw-to-value adapter for JSON.parse (no try in this module)
const { parseJsonText } = require(path.join(TREE_ROOT, 'lib', 'pesc-release-forge', 'jsonText'));
// the forge framework's own descriptor reader: it keeps defaultSnapshot as written ('02'); qtools-config-file-processor reads it as the number 2
const roster = require(path.join(TREE_ROOT, 'lib', 'forge-framework', 'roster'));
const vocabulary = require(path.join(__dirname, '..', 'vocabulary'));

const ONTOLOGY_FORGE_DIR_PATH = path.join(TREE_ROOT, 'forges', 'educoredmeontology');
const DESCRIPTOR_FILE_PATH = path.join(ONTOLOGY_FORGE_DIR_PATH, roster.DESCRIPTOR_FILE_NAME);
const SOURCE_PROFILE_FILE_PATH = path.join(ONTOLOGY_FORGE_DIR_PATH, 'lib', 'educoredmeontologySourceProfile.json');
const SNAPSHOT_CONTAINER_DIR_PATH = path.join(ONTOLOGY_FORGE_DIR_PATH, 'assets', 'standardSourceData');
const DEFAULT_ALLOWANCE_FILE_PATH = path.join(__dirname, '..', 'ontologyComparisonAllowances.json');

const RDF_IRI = Object.freeze({
	rdfType: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type',
	owlOntology: 'http://www.w3.org/2002/07/owl#Ontology',
	owlVersionInfo: 'http://www.w3.org/2002/07/owl#versionInfo',
	skosInScheme: 'http://www.w3.org/2004/02/skos/core#inScheme',
	skosNotation: 'http://www.w3.org/2004/02/skos/core#notation',
});

const DISAGREEMENT_DIRECTION = Object.freeze({
	CODE_VALUE_WITHOUT_NOTATION: 'codeValueWithoutNotation',
	NOTATION_WITHOUT_CODE_VALUE: 'notationWithoutCodeValue',
});
const DISAGREEMENT_DIRECTION_LIST = Object.freeze(Object.values(DISAGREEMENT_DIRECTION));
const DISAGREEMENT_DIRECTION_TEXT_BY_NAME = Object.freeze({
	codeValueWithoutNotation: 'a value in the code that no skos:notation in the Turtle states',
	notationWithoutCodeValue: 'a skos:notation in the Turtle that no value in the code carries',
});
const ALLOWANCE_FIELD_NAME_LIST = Object.freeze(['comparedListName', 'value', 'direction', 'reason', 'due', 'ruledBy']);
const ALLOWANCE_DUE_PATTERN = /^ontology \d+\.\d+$/;

// THE PAIRINGS (one entry per compared list). codeSourceList: vocabulary exports, read whole (an array's items, an object's
// values) or one named member. turtleSelector: a TURTLE_SELECTOR_BY_NAME entry and its arguments; a selector names what it
// leaves out, and why, so no omission is silent.
const COMPARED_LIST_DECLARATION_LIST = Object.freeze([
	{
		comparedListName: 'meaningKinds',
		codeSourceList: [{ exportName: 'REFERENCE_TIERS' }],
		turtleSelector: { selectorName: 'schemeNotation', schemeLocalName: 'MeaningKindScheme' },
	},
	{
		comparedListName: 'relationEdgeTypes',
		codeSourceList: [{ exportName: 'SKOS_EDGE_TYPES' }, { exportName: 'CLASSIFICATION_EDGE_TYPES' }, { exportName: 'EDGE_TYPES', memberName: 'DECLARED_CORRESPONDENCE' }],
		turtleSelector: { selectorName: 'schemeNotation', schemeLocalName: 'RelationScheme', notationPatternExportName: 'EDGE_TYPE_RE', notationPatternLeftOutReason: 'notation is not an edge type' },
	},
	{
		comparedListName: 'provenanceTiers',
		codeSourceList: [{ exportName: 'PROVENANCE_TIERS' }],
		turtleSelector: { selectorName: 'schemeNotation', schemeLocalName: 'ProvenanceTierScheme' },
	},
	{
		comparedListName: 'standardKinds',
		codeSourceList: [{ exportName: 'STANDARD_KIND_LIST' }],
		turtleSelector: { selectorName: 'schemeNotation', schemeLocalName: 'StandardKindScheme' },
	},
	{
		comparedListName: 'roleValues',
		codeSourceList: [{ exportName: 'DME_ROLES' }],
		turtleSelector: { selectorName: 'annotationLiteral', annotationLocalName: 'graphRoleValue' },
		pairingNote: 'The Turtle has no role scheme; the distinct edc:graphRoleValue literals on its classes are the nearest thing. A real scheme is an ontology 0.5 item.',
	},
]);
const COMPARED_LIST_NAME_LIST = Object.freeze(COMPARED_LIST_DECLARATION_LIST.map((oneDeclaration) => oneDeclaration.comparedListName));

const refusalTextOf = (what, where) => `${moduleName} REFUSED: ${what} — ${where}`;
const compactIriOf = ({ iri, ownNamespaceIri, ownPrefixName }) => (iri.startsWith(ownNamespaceIri) ? `${ownPrefixName}:${iri.slice(ownNamespaceIri.length)}` : iri);
const duplicateOf = (textList) => textList.find((oneText, textIndex) => textList.indexOf(oneText) !== textIndex);

// ---------------------------------------------------------------------
// the default Turtle: the pinned snapshot's ontology file
// ---------------------------------------------------------------------
const sourceProfileOf = () => {
	if (!fs.existsSync(SOURCE_PROFILE_FILE_PATH)) {
		return { problemText: `the ontology forge's source profile '${SOURCE_PROFILE_FILE_PATH}' is absent` };
	}
	const parsed = parseJsonText(fs.readFileSync(SOURCE_PROFILE_FILE_PATH, 'utf8'));
	if (parsed.error) {
		return { problemText: `the source profile '${SOURCE_PROFILE_FILE_PATH}' is not JSON: ${parsed.error}` };
	}
	const missingFieldName = ['versionIriFileName', 'ownNamespaceIri', 'ownPrefixName'].find((oneName) => typeof parsed.value[oneName] !== 'string' || parsed.value[oneName] === '');
	if (missingFieldName !== undefined) {
		return { problemText: `the source profile '${SOURCE_PROFILE_FILE_PATH}' states no ${missingFieldName}` };
	}
	return { sourceProfile: parsed.value };
};

const defaultTurtleFilePathOf = () => {
	const profileReading = sourceProfileOf();
	if (profileReading.problemText !== undefined) {
		return profileReading;
	}
	if (!fs.existsSync(DESCRIPTOR_FILE_PATH)) {
		return { problemText: `'${DESCRIPTOR_FILE_PATH}' is absent; it pins the ontology snapshot` };
	}
	const defaultSnapshotName = roster.readDescriptorSection(DESCRIPTOR_FILE_PATH).valueByName.defaultSnapshot;
	if (typeof defaultSnapshotName !== 'string' || defaultSnapshotName === '') {
		return { problemText: `'${DESCRIPTOR_FILE_PATH}' [${roster.DESCRIPTOR_SECTION_NAME}] states no defaultSnapshot` };
	}
	return { turtleFilePath: path.join(SNAPSHOT_CONTAINER_DIR_PATH, defaultSnapshotName, profileReading.sourceProfile.versionIriFileName) };
};

// ---------------------------------------------------------------------
// the code side
// ---------------------------------------------------------------------
const codeValueReadingOf = ({ codeSource }) => {
	const exported = vocabulary[codeSource.exportName];
	if (exported === undefined || exported === null) {
		return { problemText: `vocabulary.js exports no ${codeSource.exportName}` };
	}
	if (codeSource.memberName !== undefined) {
		const memberText = exported[codeSource.memberName];
		return typeof memberText === 'string' ? { codeValueList: [memberText] } : { problemText: `vocabulary.js ${codeSource.exportName}.${codeSource.memberName} is not a string` };
	}
	const codeValueList = Array.isArray(exported) ? exported.slice() : typeof exported === 'object' ? Object.values(exported) : undefined;
	if (codeValueList === undefined || codeValueList.some((oneValue) => typeof oneValue !== 'string')) {
		return { problemText: `vocabulary.js ${codeSource.exportName} is not a list or an object of strings` };
	}
	return { codeValueList };
};

const codeSideOf = ({ declaration }) => {
	const codeValueList = [];
	for (let sourceIndex = 0; sourceIndex < declaration.codeSourceList.length; sourceIndex++) {
		const reading = codeValueReadingOf({ codeSource: declaration.codeSourceList[sourceIndex] });
		if (reading.problemText !== undefined) {
			return reading;
		}
		codeValueList.push(...reading.codeValueList);
	}
	const duplicateValue = duplicateOf(codeValueList);
	if (duplicateValue !== undefined) {
		return { problemText: `the code side carries '${duplicateValue}' twice` };
	}
	const codeSideText = declaration.codeSourceList.map((oneSource) => (oneSource.memberName === undefined ? oneSource.exportName : `${oneSource.exportName}.${oneSource.memberName}`)).join(' + ');
	return { codeValueList, codeSideText };
};

// ---------------------------------------------------------------------
// the Turtle side: one selector per kind of carrier. THE SELECTOR INTERFACE, every entry of TURTLE_SELECTOR_BY_NAME:
//   ({ tripleList, turtleSelector, ownNamespaceIri, ownPrefixName }) ->
//       { notationList, leftOutList: [{ side, value, reason }], turtleSideText }   what the Turtle states, and what it set aside and why
//     | { problemText }                                                            nothing to compare: the caller refuses
// ---------------------------------------------------------------------
const literalTextListOf = ({ tripleList, subjectIri, predicateIri }) =>
	tripleList.filter((oneTriple) => oneTriple.predicateIri === predicateIri && oneTriple.objectTerm.termKind === 'literal' && (subjectIri === undefined || (oneTriple.subjectTerm.termKind === 'iri' && oneTriple.subjectTerm.iri === subjectIri))).map((oneTriple) => oneTriple.objectTerm.lexicalForm);

const selectSchemeNotations = ({ tripleList, turtleSelector, ownNamespaceIri, ownPrefixName }) => {
	const schemeIri = `${ownNamespaceIri}${turtleSelector.schemeLocalName}`;
	const memberIriList = tripleList
		.filter((oneTriple) => oneTriple.predicateIri === RDF_IRI.skosInScheme && oneTriple.objectTerm.termKind === 'iri' && oneTriple.objectTerm.iri === schemeIri && oneTriple.subjectTerm.termKind === 'iri')
		.map((oneTriple) => oneTriple.subjectTerm.iri)
		.filter((oneIri, iriIndex, iriList) => iriList.indexOf(oneIri) === iriIndex);
	const schemeCompactText = compactIriOf({ iri: schemeIri, ownNamespaceIri, ownPrefixName });
	if (memberIriList.length === 0) {
		return { problemText: `the Turtle has no member of ${schemeCompactText}` };
	}
	const notationPattern = turtleSelector.notationPatternExportName === undefined ? undefined : vocabulary[turtleSelector.notationPatternExportName];
	if (turtleSelector.notationPatternExportName !== undefined && !(notationPattern instanceof RegExp)) {
		return { problemText: `vocabulary.js exports no pattern ${turtleSelector.notationPatternExportName}` };
	}
	const notationList = [];
	const leftOutList = [];
	memberIriList.forEach((memberIri) => {
		const memberNotationList = literalTextListOf({ tripleList, subjectIri: memberIri, predicateIri: RDF_IRI.skosNotation });
		if (memberNotationList.length === 0) {
			leftOutList.push({ side: 'turtle', value: memberIri, reason: `a member of ${schemeCompactText} with no skos:notation` });
			return;
		}
		memberNotationList.forEach((notationText) => {
			if (notationPattern !== undefined && !notationPattern.test(notationText)) {
				leftOutList.push({ side: 'turtle', value: notationText, reason: turtleSelector.notationPatternLeftOutReason });
				return;
			}
			notationList.push(notationText);
		});
	});
	const duplicateNotation = duplicateOf(notationList);
	if (duplicateNotation !== undefined) {
		return { problemText: `the notation '${duplicateNotation}' is stated twice in ${schemeCompactText}` };
	}
	return { notationList, leftOutList, turtleSideText: `skos:notation of ${schemeCompactText} members${notationPattern === undefined ? '' : ` fitting ${turtleSelector.notationPatternExportName}`}` };
};

const selectAnnotationLiterals = ({ tripleList, turtleSelector, ownNamespaceIri, ownPrefixName }) => {
	const annotationIri = `${ownNamespaceIri}${turtleSelector.annotationLocalName}`;
	const annotationCompactText = compactIriOf({ iri: annotationIri, ownNamespaceIri, ownPrefixName });
	const notationList = literalTextListOf({ tripleList, predicateIri: annotationIri }).filter((oneText, textIndex, textList) => textList.indexOf(oneText) === textIndex);
	if (notationList.length === 0) {
		return { problemText: `the Turtle states no ${annotationCompactText}` };
	}
	return { notationList, leftOutList: [], turtleSideText: `distinct ${annotationCompactText} literals` };
};

const TURTLE_SELECTOR_BY_NAME = Object.freeze({
	schemeNotation: selectSchemeNotations,
	annotationLiteral: selectAnnotationLiterals,
});

// ---------------------------------------------------------------------
// the allowances
// ---------------------------------------------------------------------
const allowanceIdentityOf = ({ comparedListName, value, direction }) => `${comparedListName}\u0000${value}\u0000${direction}`;

const allowanceListProblemOf = ({ allowanceList, allowanceFilePath }) => {
	if (!Array.isArray(allowanceList)) {
		return `'${allowanceFilePath}' carries no allowanceList array`;
	}
	for (let allowanceIndex = 0; allowanceIndex < allowanceList.length; allowanceIndex++) {
		const allowance = allowanceList[allowanceIndex];
		const entryText = `allowance ${allowanceIndex} of '${allowanceFilePath}'`;
		const missingFieldName = ALLOWANCE_FIELD_NAME_LIST.find((oneName) => typeof allowance[oneName] !== 'string' || allowance[oneName].trim() === '');
		if (missingFieldName !== undefined) {
			return `${entryText} has no ${missingFieldName} (every entry carries ${ALLOWANCE_FIELD_NAME_LIST.join(', ')})`;
		}
		if (COMPARED_LIST_NAME_LIST.indexOf(allowance.comparedListName) === -1) {
			return `${entryText} names the list '${allowance.comparedListName}', which is not one of ${COMPARED_LIST_NAME_LIST.join(', ')}`;
		}
		if (DISAGREEMENT_DIRECTION_LIST.indexOf(allowance.direction) === -1) {
			return `${entryText} has the direction '${allowance.direction}', which is not one of ${DISAGREEMENT_DIRECTION_LIST.join(', ')}`;
		}
		if (!ALLOWANCE_DUE_PATTERN.test(allowance.due)) {
			return `${entryText} has due '${allowance.due}', which is not an ontology version ('ontology <major>.<minor>')`;
		}
		const earlierIndex = allowanceList.findIndex((oneAllowance) => allowanceIdentityOf(oneAllowance) === allowanceIdentityOf(allowance));
		if (earlierIndex !== allowanceIndex) {
			return `${entryText} allows [${allowance.comparedListName}] '${allowance.value}' ${allowance.direction} twice (also allowance ${earlierIndex})`;
		}
	}
	return '';
};

// ---------------------------------------------------------------------
// one list compared
// ---------------------------------------------------------------------
const disagreementOf = ({ comparedListName, value, direction, sideText, allowanceByIdentity }) => {
	const allowance = allowanceByIdentity[allowanceIdentityOf({ comparedListName, value, direction })];
	if (allowance !== undefined) {
		return { comparedListName, value, direction, verdict: 'allowed', reason: allowance.reason, due: allowance.due, ruledBy: allowance.ruledBy };
	}
	const refusalText = refusalTextOf(`[${comparedListName}] '${value}' ${direction}: ${DISAGREEMENT_DIRECTION_TEXT_BY_NAME[direction]} (${sideText})`, `obtain a ruling; only a ruled disagreement is listed in ontologyComparisonAllowances.json`);
	return { comparedListName, value, direction, verdict: 'refused', refusalText };
};

const comparedListReportOf = ({ declaration, codeSide, turtleSide, allowanceByIdentity }) => {
	const notationSet = new Set(turtleSide.notationList);
	const codeValueSet = new Set(codeSide.codeValueList);
	const sideText = `code ${codeSide.codeSideText}; Turtle ${turtleSide.turtleSideText}`;
	const disagreementList = codeSide.codeValueList
		.filter((oneValue) => !notationSet.has(oneValue))
		.map((oneValue) => disagreementOf({ comparedListName: declaration.comparedListName, value: oneValue, direction: DISAGREEMENT_DIRECTION.CODE_VALUE_WITHOUT_NOTATION, sideText, allowanceByIdentity }))
		.concat(turtleSide.notationList.filter((oneNotation) => !codeValueSet.has(oneNotation)).map((oneNotation) => disagreementOf({ comparedListName: declaration.comparedListName, value: oneNotation, direction: DISAGREEMENT_DIRECTION.NOTATION_WITHOUT_CODE_VALUE, sideText, allowanceByIdentity })));
	return {
		comparedListName: declaration.comparedListName,
		codeSideText: codeSide.codeSideText,
		turtleSideText: turtleSide.turtleSideText,
		codeValueList: codeSide.codeValueList,
		notationList: turtleSide.notationList,
		leftOutList: turtleSide.leftOutList,
		pairingNote: declaration.pairingNote,
		disagreementList,
	};
};

// ---------------------------------------------------------------------
// the comparison
// ---------------------------------------------------------------------
const compareWithOntology = (compareArgs, callback) => {
	const taskList = new taskListPlus();

	// 1. THE TURTLE: the named file or the pinned snapshot's, read by the shared reader
	taskList.push((args, next) => {
		const profileReading = sourceProfileOf();
		if (profileReading.problemText !== undefined) {
			next(refusalTextOf(profileReading.problemText, 'the tool reads the ontology namespace and file name from the forge'));
			return;
		}
		const turtlePathReading = compareArgs.turtleFilePath === undefined ? defaultTurtleFilePathOf() : { turtleFilePath: path.resolve(compareArgs.turtleFilePath) };
		if (turtlePathReading.problemText !== undefined) {
			next(refusalTextOf(turtlePathReading.problemText, 'name a Turtle file with --turtleFilePath, or repair the forge descriptor'));
			return;
		}
		const turtleFilePath = turtlePathReading.turtleFilePath;
		if (!fs.existsSync(turtleFilePath) || !fs.statSync(turtleFilePath).isFile()) {
			next(refusalTextOf(`the Turtle file '${turtleFilePath}' is absent`, 'the comparison never reads a missing side as empty'));
			return;
		}
		const turtleReading = turtleReader.readTurtleText({ turtleText: fs.readFileSync(turtleFilePath, 'utf8'), sourceFileName: path.basename(turtleFilePath) });
		if (turtleReading.refusalText !== undefined) {
			next(refusalTextOf(`the shared reader lib/turtle-reader refused '${turtleFilePath}' [${turtleReading.refusedConstructName}]: ${turtleReading.refusalText}`, 'the comparison reads only what the shared reader reads'));
			return;
		}
		next('', { ...args, turtleFilePath, tripleList: turtleReading.tripleList, ownNamespaceIri: profileReading.sourceProfile.ownNamespaceIri, ownPrefixName: profileReading.sourceProfile.ownPrefixName });
	});

	// 2. THE VERSION the Turtle states: one owl:versionInfo on its owl:Ontology
	taskList.push((args, next) => {
		const ontologyIriList = args.tripleList.filter((oneTriple) => oneTriple.predicateIri === RDF_IRI.rdfType && oneTriple.objectTerm.termKind === 'iri' && oneTriple.objectTerm.iri === RDF_IRI.owlOntology && oneTriple.subjectTerm.termKind === 'iri').map((oneTriple) => oneTriple.subjectTerm.iri);
		const versionInfoList = ontologyIriList.length === 1 ? literalTextListOf({ tripleList: args.tripleList, subjectIri: ontologyIriList[0], predicateIri: RDF_IRI.owlVersionInfo }) : [];
		if (versionInfoList.length !== 1) {
			next(refusalTextOf(`'${args.turtleFilePath}' states ${ontologyIriList.length} owl:Ontology and ${versionInfoList.length} owl:versionInfo on it`, 'the report names the ontology version it compared; exactly one of each is required'));
			return;
		}
		next('', { ...args, versionInfo: versionInfoList[0] });
	});

	// 3. THE ALLOWANCES: every field present and well formed, no entry twice
	taskList.push((args, next) => {
		const allowanceFilePath = path.resolve(compareArgs.allowanceFilePath === undefined ? DEFAULT_ALLOWANCE_FILE_PATH : compareArgs.allowanceFilePath);
		if (!fs.existsSync(allowanceFilePath)) {
			next(refusalTextOf(`the allowance file '${allowanceFilePath}' is absent`, 'an absent allowance file is not an empty one'));
			return;
		}
		const parsed = parseJsonText(fs.readFileSync(allowanceFilePath, 'utf8'));
		if (parsed.error) {
			next(refusalTextOf(`the allowance file '${allowanceFilePath}' is not JSON: ${parsed.error}`, 'repair the file'));
			return;
		}
		const allowanceList = (parsed.value || {}).allowanceList;
		const allowanceProblem = allowanceListProblemOf({ allowanceList, allowanceFilePath });
		if (allowanceProblem !== '') {
			next(refusalTextOf(allowanceProblem, 'repair the entry; an allowance stands only with its reason, its due version and its ruling'));
			return;
		}
		const allowanceByIdentity = {};
		allowanceList.forEach((oneAllowance) => {
			allowanceByIdentity[allowanceIdentityOf(oneAllowance)] = oneAllowance;
		});
		next('', { ...args, allowanceFilePath, allowanceList, allowanceByIdentity });
	});

	// 4. EACH LIST COMPARED, in the declared order
	taskList.push((args, next) => {
		const comparedListReportList = [];
		for (let declarationIndex = 0; declarationIndex < COMPARED_LIST_DECLARATION_LIST.length; declarationIndex++) {
			const declaration = COMPARED_LIST_DECLARATION_LIST[declarationIndex];
			const codeSide = codeSideOf({ declaration });
			if (codeSide.problemText !== undefined) {
				next(refusalTextOf(`[${declaration.comparedListName}] ${codeSide.problemText}`, 'the declared code side must be readable'));
				return;
			}
			const turtleSelector = TURTLE_SELECTOR_BY_NAME[declaration.turtleSelector.selectorName];
			if (turtleSelector === undefined) {
				next(refusalTextOf(`[${declaration.comparedListName}] the selector '${declaration.turtleSelector.selectorName}' is not one of ${Object.keys(TURTLE_SELECTOR_BY_NAME).join(', ')}`, 'COMPARED_LIST_DECLARATION_LIST'));
				return;
			}
			const turtleSide = turtleSelector({ tripleList: args.tripleList, turtleSelector: declaration.turtleSelector, ownNamespaceIri: args.ownNamespaceIri, ownPrefixName: args.ownPrefixName });
			if (turtleSide.problemText !== undefined) {
				next(refusalTextOf(`[${declaration.comparedListName}] ${turtleSide.problemText} in '${args.turtleFilePath}'`, 'the comparison never reads a missing side as empty'));
				return;
			}
			comparedListReportList.push(comparedListReportOf({ declaration, codeSide, turtleSide, allowanceByIdentity: args.allowanceByIdentity }));
		}
		next('', { ...args, comparedListReportList });
	});

	// 5. STALE ALLOWANCES: an allowance no disagreement used
	taskList.push((args, next) => {
		const usedIdentitySet = new Set();
		args.comparedListReportList.forEach((oneReport) => oneReport.disagreementList.forEach((oneDisagreement) => usedIdentitySet.add(allowanceIdentityOf(oneDisagreement))));
		const staleAllowanceList = args.allowanceList
			.filter((oneAllowance) => !usedIdentitySet.has(allowanceIdentityOf(oneAllowance)))
			.map((oneAllowance) => ({ ...oneAllowance, refusalText: refusalTextOf(`stale allowance [${oneAllowance.comparedListName}] '${oneAllowance.value}' ${oneAllowance.direction} matches no disagreement`, `remove it from '${args.allowanceFilePath}'`) }));
		next('', { ...args, staleAllowanceList });
	});

	pipeRunner(taskList.getList(), {}, (pipelineError, args) => {
		if (pipelineError) {
			callback(pipelineError);
			return;
		}
		const refusalTextList = []
			.concat(...args.comparedListReportList.map((oneReport) => oneReport.disagreementList.filter((oneDisagreement) => oneDisagreement.verdict === 'refused').map((oneDisagreement) => oneDisagreement.refusalText)))
			.concat(args.staleAllowanceList.map((oneAllowance) => oneAllowance.refusalText));
		callback('', {
			turtleFilePath: args.turtleFilePath,
			versionInfo: args.versionInfo,
			allowanceFilePath: args.allowanceFilePath,
			comparedListReportList: args.comparedListReportList,
			staleAllowanceList: args.staleAllowanceList,
			refusalTextList,
		});
	});
};

// ---------------------------------------------------------------------
// the printed report
// ---------------------------------------------------------------------
const renderComparisonReport = (comparisonReport) => {
	const lineList = [
		`${moduleName}: the fixed lists of lib/vocabulary/vocabulary.js against the ontology's Turtle, by skos:notation`,
		`Turtle:     ${comparisonReport.turtleFilePath} (owl:versionInfo "${comparisonReport.versionInfo}")`,
		`Allowances: ${comparisonReport.allowanceFilePath}`,
		'',
	];
	comparisonReport.comparedListReportList.forEach((oneReport) => {
		lineList.push(`${oneReport.comparedListName}: code ${oneReport.codeValueList.length} (${oneReport.codeSideText}), Turtle ${oneReport.notationList.length} (${oneReport.turtleSideText})`);
		if (oneReport.pairingNote !== undefined) {
			lineList.push(`  note: ${oneReport.pairingNote}`);
		}
		if (oneReport.disagreementList.length === 0) {
			lineList.push('  agree');
		}
		oneReport.disagreementList.forEach((oneDisagreement) => {
			lineList.push(oneDisagreement.verdict === 'allowed' ? `  allowed: '${oneDisagreement.value}' ${oneDisagreement.direction} — ${oneDisagreement.reason} (due: ${oneDisagreement.due}; ruled by ${oneDisagreement.ruledBy})` : `  ${oneDisagreement.refusalText}`);
		});
		oneReport.leftOutList.forEach((oneLeftOut) => {
			lineList.push(`  left out (${oneLeftOut.side}): ${oneLeftOut.value} — ${oneLeftOut.reason}`);
		});
	});
	comparisonReport.staleAllowanceList.forEach((oneAllowance) => {
		lineList.push(oneAllowance.refusalText);
	});
	const disagreementList = [].concat(...comparisonReport.comparedListReportList.map((oneReport) => oneReport.disagreementList));
	const allowedCount = disagreementList.filter((oneDisagreement) => oneDisagreement.verdict === 'allowed').length;
	lineList.push('');
	lineList.push(`RESULT: ${comparisonReport.comparedListReportList.length} lists compared; ${disagreementList.length} disagreements, ${allowedCount} allowed, ${disagreementList.length - allowedCount} refused; ${comparisonReport.staleAllowanceList.length} stale allowances. ${comparisonReport.refusalTextList.length === 0 ? 'NOTHING REFUSED' : `${comparisonReport.refusalTextList.length} REFUSED`}.`);
	return lineList.join('\n');
};

module.exports = { compareWithOntology, renderComparisonReport, defaultTurtleFilePathOf, COMPARED_LIST_DECLARATION_LIST, DISAGREEMENT_DIRECTION, DEFAULT_ALLOWANCE_FILE_PATH, moduleName };

// ---------------------------------------------------------------------
// by hand
// ---------------------------------------------------------------------
const EXIT_STATUS = Object.freeze({ NOTHING_REFUSED: 0, REFUSED: 1, BAD_ARGUMENTS: 2 });
const ACCEPTED_SWITCH_NAME_LIST = Object.freeze(['help', 'h', 'verbose', 'quiet', 'silent', 'debug', 'noColor']);
const ACCEPTED_VALUE_NAME_LIST = Object.freeze(['turtleFilePath', 'allowanceFilePath']);
const synopsisText = `${moduleName} [--turtleFilePath=<file.ttl>] [--allowanceFilePath=<file.json>] [-help]`;
const helpText = `
NAME
     ${moduleName} -- compare the fixed lists of lib/vocabulary/vocabulary.js with the ontology's Turtle, by skos:notation

SYNOPSIS
     ${synopsisText}

DESCRIPTION
     Reads five lists from lib/vocabulary/vocabulary.js and the ontology's Turtle through the shared reader lib/turtle-reader,
     and compares each list with its pairing in the Turtle, in both directions:
          meaningKinds       REFERENCE_TIERS                 skos:notation of edc:MeaningKindScheme members
          relationEdgeTypes  SKOS_EDGE_TYPES + CLASSIFICATION_EDGE_TYPES + EDGE_TYPES.DECLARED_CORRESPONDENCE
                                                             skos:notation of edc:RelationScheme members fitting EDGE_TYPE_RE
          provenanceTiers    PROVENANCE_TIERS                skos:notation of edc:ProvenanceTierScheme members
          standardKinds      STANDARD_KIND_LIST              skos:notation of edc:StandardKindScheme members
          roleValues         DME_ROLES                       distinct edc:graphRoleValue literals (the Turtle has no role scheme)
     A value in the code with no notation is a codeValueWithoutNotation; a notation with no value in the code is a
     notationWithoutCodeValue. Each disagreement is REFUSED by name unless the allowance file allows it with its reason,
     the ontology version due to settle it and who ruled; an allowance that matches no disagreement is refused as stale.
     What a pairing leaves out of a scheme (a member with no notation, a notation that is not an edge type) is printed
     as 'left out', with the reason.
     Reads only. Writes nothing, changes no list, touches no graph and no container.

OPTIONS
     --turtleFilePath=<file.ttl>
                       The Turtle to compare. Default: the ontology file of the snapshot that
                       forges/educoredmeontology/parserDescriptor.ini pins (defaultSnapshot).
     --allowanceFilePath=<file.json>
                       The allowance file. Default: lib/vocabulary/ontologyComparisonAllowances.json.
     -help, -h         This page.

EXAMPLES
     node lib/vocabulary/tools/${moduleName}.js
     node lib/vocabulary/tools/${moduleName}.js --turtleFilePath=lib/vocabulary/test/fixtures/ontologyComparison/educoreOntology-plantedNotation.ttl

EXIT STATUS
     0 nothing refused;  1 a disagreement or a stale allowance refused, or the comparison itself refused;  2 bad arguments.

FILES
     lib/vocabulary/ontologyComparisonAllowances.json         the ruled disagreements
     forges/educoredmeontology/parserDescriptor.ini           pins the snapshot read by default (read only)
     lib/vocabulary/test/test-ontologyComparison.js           the test, with the planted faults

NOTES
     A new disagreement goes to the design authority for a ruling; it is never added to the allowance file without one.

SEE ALSO
     lib/turtle-reader/README.md;  forges/educoredmeontology/README_identityRules.md
`;

const runFromCommandLine = () => {
	require(path.join(TREE_ROOT, 'test', 'testLib', 'testAppStartup'))({ moduleName, helpText });
	const { xLog, commandLineParameters } = process.global;
	const unknownSwitchName = Object.keys(commandLineParameters.switches || {}).find((oneName) => ACCEPTED_SWITCH_NAME_LIST.indexOf(oneName) === -1);
	const unknownValueName = Object.keys(commandLineParameters.values || {}).find((oneName) => ACCEPTED_VALUE_NAME_LIST.indexOf(oneName) === -1);
	const argumentProblem = unknownSwitchName !== undefined ? `unknown switch -${unknownSwitchName}` : unknownValueName !== undefined ? `unknown option --${unknownValueName}` : (commandLineParameters.fileList || []).length > 0 ? `unexpected argument '${commandLineParameters.fileList[0]}'` : '';
	if (argumentProblem !== '') {
		xLog.error(`${moduleName}: ${argumentProblem}\nSYNOPSIS: ${synopsisText}\n(${moduleName} -help for the full page)`);
		process.exit(EXIT_STATUS.BAD_ARGUMENTS);
	}
	const valueOf = (valueName) => (commandLineParameters.values[valueName] === undefined ? undefined : commandLineParameters.values[valueName][0]);
	compareWithOntology({ turtleFilePath: valueOf('turtleFilePath'), allowanceFilePath: valueOf('allowanceFilePath') }, (compareError, comparisonReport) => {
		if (compareError) {
			xLog.error(compareError);
			process.exit(EXIT_STATUS.REFUSED);
		}
		xLog.result(renderComparisonReport(comparisonReport));
		process.exit(comparisonReport.refusalTextList.length === 0 ? EXIT_STATUS.NOTHING_REFUSED : EXIT_STATUS.REFUSED);
	});
};

if (require.main === module) {
	runFromCommandLine();
}
