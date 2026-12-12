'use strict';

// compose-manifest.js — compose a NEW manifest from blocks ALREADY IN THE STORE, with no forging and no bridge run
// (odite P6, LAVISH_PARASOL for GENTEEL_POSY, 2026-12-05; TQ: "the flexibility to create a manifest, replay it and point
// any DME at it"). The CLI is graphBuilder -composeManifest (lib/actions.js); this module is its whole body but path
// resolution and printing.
//
// A COMPOSITION IS DATA: a JSON document (checked in under recipes/compositions/) naming a BASE manifest, the base members
// to REMOVE, and the members to ADD. An addition is one of exactly two shapes, and both pin a block by its content address:
//   { fromManifestRefId, subjectList }   each subject must be a MEMBER of that manifest, which names the block exactly and
//                                        carries the member's description with it;
//   { schemaBlockRefId, description }    a block named by its own address; the description is required, with no default.
// THERE IS NO BARE-SUBJECT LOOKUP OVER THE WHOLE STORE, deliberately. standardsDatabase.findBlockBySubject picks the NEWEST
// block for a subject (build.js warns of the trap at refuseHublessReuseUnderDeriveHub), and a real store holds two blocks
// for one subject (odite P2b ran twice: manifests 73de7516 and 8d93ec86). Recency is not fitness; a composition says which.
//
// ORDER: the base's members in the base's order, then the additions, standardBase before layer before relationship (each
// kind's additions in file order), because manifestEditor.add refuses a member whose requires is not already a member.
// The plan checks requires itself, so a dry run reports what --apply would be refused for, by the same rule.
//
// RECIPE IDENTITY IS REQUIRED, NOT DECORATION. The passport refuses a graph whose ManifestRecipe names no recipe
// (passport-writer.js, "the passport cannot name its recipe"), so a composed manifest carries the composition's own:
// recipeName = compositionName, recipeHash = the composition text's content address, recipeFileName = its file name.
//
// AN OPENED MANIFEST IS NEVER EDITED. apply always init()s a NEW manifest and adds to that; the base is only read.
//
//   factory({ standardsDatabase, manifestEditor }) -> { planComposition, applyComposition }
//   planComposition({ compositionDocument }, callback(errorText, plan))           READS ONLY — a dry run writes nothing
//   applyComposition({ plan, compositionText, compositionFileName }, callback(errorText, { manifestRefId, memberCount, alreadyPresent }))
//   plan = { compositionName, description, basedOnManifestRefId, manifestRefId, memberPlanList: [{ position, subject, kind,
//            version, requires, schemaBlockRefId, description, origin }] }
//
// Async style: callback(errString, result); camelCase only; no async/await, no try/catch for control flow.

const path = require('path');
const { pipeRunner, taskListPlus } = new (require('qtools-asynchronous-pipe-plus'))();

const TREE_LIB = path.join(__dirname, '..', '..', '..', 'lib');
const contentAddress = require(path.join(TREE_LIB, 'content-address', 'content-address'))();
const compositionRules = require('./compositionRules.json');
const manifestOrderRule = require('./manifest-order-rule');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const isNonBlankString = (candidate) => typeof candidate === 'string' && candidate.trim() !== '';
const isManifestAddress = (candidate) => typeof candidate === 'string' && /^[0-9a-f]{64}$/.test(candidate);
const unknownFieldListOf = (candidate, allowedFieldList) => Object.keys(candidate).filter((fieldName) => !allowedFieldList.includes(fieldName));

