'use strict';

// The name and the permanent ID of each subject, by its IRI. Both are made of the prefixes the files
// declare. One of our own terms is edc:Meaning. Another vocabulary's is educoredmeontology:borrowed/skos:Concept.

const nameSubjects = ({ subjectIriList, iriByPrefix, sourceProfile }) => {
	const { ownNamespaceIri, borrowedIdPrefix } = sourceProfile;

	const nameSubject = (subjectIri) => {
		const prefixList = Object.keys(iriByPrefix).filter(
			(prefix) => subjectIri.startsWith(iriByPrefix[prefix]) && subjectIri !== iriByPrefix[prefix],
		);
		if (prefixList.length !== 1) {
			return { subjectIri, fault: `${subjectIri}: ${prefixList.length} prefixes fit it, not one` };
		}
		const name = subjectIri.slice(iriByPrefix[prefixList[0]].length);
		const curie = `${prefixList[0]}:${name}`;
		const isOwn = subjectIri.startsWith(ownNamespaceIri);
		return { subjectIri, name, curie, isOwn, stableId: isOwn ? curie : `${borrowedIdPrefix}${curie}` };
	};

	const namedList = subjectIriList.map(nameSubject);
	return {
		namedByIri: Object.fromEntries(namedList.map((named) => [named.subjectIri, named])),
		faultList: namedList.flatMap(({ fault }) => fault || []),
	};
};

module.exports = nameSubjects;
