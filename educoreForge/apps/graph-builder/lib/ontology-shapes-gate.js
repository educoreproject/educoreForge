'use strict';
const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');
// ontology-shapes-gate.js — the ontology's shapes over a FINISHED graph (educoreOntologyForge Phase 6, VIVACIOUS_TASSEL for
// NIMBLE_MANTEL, 2026-12-12). The ontology a graph holds states its own rules as SHACL shapes; this runs every ACTIVE shape over the
// graph's RDF view (lib/graph-view writes the slice each shape reads; lib/shape-check runs pinned pySHACL on it) and returns one
// verdict row per shape in the shapes file. The shapes are read from the file, never from a list here.
//
// A VERB, NOT A BUILD STAGE (JOCULAR_EASEL's ruling, 2026-12-12). The view needs a finished graph (StandardDefinition and the usage
// patterns are written by finish), and finishing is framework, which this campaign does not change. So the check runs as
// graphBuilder -ontologyShapeCheck on a graph that exists, writes its verdicts to a run directory the caller names, and writes
// NOTHING into any graph. A failed shape is a verdict, never an error: the verb still exits 0 and says so.
//
// WHICH ONTOLOGY: the graph says. Its StandardDefinition whose sourceKey is the ontology forge's declared standardName gives the
// version; the snapshot whose header states that version gives the two files. A graph holding no ontology gets ONE row,
// 'ontologyShape:stage', notRun with the reason (work order D12).
//
// THE ROWS. 'ontologyShape:<shape curie>' for every shape in the file: pass or fail for an active shape, notRun for a deactivated
// one (its reason is the shape's own edc:proof). A slice the view cannot build is a fail row for that shape with the view's reason
// (D13: a failed shape never stops anything). The row's detail is one fixed, parseable sentence (lib/shape-check/README.md, 'The
// detail sentence'); detailFactsOf reads it back. It carries only facts two runs over the same graph must agree on (ruling
// 2026-12-12); runSeconds rides beside it on the row object, in the rows file.
//
// THE IDENTITY RULE. edc:MeaningIdentityShape compares meanings pairwise, which cannot run over a whole graph here: it runs on the
// fixed identity sample, the grouped statement (lib/shape-check/lib/identityGrouping.js) runs over EVERY meaning, and the two are
// held to each other on the sample. A duplicate anywhere, or any disagreement on the sample, fails the row.
//
//   ROW_NAME_PREFIX
//   ontologySourceForVersion({ ontologyVersion, resolveBundle }) → { ontologyFilePath, shapesFilePath, ontologyVersion } | { error }
//   ontologySourceOfGraph({ queryFunction, resolveBundle }, callback(err, { notRunReasonText } | ontologySource))
//   boltQueryFunctionOf({ boltUrl, user, password }) → { queryFunction, close }       READ sessions only
//   cacheQueryFunctionOf({ cacheDirPathList, askFunction, writeCacheDirPath }) → { queryFunction }
//   checkOntologyShapes({ ontologySource, queryFunction, workDirPath, xLog, getConfig }, callback(err, { rowList, report }))
//   checkGraph({ containerName, cacheDirPathList, writeCacheDirPath, outputDirPath, xLog, getConfig, resolveBundle }, callback(err, { rowList, resultText }))
//   detailSentenceOf(detailFacts) → text | { refusalText };  detailFactsOf(text) → detailFacts | { refusalText }
//   ontologyShapeCheckAction(callback)   graphBuilder -ontologyShapeCheck
//
// Async style: callback(errString, result). No async/await, no try/catch-for-control-flow (one at the JSON.parse boundary).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();
const TREE_LIB = path.join(__dirname, '..', '..', '..', 'lib');
const vocabulary = require(path.join(TREE_LIB, 'vocabulary', 'vocabulary'));
const graphView = require(path.join(TREE_LIB, 'graph-view', 'graph-view'));
const shapeCheck = require(path.join(TREE_LIB, 'shape-check', 'shape-check'));
const identityGrouping = require(path.join(TREE_LIB, 'shape-check', 'lib', 'identityGrouping'));
const turtleReader = require(path.join(TREE_LIB, 'turtle-reader', 'turtle-reader'));
// read as text, not required: a JSON require does not survive a moduleDouble compile (the twins compile this file in memory)
const readJsonOf = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'));
const GATE_RULES = readJsonOf(path.join(__dirname, 'ontologyShapesGateRules.json'));
const IDENTITY_RULE = readJsonOf(path.join(TREE_LIB, 'shape-check', 'identityRule.json'));

// every row this check writes is named ROW_NAME_PREFIX + <shape curie>, or + 'stage' when no ontology is held
const ROW_NAME_PREFIX = 'ontologyShape:';
const STAGE_GATE_NAME = `${ROW_NAME_PREFIX}${GATE_RULES.stageRowName}`;
const VERDICT = vocabulary.BUILD_ATTESTATION_VERDICT;
const REPORT_FILE_NAME = 'ontologyShapeCheckReport.json';

