'use strict';

const { datatypeNamespace, termNamespace } = require('./ontologyRules.json');

const isDatatype = (iri) => iri.startsWith(datatypeNamespace);

// Finds what each entity's addresses stand for, and what stands for nothing. Adds to a term:
// parentClass, domainList, scheme, and the one range it may have: rangeOptionSet, rangeClass, rangeDatatype or rangeElsewhere.
const joinTerms = ({ termList }) => {
	const entityByIri = new Map(termList.filter(({ kind }) => kind !== 'vocabularyTerm').map((term) => [term.iri, term]));
	const faultList = [];

	const find = ({ term, iri, kind, what }) => {
		const found = entityByIri.get(iri);
		if (!found || found.kind !== kind) {
			faultList.push(`${term.iri}: ${iri}, its ${what}, is no ${kind} of this file`);
		}
		return found;
	};

	const findOnlyOne = ({ term, iriList, what, isNeeded }) => {
		if (iriList.length > 1 || (isNeeded && iriList.length === 0)) {
			faultList.push(`${term.iri}: it has ${iriList.length} of what it must have one of: ${what}`);
		}
		return iriList[0];
	};

	const findParentClass = (term) => {
		const iri = findOnlyOne({ term, iriList: term.parentClassIriList, what: 'parent class' });
		return iri && { parentClass: find({ term, iri, kind: 'class', what: 'parent class' }) };
	};

	const findRange = (term) => {
		const iri = findOnlyOne({ term, iriList: term.rangeIriList, what: 'range', isNeeded: true });
		const found = entityByIri.get(iri);
		if (found && found.kind === 'optionSet') {
			return { rangeOptionSet: found };
		}
		if (found && found.kind === 'class') {
			return { rangeClass: found };
		}
		if (iri && iri.startsWith(termNamespace)) {
			faultList.push(`${term.iri}: ${iri}, its range, is no option set or class of this file`);
		}
		return iri && isDatatype(iri) ? { rangeDatatype: iri.slice(datatypeNamespace.length) } : { rangeElsewhere: iri };
	};

	const joinByKind = {
		class: findParentClass,
		optionSet: findParentClass,
		property: (term) => ({
			...findRange(term),
			domainList: term.domainIriList.map((iri) => find({ term, iri, kind: 'class', what: 'domain' })),
		}),
		optionValue: (term) => {
			const iri = findOnlyOne({ term, iriList: term.schemeIriList, what: 'option set', isNeeded: true });
			return { scheme: iri && find({ term, iri, kind: 'optionSet', what: 'option set' }) };
		},
		vocabularyTerm: () => ({}),
	};

	return { termList: termList.map((term) => ({ ...term, ...joinByKind[term.kind](term) })), faultList };
};

module.exports = { joinTerms };