// compositionShapeRefusal — the document's own shape, checked before any read. '' = admitted.
const compositionShapeRefusal = (compositionDocument) => {
	if (!compositionDocument || typeof compositionDocument !== 'object' || Array.isArray(compositionDocument)) {
		return `${moduleName}: the composition must be a JSON object`;
	}
	const unknownFieldList = unknownFieldListOf(compositionDocument, compositionRules.compositionFieldList);
	if (unknownFieldList.length) {
		return `${moduleName}: the composition carries field(s) it does not declare: ${unknownFieldList.join(', ')} (declared: ${compositionRules.compositionFieldList.join(', ')})`;
	}
	const absentList = compositionRules.compositionRequiredFieldList.filter((fieldName) => compositionDocument[fieldName] === undefined);
	if (absentList.length) {
		return `${moduleName}: the composition lacks required field(s): ${absentList.join(', ')}. There are no defaults: an empty list is written [] when nothing is meant`;
	}
	if (!isNonBlankString(compositionDocument.compositionName) || !isNonBlankString(compositionDocument.description)) {
		return `${moduleName}: compositionName and description must be non-blank text — the name becomes the manifest's recipe name, and the description is what tells the next person whether this is the manifest they want`;
	}
	if (!isManifestAddress(compositionDocument.basedOnManifestRefId)) {
		return `${moduleName}: basedOnManifestRefId ${JSON.stringify(compositionDocument.basedOnManifestRefId)} is not a 64-hex manifest address`;
	}
	if (!Array.isArray(compositionDocument.removeSubjectList) || compositionDocument.removeSubjectList.some((oneSubject) => !isNonBlankString(oneSubject))) {
		return `${moduleName}: removeSubjectList must be a list of non-blank subjects`;
	}
	if (!Array.isArray(compositionDocument.addList)) {
		return `${moduleName}: addList must be a list`;
	}
	const additionRefusalList = compositionDocument.addList.map((oneAddition, additionIndex) => {
		const shapeRow = compositionRules.additionShapeList.find((oneShape) => oneShape.fieldList.every((fieldName) => oneAddition && oneAddition[fieldName] !== undefined) && unknownFieldListOf(oneAddition, oneShape.fieldList).length === 0);
		if (!shapeRow) {
			return `addList[${additionIndex}] is none of the declared shapes (${compositionRules.additionShapeList.map((oneShape) => `{ ${oneShape.fieldList.join(', ')} }`).join(' or ')}): got ${JSON.stringify(oneAddition).slice(0, 160)}`;
		}
		if (shapeRow.shapeName === 'fromManifest') {
			if (!isManifestAddress(oneAddition.fromManifestRefId)) {
				return `addList[${additionIndex}].fromManifestRefId ${JSON.stringify(oneAddition.fromManifestRefId)} is not a 64-hex manifest address`;
			}
			if (!Array.isArray(oneAddition.subjectList) || oneAddition.subjectList.length === 0 || oneAddition.subjectList.some((oneSubject) => !isNonBlankString(oneSubject))) {
				return `addList[${additionIndex}].subjectList must be a non-empty list of non-blank subjects`;
			}
			return '';
		}
		if (!isManifestAddress(oneAddition.schemaBlockRefId)) {
			return `addList[${additionIndex}].schemaBlockRefId ${JSON.stringify(oneAddition.schemaBlockRefId)} is not a 64-hex block address`;
		}
		if (!isNonBlankString(oneAddition.description)) {
			return `addList[${additionIndex}].description is blank — a member added by block address must say what it is, and there is no default`;
		}
		return '';
	}).filter(Boolean);
	if (additionRefusalList.length) {
		return `${moduleName}: ${additionRefusalList.join('; ')}`;
	}
	if (compositionDocument.addList.length === 0 && compositionDocument.removeSubjectList.length === 0) {
		return `${moduleName}: the composition adds nothing and removes nothing — it would be its base manifest ${compositionDocument.basedOnManifestRefId} again, under the same address`;
	}
	return '';
};

// memberPlanFor — one plan row from a stored manifest member row (getManifest's shape: kind/subject/version/requires are
// the BLOCK's, null when the blocks table does not hold it)
const memberPlanFor = ({ memberRow, origin, description }) => ({
	subject: memberRow.subject,
	kind: memberRow.kind,
	version: memberRow.version,
	requires: memberRow.requires == null ? undefined : memberRow.requires,
	schemaBlockRefId: memberRow.schemaBlockRefId,
	description,
	origin,
});

// absentBlockRefusalFor — a manifest member whose block the store does not hold (the LEFT JOIN read kind null)
const absentBlockRefusalFor = ({ memberRow, manifestRefId, databaseFilePath }) =>
	memberRow.kind == null
		? `${moduleName}: manifest ${manifestRefId} names schema block ${memberRow.schemaBlockRefId} at position ${memberRow.position}, which is not in the store at '${databaseFilePath}'. Refusing to compose over a partial membership`
		: '';

