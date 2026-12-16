'use strict';

// What the N-Triples file says, as statements:
//
//     triple|<subject> <predicate> object                    the line itself
//     node|<term>|<role>|<label>|<parentId>|<owner>          each term is one node under the namespace
//     name|<term>|<name>|<path>
//
// The lines are split here and not by the forge's reader, so a mistake of that reader shows.

const linePattern = /^<([^>]*)> <([^>]*)> (.+) \.$/;

const rdfTypeIri = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

const makeReadSourceStatements = ({ collectStatements, termProfile }) => {
	const { namespaceIri, nodeKindByTypeIri, knownMistakeList } = termProfile;

	const isKnownMistake = ({ subjectIri, predicateIri, objectText }) =>
		knownMistakeList.some(
			(mistake) =>
				mistake.subjectIri === subjectIri && mistake.predicateIri === predicateIri && `<${mistake.objectIri}>` === objectText
		);

	const findOmittedKind = (triple) => {
		if (triple.subjectIri === namespaceIri) {
			return { omittedKind: 'namespaceStatement' };
		}
		return isKnownMistake(triple) ? { omittedKind: 'knownMistake' } : {};
	};

	return ({ sourceText }) => {
		const statements = collectStatements();
		const kindListByTermIri = {};

		const readLine = (lineText, lineIndex) => {
			const [, subjectIri, predicateIri, objectText] = lineText.match(linePattern) || [];
			const sourceLocation = `line ${lineIndex + 1}`;
			if (!subjectIri) {
				statements.faultList.push(`${sourceLocation} isn't a statement: ${lineText}`);
				return;
			}
			statements.addKey(['triple', `<${subjectIri}> <${predicateIri}> ${objectText}`], {
				...findOmittedKind({ subjectIri, predicateIri, objectText }),
				sourceLocation,
			});
			if (subjectIri !== namespaceIri) {
				const nodeKind = predicateIri === rdfTypeIri ? nodeKindByTypeIri[objectText.slice(1, -1)] : undefined;
				kindListByTermIri[subjectIri] = [...(kindListByTermIri[subjectIri] || []), ...(nodeKind ? [nodeKind] : [])];
			}
		};

		sourceText.split('\n').forEach((lineText, lineIndex) => {
			if (lineText !== '') {
				readLine(lineText, lineIndex);
			}
		});
		Object.entries(kindListByTermIri).forEach(([termIri, kindList]) => {
			const [{ role, perStandardLabel } = {}] = kindList;
			const name = termIri.slice(namespaceIri.length);
			if (kindList.length !== 1) {
				statements.faultList.push(`${termIri}: ${kindList.length} of its types decide the kind of node, not one`);
			}
			statements.addKey(['node', termIri, role, perStandardLabel, namespaceIri, namespaceIri]);
			statements.addKey(['name', termIri, name, name]);
		});
		return statements;
	};
};

module.exports = makeReadSourceStatements;
