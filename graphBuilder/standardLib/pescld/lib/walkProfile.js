'use strict';

// Makes the graph of the application profile:
//
//     root ─ HAS_CLASS ─ a shape ─ HAS_PROPERTY ─ a property of that shape ─ HAS_OPTION_SET ─ its list of values
//     a property ─ REFERENCES ─ the shape its values have
//
// Most properties are another standard's. They keep its name for the term, as text only.

const makeMergeRows = require('./mergeRows');
const { trimCell, splitLines, makeReadCells } = require('./readCells');

const idPrefix = 'pescld:';

const makeWalk = ({ vocabulary, sourceProfile }) => {
	const { shapeColumnList, profileColumnList, listConstraintType, constraintTypeList } = sourceProfile;

	const walkProfile = ({ parsed, graphKit }) => {
		const { shapeRowList, profileRowList, namespaceIriByPrefix } = parsed;
		const faultList = [];
		const noteFault = (fault) => faultList.push(fault);
		const { isCurie, expandCurie, carryColumns } = makeReadCells({ sourceProfile, namespaceIriByPrefix, noteFault });
		const { mergeRows } = makeMergeRows({ sourceProfile, noteFault });

		const shapeStableId = (shapeID) => `${idPrefix}shape/${shapeID}`;
		const labelByShapeId = Object.fromEntries(
			shapeRowList.map(({ cellByHeader: { shapeID, label } }) => [shapeID, trimCell(label) || undefined]),
		);

		// --------------------------------------------------
		// A SHAPE

		const walkShape = ({ sourceFileName, lineNumber, cellByHeader }) => {
			const { shapeID } = cellByHeader;
			const origin = `${sourceFileName} line ${lineNumber}`;
			const cellTextByColumnName = Object.fromEntries(
				shapeColumnList.map(({ columnName }) => [columnName, trimCell(cellByHeader[columnName])]),
			);
			graphKit.makeNode({
				role: 'DmeClass',
				perStandardLabel: 'PescLdShape',
				stableId: shapeStableId(shapeID),
				name: labelByShapeId[shapeID],
				structural: { parentId: graphKit.rootStableId, path: shapeID },
				carriedProperties: {
					...(cellTextByColumnName.target && expandCurie({ curieText: cellTextByColumnName.target, origin })),
					...carryColumns({ columnList: shapeColumnList, cellTextByColumnName, origin }),
				},
				origin,
			});
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }),
				fromStableId: graphKit.rootStableId,
				toStableId: shapeStableId(shapeID),
				origin,
			});
		};

		// --------------------------------------------------
		// THE VALUES A PROPERTY ALLOWS

		// a value that the file lists twice is one node, which says so
		const walkValueList = ({ profileRow, propertyStableId, propertyName }) => {
			const { shapeID, propertyID, cellTextByColumnName, origin } = profileRow;
			const optionSetStableId = `${idPrefix}picklist/${shapeID}/${propertyID}`;
			const path = `${shapeID}.${propertyID}.picklist`;
			const valueList = splitLines(cellTextByColumnName.valueConstraint);

			graphKit.makeNode({
				role: 'DmeOptionSet',
				perStandardLabel: 'PescLdPicklist',
				stableId: optionSetStableId,
				name: propertyName,
				structural: { parentId: propertyStableId, path, owningName: labelByShapeId[shapeID] },
				origin,
			});
			graphKit.addEdge({ edgeType: 'HAS_OPTION_SET', fromStableId: propertyStableId, toStableId: optionSetStableId, origin });
			[...new Set(valueList)].forEach((valueText) => {
				const listRepeatCount = valueList.filter((otherText) => otherText === valueText).length;
				graphKit.addOptionValue({
					optionSetStableId,
					optionValueStableId: `${optionSetStableId}/${valueText}`,
					perStandardLabel: 'PescLdPicklistValue',
					name: valueText,
					path: `${path}.${valueText}`,
					owningName: propertyName,
					carriedProperties: {
						...(isCurie(valueText) && expandCurie({ curieText: valueText, origin })),
						...(listRepeatCount > 1 && { listRepeatCount }),
					},
					origin,
				});
			});
		};

		// --------------------------------------------------
		// A PROPERTY OF A SHAPE

		const walkProperty = (profileRow) => {
			const { shapeID, propertyID, cellTextByColumnName, sourceFileNameList, conflictList, origin } = profileRow;
			const { propertyLabel, valueConstraintType, valueConstraint, valueClass, valueShape } = cellTextByColumnName;
			const stableId = `${shapeStableId(shapeID)}/${propertyID}`;
			const propertyName = propertyLabel || undefined;
			const hasValueList = valueConstraintType === listConstraintType;
			const crossReferenceList = splitLines(valueClass).map((raw) => ({ raw, locator: 'valueClass' }));

			if (!constraintTypeList.includes(valueConstraintType)) {
				noteFault(`${origin}: the constraint type ${valueConstraintType} isn't in the profile`);
			}
			graphKit.makeNode({
				role: 'DmeProperty',
				perStandardLabel: 'PescLdProperty',
				stableId,
				name: propertyName,
				structural: { parentId: shapeStableId(shapeID), path: `${shapeID}.${propertyID}`, owningName: labelByShapeId[shapeID] },
				carriedProperties: {
					...expandCurie({ curieText: propertyID, origin }),
					...carryColumns({ columnList: profileColumnList, cellTextByColumnName, origin }),
					...(valueConstraint && !hasValueList && { valueConstraint }),
					...(valueConstraintType && !valueConstraint && { valueConstraintDeclaredEmpty: true }),
					sourceTabs: JSON.stringify(sourceFileNameList),
					...(conflictList.length > 0 && { sourceValueConflicts: JSON.stringify(conflictList) }),
					...(crossReferenceList.length > 0 && { crossRefs: JSON.stringify(crossReferenceList) }),
				},
				origin,
			});
			graphKit.addEdge({ edgeType: 'HAS_PROPERTY', fromStableId: shapeStableId(shapeID), toStableId: stableId, origin });

			if (valueShape) {
				graphKit.addEdge({
					edgeType: 'REFERENCES',
					fromStableId: stableId,
					toStableId: shapeStableId(valueShape),
					edgeProperties: { locator: 'valueShape' },
					origin,
				});
			}
			if (hasValueList && valueConstraint) {
				walkValueList({ profileRow, propertyStableId: stableId, propertyName });
			}
		};

		shapeRowList.forEach(walkShape);
		mergeRows({ profileRowList }).forEach(walkProperty);
		return { faultList };
	};

	return { walkProfile };
};

module.exports = makeWalk;