// =====================================================================================================================
// THE DETAIL SENTENCE: name=value pairs in a FIXED order per row kind, joined by '; '. A value is JSON (a quoted string or a whole
// number), so no text inside a value can be mistaken for a separator. README.md states the format; the suite parses it back.
// =====================================================================================================================
const DETAIL_FIELD_LIST_BY_ROW_KIND = Object.freeze({
	shapeRan: Object.freeze(['shape', 'verdict', 'focusNodeCount', 'violationCount', 'leftOut', 'method']),
	identityShapeRan: Object.freeze(['shape', 'verdict', 'focusNodeCount', 'violationCount', 'leftOut', 'method', 'identity']),
	shapeNotRun: Object.freeze(['shape', 'verdict', 'reason']),
	// its own last field name, so the sentence says which kind it is (shapeNotRun has the same first three)
	shapeSliceRefused: Object.freeze(['shape', 'verdict', 'sliceRefusal']),
	stageNotRun: Object.freeze(['stage', 'verdict', 'reason']),
});
const DETAIL_PAIR_PATTERN = /^([A-Za-z]+)=("(?:[^"\\]|\\.)*"|-?[0-9]+)(?:; |$)/;
const detailSentenceOf = ({ rowKind, ...valueByName } = {}) => {
	const fieldList = DETAIL_FIELD_LIST_BY_ROW_KIND[rowKind];
	if (fieldList === undefined) {
		return { refusalText: `${moduleName} REFUSED: no detail sentence for row kind ${JSON.stringify(rowKind)}` };
	}
	const badField = fieldList.find((fieldName) => !(typeof valueByName[fieldName] === 'string' || Number.isInteger(valueByName[fieldName])));
	const strayField = Object.keys(valueByName).find((fieldName) => fieldList.indexOf(fieldName) === -1);
	if (badField !== undefined || strayField !== undefined) {
		return { refusalText: `${moduleName} REFUSED: a ${rowKind} detail needs exactly ${fieldList.join(', ')} (text or whole numbers); ${badField !== undefined ? `${badField} is ${JSON.stringify(valueByName[badField])}` : `${strayField} is not one of them`}` };
	}
	return fieldList.map((fieldName) => `${fieldName}=${JSON.stringify(valueByName[fieldName])}`).join('; ');
};
const detailFactsOf = (detailText) => {
	if (typeof detailText !== 'string') {
		return { refusalText: `${moduleName} REFUSED: a detail sentence is text` };
	}
	const valueByName = {};
	const nameList = [];
	let remainingText = detailText;
	while (remainingText.length > 0) {
		const pairMatch = DETAIL_PAIR_PATTERN.exec(remainingText);
		if (!pairMatch) {
			return { refusalText: `${moduleName} REFUSED: the detail sentence does not parse at ${JSON.stringify(remainingText.slice(0, 60))}` };
		}
		nameList.push(pairMatch[1]);
		valueByName[pairMatch[1]] = JSON.parse(pairMatch[2]);
		remainingText = remainingText.slice(pairMatch[0].length);
	}
	const rowKind = Object.keys(DETAIL_FIELD_LIST_BY_ROW_KIND).find((oneKind) => JSON.stringify(DETAIL_FIELD_LIST_BY_ROW_KIND[oneKind]) === JSON.stringify(nameList));
	if (rowKind === undefined) {
		return { refusalText: `${moduleName} REFUSED: the detail sentence names ${nameList.join(', ')}, which is no row kind's field list` };
	}
	return { rowKind, ...valueByName };
};
const rowOf = ({ gate, rowKind, runSeconds, ...valueByName }) => {
	const detail = detailSentenceOf({ rowKind, ...valueByName });
	return detail.refusalText ? { error: detail.refusalText } : { row: { gate, verdict: valueByName.verdict, detail, ...(runSeconds === undefined ? {} : { runSeconds }) } };
};

