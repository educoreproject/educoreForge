'use strict';

// What the Turtle files say, as statements:
//
//     triple|<subject> <predicate> object        a list is (<a> <b> <c>), without its chain of blank nodes
//     node|<stableId>|<role>|<label>|<parentId>|<owner>
//     name|<stableId>|<name>|<path>
//     file|<stableId>|<file>
//     curie|<stableId>|<prefix:name>             of another vocabulary's term, whose stableId has more than that

const nameSubjects = require('./nameSubjects');
const rdfIris = require('./rdfIris.json');

const makeReadSourceStatements = ({ collectStatements, writeTerm, sourceProfile, rootStableId }) => {
	const { headerTypeIri, borrowedNodeKind, nodeKindByTypeIri, nodeKindByPredicateIri } = sourceProfile;

	// --------------------------------------------------
	// THE LISTS OF A FILE, whose cells are blank nodes

	// the members of the chain that starts at a blank node, or undefined where it isn't a list of IRIs
	const makeFollowList = ({ statementList }) => {
		const cellByLabel = Object.groupBy(
			statementList.filter(({ subjectTerm }) => subjectTerm.termKind === 'blankNode'),
			({ subjectTerm }) => subjectTerm.blankNodeLabel
		);
		const usedLabelSet = new Set();
		const followList = (firstLabel) => {
			const itemList = [];
			let nextTerm = { termKind: 'blankNode', blankNodeLabel: firstLabel };
			while (nextTerm.iri !== rdfIris.nil) {
				const cell = cellByLabel[nextTerm.blankNodeLabel] || [];
				const [item] = cell.filter(({ predicateIri }) => predicateIri === rdfIris.first);
				const [rest] = cell.filter(({ predicateIri }) => predicateIri === rdfIris.rest);
				if (cell.length !== 2 || item?.objectTerm.termKind !== 'iri' || !rest || usedLabelSet.has(nextTerm.blankNodeLabel)) {
					return undefined;
				}
				usedLabelSet.add(nextTerm.blankNodeLabel);
				itemList.push(item.objectTerm);
				nextTerm = rest.objectTerm;
			}
			return itemList;
		};
		return { followList, usedLabelSet };
	};

	// --------------------------------------------------
	// THE KIND OF NODE, AND WHAT HOLDS IT

	const findNodeKinds = ({ isOwn, isHeader, typeIriList, predicateIriList }) => {
		if (!isOwn && !isHeader) {
			return [borrowedNodeKind];
		}
		return typeIriList.length > 0
			? typeIriList.map((typeIri) => nodeKindByTypeIri[typeIri]).filter((nodeKind) => nodeKind)
			: predicateIriList.map((predicateIri) => nodeKindByPredicateIri[predicateIri]).filter((nodeKind) => nodeKind);
	};

	const findOwner = ({ subject, headerIriByFile, namedByIri }) => {
		if (subject.schemeIriList.length > 0) {
			return subject.schemeIriList.map((schemeIri) => namedByIri[schemeIri]?.stableId).join(' and ');
		}
		return namedByIri[subject.subjectIri].isOwn || subject.isHeader
			? rootStableId
			: namedByIri[headerIriByFile[subject.sourceFileName]]?.stableId;
	};

	// --------------------------------------------------
	// ONE FILE

	const readFile = ({ sourceFileName, statementList, statements }) => {
		const { followList, usedLabelSet } = makeFollowList({ statementList });

		const writeObject = (objectTerm) => {
			const itemList = objectTerm.termKind === 'blankNode' ? followList(objectTerm.blankNodeLabel) : undefined;
			return itemList ? `(${itemList.map(writeTerm).join(' ')})` : writeTerm(objectTerm);
		};
		const addTriple = ({ subjectTerm, predicateIri, objectTerm, lineNumber }) =>
			statements.addKey(['triple', `${writeTerm(subjectTerm)} <${predicateIri}> ${writeObject(objectTerm)}`], {
				sourceLocation: `${sourceFileName} line ${lineNumber}`,
			});

		const isOfSubject = ({ subjectTerm }) => subjectTerm.termKind === 'iri';
		statementList.filter(isOfSubject).forEach(addTriple);
		// a blank node that is in no list is said as it is, and the graph has nothing like it
		statementList
			.filter((statement) => !isOfSubject(statement) && !usedLabelSet.has(statement.subjectTerm.blankNodeLabel))
			.forEach(addTriple);

		return Object.entries(Object.groupBy(statementList.filter(isOfSubject), ({ subjectTerm }) => subjectTerm.iri)).map(
			([subjectIri, itsStatementList]) => {
				const pickObjects = (wantedIri) =>
					itsStatementList.filter(({ predicateIri }) => predicateIri === wantedIri).map(({ objectTerm }) => objectTerm.iri);
				const typeIriList = pickObjects(rdfIris.type);
				return {
					subjectIri,
					sourceFileName,
					typeIriList,
					predicateIriList: itsStatementList.map(({ predicateIri }) => predicateIri),
					schemeIriList: pickObjects(rdfIris.inScheme),
					isHeader: typeIriList.includes(headerTypeIri),
				};
			}
		);
	};

	// --------------------------------------------------
	// THE FILES

	return ({ fileList, iriByPrefix }) => {
		const statements = collectStatements();
		const subjectList = fileList.flatMap((file) => readFile({ ...file, statements }));
		const { namedByIri, faultList } = nameSubjects({
			subjectIriList: subjectList.map(({ subjectIri }) => subjectIri),
			iriByPrefix,
			sourceProfile,
		});
		const headerIriByFile = Object.fromEntries(
			subjectList.filter(({ isHeader }) => isHeader).map(({ sourceFileName, subjectIri }) => [sourceFileName, subjectIri])
		);
		statements.faultList.push(...faultList);

		subjectList.forEach((subject) => {
			const { subjectIri, sourceFileName } = subject;
			const { stableId, name, curie, isOwn } = namedByIri[subjectIri];
			const nodeKindList = findNodeKinds({ ...subject, isOwn });
			const [{ role, perStandardLabel } = {}] = nodeKindList;
			const owner = findOwner({ subject, headerIriByFile, namedByIri });

			if (nodeKindList.length !== 1) {
				statements.faultList.push(`${subjectIri}: ${nodeKindList.length} of its statements decide the kind of node, not one`);
			}
			statements.addKey(['node', stableId, role, perStandardLabel, owner, owner]);
			statements.addKey(['name', stableId, name, stableId]);
			statements.addKey(['file', stableId, sourceFileName]);
			if (!isOwn) {
				statements.addKey(['curie', stableId, curie]);
			}
		});
		return statements;
	};
};

module.exports = makeReadSourceStatements;
