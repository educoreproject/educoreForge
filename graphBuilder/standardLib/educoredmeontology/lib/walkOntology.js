'use strict';

// Makes one node for each subject of the files, and an edge for each link between them.
//
//     root ─ a class, property, scheme, shape or file header
//     a scheme ─ HAS_VALUE ─ a concept
//     a file's header ─ HAS_SUPPORT ─ a term of another vocabulary that the file describes

const readLists = require('./readLists');
const nameSubjects = require('./nameSubjects');
const makeReadSubject = require('./readSubject');

const makeWalk = ({ vocabulary, sourceProfile }) => {
	// [{ subjectIri, sourceFileName, statementList, itemIriListByLabel }]
	const listSubjects = ({ fileList }) => {
		const readList = fileList.map(({ sourceFileName, statementList }) => {
			const { itemIriListByLabel, faultList } = readLists({ sourceFileName, statementList });
			const ownStatementList = statementList.filter(({ subjectTerm }) => subjectTerm.termKind === 'iri');
			const subjectList = Object.entries(Object.groupBy(ownStatementList, ({ subjectTerm }) => subjectTerm.iri)).map(
				([subjectIri, itsStatementList]) => ({ subjectIri, sourceFileName, statementList: itsStatementList, itemIriListByLabel }),
			);
			return { subjectList, faultList };
		});
		const subjectList = readList.flatMap((read) => read.subjectList);
		const iriList = subjectList.map(({ subjectIri }) => subjectIri);
		return {
			subjectList,
			faultList: [
				...readList.flatMap((read) => read.faultList),
				...iriList.filter((iri, index) => iriList.indexOf(iri) !== index).map((iri) => `${iri}: two files describe it`),
			],
		};
	};

	// --------------------------------------------------
	// WHAT HOLDS A NODE

	const isConcept = ({ nodeKind }) => nodeKind.role === 'DmeOptionValue';

	const findParent = ({ subject, subjectList, graphKit }) => {
		const { schemeIriList, sourceFileName, isOwn } = subject;
		if (isConcept(subject)) {
			const scheme = subjectList.find(({ subjectIri }) => subjectIri === schemeIriList[0]);
			const isInOneScheme = schemeIriList.length === 1 && scheme && scheme.nodeKind.role === 'DmeOptionSet';
			return isInOneScheme
				? { parentId: scheme.stableId, owningName: scheme.name }
				: { fault: `${subject.subjectIri}: a concept is in exactly one scheme, and this one is in ${schemeIriList.join(' and ') || 'none'}` };
		}
		if (schemeIriList.length > 0) {
			return { fault: `${subject.subjectIri}: it is in a scheme, but isn't a concept` };
		}
		if (isOwn) {
			return { parentId: graphKit.rootStableId };
		}
		const header = subjectList.find((other) => other.isHeader && other.sourceFileName === sourceFileName);
		return header ? { parentId: header.stableId } : { fault: `${sourceFileName}: no header to hold ${subject.subjectIri}` };
	};

	// --------------------------------------------------
	// A NODE AND ITS EDGES

	const makeSubjectNode = ({ subject, graphKit }) => {
		const { subjectIri, sourceFileName, stableId, name, curie, isOwn, nodeKind, propertyByName, parent } = subject;
		const { description, ...carriedProperties } = propertyByName;
		const { parentId, owningName } = parent;
		const nodeRequest = {
			perStandardLabel: nodeKind.perStandardLabel,
			name,
			description,
			carriedProperties: { termIri: subjectIri, ...(!isOwn && { termCurie: curie }), sourceFileName, ...carriedProperties },
			origin: `${sourceFileName} ${stableId}`,
		};
		if (isConcept(subject)) {
			graphKit.addOptionValue({ ...nodeRequest, optionSetStableId: parentId, optionValueStableId: stableId, path: stableId, owningName });
			return;
		}
		graphKit.makeNode({ ...nodeRequest, role: nodeKind.role, stableId, structural: { parentId, path: stableId } });
	};

	const addSubjectEdges = ({ subject, namedByIri, graphKit }) => {
		const { stableId, nodeKind, linkList, parent, sourceFileName } = subject;
		const origin = `${sourceFileName} ${stableId}`;
		if (!isConcept(subject)) {
			graphKit.addEdge({
				edgeType: vocabulary.rootEdgeTypeFor(nodeKind),
				fromStableId: parent.parentId,
				toStableId: stableId,
				origin,
			});
		}
		linkList.forEach(({ edgeType, toIri, edgeProperties }) =>
			graphKit.addEdge({ edgeType, fromStableId: stableId, toStableId: namedByIri[toIri].stableId, edgeProperties, origin }),
		);
	};

	// --------------------------------------------------
	// THE WALK

	const walkOntology = ({ parsed, graphKit }) => {
		const listed = listSubjects(parsed);
		const { namedByIri, faultList: nameFaultList } = nameSubjects({
			subjectIriList: listed.subjectList.map(({ subjectIri }) => subjectIri),
			iriByPrefix: parsed.iriByPrefix,
			sourceProfile,
		});
		const firstFaultList = [...listed.faultList, ...nameFaultList];
		if (firstFaultList.length > 0) {
			return { faultList: firstFaultList };
		}

		const { readSubject } = makeReadSubject({ sourceProfile, namedByIri });
		const readList = listed.subjectList
			.map((subject) => ({ ...subject, ...namedByIri[subject.subjectIri], ...readSubject(subject) }))
			.sort((one, other) => (one.stableId < other.stableId ? -1 : 1));
		const subjectList = readList.map((subject) => ({ ...subject, parent: findParent({ subject, subjectList: readList, graphKit }) }));

		const faultList = subjectList.flatMap((subject) => [...subject.faultList, ...(subject.parent.fault ? [subject.parent.fault] : [])]);
		if (faultList.length === 0) {
			subjectList.forEach((subject) => makeSubjectNode({ subject, graphKit }));
			subjectList.forEach((subject) => addSubjectEdges({ subject, namedByIri, graphKit }));
		}
		return { faultList };
	};

	return { walkOntology };
};

module.exports = makeWalk;