// =====================================================================================================================
// WHICH ONTOLOGY: the snapshot whose ontology file states the version. The forge reads the version as the last '/'-segment of
// the header's owl:versionIRI; so does this, through the shared reader, by the IRIs in ontologyShapesGateRules.json.
// =====================================================================================================================
const headerVersionOf = ({ ontologyFilePath }) => {
	const read = turtleReader.readTurtleText({ turtleText: fs.readFileSync(ontologyFilePath, 'utf8'), sourceFileName: path.basename(ontologyFilePath) });
	if (read.refusalText) {
		return { error: read.refusalText };
	}
	const headerIriList = read.tripleList.filter((oneTriple) => oneTriple.predicateIri === GATE_RULES.rdfTypeIri && oneTriple.objectTerm.termKind === 'iri' && oneTriple.objectTerm.iri === GATE_RULES.documentHeaderTypeIri && oneTriple.subjectTerm.termKind === 'iri').map((oneTriple) => oneTriple.subjectTerm.iri);
	const versionIriList = read.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'iri' && headerIriList.indexOf(oneTriple.subjectTerm.iri) !== -1 && oneTriple.predicateIri === GATE_RULES.versionIriPredicateIri && oneTriple.objectTerm.termKind === 'iri').map((oneTriple) => oneTriple.objectTerm.iri);
	if (headerIriList.length !== 1 || versionIriList.length !== 1) {
		return { error: `${ontologyFilePath} states ${headerIriList.length} ontology header(s) and ${versionIriList.length} owl:versionIRI(s); exactly one of each` };
	}
	return { ontologyVersion: versionIriList[0].split('/').pop() };
};
const ontologySourceForVersion = ({ ontologyVersion, resolveBundle } = {}) => {
	if (typeof ontologyVersion !== 'string' || ontologyVersion === '' || typeof resolveBundle !== 'function') {
		return { error: `${moduleName} REFUSED: ontologySourceForVersion needs ontologyVersion (text) and resolveBundle` };
	}
	const bundle = resolveBundle({ standard: GATE_RULES.ontologyStandardKey });
	if (bundle.error) {
		return { error: bundle.error };
	}
	const snapshotParentDirPath = path.join(bundle.bundleDir, GATE_RULES.snapshotParentDirRelativePath);
	const snapshotDirNameList = fs.readdirSync(snapshotParentDirPath, { withFileTypes: true }).filter((oneEntry) => oneEntry.isDirectory()).map((oneEntry) => oneEntry.name).sort();
	const matchList = [];
	for (const snapshotDirName of snapshotDirNameList) {
		const ontologyFilePath = path.join(snapshotParentDirPath, snapshotDirName, GATE_RULES.ontologyFileName);
		const shapesFilePath = path.join(snapshotParentDirPath, snapshotDirName, GATE_RULES.shapesFileName);
		if (!fs.existsSync(ontologyFilePath) || !fs.existsSync(shapesFilePath)) {
			return { error: `${moduleName} REFUSED: snapshot ${snapshotDirName} of ${GATE_RULES.ontologyStandardKey} lacks ${GATE_RULES.ontologyFileName} or ${GATE_RULES.shapesFileName}` };
		}
		const header = headerVersionOf({ ontologyFilePath });
		if (header.error) {
			return { error: `${moduleName} REFUSED: snapshot ${snapshotDirName}: ${header.error}` };
		}
		if (vocabulary.slugifyVersion(header.ontologyVersion) === vocabulary.slugifyVersion(ontologyVersion)) {
			matchList.push({ ontologyFilePath, shapesFilePath, ontologyVersion: header.ontologyVersion });
		}
	}
	if (matchList.length !== 1) {
		return { error: `${moduleName} REFUSED: ${matchList.length} snapshots of ${GATE_RULES.ontologyStandardKey} state version ${ontologyVersion} (of ${snapshotDirNameList.join(', ')}); exactly one must` };
	}
	return matchList[0];
};
// the graph names its ontology: the StandardDefinition (written by finish, standard-definition-finisher.js) whose sourceKey is
// the ontology forge's declared standardName
const ontologyVersionStatementOf = ({ standardName }) => `MATCH (s:\`${vocabulary.SELF_DOC.NODE_LABELS.STANDARD_DEFINITION}\`) WHERE s.sourceKey = ${JSON.stringify(standardName)} RETURN s.version AS version ORDER BY version`;
const ontologySourceOfGraph = ({ queryFunction, resolveBundle } = {}, callback) => {
	if (typeof queryFunction !== 'function' || typeof resolveBundle !== 'function') {
		callback(`${moduleName} REFUSED: ontologySourceOfGraph needs a queryFunction and resolveBundle`);
		return;
	}
	const bundle = resolveBundle({ standard: GATE_RULES.ontologyStandardKey });
	if (bundle.error) {
		callback(bundle.error);
		return;
	}
	queryFunction({ cypherText: ontologyVersionStatementOf({ standardName: bundle.standardName }) }, (queryError, answer) => {
		if (queryError) {
			callback(`${moduleName}: reading which ontology the graph holds: ${queryError}`);
			return;
		}
		const versionList = answer.rowList.map((oneRow) => oneRow[0]);
		if (versionList.length === 0) {
			callback('', { notRunReasonText: `the graph holds no ${bundle.standardName} StandardDefinition, so there are no ontology shapes to run` });
			return;
		}
		if (versionList.length > 1 || typeof versionList[0] !== 'string' || versionList[0] === '') {
			callback(`${moduleName} REFUSED: the graph's ${bundle.standardName} StandardDefinition versions are ${JSON.stringify(versionList)}; exactly one version, as text, is required`);
			return;
		}
		const ontologySource = ontologySourceForVersion({ ontologyVersion: versionList[0], resolveBundle });
		callback(ontologySource.error || '', ontologySource.error ? undefined : ontologySource);
	});
};

