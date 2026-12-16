'use strict';

const joinFindings = require('./joinFindings');
const makeStableIds = require('./stableIds');
const uniteComponents = require('./dereferenced/uniteComponents');
const makeRecognizeShape = require('./dereferenced/recognizeShape');
const makeReadKeywords = require('./dereferenced/readKeywords');
const makeReadOptionList = require('./dereferenced/readOptionList');
const makeReadClass = require('./dereferenced/readClass');
const makeReadProperty = require('./dereferenced/readProperty');
const makeNodeMaker = require('./dereferenced/makeNodes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const escapePointer = (segment) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

// A component that is only an enum is a code list: an option set of the root. Every other component is a class.
const isCodeList = ({ shape }) => Array.isArray(shape.enum) && shape.properties === undefined;

// One or more documents without $ref, where each reference was replaced by a copy. A copy of a component becomes a REFERENCES
// edge again. An object that is no copy is an inline class: a class that stands inside the property or class that holds it.
const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabulary, openapiProfile }) => {
		const { stableIdPrefix, perStandardLabelByRole, schemaExclusionList, statementOmissionDeclaration } = openapiProfile;
		const stableIds = makeStableIds({ stableIdPrefix });
		const keywordReader = makeReadKeywords(statementOmissionDeclaration);
		const readOptionList = makeReadOptionList(statementOmissionDeclaration);

		const componentStableId = (component) =>
			isCodeList(component) ? stableIds.forCodeList(component) : stableIds.forSchema(component);
		const nodeMaker = makeNodeMaker({ perStandardLabelByRole, stableIds, componentStableId });

		// --------------------------------------------------
		// WHAT A CLASS OR A PROPERTY POINTS AT

		const makeReferences = ({ graphKit, owner, findings }) => {
			findings.referenceList.forEach(({ component, ...link }) =>
				nodeMaker.makeReference({
					graphKit,
					fromStableId: owner.stableId,
					toStableId: componentStableId(component),
					link,
					origin: owner.place,
				})
			);
		};

		// An inline class has its title for a name, or else the place it stands in.
		const workOfInlineClass = ({ owner, inlineClass }) => {
			const { shape, segmentList, locator } = inlineClass;
			const { rootSchemaName } = owner;
			const place = `${owner.place}${locator}`;
			return {
				shape,
				stableId: stableIds.forPart({ ownerStableId: owner.stableId, segmentList }),
				parentStableId: owner.stableId,
				name: shape.title || `${owner.qualifiedName}.${segmentList.join('.')}`,
				place,
				rootSchemaName,
				ownProperties: { siteRootSchemaName: rootSchemaName, sitePointer: place.slice(rootSchemaName.length) },
			};
		};

		const walkInlineClasses = ({ graphKit, readers, owner, findings }) =>
			findings.inlineClassList.flatMap((inlineClass) => {
				const classWork = workOfInlineClass({ owner, inlineClass });
				const faultList = walkClass({ graphKit, readers, classWork });
				nodeMaker.makeReference({
					graphKit,
					fromStableId: owner.stableId,
					toStableId: classWork.stableId,
					link: inlineClass,
					origin: owner.place,
				});
				return faultList;
			});

		// --------------------------------------------------
		// A CLASS AND ITS PROPERTIES

		const walkProperty = ({ graphKit, readers, classWork, propertyName }) => {
			const { shape, stableId: classStableId, name: className, rootSchemaName } = classWork;
			const propertyWork = {
				stableId: stableIds.forPart({ ownerStableId: classStableId, segmentList: [propertyName] }),
				classStableId,
				className,
				name: propertyName,
				qualifiedName: `${className}.${propertyName}`,
				place: `${classWork.place}/properties/${escapePointer(propertyName)}`,
				rootSchemaName,
				isRequired: (shape.required || []).includes(propertyName),
			};
			const findings = readers.readProperty({ shape: shape.properties[propertyName], place: propertyWork.place });

			nodeMaker.makeProperty({ graphKit, propertyWork, findings });
			makeReferences({ graphKit, owner: propertyWork, findings });
			return [...findings.faultList, ...walkInlineClasses({ graphKit, readers, owner: propertyWork, findings })];
		};

		const walkClass = ({ graphKit, readers, classWork }) => {
			const { shape, place } = classWork;
			const findings = readers.readClass({ shape, place });
			const owner = { ...classWork, qualifiedName: classWork.name };

			nodeMaker.makeClass({ graphKit, classWork, findings });
			makeReferences({ graphKit, owner, findings });
			return [
				...findings.faultList,
				...walkInlineClasses({ graphKit, readers, owner, findings }),
				...Object.keys(shape.properties || {}).flatMap((propertyName) =>
					walkProperty({ graphKit, readers, classWork, propertyName })
				),
			];
		};

		// --------------------------------------------------
		// A COMPONENT

		const membershipOf = ({ sourceFileNameList }) => ({ bundleMembership: JSON.stringify([...sourceFileNameList].sort()) });

		const walkCodeList = ({ graphKit, component }) => {
			const { schemaName, shape } = component;
			const findings = joinFindings([
				...keywordReader.readKeywords({ shape, position: 'codeList', place: schemaName }),
				readOptionList({ shape, place: schemaName, enumLocator: '/enum' }),
			]);
			nodeMaker.makeCodeList({ graphKit, component, ownProperties: membershipOf(component), findings });
			return findings.faultList;
		};

		const walkComponentClass = ({ graphKit, readers, component }) => {
			const { schemaName, shape } = component;
			const stableId = componentStableId(component);
			const classWork = {
				shape,
				stableId,
				parentStableId: graphKit.rootStableId,
				name: schemaName,
				place: schemaName,
				rootSchemaName: schemaName,
				ownProperties: membershipOf(component),
			};
			const faultList = walkClass({ graphKit, readers, classWork });
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }),
				fromStableId: graphKit.rootStableId,
				toStableId: stableId,
				origin: schemaName,
			});
			return faultList;
		};

		// --------------------------------------------------
		// THE WALK

		const walkDocument = ({ documentList, graphKit }) => {
			const { componentList, faultList } = uniteComponents({ documentList, schemaExclusionList });
			if (faultList.length > 0) {
				return { faultList };
			}
			const recognizeShape = makeRecognizeShape({ componentList });
			const readers = {
				readClass: makeReadClass({ recognizeShape, keywordReader }),
				readProperty: makeReadProperty({ recognizeShape, keywordReader, readOptionList }),
			};
			return {
				faultList: componentList.flatMap((component) =>
					isCodeList(component)
						? walkCodeList({ graphKit, component })
						: walkComponentClass({ graphKit, readers, component })
				),
			};
		};

		return { walkDocument };
	};

module.exports = moduleFunction({ moduleName });
