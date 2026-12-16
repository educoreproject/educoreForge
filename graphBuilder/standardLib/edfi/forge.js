'use strict';

// Ed-Fi: the core data standard and the teacher preparation model (TPDM), as the Alliance publishes
// them in MetaEd, with the values of the descriptors.

const { buildEdfiGraph } = require('./lib/graph/buildEdfiGraph');
const makeSourceReader = require('./lib/readEdfiSource');
const standardFacts = require('./standardFacts.json');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const shownFaultCount = 10;

// Where the source comes from takes four addresses. The graph names the one a person can read.
const sourceUrl = 'https://github.com/Ed-Fi-Alliance-OSS/Ed-Fi-Data-Standard';

const moduleFunction =
	({ moduleName } = {}) =>
	({ pluginLib }) => {
		const { readText, readJson, vocabulary, completeForge } = pluginLib;

		// --------------------------------------------------
		// READ

		const { readEdfiSource } = makeSourceReader({ readText, readJson });

		const describeSource = ({ parsed }, callback) => {
			callback('', {
				selfDescribedVersion: parsed.projectVersion,
				sourceFormat: 'metaed+xml',
				sourceFiles: standardFacts.logicalSourceFileNameList,
				sourceUrl,
			});
		};

		const describeRoot = ({ parsed }, callback) => {
			const { constructList, codeValueListByDescriptorName } = parsed;
			const propertyCount = constructList.flatMap(({ propertyList = [] }) => propertyList).length;
			const codeValueCount = Object.values(codeValueListByDescriptorName).flat().length;
			callback('', {
				description: `Ed-Fi Data Standard — ${constructList.length} MetaEd constructs, ${propertyCount} properties, ${codeValueCount} descriptor code values`,
			});
		};

		// --------------------------------------------------
		// BUILD

		const buildGraph = ({ parsed, graphKit }, callback) => {
			const { faultList, misnamedMemberList } = buildEdfiGraph({ parsed, graphKit, vocabulary });
			if (faultList.length > 0) {
				const shownList = faultList.slice(0, shownFaultCount);
				callback(`${moduleName}: ${faultList.length} faults in the source:\n${shownList.join('\n')}`);
				return;
			}
			callback('', { reports: { membersListedAsAnotherType: { memberList: misnamedMemberList } } });
		};

		return completeForge({ standardFacts, readSource: readEdfiSource, describeSource, describeRoot, buildGraph });
	};

module.exports = moduleFunction({ moduleName });