// =====================================================================================================================
// THE QUERY FUNCTIONS graph-view reads through: ({ cypherText }, callback(err, { rowList })), a row being a list of plain values
// =====================================================================================================================
const boltQueryFunctionOf = ({ boltUrl, user, password } = {}) => {
	const neo4j = require('neo4j-driver');
	const driver = neo4j.driver(boltUrl, neo4j.auth.basic(user, password), { encrypted: false });
	const plainOf = (oneValue) => {
		if (neo4j.isInt(oneValue)) {
			return oneValue.toNumber();
		}
		if (Array.isArray(oneValue)) {
			return oneValue.map(plainOf);
		}
		if (oneValue && typeof oneValue === 'object' && oneValue.constructor === Object) {
			return Object.keys(oneValue).reduce((soFar, propertyName) => ({ ...soFar, [propertyName]: plainOf(oneValue[propertyName]) }), {});
		}
		return oneValue;
	};
	const queryFunction = ({ cypherText }, callback) => {
		const session = driver.session({ defaultAccessMode: neo4j.session.READ });
		session.executeRead((transaction) => transaction.run(cypherText)).then(
			(result) => session.close().then(() => callback('', { rowList: result.records.map((oneRecord) => oneRecord.keys.map((columnName) => plainOf(oneRecord.get(columnName)))) })),
			(queryError) => session.close().then(() => callback(`the graph refused a statement: ${queryError.message}`)),
		);
	};
	return { queryFunction, close: (callback) => driver.close().then(() => callback(''), (closeError) => callback(`closing the bolt driver: ${closeError.message}`)) };
};
const cacheFileNameOf = (cypherText) => `${crypto.createHash('sha256').update(cypherText, 'utf8').digest('hex')}.json`;
const cacheQueryFunctionOf = ({ cacheDirPathList, askFunction, writeCacheDirPath } = {}) => {
	if (!Array.isArray(cacheDirPathList) || (askFunction !== null && typeof askFunction !== 'function') || (writeCacheDirPath !== null && typeof writeCacheDirPath !== 'string')) {
		return { error: `${moduleName} REFUSED: cacheQueryFunctionOf needs cacheDirPathList (a list), askFunction (a query function or null: cache only) and writeCacheDirPath (a path or null)` };
	}
	const missingDirPath = cacheDirPathList.find((dirPath) => !fs.existsSync(dirPath));
	if (missingDirPath !== undefined) {
		return { error: `${moduleName} REFUSED: query cache directory ${missingDirPath} does not exist` };
	}
	const answerCountBySource = { cache: 0, graph: 0 };
	const queryFunction = ({ cypherText }, callback) => {
		const cacheFileName = cacheFileNameOf(cypherText);
		const cachedFilePath = cacheDirPathList.map((dirPath) => path.join(dirPath, cacheFileName)).find((filePath) => fs.existsSync(filePath));
		if (cachedFilePath !== undefined) {
			let cached;
			try {
				cached = JSON.parse(fs.readFileSync(cachedFilePath, 'utf8'));
			} catch (parseError) {
				callback(`${cachedFilePath} is not JSON: ${parseError.message}`);
				return;
			}
			if (cached.cypherText !== cypherText || !Array.isArray(cached.rowList)) {
				callback(`${cachedFilePath} does not hold this statement's answer (its cypherText differs, or it has no rowList)`);
				return;
			}
			answerCountBySource.cache += 1;
			callback('', { rowList: cached.rowList });
			return;
		}
		if (askFunction === null) {
			callback(`cache only: no cached answer (${cacheFileName}) in ${cacheDirPathList.join(', ')} for: ${cypherText.split('\n')[0].slice(0, 120)}`);
			return;
		}
		askFunction({ cypherText }, (askError, answer) => {
			if (askError) {
				callback(askError);
				return;
			}
			answerCountBySource.graph += 1;
			if (writeCacheDirPath !== null) {
				fs.mkdirSync(writeCacheDirPath, { recursive: true });
				fs.writeFileSync(path.join(writeCacheDirPath, cacheFileName), JSON.stringify({ cypherText, rowList: answer.rowList }));
			}
			callback('', answer);
		});
	};
	return { queryFunction, answerCountBySource };
};

