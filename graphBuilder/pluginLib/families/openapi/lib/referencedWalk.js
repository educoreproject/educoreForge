'use strict';

const makeStableIds = require('./stableIds');
const makeVendorExtension = require('./vendorExtension');
const makeReadShape = require('./readShape');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// A document with $ref. A schema is a class; its properties are the class's properties; the enum anywhere in a property's
// shape is its option set; each $ref is a REFERENCES edge to the schema it names.
const moduleFunction =
	({ moduleName } = {}) =>
	({ vocabulary, openapiProfile }) => {
		const { stableIdPrefix, perStandardLabelByRole, schemaExclusionList } = openapiProfile;
		const stableIds = makeStableIds({ stableIdPrefix });
		const { readShape } = makeReadShape({
			vendorExtension: makeVendorExtension(openapiProfile),
			enumMemberTextDeclarationList: openapiProfile.enumMemberTextDeclarationList,
		});

		// --------------------------------------------------
		// A SCHEMA

		const makeSchemaNode = ({ schemaName, findings, graphKit }) => {
			const { description, ...carriedProperties } = findings.carriedProperties;
			const schemaStableId = stableIds.forSchema({ schemaName });

			graphKit.makeNode({
				role: 'DmeClass',
				perStandardLabel: perStandardLabelByRole.DmeClass,
				stableId: schemaStableId,
				name: schemaName,
				description,
				structural: { parentId: graphKit.rootStableId, path: schemaName },
				carriedProperties,
				origin: schemaName,
			});
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor({ role: 'DmeClass' }),
				fromStableId: graphKit.rootStableId,
				toStableId: schemaStableId,
				origin: schemaName,
			});
		};

		// --------------------------------------------------
		// A PROPERTY

		// The names of the schemas a property refers to are also written on it, for a reader: a property that is only a $ref
		// can have no description in OpenAPI 3.0.
		const makePropertyNode = ({ schemaName, propertyName, isRequired, findings, graphKit, origin }) => {
			const { description, ...carriedProperties } = findings.carriedProperties;
			const referencedSchemaNameList = [...new Set(findings.referenceList.map((reference) => reference.targetSchemaName))];

			graphKit.makeNode({
				role: 'DmeProperty',
				perStandardLabel: perStandardLabelByRole.DmeProperty,
				stableId: stableIds.forProperty({ schemaName, propertyName }),
				name: propertyName,
				description,
				structural: {
					parentId: stableIds.forSchema({ schemaName }),
					path: `${schemaName}.${propertyName}`,
					owningName: schemaName,
				},
				carriedProperties: {
					...carriedProperties,
					isRequired,
					...(referencedSchemaNameList.length > 0 && { referencedSchemaNames: referencedSchemaNameList.join(', ') }),
					...(findings.branchList.length > 0 && { compositionBranches: JSON.stringify(findings.branchList) }),
				},
				origin,
			});
			graphKit.addEdge({
				edgeType: 'HAS_PROPERTY',
				fromStableId: stableIds.forSchema({ schemaName }),
				toStableId: stableIds.forProperty({ schemaName, propertyName }),
				origin,
			});
		};

		const makeReferenceEdge = ({ schemaName, propertyName, reference, graphKit, origin }) => {
			graphKit.addEdge({
				edgeType: 'REFERENCES',
				fromStableId: stableIds.forProperty({ schemaName, propertyName }),
				toStableId: stableIds.forSchema({ schemaName: reference.targetSchemaName }),
				edgeProperties: { referenceConstruct: reference.referenceConstruct, locator: reference.locator },
				origin,
			});
		};

		// An enum has no name of its own, so it takes its property's. Two enums in one property would get one ID, which the
		// graph kit refuses.
		const makeOptionSet = ({ schemaName, propertyName, enumLocator, memberTextList, graphKit, origin }) => {
			const optionSetStableId = stableIds.forEnum({ schemaName, propertyName });

			graphKit.makeNode({
				role: 'DmeOptionSet',
				perStandardLabel: perStandardLabelByRole.DmeOptionSet,
				stableId: optionSetStableId,
				name: propertyName,
				structural: {
					parentId: stableIds.forProperty({ schemaName, propertyName }),
					path: `${schemaName}.${propertyName}.enum`,
					owningName: schemaName,
				},
				carriedProperties: { enumLocator },
				origin,
			});
			graphKit.addEdge({
				edgeType: 'HAS_OPTION_SET',
				fromStableId: stableIds.forProperty({ schemaName, propertyName }),
				toStableId: optionSetStableId,
				origin,
			});
			memberTextList.forEach((memberText) => {
				graphKit.addOptionValue({
					optionSetStableId,
					optionValueStableId: stableIds.forEnumMember({ schemaName, propertyName, memberText }),
					perStandardLabel: perStandardLabelByRole.DmeOptionValue,
					name: memberText,
					path: `${schemaName}.${propertyName}.enum.${memberText}`,
					owningName: propertyName,
					origin,
				});
			});
		};

		// --------------------------------------------------
		// THE WALK

		const walkProperty = ({ schemaName, schema, propertyName, graphKit }) => {
			const origin = `${schemaName}/properties/${propertyName}`;
			const findings = readShape({
				shape: schema.properties[propertyName],
				position: 'property',
				locator: '',
				ownerPointer: origin,
				referenceConstruct: '$ref',
			});
			const isRequired = (schema.required || []).includes(propertyName);

			makePropertyNode({ schemaName, propertyName, isRequired, findings, graphKit, origin });
			findings.referenceList.forEach((reference) =>
				makeReferenceEdge({ schemaName, propertyName, reference, graphKit, origin })
			);
			findings.enumList.forEach(({ enumLocator, memberTextList }) =>
				makeOptionSet({ schemaName, propertyName, enumLocator, memberTextList, graphKit, origin })
			);
			return findings.faultList;
		};

		const walkSchema = ({ schemaName, schema, graphKit }) => {
			const findings = readShape({ shape: schema, position: 'schema', locator: '', ownerPointer: schemaName });
			if (!schema || !schema.properties) {
				return [...findings.faultList, `${schemaName}: a schema without properties has no rule`];
			}
			const propertyNameList = Object.keys(schema.properties);
			const strayNameList = (schema.required || []).filter((requiredName) => !propertyNameList.includes(requiredName));

			makeSchemaNode({ schemaName, findings, graphKit });
			return [
				...findings.faultList,
				...strayNameList.map((strayName) => `${schemaName}/required: ${strayName} is not one of its properties`),
				...propertyNameList.flatMap((propertyName) => walkProperty({ schemaName, schema, propertyName, graphKit })),
			];
		};

		const walkDocument = ({ document, graphKit }) => {
			const { schemas } = document.components;
			const faultList = Object.keys(schemas)
				.filter((schemaName) => !schemaExclusionList.includes(schemaName))
				.flatMap((schemaName) => walkSchema({ schemaName, schema: schemas[schemaName], graphKit }));
			return { faultList };
		};

		return { walkDocument };
	};

module.exports = moduleFunction({ moduleName });
