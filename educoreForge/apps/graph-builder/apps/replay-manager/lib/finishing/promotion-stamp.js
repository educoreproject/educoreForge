'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// promotion-stamp.js — the step that runs AFTER a graph is promoted (renamed to its GNC-001 name), so the graph's own record
// tells the truth about it (lane P, mappingProvenance 2026-10-04; TQ-approved via VIOLET_VALLEY). Two facts are unknowable at
// build time and were therefore wrong in every promoted graph:
//   * GraphProvenance.graphName named the SCRATCH container (DEV_gb_materialize_<pid>_<n>), because the passport is written
//     before the rename;
//   * the goldEvalCheck BuildAttestation row read 'notRun', and no row recorded the replay, although both are run, and pass,
//     after the build and before promotion.
// The stamp writes ONLY those: the passport's graphName (keeping the scratch name beside it as scratchGraphName) and one
// BuildAttestation row per supplied gate verdict, each carrying the path and sha256 of the evidence file it was read from.
// ⟪campaign P2, W-A-9⟫ and the two VECTOR indexes, renamed to the promoted graph's name (graph-contract §10
// vectorIndexNameFor): Neo4j has no index RENAME, so each index whose name is not the declared one is DROPPED and
// re-CREATED under it at the dimensions it already had, then the passport's vectorIndexNameList is rewritten. A VECTOR
// index on an undeclared (label, property) slot is refused by name — never silently kept, never silently dropped.
// ⟪lane BM25, 2026-10-10⟫ and the ONE FULLTEXT index (graph-contract §10b), renamed the same way to <promoted>_fulltext. A
// graph WITH vectors and no fulltext index, with more than one, or with one that is not the declared (label, properties,
// analyzer) is refused by name: a gold whose keyword leg is missing or different is not the searchable graph the contract
// declares. A graph with no vector index has no search leg of either kind (replay builds both or neither): nothing to rename.
// It writes no content node or edge, and PROVES it: the content census (nodes carrying _source; edges with no :GraphMeta
// endpoint) is taken before and after, and any difference is refused by name.
//
//   factory({ vocabulary, passportWriter }) → { stampPromotion, … }
//   stampPromotion({ runCypher, promotedGraphName, gateVerdictList }, callback(errorText, { before, after, ... }))
//     ⟪odite P6, 2026-12-05⟫ buildGateRowsBinding (OPTIONAL): ABSENT is today's contract, unchanged and the stricter one — the
//     build's gateAttestationRows.json (buildGateRowsDocument) is REQUIRED and the graph's build rows are held to it. The one
//     other value, 'notApplicableReplayTier', is for a graph that comes from -replay of a COMPOSED manifest (a DEMO_ graph):
//     no -build ran, so no run directory and no rows file exist. Then buildGateRowsDocument must be ABSENT, the comparison is
//     skipped (the single-passport check, the attestation rows, the index renames and the content census all still run),
//     and the verdict list may carry NO goldEvalCheck or reforgeDeterminism row: a replay-tier stamp never writes or implies
//     a gold certification. Any other value is refused by name.
//     gateVerdictList: [{ gate, verdict, detail, evidencePath, evidenceSha256 }]; gate ∈ STAMPABLE_GATE_LIST
//
// Async style: callback(errString, result). No async/await, no try/catch-for-control-flow.