// =====================================================================================================================
// THE STAGE
// =====================================================================================================================
// the shapes file's deactivated TOP shapes (a top shape has a target, as graph-view reads it), each with the reason the file gives
// (its edc:proof), in curie order
const deactivatedShapeListOf = ({ shapesFilePath, viewRule }) => {
	const read = turtleReader.readTurtleText({ turtleText: fs.readFileSync(shapesFilePath, 'utf8'), sourceFileName: path.basename(shapesFilePath) });
	if (read.refusalText) {
		return { error: read.refusalText };
	}
	const objectListOf = (subjectIri, predicateIri) => read.tripleList.filter((oneTriple) => oneTriple.subjectTerm.termKind === 'iri' && oneTriple.subjectTerm.iri === subjectIri && oneTriple.predicateIri === predicateIri).map((oneTriple) => oneTriple.objectTerm);
	const shapeIriList = [...new Set(read.tripleList.filter((oneTriple) => GATE_RULES.topShapeTargetPredicateIriList.indexOf(oneTriple.predicateIri) !== -1 && oneTriple.subjectTerm.termKind === 'iri').map((oneTriple) => oneTriple.subjectTerm.iri))];
	const deactivatedList = shapeIriList
		.filter((shapeIri) => objectListOf(shapeIri, GATE_RULES.deactivatedPredicateIri).some((oneTerm) => oneTerm.termKind === 'literal' && oneTerm.lexicalForm === 'true'))
		.map((shapeIri) => {
			const reasonList = objectListOf(shapeIri, GATE_RULES.notRunReasonPredicateIri).filter((oneTerm) => oneTerm.termKind === 'literal').map((oneTerm) => oneTerm.lexicalForm);
			return { shapeCurie: viewRule.curieOf(shapeIri), reasonText: reasonList.length === 1 ? `deactivated in the shapes file: ${reasonList[0]}` : '' };
		});
	const reasonless = deactivatedList.find((oneShape) => oneShape.reasonText === '');
	if (reasonless) {
		return { error: `${moduleName} REFUSED: ${reasonless.shapeCurie} is deactivated and states no single reason (${GATE_RULES.notRunReasonPredicateIri}); a notRun row says why` };
	}
	const activeCount = shapeIriList.length - deactivatedList.length;
	if (activeCount !== viewRule.activeShapeIriList.length) {
		return { error: `${moduleName} REFUSED: the shapes file names ${activeCount} active shapes and the view rule ${viewRule.activeShapeIriList.length}` };
	}
	return { deactivatedList: deactivatedList.sort((shapeOne, shapeTwo) => (shapeOne.shapeCurie < shapeTwo.shapeCurie ? -1 : 1)) };
};
const leftOutTextOf = (leftOutCountByFamilyAndCase) => {
	const nameList = Object.keys(leftOutCountByFamilyAndCase).sort();
	return nameList.length === 0 ? 'none' : nameList.map((countName) => `${countName} ${leftOutCountByFamilyAndCase[countName]}`).join(', ');
};
const sliceFileNameOf = (shapeCurie) => `${shapeCurie.replace(/[^A-Za-z0-9]+/g, '_')}.nt`;

