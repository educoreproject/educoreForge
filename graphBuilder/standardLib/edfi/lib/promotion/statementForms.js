'use strict';

// How a statement is written. Both sides write theirs with these:
//
//     <construct type>/<name>|<predicate>                            what is said of a construct
//     <construct>/property/<name>[/roleName/<role>]|<predicate>      of a property
//     <construct>/value/<text>|<predicate>                           of an option
//     <construct>|<predicate>|<what is said>                         when there can be several
//     <place>|partOf|<place>                                         of every one of them
//     <place>|leadsTo|<family> <name>                                when it names a construct

// The constructs are part of no other.
const modelPlace = 'the model';

// An option is found by its text, so its text is compared as written.
const verbatimPredicateList = ['codeValue', 'itemText'];

const placeOfConstruct = ({ constructType, constructName }) => `${constructType}/${constructName}`;
const placeOfProperty = ({ ownerPlace, localName, roleName }) =>
	`${ownerPlace}/property/${localName}${roleName ? `/roleName/${roleName}` : ''}`;
const placeOfOption = ({ ownerPlace, optionText }) => `${ownerPlace}/value/${optionText.trim()}`;

const sayOne = ({ place, predicate, object, sourceLocation }) => {
	const text = String(object);
	const valueText = verbatimPredicateList.includes(predicate) ? text : text.replace(/\s+/g, ' ').trim();
	return { statementKey: `${place}|${predicate}`, statement: { valueText, sourceLocation } };
};

const saySeveral = ({ place, predicate, object, sourceLocation }) => ({
	statementKey: `${place}|${predicate}|${object}`,
	statement: { sourceLocation },
});

// What is said of a member stands under its name in the construct that lists it.
const sayMember = ({ place, memberName, componentKind, memberNamespace, metaEdId, sourceLocation }) => [
	saySeveral({ place, predicate: 'member', object: memberName, sourceLocation }),
	...Object.entries({ componentKind, memberNamespace, metaEdId })
		.filter(([, object]) => object !== undefined)
		.map(([name, object]) => sayOne({ place, predicate: `member|${memberName}|${name}`, object, sourceLocation })),
];

const sayMerge = ({ place, sourcePath, targetPath, sourceLocation }) =>
	saySeveral({ place, predicate: 'merge', object: `${sourcePath} with ${targetPath}`, sourceLocation });

const sayPartOf = ({ place, ownerPlace, sourceLocation }) =>
	saySeveral({ place, predicate: 'partOf', object: ownerPlace, sourceLocation });

// The family is the kind that the name is of: a domain entity may be a subclass of one (references.json).
const sayLeadsTo = ({ place, family, constructName, sourceLocation }) =>
	saySeveral({ place, predicate: 'leadsTo', object: `${family} ${constructName}`, sourceLocation });

// What nothing reads.
const sayUnread = (...partList) => ({ statementKey: ['unread', ...partList].join('|'), statement: {} });

module.exports = {
	...{ modelPlace, placeOfConstruct, placeOfProperty, placeOfOption },
	...{ sayOne, sayMember, sayMerge, sayPartOf, sayLeadsTo, sayUnread },
};