const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabulary, passportWriter } = {}) => {
		const { NODE_LABELS, SELF_DOC, GRAPH_META, vectorIndexSlotTable, vectorIndexNameFor, fulltextIndexDeclaration, fulltextIndexNameFor, fulltextIndexCreateCypherFor, ATTESTATION_LABEL_SET_BY_CHANNEL, ATTESTATION_GATE_LIST_BY_CHANNEL } = vocabulary;
		// the passport's singleton key is the passport writer's, read from it, never restated here
		if (!passportWriter || typeof passportWriter.PASSPORT_KEY_PROPERTY !== 'string' || typeof passportWriter.PASSPORT_SINGLETON_VALUE !== 'string') {
			throw new Error(`${moduleName} REFUSED: a constructed passportWriter is required (its PASSPORT_KEY_PROPERTY and PASSPORT_SINGLETON_VALUE find the passport)`);
		}
		const { PASSPORT_KEY_PROPERTY, PASSPORT_SINGLETON_VALUE } = passportWriter;
		const passportLabel = NODE_LABELS.GRAPH_PROVENANCE;
		const metaLabel = GRAPH_META.LABEL;
		const attestationLabel = SELF_DOC.NODE_LABELS.BUILD_ATTESTATION;
		const attestsEdgeType = SELF_DOC.EDGE_TYPES.ATTESTS;
		// ⟪campaign P2, W-A-4 / V1-C17⟫ a stamped row carries graph-contract §4's promotionStamp label set: it leaves fingerprint
		// scope (REMOVE :ForgedNode) at the moment it stops being deterministic — it carries an evidence PATH and a post-build fact
		const STAMP_CHANNEL_NAME = 'promotionStamp';
		const stampLabelClause = ATTESTATION_LABEL_SET_BY_CHANNEL[STAMP_CHANNEL_NAME].filter((oneLabel) => oneLabel !== attestationLabel).map((oneLabel) => `a:\`${oneLabel}\``).join(', ');
		const forgedLabel = NODE_LABELS.FORGED_NODE;

		// the gates whose verdicts exist only after the build — graph-contract §4's promotionStamp list, READ from the contract
		// rather than restated (⟪lane REFORGE⟫ reforgeDeterminism joined it) — and the verdicts a stamp may record
		const STAMPABLE_GATE_LIST = ATTESTATION_GATE_LIST_BY_CHANNEL[STAMP_CHANNEL_NAME];
		// ⟪guardFixes Build 1b, F-3 / R02-B3⟫ a promotion stamp records PASS only: evidence that says fail (a FAIL gold-check log,
		// a failed replay or reforge comparison) refuses the promotion before any write. Until then 'fail' was stamped, exit 0.
		const STAMPABLE_VERDICT_LIST = Object.freeze(['pass']);
		// ⟪guardFixes Build 1b, F-1 binding⟫ the gates whose rows the BUILD wrote (channel A, not the stamp's own): the graph's
		// BuildAttestation rows for them must equal the build's run-directory gateAttestationRows.json, read from the contract
		const BUILD_GATE_LIST = Object.freeze(ATTESTATION_GATE_LIST_BY_CHANNEL.channelA.filter((gateName) => STAMPABLE_GATE_LIST.indexOf(gateName) === -1));
		const BUILD_GATE_ROW_CYPHER = `MATCH (a:\`${attestationLabel}\`) WHERE a.gate IN [${BUILD_GATE_LIST.map((gateName) => JSON.stringify(gateName)).join(', ')}] RETURN a.gate AS gate, a.verdict AS verdict, a.detail AS detail ORDER BY gate`;
		// buildGateRowDisagreementListFor — PURE: every build gate once in the graph and once in the run directory's rows, with
		// the same verdict and the same detail; any other state is listed by name
		const buildGateRowDisagreementListFor = ({ graphRowList, fileRowList }) =>
			BUILD_GATE_LIST.reduce((soFar, gateName) => {
				const graphMatchList = graphRowList.filter((oneRow) => oneRow.gate === gateName);
				const fileMatchList = fileRowList.filter((oneRow) => oneRow && oneRow.gate === gateName);
				if (graphMatchList.length !== 1 || fileMatchList.length !== 1) {
					return soFar.concat([`gate '${gateName}': ${graphMatchList.length} row(s) in the graph, ${fileMatchList.length} in the run directory's gate rows (one each required)`]);
				}
				const [graphRow] = graphMatchList;
				const [fileRow] = fileMatchList;
				if (graphRow.verdict !== fileRow.verdict || graphRow.detail !== fileRow.detail) {
					return soFar.concat([`gate '${gateName}': the graph says ${JSON.stringify(graphRow.verdict)} (${String(graphRow.detail).slice(0, 120)}), the run directory says ${JSON.stringify(fileRow.verdict)} (${String(fileRow.detail).slice(0, 120)})`]);
				}
				return soFar;
			}, []);

		const cypherString = (text) => JSON.stringify(String(text));
		const numberFrom = (oneRecord, fieldName) => {
			const raw = oneRecord.get(fieldName);
			return raw && typeof raw.toNumber === 'function' ? raw.toNumber() : Number(raw);
		};

		// THE CONTENT CENSUS — what the stamp must leave untouched. Content nodes carry _source (the GraphMeta purity rule:
		// _source XOR :GraphMeta); content edges have no :GraphMeta endpoint.
		const CONTENT_CENSUS_CYPHER = `
			CALL { MATCH (n) WHERE n._source IS NOT NULL RETURN count(n) AS contentNodeCount }
			CALL { MATCH (a)-[r]->(b) WHERE NOT a:\`${metaLabel}\` AND NOT b:\`${metaLabel}\` RETURN count(r) AS contentEdgeCount }
			RETURN contentNodeCount, contentEdgeCount`;

		const verdictRefusal = (oneVerdict, verdictIndex) => {
			const where = `gateVerdictList[${verdictIndex}]`;
			const faultList = []
				.concat(oneVerdict && STAMPABLE_GATE_LIST.indexOf(oneVerdict.gate) !== -1 ? [] : [`gate ${JSON.stringify(oneVerdict && oneVerdict.gate)} is not one of ${STAMPABLE_GATE_LIST.join(', ')}`])
				.concat(oneVerdict && STAMPABLE_VERDICT_LIST.indexOf(oneVerdict.verdict) !== -1 ? [] : [`verdict ${JSON.stringify(oneVerdict && oneVerdict.verdict)} is not one of ${STAMPABLE_VERDICT_LIST.join(', ')}`])
				.concat(oneVerdict && typeof oneVerdict.detail === 'string' && oneVerdict.detail.trim() ? [] : ['detail is empty'])
				.concat(oneVerdict && typeof oneVerdict.evidencePath === 'string' && oneVerdict.evidencePath.trim() ? [] : ['evidencePath is empty'])
				.concat(oneVerdict && /^[0-9a-f]{64}$/.test(String(oneVerdict.evidenceSha256)) ? [] : ['evidenceSha256 is not 64 hex']);
			return faultList.length ? `${moduleName} REFUSED: ${where}: ${faultList.join('; ')} — a verdict is recorded only with the evidence it was read from` : '';
		};

		// THE VECTOR INDEX CENSUS and the rename plan. vectorIndexRenamePlanFor is PURE (rows in, statements out) so a gate can
		// drive it without a graph: one row per VECTOR index → { keptNameList, dropCreateList, refusal }.
		const VECTOR_INDEX_CENSUS_CYPHER = `SHOW INDEXES YIELD name, type, labelsOrTypes, properties, options WHERE type = 'VECTOR' RETURN name, labelsOrTypes, properties, options ORDER BY name`;
		const vectorIndexRenamePlanFor = ({ indexRowList, promotedGraphName }) => {
			const slotTable = vectorIndexSlotTable();
			const plan = { keptNameList: [], dropCreateList: [], declaredNameList: [], refusal: '' };
			indexRowList.forEach((oneRow) => {
				if (plan.refusal) return;
				const slotPropertyName = (oneRow.properties || [])[0];
				const slot = slotTable[slotPropertyName];
				if (!slot || (oneRow.labelsOrTypes || [])[0] !== slot.label) {
					plan.refusal = `${moduleName} REFUSED: VECTOR index '${oneRow.name}' on :${(oneRow.labelsOrTypes || []).join(':')}(${(oneRow.properties || []).join(', ')}) is not a declared vector slot (graph-contract §10: ${Object.keys(slotTable).map((oneSlot) => `:${slotTable[oneSlot].label}(${oneSlot})`).join(', ')}) — it was created outside the build and is neither kept nor dropped silently`;
					return;
				}
				const declaredName = vectorIndexNameFor({ graphName: promotedGraphName, slotPropertyName });
				plan.declaredNameList.push(declaredName);
				if (oneRow.name === declaredName) {
					plan.keptNameList.push(declaredName);
					return;
				}
				const dimensions = ((oneRow.options || {}).indexConfig || {})['vector.dimensions'];
				const similarityFunction = ((oneRow.options || {}).indexConfig || {})['vector.similarity_function'];
				if (!Number.isInteger(Number(dimensions)) || !similarityFunction) {
					plan.refusal = `${moduleName} REFUSED: VECTOR index '${oneRow.name}' reports no vector.dimensions / vector.similarity_function in its options (${JSON.stringify(oneRow.options)}) — it cannot be re-created as it was`;
					return;
				}
				plan.dropCreateList.push({
					oldName: oneRow.name,
					newName: declaredName,
					dropCypher: `DROP INDEX \`${oneRow.name}\``,
					createCypher: `CREATE VECTOR INDEX \`${declaredName}\` IF NOT EXISTS FOR (n:\`${slot.label}\`) ON (n.\`${slotPropertyName}\`) OPTIONS {indexConfig: {\`vector.dimensions\`: ${Number(dimensions)}, \`vector.similarity_function\`: ${cypherString(similarityFunction)}}}`,
				});
			});
			plan.declaredNameList.sort();
			return plan;
		};
		// THE FULLTEXT INDEX CENSUS and its rename plan (pure, like the vector plan): rows in → { keptName, dropCreateList, declaredName, refusal }
		const FULLTEXT_INDEX_CENSUS_CYPHER = `SHOW INDEXES YIELD name, type, labelsOrTypes, properties, options WHERE type = 'FULLTEXT' RETURN name, labelsOrTypes, properties, options ORDER BY name`;
		const fulltextIndexRenamePlanFor = ({ indexRowList, promotedGraphName, vectorIndexCount }) => {
			const declaration = fulltextIndexDeclaration();
			const declaredText = `:${declaration.label}(${declaration.propertyNameList.join(', ')}) analyzer ${declaration.analyzer}`;
			if (indexRowList.length === 0 && vectorIndexCount === 0) {
				return { declaredName: 'none (the graph carries no vectors, so no search leg of either kind)', dropCreateList: [], refusal: '' };
			}
			if (indexRowList.length !== 1) {
				return { refusal: `${moduleName} REFUSED: the graph carries ${indexRowList.length} FULLTEXT index(es) [${indexRowList.map((oneRow) => oneRow.name).join(', ')}], not exactly one (graph-contract §10b: ${declaredText}) — its keyword search leg would be ${indexRowList.length === 0 ? 'absent' : 'ambiguous'}` };
			}
			const oneRow = indexRowList[0];
			const rowAnalyzer = ((oneRow.options || {}).indexConfig || {})['fulltext.analyzer'];
			const rowText = `:${(oneRow.labelsOrTypes || []).join(':')}(${(oneRow.properties || []).join(', ')}) analyzer ${rowAnalyzer}`;
			if (rowText !== declaredText) {
				return { refusal: `${moduleName} REFUSED: FULLTEXT index '${oneRow.name}' is ${rowText}, not the declared ${declaredText} (graph-contract §10b) — it is neither kept nor re-created silently` };
			}
			const declaredName = fulltextIndexNameFor({ graphName: promotedGraphName });
			return oneRow.name === declaredName
				? { declaredName, dropCreateList: [], refusal: '' }
				: { declaredName, dropCreateList: [{ oldName: oneRow.name, newName: declaredName, dropCypher: `DROP INDEX \`${oneRow.name}\``, createCypher: fulltextIndexCreateCypherFor({ indexName: declaredName }) }], refusal: '' };
		};
		const plainOf = (oneValue) => (oneValue && typeof oneValue.toNumber === 'function' ? oneValue.toNumber() : Array.isArray(oneValue) ? oneValue.map(plainOf) : oneValue && typeof oneValue === 'object' ? Object.keys(oneValue).reduce((soFar, oneName) => ({ ...soFar, [oneName]: plainOf(oneValue[oneName]) }), {}) : oneValue);

		const readCensus = (runCypher, censusLabel, callback) => {
			runCypher({ cypher: CONTENT_CENSUS_CYPHER }, (err, result) => {
				if (err) {
					callback(`${moduleName}: the ${censusLabel} content census failed: ${err}`);
					return;
				}
				const rows = (result && result.records) || [];
				if (rows.length !== 1) {
					callback(`${moduleName}: the ${censusLabel} content census returned ${rows.length} row(s), not 1`);
					return;
				}
				callback('', { contentNodeCount: numberFrom(rows[0], 'contentNodeCount'), contentEdgeCount: numberFrom(rows[0], 'contentEdgeCount') });
			});
		};

		// stampPromotion — ⟪guardFixes Build 1b, R02-B8⟫ EVERY READ AND EVERY PLAN BEFORE THE FIRST WRITE: the content census, the
		// passport, the build's gate rows against the graph's, and both index censuses run first, so any refusal leaves the graph
		// exactly as it was found. Until then the passport name and the rows were written before the index checks that can refuse.
		// ⟪odite P6⟫ the one exemption from the build-rows binding, and the gates it may never record (see the header)
		const REPLAY_TIER_BINDING = 'notApplicableReplayTier';
		const BUILD_GATE_ROWS_BINDING_EXEMPTION_LIST = Object.freeze([REPLAY_TIER_BINDING]);
		const REPLAY_TIER_FORBIDDEN_GATE_LIST = Object.freeze(['goldEvalCheck', 'reforgeDeterminism']);
		const stampPromotion = ({ runCypher, promotedGraphName, gateVerdictList, buildGateRowsDocument, buildGateRowsBinding } = {}, callback) => {
			if (typeof runCypher !== 'function') {
				callback(`${moduleName} REFUSED: a runCypher is required`);
				return;
			}
			if (typeof promotedGraphName !== 'string' || !promotedGraphName.trim()) {
				callback(`${moduleName} REFUSED: promotedGraphName is required — the stamp exists to write the graph's REAL name`);
				return;
			}
			if (!Array.isArray(gateVerdictList) || gateVerdictList.length === 0) {
				callback(`${moduleName} REFUSED: gateVerdictList is empty — a stamp with no verdict would leave 'notRun' standing and say nothing`);
				return;
			}
			const firstRefusal = gateVerdictList.map(verdictRefusal).find((oneRefusal) => oneRefusal !== '');
			if (firstRefusal !== undefined) {
				callback(firstRefusal);
				return;
			}
			if (buildGateRowsBinding !== undefined && !BUILD_GATE_ROWS_BINDING_EXEMPTION_LIST.includes(buildGateRowsBinding)) {
				callback(`${moduleName} REFUSED: buildGateRowsBinding ${JSON.stringify(buildGateRowsBinding)} is not one of ${BUILD_GATE_ROWS_BINDING_EXEMPTION_LIST.join(', ')} (absent means the build's rows file is required)`);
				return;
			}
			const buildGateRowsExempt = buildGateRowsBinding === REPLAY_TIER_BINDING;
			if (buildGateRowsExempt && buildGateRowsDocument !== undefined) {
				callback(`${moduleName} REFUSED: buildGateRowsBinding '${REPLAY_TIER_BINDING}' and a buildGateRowsDocument were both given — a replay-tier graph has no build rows file, so one of the two is mistaken`);
				return;
			}
			const goldImplyingVerdictList = buildGateRowsExempt ? gateVerdictList.filter((oneVerdict) => REPLAY_TIER_FORBIDDEN_GATE_LIST.includes(oneVerdict.gate)) : [];
			if (goldImplyingVerdictList.length) {
				callback(`${moduleName} REFUSED: a '${REPLAY_TIER_BINDING}' stamp may not record ${goldImplyingVerdictList.map((oneVerdict) => oneVerdict.gate).join(', ')} — a replay-tier graph is never stamped as gold-certified`);
				return;
			}
			if (!buildGateRowsExempt && (!buildGateRowsDocument || typeof buildGateRowsDocument.manifestRefId !== 'string' || !Array.isArray(buildGateRowsDocument.gateRowList))) {
				callback(`${moduleName} REFUSED: buildGateRowsDocument is required ({ manifestRefId, gateRowList }, the build's gateAttestationRows.json) — the graph's build rows are compared with it before anything is stamped`);
				return;
			}

			const readCensusBeforeTask = (args, next) => {
				readCensus(runCypher, 'BEFORE', (err, before) => (err ? next(err) : next('', { ...args, before })));
			};
			// the passport, READ: exactly one, and it names the manifest the build's gate rows were written for
			const readPassportTask = (args, next) => {
				const cypher = `MATCH (p:\`${passportLabel}\` {\`${PASSPORT_KEY_PROPERTY}\`: ${cypherString(PASSPORT_SINGLETON_VALUE)}}) RETURN p.manifestRefId AS manifestRefId`;
				runCypher({ cypher }, (err, result) => {
					if (err) {
						next(`${moduleName}: reading the passport failed: ${err}`);
						return;
					}
					const passportRowList = (result && result.records) || [];
					if (passportRowList.length !== 1) {
						next(`${moduleName} REFUSED: the graph does not hold exactly one GraphProvenance passport, so there is no single record to stamp`);
						return;
					}
					const passportManifestRefId = passportRowList[0].get('manifestRefId');
					if (buildGateRowsExempt) {
						next('', args);
						return;
					}
					if (passportManifestRefId !== buildGateRowsDocument.manifestRefId) {
						next(`${moduleName} REFUSED: the graph's passport names manifest ${passportManifestRefId}, and the build's gate rows were written for ${buildGateRowsDocument.manifestRefId} — they are not this graph's build`);
						return;
					}
					next('', args);
				});
			};
			// the graph's build rows (channel A) against the run directory's: what the certificate says is what the check read
			const compareBuildGateRowsTask = (args, next) => {
				if (buildGateRowsExempt) {
					next('', args);
					return;
				}
				runCypher({ cypher: BUILD_GATE_ROW_CYPHER }, (err, result) => {
					if (err) {
						next(`${moduleName}: reading the graph's build attestation rows failed: ${err}`);
						return;
					}
					const graphRowList = ((result && result.records) || []).map((oneRecord) => ({ gate: oneRecord.get('gate'), verdict: oneRecord.get('verdict'), detail: oneRecord.get('detail') }));
					const disagreementList = buildGateRowDisagreementListFor({ graphRowList, fileRowList: buildGateRowsDocument.gateRowList });
					if (disagreementList.length) {
						next(`${moduleName} REFUSED: the graph's BuildAttestation rows differ from the build's gate rows — ${disagreementList.join(' | ')}`);
						return;
					}
					next('', args);
				});
			};
			// ⟪W-A-9⟫ the vector indexes: censused and planned (renamed to the promoted name at the write step)
			const planVectorIndexesTask = (args, next) => {
				runCypher({ cypher: VECTOR_INDEX_CENSUS_CYPHER }, (err, result) => {
					if (err) {
						next(`${moduleName}: the vector index census failed: ${err}`);
						return;
					}
					const indexRowList = ((result && result.records) || []).map((oneRecord) => ({ name: oneRecord.get('name'), labelsOrTypes: oneRecord.get('labelsOrTypes'), properties: oneRecord.get('properties'), options: plainOf(oneRecord.get('options')) }));
					const plan = vectorIndexRenamePlanFor({ indexRowList, promotedGraphName });
					if (plan.refusal) {
						next(plan.refusal);
						return;
					}
					next('', { ...args, vectorIndexPlan: plan });
				});
			};
			// ⟪lane BM25⟫ the fulltext index, censused and planned likewise
			const planFulltextIndexTask = (args, next) => {
				runCypher({ cypher: FULLTEXT_INDEX_CENSUS_CYPHER }, (err, result) => {
					if (err) {
						next(`${moduleName}: the fulltext index census failed: ${err}`);
						return;
					}
					const indexRowList = ((result && result.records) || []).map((oneRecord) => ({ name: oneRecord.get('name'), labelsOrTypes: oneRecord.get('labelsOrTypes'), properties: oneRecord.get('properties'), options: plainOf(oneRecord.get('options')) }));
					const plan = fulltextIndexRenamePlanFor({ indexRowList, promotedGraphName, vectorIndexCount: args.vectorIndexPlan.declaredNameList.length });
					if (plan.refusal) {
						next(plan.refusal);
						return;
					}
					next('', { ...args, fulltextIndexPlan: plan });
				});
			};

			// ===== the writes: nothing above has written =====
			// the passport: exactly one, its graphName set to the promoted name, the scratch name kept beside it
			const writePassportTask = (args, next) => {
				const cypher = `
					MATCH (p:\`${passportLabel}\` {\`${PASSPORT_KEY_PROPERTY}\`: ${cypherString(PASSPORT_SINGLETON_VALUE)}})
					WITH collect(p) AS passportList
					WHERE size(passportList) = 1
					WITH passportList[0] AS p
					SET p.scratchGraphName = coalesce(p.scratchGraphName, p.graphName),
					    p.graphName = ${cypherString(promotedGraphName)}
					RETURN p.graphName AS graphName, p.scratchGraphName AS scratchGraphName, p.manifestRefId AS manifestRefId`;
				runCypher({ cypher }, (err, result) => {
					if (err) {
						next(`${moduleName}: the passport stamp failed: ${err}`);
						return;
					}
					const rows = (result && result.records) || [];
					if (rows.length !== 1) {
						next(`${moduleName} REFUSED: the graph does not hold exactly one GraphProvenance passport, so there is no single record to stamp`);
						return;
					}
					next('', { ...args, graphName: rows[0].get('graphName'), scratchGraphName: rows[0].get('scratchGraphName'), manifestRefId: rows[0].get('manifestRefId') });
				});
			};
			// one BuildAttestation row per verdict, MERGEd on its gate (idempotent) and ATTESTED from the passport
			const writeAttestationTaskFor = (oneVerdict) => (args, next) => {
				const stableId = `${SELF_DOC.BUILD_ATTESTATION_STABLE_ID_PREFIX}${oneVerdict.gate}`;
				const cypher = `
					MATCH (p:\`${passportLabel}\` {\`${PASSPORT_KEY_PROPERTY}\`: ${cypherString(PASSPORT_SINGLETON_VALUE)}})
					MERGE (a:\`${attestationLabel}\` {gate: ${cypherString(oneVerdict.gate)}})
					ON CREATE SET a.stableId = ${cypherString(stableId)}
					SET ${stampLabelClause},
					    a.gate = ${cypherString(oneVerdict.gate)},
					    a.verdict = ${cypherString(oneVerdict.verdict)},
					    a.detail = ${cypherString(oneVerdict.detail)},
					    a.verdictSupplied = true,
					    a.expected = true,
					    a.evidencePath = ${cypherString(oneVerdict.evidencePath)},
					    a.evidenceSha256 = ${cypherString(oneVerdict.evidenceSha256)},
					    a.writtenOnChannel = ${cypherString(STAMP_CHANNEL_NAME)},
					    a.writtenOnChannelNote = ${cypherString('promotion stamp — this verdict exists only after the build, so it is written after promotion from the named evidence file')}
					REMOVE a:\`${forgedLabel}\`
					WITH p, a
					MERGE (p)-[e:\`${attestsEdgeType}\`]->(a)
					SET e.provenanceTier = ${cypherString(SELF_DOC.PROVENANCE_TIER)}
					RETURN count(a) AS rowCount`;
				runCypher({ cypher }, (err, result) => {
					if (err) {
						next(`${moduleName}: the ${oneVerdict.gate} attestation failed: ${err}`);
						return;
					}
					const rows = (result && result.records) || [];
					if (rows.length !== 1 || numberFrom(rows[0], 'rowCount') !== 1) {
						next(`${moduleName} REFUSED: the ${oneVerdict.gate} attestation wrote no row`);
						return;
					}
					next('', { ...args, stampedGateList: (args.stampedGateList || []).concat([oneVerdict.gate]) });
				});
			};
			const renameIndexesTask = (args, next) => {
				const statementList = args.vectorIndexPlan.dropCreateList.concat(args.fulltextIndexPlan.dropCreateList).reduce((soFar, oneStep) => soFar.concat([oneStep.dropCypher, oneStep.createCypher]), []);
				const statementTaskList = new taskListPlus();
				statementList.concat(statementList.length ? ['CALL db.awaitIndexes(600)'] : []).forEach((oneStatement) => {
					statementTaskList.push((statementArgs, statementNext) => {
						runCypher({ cypher: oneStatement }, (err) => (err ? statementNext(`${moduleName}: the index rename failed at '${oneStatement.slice(0, 80)}': ${err}`) : statementNext('', statementArgs)));
					});
				});
				pipeRunner(statementTaskList.getList(), {}, (err) => (err ? next(err) : next('', args)));
			};
			const writeIndexNameListTask = (args, next) => {
				const nameListText = args.vectorIndexPlan.declaredNameList.map(cypherString).join(', ');
				const cypher = `
					MATCH (p:\`${passportLabel}\` {\`${PASSPORT_KEY_PROPERTY}\`: ${cypherString(PASSPORT_SINGLETON_VALUE)}})
					SET p.vectorIndexNameList = [${nameListText}]
					RETURN p.vectorIndexNameList AS vectorIndexNameList`;
				runCypher({ cypher }, (err, result) => {
					const rows = (result && result.records) || [];
					if (err || rows.length !== 1) {
						next(`${moduleName}: rewriting the passport's vectorIndexNameList failed${err ? `: ${err}` : ' (no passport row)'}`);
						return;
					}
					next('', { ...args, vectorIndexNameList: rows[0].get('vectorIndexNameList') });
				});
			};
			const readCensusAfterTask = (args, next) => {
				readCensus(runCypher, 'AFTER', (err, after) => {
					if (err) {
						next(err);
						return;
					}
					if (after.contentNodeCount !== args.before.contentNodeCount || after.contentEdgeCount !== args.before.contentEdgeCount) {
						next(
							`${moduleName} REFUSED: the stamp changed CONTENT — nodes ${args.before.contentNodeCount} → ${after.contentNodeCount}, ` +
								`edges ${args.before.contentEdgeCount} → ${after.contentEdgeCount}. A promotion stamp writes metadata only.`,
						);
						return;
					}
					next('', { ...args, after });
				});
			};

			const taskList = new taskListPlus();
			[readCensusBeforeTask, readPassportTask, compareBuildGateRowsTask, planVectorIndexesTask, planFulltextIndexTask, writePassportTask]
				.concat(gateVerdictList.map(writeAttestationTaskFor))
				.concat([renameIndexesTask, writeIndexNameListTask, readCensusAfterTask])
				.forEach((oneTask) => taskList.push(oneTask));

			pipeRunner(taskList.getList(), {}, (err, args) => {
				if (err) {
					callback(err);
					return;
				}
				callback('', {
					graphName: args.graphName,
					scratchGraphName: args.scratchGraphName,
					manifestRefId: args.manifestRefId,
					stampedGateList: args.stampedGateList,
					vectorIndexNameList: args.vectorIndexNameList,
					renamedVectorIndexList: args.vectorIndexPlan.dropCreateList.map((oneStep) => `${oneStep.oldName} -> ${oneStep.newName}`),
					fulltextIndexName: args.fulltextIndexPlan.declaredName,
					renamedFulltextIndexList: args.fulltextIndexPlan.dropCreateList.map((oneStep) => `${oneStep.oldName} -> ${oneStep.newName}`),
					before: args.before,
					after: args.after,
					summary:
						`promotion stamp: graphName '${args.graphName}' (scratch '${args.scratchGraphName}'); ${buildGateRowsExempt ? `build gate rows not compared (${REPLAY_TIER_BINDING}: a replay of a composed manifest has no build run directory)` : `build gate rows equal the run directory's (${BUILD_GATE_LIST.join(', ')})`}; attested ${args.stampedGateList.join(', ')}; ` +
						`vector indexes ${args.vectorIndexNameList.join(', ')} (${args.vectorIndexPlan.dropCreateList.length} renamed); ` +
						`fulltext index ${args.fulltextIndexPlan.declaredName} (${args.fulltextIndexPlan.dropCreateList.length} renamed); ` +
						`content unchanged: ${args.after.contentNodeCount} node(s), ${args.after.contentEdgeCount} edge(s) before and after`,
				});
			});
		};

		return { stampPromotion, REPLAY_TIER_BINDING, STAMPABLE_GATE_LIST, STAMPABLE_VERDICT_LIST, BUILD_GATE_LIST, BUILD_GATE_ROW_CYPHER, buildGateRowDisagreementListFor, CONTENT_CENSUS_CYPHER, VECTOR_INDEX_CENSUS_CYPHER, FULLTEXT_INDEX_CENSUS_CYPHER, fulltextIndexRenamePlanFor, vectorIndexRenamePlanFor };
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