const checkOntologyShapes = ({ ontologySource, queryFunction, workDirPath, xLog, getConfig } = {}, callback) => {
	if (!ontologySource || typeof queryFunction !== 'function' || typeof workDirPath !== 'string' || !xLog || typeof getConfig !== 'function') {
		callback(`${moduleName} REFUSED: checkOntologyShapes needs ontologySource, queryFunction, workDirPath, xLog and getConfig`);
		return;
	}
	const loaded = graphView.loadViewRule({ ontologyTurtleText: fs.readFileSync(ontologySource.ontologyFilePath, 'utf8'), shapesTurtleText: fs.readFileSync(ontologySource.shapesFilePath, 'utf8') });
	if (loaded.refusalText) {
		callback(`${moduleName}: the view rule of ontology ${ontologySource.ontologyVersion}: ${loaded.refusalText}`);
		return;
	}
	const viewRule = loaded.viewRule;
	const deactivated = deactivatedShapeListOf({ shapesFilePath: ontologySource.shapesFilePath, viewRule });
	const prepared = graphView.prepareExport({ viewRule });
	const venvDirPath = shapeCheck.venvDirPathFor(getConfig);
	const firstRefusal = deactivated.error || prepared.refusalText || venvDirPath.error;
	if (firstRefusal) {
		callback(firstRefusal);
		return;
	}
	fs.mkdirSync(workDirPath, { recursive: true });
	const activeShapeCurieList = viewRule.activeShapeIriList.map(viewRule.curieOf).sort();
	// the slice each shape reads: its declared group's (ontologyShapesGateRules.json sliceGroupList), else its own terms'
	const groupedShapeCurieList = GATE_RULES.sliceGroupList.reduce((soFar, oneGroup) => soFar.concat(oneGroup.shapeCurieList), []);
	const strayGroupShape = groupedShapeCurieList.find((shapeCurie, shapeIndex) => activeShapeCurieList.indexOf(shapeCurie) === -1 || groupedShapeCurieList.indexOf(shapeCurie) !== shapeIndex);
	if (strayGroupShape !== undefined) {
		callback(`${moduleName} REFUSED: sliceGroupList names ${strayGroupShape}, which is no active shape of ontology ${ontologySource.ontologyVersion} or is listed twice`);
		return;
	}
	const sliceShapeCurieListOf = (shapeCurie) => (GATE_RULES.sliceGroupList.find((oneGroup) => oneGroup.shapeCurieList.indexOf(shapeCurie) !== -1) || { shapeCurieList: [shapeCurie] }).shapeCurieList;
	const sliceBySliceName = {};
	// a group's slice is exported once and read by each of its shapes
	const sliceFor = (sliceShapeCurieList, sliceCallback) => {
		const sliceName = sliceShapeCurieList.join('+');
		if (sliceBySliceName[sliceName]) {
			sliceCallback(sliceBySliceName[sliceName].exportError || '', sliceBySliceName[sliceName]);
			return;
		}
		graphView.exportShapeSlice({ viewRule, shapeCurieList: sliceShapeCurieList, queryFunction, pageRowLimit: GATE_RULES.pageRowLimit, identitySampleSize: GATE_RULES.identitySampleSize }, (exportError, slice) => {
			if (exportError) {
				sliceBySliceName[sliceName] = { exportError };
				sliceCallback(exportError);
				return;
			}
			const dataFilePath = path.join(workDirPath, sliceFileNameOf(sliceName));
			fs.writeFileSync(dataFilePath, slice.lineList.length ? `${slice.lineList.join('\n')}\n` : '');
			sliceBySliceName[sliceName] = { slice, dataFilePath };
			sliceCallback('', sliceBySliceName[sliceName]);
		});
	};
	const report = { ontologyVersion: ontologySource.ontologyVersion, shapeReportList: [] };
	const taskList = new taskListPlus();

	taskList.push((args, next) => {
		shapeCheck.ensureEnvironment({ venvDirPath: venvDirPath.value }, (environmentError, environment) => {
			if (environmentError) {
				next(environmentError);
				return;
			}
			const versionByName = environment.packageVersionList.reduce((soFar, onePackage) => ({ ...soFar, [onePackage.packageName]: onePackage.version }), {});
			const methodText = `pySHACL ${versionByName.pyshacl} with rdflib ${versionByName.rdflib}, ontology ${ontologySource.ontologyVersion}, over the graph-view slice of each shape (pageRowLimit ${GATE_RULES.pageRowLimit}, identitySampleSize ${GATE_RULES.identitySampleSize})`;
			next('', { ...args, pythonPath: environment.pythonPath, methodText });
		});
	});

	taskList.push((args, next) => {
		// the identity rule over EVERY meaning, and over the sample the identity shape will read
		const statementPair = [null, GATE_RULES.identitySampleSize].map((sampleSize) => identityGrouping.identityStatementOf({ viewRule, graphNames: prepared.graphNames, identityRule: IDENTITY_RULE, sampleSize }));
		const statementRefusal = statementPair.find((oneStatement) => oneStatement.refusalText);
		if (statementRefusal) {
			next(statementRefusal.refusalText);
			return;
		}
		queryFunction({ cypherText: statementPair[0].cypherText }, (wholeError, wholeAnswer) => {
			if (wholeError) {
				next(`the identity statement over every meaning: ${wholeError}`);
				return;
			}
			queryFunction({ cypherText: statementPair[1].cypherText }, (sampleError, sampleAnswer) => {
				if (sampleError) {
					next(`the identity statement over the sample: ${sampleError}`);
					return;
				}
				const wholeGrouping = identityGrouping.identityGroupingOf({ answerRowList: wholeAnswer.rowList });
				const sampleGrouping = identityGrouping.identityGroupingOf({ answerRowList: sampleAnswer.rowList });
				const groupingRefusal = wholeGrouping.refusalText || sampleGrouping.refusalText;
				if (groupingRefusal) {
					next(groupingRefusal);
					return;
				}
				report.identity = { slotCurieList: statementPair[0].slotCurieList, wholeGrouping, sampleGrouping };
				next('', { ...args, wholeGrouping, sampleGrouping });
			});
		});
	});

	activeShapeCurieList.forEach((shapeCurie) => {
		taskList.push((args, next) => {
			const shapeStart = Date.now();
			sliceFor(sliceShapeCurieListOf(shapeCurie), (exportError, exported) => {
				if (exportError) {
					// D13: a slice the view cannot build fails THIS shape, with the view's reason; the other shapes still run
					const refused = rowOf({ gate: `${ROW_NAME_PREFIX}${shapeCurie}`, rowKind: 'shapeSliceRefused', runSeconds: Math.round((Date.now() - shapeStart) / 100) / 10, shape: shapeCurie, verdict: VERDICT.FAIL, sliceRefusal: `the view could not build its slice: ${exportError}` });
					if (refused.error) {
						next(refused.error);
						return;
					}
					xLog.status(`  [ontologyShapes] ${shapeCurie}: fail, the view could not build its slice`);
					report.shapeReportList.push({ shapeCurie, row: refused.row, sliceRefusalText: String(exportError) });
					next('', { ...args, rowList: (args.rowList || []).concat([refused.row]) });
					return;
				}
				const { slice, dataFilePath } = exported;
				const exportSeconds = (Date.now() - shapeStart) / 1000;
				shapeCheck.runShape({ pythonPath: args.pythonPath, ontologyFilePath: ontologySource.ontologyFilePath, shapesFilePath: ontologySource.shapesFilePath, shapeIri: viewRule.iriOf(shapeCurie), dataFilePath }, (runError, shapeRun) => {
					if (runError) {
						next(`${shapeCurie}: ${runError}`);
						return;
					}
					const isIdentityShape = shapeCurie === IDENTITY_RULE.identityShapeCurie;
					const agreementText = isIdentityShape ? identityGrouping.identityAgreementOf({ sampleGrouping: args.sampleGrouping, identityShapeRun: shapeRun }) : '';
					const identityFails = isIdentityShape && (args.wholeGrouping.duplicateGroupList.length > 0 || agreementText !== '');
					const verdict = shapeRun.verdict === VERDICT.FAIL || identityFails ? VERDICT.FAIL : VERDICT.PASS;
					const identityText = isIdentityShape
						? `the grouped statement keyed ${args.wholeGrouping.meaningCount} meanings (${args.wholeGrouping.nonTermMeaningCount} non-term, ${args.wholeGrouping.termMeaningCount} term) to ${args.wholeGrouping.identityCount} identities, ${args.wholeGrouping.duplicateGroupList.length} duplicate group(s); on the sample of ${GATE_RULES.identitySampleSize} ${agreementText === '' ? 'it and the shape agree' : `it and the shape DISAGREE: ${agreementText}`}`
						: undefined;
					const made = rowOf({
						gate: `${ROW_NAME_PREFIX}${shapeCurie}`,
						rowKind: isIdentityShape ? 'identityShapeRan' : 'shapeRan',
						runSeconds: Math.round((Date.now() - shapeStart) / 100) / 10,
						shape: shapeCurie,
						verdict,
						focusNodeCount: shapeRun.focusNodeCount,
						violationCount: shapeRun.violationCount,
						leftOut: leftOutTextOf(slice.leftOutCountByFamilyAndCase),
						method: args.methodText,
						...(isIdentityShape ? { identity: identityText } : {}),
					});
					if (made.error) {
						next(made.error);
						return;
					}
					xLog.status(`  [ontologyShapes] ${shapeCurie}: ${verdict}, ${shapeRun.focusNodeCount} checked, ${shapeRun.violationCount} violation(s), ${slice.lineList.length} lines (${exportSeconds}s export, ${shapeRun.runSeconds}s check, ${shapeRun.peakMemoryMegabytes} MB)`);
					report.shapeReportList.push({ shapeCurie, row: made.row, sliceLineCount: slice.lineList.length, sliceFileName: path.basename(dataFilePath), exportSeconds, rowCountByFamily: slice.rowCountByFamily, leftOutCountByFamilyAndCase: slice.leftOutCountByFamilyAndCase, shapeRun });
					next('', { ...args, rowList: (args.rowList || []).concat([made.row]) });
				});
			});
		});
	});

	pipeRunner(taskList.getList(), {}, (stageError, args) => {
		if (stageError) {
			callback(`${moduleName}: ${stageError}`);
			return;
		}
		const notRunRowList = [];
		for (const oneShape of deactivated.deactivatedList) {
			const made = rowOf({ gate: `${ROW_NAME_PREFIX}${oneShape.shapeCurie}`, rowKind: 'shapeNotRun', shape: oneShape.shapeCurie, verdict: VERDICT.NOT_RUN, reason: oneShape.reasonText });
			if (made.error) {
				callback(made.error);
				return;
			}
			notRunRowList.push(made.row);
		}
		const rowList = (args.rowList || []).concat(notRunRowList).sort((rowOne, rowTwo) => (rowOne.gate < rowTwo.gate ? -1 : 1));
		callback('', { rowList, report: { ...report, rowList } });
	});
};