// requiresRefusalFor — the rule manifestEditor.add applies, checked in the plan so a dry run reports it
const requiresRefusalFor = (memberPlanList) => {
	const refusalList = [];
	memberPlanList.forEach((oneMember, memberIndex) => {
		const earlierRefIdList = memberPlanList.slice(0, memberIndex).map((earlierMember) => earlierMember.schemaBlockRefId);
		const requiredRefIdList = Array.isArray(oneMember.requires) ? oneMember.requires : [];
		const missingRefIdList = requiredRefIdList.filter((oneRefId) => !earlierRefIdList.includes(oneRefId));
		if (missingRefIdList.length) {
			refusalList.push(`'${oneMember.subject}' requires ${missingRefIdList.join(', ')}, which ${missingRefIdList.length === 1 ? 'is' : 'are'} not a member of the composition`);
		}
	});
	return refusalList.length ? `${moduleName}: ${refusalList.join('; ')} — add the base block(s) it was built over, or do not add it` : '';
};

// START OF moduleFunction() ============================================================

const moduleFunction =
	({ moduleName } = {}) =>
	({ standardsDatabase, manifestEditor } = {}) => {
		if (!standardsDatabase || typeof standardsDatabase.getManifest !== 'function' || typeof standardsDatabase.getBlock !== 'function') {
			throw new Error(`${moduleName}: a standardsDatabase (getManifest, getBlock) is REQUIRED at construction and has no default`);
		}
		if (!manifestEditor || typeof manifestEditor.init !== 'function') {
			throw new Error(`${moduleName}: a constructed manifestEditor (init) is REQUIRED at construction and has no default`);
		}
		const databaseFilePath = standardsDatabase.databaseFilePath;

		// readManifest — a stored manifest, or a refusal naming it
		const readManifest = ({ manifestRefId, roleText }, callback) => {
			standardsDatabase.getManifest({ refId: manifestRefId }, (err, storedManifest) => {
				if (err) {
					callback(`${moduleName}: reading the ${roleText} manifest ${manifestRefId}: ${err}`);
					return;
				}
				if (!storedManifest) {
					callback(`${moduleName}: the ${roleText} manifest ${manifestRefId} is not in the store at '${databaseFilePath}'`);
					return;
				}
				callback('', storedManifest);
			});
		};

		// -----
		// planComposition — resolve the composition to an ordered membership. READS ONLY.
		const planComposition = ({ compositionDocument } = {}, callback) => {
			const shapeRefusal = compositionShapeRefusal(compositionDocument);
			if (shapeRefusal) {
				callback(shapeRefusal);
				return;
			}
			const { compositionName, description, basedOnManifestRefId, removeSubjectList, addList } = compositionDocument;
			const taskList = new taskListPlus();

			// the base: its members in order, minus the removals (a removal that is not a member is refused)
			taskList.push((args, next) => {
				readManifest({ manifestRefId: basedOnManifestRefId, roleText: 'base' }, (err, baseManifest) => {
					if (err) {
						next(err);
						return;
					}
					const absentRefusal = baseManifest.members.map((memberRow) => absentBlockRefusalFor({ memberRow, manifestRefId: basedOnManifestRefId, databaseFilePath })).find(Boolean);
					if (absentRefusal) {
						next(absentRefusal);
						return;
					}
					const baseSubjectList = baseManifest.members.map((memberRow) => memberRow.subject);
					const strayRemovalList = removeSubjectList.filter((oneSubject) => !baseSubjectList.includes(oneSubject));
					if (strayRemovalList.length) {
						next(`${moduleName}: removeSubjectList names subject(s) the base manifest ${basedOnManifestRefId} does not hold: ${strayRemovalList.join(', ')}`);
						return;
					}
					const carriedPlanList = baseManifest.members
						.filter((memberRow) => !removeSubjectList.includes(memberRow.subject))
						.map((memberRow) => memberPlanFor({ memberRow, origin: `carried from base ${basedOnManifestRefId.slice(0, 12)}`, description: memberRow.description }));
					next('', { ...args, carriedPlanList });
				});
			});

			// the additions, each pinned to one block
			taskList.push((args, next) => {
				const additionPlanList = [];
				const resolveAddition = (additionIndex) => {
					if (additionIndex >= addList.length) {
						next('', { ...args, additionPlanList });
						return;
					}
					const oneAddition = addList[additionIndex];
					if (oneAddition.fromManifestRefId !== undefined) {
						readManifest({ manifestRefId: oneAddition.fromManifestRefId, roleText: `addList[${additionIndex}] source` }, (err, sourceManifest) => {
							if (err) {
								next(err);
								return;
							}
							// a source member whose block row is gone reads back with no subject at all, so the partial membership is
							// refused first, by block address, before any subject is looked for
							const sourceAbsentRefusal = sourceManifest.members.map((memberRow) => absentBlockRefusalFor({ memberRow, manifestRefId: oneAddition.fromManifestRefId, databaseFilePath })).find(Boolean);
							if (sourceAbsentRefusal) {
								next(sourceAbsentRefusal);
								return;
							}
							const memberRowBySubject = sourceManifest.members.reduce((soFar, memberRow) => ({ ...soFar, [memberRow.subject]: memberRow }), {});
							const strangerList = oneAddition.subjectList.filter((oneSubject) => !memberRowBySubject[oneSubject]);
							if (strangerList.length) {
								next(`${moduleName}: addList[${additionIndex}] names subject(s) that are not members of manifest ${oneAddition.fromManifestRefId}: ${strangerList.join(', ')}`);
								return;
							}
							oneAddition.subjectList.forEach((oneSubject) =>
								additionPlanList.push({ ...memberPlanFor({ memberRow: memberRowBySubject[oneSubject], origin: `added from manifest ${oneAddition.fromManifestRefId.slice(0, 12)}`, description: memberRowBySubject[oneSubject].description }), additionIndex }),
							);
							resolveAddition(additionIndex + 1);
						});
						return;
					}
					standardsDatabase.getBlock({ refId: oneAddition.schemaBlockRefId }, (err, blockRow) => {
						if (err) {
							next(`${moduleName}: addList[${additionIndex}] reading block ${oneAddition.schemaBlockRefId}: ${err}`);
							return;
						}
						if (!blockRow) {
							next(`${moduleName}: addList[${additionIndex}] names schema block ${oneAddition.schemaBlockRefId}, which is not in the store at '${databaseFilePath}'`);
							return;
						}
						additionPlanList.push({ ...memberPlanFor({ memberRow: { ...blockRow, schemaBlockRefId: blockRow.refId }, origin: `added by block address`, description: oneAddition.description }), additionIndex });
						resolveAddition(additionIndex + 1);
					});
				};
				resolveAddition(0);
			});

			// order, uniqueness, requires, address
			taskList.push((args, next) => {
				const kindRankByName = compositionRules.additionKindOrderList.reduce((soFar, kindName, kindIndex) => ({ ...soFar, [kindName]: kindIndex }), {});
				const unrankedList = args.additionPlanList.filter((oneMember) => kindRankByName[oneMember.kind] === undefined);
				if (unrankedList.length) {
					next(`${moduleName}: an addition is of kind '${unrankedList[0].kind}' ('${unrankedList[0].subject}'), which compositionRules.json additionKindOrderList does not order (${compositionRules.additionKindOrderList.join(', ')})`);
					return;
				}
				const orderedAdditionList = args.additionPlanList
					.map((oneMember, arrivalIndex) => ({ oneMember, arrivalIndex }))
					.sort((first, second) => kindRankByName[first.oneMember.kind] - kindRankByName[second.oneMember.kind] || first.arrivalIndex - second.arrivalIndex)
					.map((oneEntry) => {
						const { additionIndex, ...memberPlan } = oneEntry.oneMember;
						return memberPlan;
					});
				const memberPlanList = args.carriedPlanList.concat(orderedAdditionList).map((oneMember, position) => ({ position, ...oneMember }));
				const seenPositionBySubject = {};
				const duplicateList = [];
				memberPlanList.forEach((oneMember) => {
					if (seenPositionBySubject[oneMember.subject] !== undefined) {
						duplicateList.push(`'${oneMember.subject}' (${oneMember.origin}) is already present at position ${seenPositionBySubject[oneMember.subject]}`);
						return;
					}
					seenPositionBySubject[oneMember.subject] = oneMember.position;
				});
				if (duplicateList.length) {
					next(`${moduleName}: ${duplicateList.join('; ')}. One subject contributes one block; to replace a base member, name it in removeSubjectList and add its replacement`);
					return;
				}
				const requiresRefusal = requiresRefusalFor(memberPlanList);
				if (requiresRefusal) {
					next(requiresRefusal);
					return;
				}
				// ⟪educoreOntologyForge P4⟫ manifestOrderRules.json on the planned positions (D11): refused, never reordered
				const orderRefusal = manifestOrderRule.manifestOrderRefusalOf({ memberList: memberPlanList, judgedText: `composition '${compositionName}'` });
				if (orderRefusal) {
					next(orderRefusal);
					return;
				}
				const manifestRefId = contentAddress.manifestKeyForMembership(
					contentAddress.dedupMembersByBlockId(memberPlanList.map((oneMember) => ({ blockId: oneMember.schemaBlockRefId, position: oneMember.position }))),
				);
				if (manifestRefId === basedOnManifestRefId) {
					next(`${moduleName}: the composed membership IS the base manifest ${basedOnManifestRefId} — nothing would change`);
					return;
				}
				next('', { ...args, plan: { compositionName, description, basedOnManifestRefId, manifestRefId, memberPlanList } });
			});

			pipeRunner(taskList.getList(), {}, (err, args) => (err ? callback(err) : callback('', args.plan)));
		};

		// -----
		// applyComposition — write the planned manifest: init a NEW manifest, add each member's stored block, save. The saved
		// address must be the planned one, or the store disagreed with the plan and that is said.
		const applyComposition = ({ plan, compositionText, compositionFileName } = {}, callback) => {
			if (!plan || !Array.isArray(plan.memberPlanList) || plan.memberPlanList.length === 0 || !isManifestAddress(plan.manifestRefId)) {
				callback(`${moduleName}.applyComposition: a plan from planComposition is REQUIRED`);
				return;
			}
			if (!isNonBlankString(compositionText) || !isNonBlankString(compositionFileName)) {
				callback(`${moduleName}.applyComposition: compositionText and compositionFileName are REQUIRED — they are the composed manifest's recipe identity, which its passport must be able to name`);
				return;
			}
			const composedManifest = manifestEditor.init({
				name: plan.compositionName,
				description: plan.description,
				recipe: { recipeName: plan.compositionName },
				recipeText: compositionText,
				recipeFileName: compositionFileName,
				basedOnManifestRefId: plan.basedOnManifestRefId,
			});
			const addNext = (memberIndex) => {
				if (memberIndex >= plan.memberPlanList.length) {
					composedManifest.save((saveErr, saveReport) => {
						if (saveErr) {
							callback(`${moduleName}.applyComposition: ${saveErr}`);
							return;
						}
						if (saveReport.manifestRefId !== plan.manifestRefId) {
							callback(`${moduleName}.applyComposition: the store saved manifest ${saveReport.manifestRefId}, and the plan addressed ${plan.manifestRefId} — the store and the plan disagree`);
							return;
						}
						callback('', saveReport);
					});
					return;
				}
				const oneMember = plan.memberPlanList[memberIndex];
				standardsDatabase.getBlock({ refId: oneMember.schemaBlockRefId }, (readErr, blockRow) => {
					if (readErr || !blockRow) {
						callback(`${moduleName}.applyComposition: block ${oneMember.schemaBlockRefId} ('${oneMember.subject}') could not be read${readErr ? `: ${readErr}` : ': absent from the store'}`);
						return;
					}
					composedManifest.add(
						{ subject: oneMember.subject, kind: oneMember.kind, version: oneMember.version, requires: oneMember.requires, description: oneMember.description, schemaBlock: { text: blockRow.text, refId: blockRow.refId } },
						(addErr) => {
							if (addErr) {
								callback(`${moduleName}.applyComposition: ${addErr}`);
								return;
							}
							addNext(memberIndex + 1);
						},
					);
				});
			};
			addNext(0);
		};

		return { planComposition, applyComposition };
	};

// END OF moduleFunction() ============================================================

module.exports = moduleFunction({ moduleName });
module.exports.compositionShapeRefusal = compositionShapeRefusal;