// =====================================================================================================================
// -ontologyShapeCheck: the check on a FINISHED graph that exists. The graph is read either by bolt from a running container on
// this machine (its port and credential read from the container, never printed; READ sessions only), or from query-cache
// directories alone (files named by the sha256 of the statement, { cypherText, rowList }), or both: the caches first, the
// container for what they lack, its answers written to --writeQueryCacheDirPath when that is given. Nothing is written to a graph.
// The verdicts go to --outputDirPath (required, no default): ontologyShapeRows.json (the rows, runSeconds beside the detail),
// ontologyShapeCheckReport.json (the run facts and per-shape evidence) and ontologyShapeSlices/ (the slices pySHACL read).
// =====================================================================================================================
const ONTOLOGY_SHAPE_CHECK_ROWS_FILE_NAME = 'ontologyShapeRows.json';
const checkGraph = ({ containerName, cacheDirPathList, writeCacheDirPath, outputDirPath, xLog, getConfig, resolveBundle } = {}, callback) => {
	if (typeof outputDirPath !== 'string' || outputDirPath === '' || !Array.isArray(cacheDirPathList) || (!containerName && cacheDirPathList.length === 0) || typeof resolveBundle !== 'function') {
		callback('REFUSED — outputDirPath (a directory for the rows, the report and the slices) is required, with containerName (a running graph on this machine) or cacheDirPathList (one or more query-cache directories) or both. None has a default.');
		return;
	}
	if (writeCacheDirPath && !containerName) {
		callback('REFUSED — writeQueryCacheDirPath records answers read from a graph, and no containerName names one');
		return;
	}
	const openGraph = (openCallback) => {
		if (!containerName) {
			openCallback('', null);
			return;
		}
		require(path.join(TREE_LIB, 'graph-connection', 'containerBolt')).resolveContainerBolt({ containerName }, (boltError, bolt) => openCallback(boltError, bolt ? { ...boltQueryFunctionOf(bolt), containerName } : null));
	};
	openGraph((openError, graph) => {
		if (openError) {
			callback(openError);
			return;
		}
		const closeGraph = (closeCallback) => (graph ? graph.close(closeCallback) : closeCallback(''));
		const cached = cacheQueryFunctionOf({ cacheDirPathList, askFunction: graph ? graph.queryFunction : null, writeCacheDirPath: writeCacheDirPath || null });
		if (cached.error) {
			closeGraph(() => callback(cached.error));
			return;
		}
		const startedAt = Date.now();
		const readFromText = `${containerName ? `'${containerName}' (bolt, read only)` : 'the query caches alone'}${cacheDirPathList.length ? `, caches first: ${cacheDirPathList.join(', ')}` : ''}`;
		ontologySourceOfGraph({ queryFunction: cached.queryFunction, resolveBundle }, (sourceError, ontologySource) => {
			const finishWith = (checkError, checked) => {
				closeGraph((closeError) => {
					if (checkError || closeError) {
						callback(checkError || closeError);
						return;
					}
					const totalSeconds = Math.round((Date.now() - startedAt) / 100) / 10;
					const runFacts = { ontologyVersion: ontologySource.ontologyVersion || null, containerName: containerName || null, cacheDirPathList, answerCountBySource: cached.answerCountBySource, totalSeconds };
					fs.mkdirSync(outputDirPath, { recursive: true });
					fs.writeFileSync(path.join(outputDirPath, REPORT_FILE_NAME), `${JSON.stringify({ ...runFacts, ...checked.report }, null, '\t')}\n`);
					fs.writeFileSync(path.join(outputDirPath, ONTOLOGY_SHAPE_CHECK_ROWS_FILE_NAME), `${JSON.stringify({ ...runFacts, rowList: checked.rowList }, null, '\t')}\n`);
					const verdictLineList = checked.rowList.map((oneRow) => `  ${oneRow.verdict.padEnd(7)} ${oneRow.gate}${oneRow.runSeconds === undefined ? '' : ` (${oneRow.runSeconds}s)`}`);
					callback('', {
						rowList: checked.rowList,
						resultText: [`ontologyShapeCheck: ${checked.rowList.length} rows, ${checked.rowList.filter((oneRow) => oneRow.verdict === VERDICT.FAIL).length} fail, in ${totalSeconds}s (answers: ${JSON.stringify(cached.answerCountBySource)})`].concat(verdictLineList, [`rows: ${path.join(outputDirPath, ONTOLOGY_SHAPE_CHECK_ROWS_FILE_NAME)}`]).join('\n'),
					});
				});
			};
			if (sourceError) {
				finishWith(sourceError);
				return;
			}
			if (ontologySource.notRunReasonText) {
				const made = rowOf({ gate: STAGE_GATE_NAME, rowKind: 'stageNotRun', stage: 'ontologyShapes', verdict: VERDICT.NOT_RUN, reason: ontologySource.notRunReasonText });
				xLog.status(`[ontologyShapeCheck] notRun over ${readFromText}: ${ontologySource.notRunReasonText}`);
				finishWith(made.error || '', made.error ? undefined : { rowList: [made.row], report: { notRunReasonText: ontologySource.notRunReasonText, rowList: [made.row] } });
				return;
			}
			xLog.status(`[ontologyShapeCheck] ontology ${ontologySource.ontologyVersion} over ${readFromText}`);
			checkOntologyShapes({ ontologySource, queryFunction: cached.queryFunction, workDirPath: path.join(outputDirPath, 'ontologyShapeSlices'), xLog, getConfig }, finishWith);
		});
	});
};
const ontologyShapeCheckAction = (callback) => {
	const { xLog, commandLineParameters, getConfig } = process.global;
	const valueListOf = (flagName) => (commandLineParameters.values || {})[flagName] || [];
	const firstValueOf = (flagName) => valueListOf(flagName)[0];
	checkGraph(
		{
			containerName: firstValueOf('containerName'),
			cacheDirPathList: valueListOf('queryCacheDirPathList'),
			writeCacheDirPath: firstValueOf('writeQueryCacheDirPath'),
			outputDirPath: firstValueOf('outputDirPath'),
			xLog,
			getConfig,
			resolveBundle: require(path.join(__dirname, '..', 'apps', 'forger')).resolveBundle,
		},
		(checkError, checked) => {
			if (checkError) {
				callback(`graphBuilder -ontologyShapeCheck: ${checkError}${/^REFUSED/.test(checkError) ? ' Flags: --outputDirPath=<dir> with --containerName=<name> and/or --queryCacheDirPathList=<dir>[,<dir>...]; --writeQueryCacheDirPath=<dir> only with --containerName.' : ''}`);
				return;
			}
			callback('', { exitCode: 0, resultText: checked.resultText });
		},
	);
};

module.exports = {
	ROW_NAME_PREFIX,
	STAGE_GATE_NAME,
	REPORT_FILE_NAME,
	ONTOLOGY_SHAPE_CHECK_ROWS_FILE_NAME,
	DETAIL_FIELD_LIST_BY_ROW_KIND,
	detailSentenceOf,
	detailFactsOf,
	ontologySourceForVersion,
	ontologyVersionStatementOf,
	ontologySourceOfGraph,
	boltQueryFunctionOf,
	cacheQueryFunctionOf,
	checkOntologyShapes,
	checkGraph,
	ontologyShapeCheckAction,
	moduleName,
};
