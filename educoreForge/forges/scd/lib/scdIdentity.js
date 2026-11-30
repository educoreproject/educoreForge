'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdIdentity.js — the identity rule of the SCD forge bundle (odite P1; README_identityRules.md):
//   DmeStandardRoot  scd:root
//   DmeClass         scd:<Class>                                   a Table 1 class name
//   DmeProperty      scd:<Class>/<property>                        a Clause 5 alias, owned by its class's table
//   DmeOptionSet     scd:<Class>/<property>/vocab                  'vocab' is SCD's own word (8.2 a: schemes live under …/scd/vocab/)
//   DmeOptionValue   scd:<Class>/<property>/vocab/<value>          a Table 5 or Table 7 alias
//   DmeSupport       scd:namespace:<prefix>                        a Table 11 row (the namespace table), carried verbatim
// The Clause 8 IRI is NOT identity: measured at 439f092f, description has one IRI in 6 classes, hasPart's IRI is both a Property and
// an Option Value, and id has none. A name outside NAME_PATTERN is a refusal, never repaired (measured: none is). The functions are
// pure and do not throw: each returns { stableId } or { problemText }, and the walk refuses once, at its boundary.

const ROOT_STABLE_ID = 'scd:root';
const STABLE_ID_PREFIX = 'scd:';
const OPTION_SET_SEGMENT = 'vocab';
const NAMESPACE_SEGMENT = 'namespace:';
const NAME_SOURCE = '[A-Za-z][A-Za-z0-9]*';
const NAME_PATTERN = new RegExp(`^${NAME_SOURCE}$`);
const STABLE_ID_PATTERN = Object.freeze({
	pattern: `^scd:(root|${NAMESPACE_SEGMENT}${NAME_SOURCE}|${NAME_SOURCE}(/${NAME_SOURCE}(/${OPTION_SET_SEGMENT}(/${NAME_SOURCE})?)?)?)$`,
	trimmed: true,
});

// mintedOf — { stableId } from a prefix and a checked name, or { problemText } naming the name and where it came from
const mintedOf = ({ prefixText, nameText, origin }) => (typeof nameText === 'string' && NAME_PATTERN.test(nameText)
	? { stableId: `${prefixText}${nameText}` }
	: { problemText: `name ${JSON.stringify(nameText)} (${origin}) is outside ${NAME_PATTERN}: an SCD name is a Clause 5 alias, a Table 1 class name or a Table 11 prefix, refused, never repaired` });

const classStableIdOf = ({ className, origin }) => mintedOf({ prefixText: STABLE_ID_PREFIX, nameText: className, origin });
const propertyStableIdOf = ({ classStableId, propertyAlias, origin }) => mintedOf({ prefixText: `${classStableId}/`, nameText: propertyAlias, origin });
const optionSetStableIdOf = ({ propertyStableId }) => ({ stableId: `${propertyStableId}/${OPTION_SET_SEGMENT}` });
const optionValueStableIdOf = ({ optionSetStableId, valueAlias, origin }) => mintedOf({ prefixText: `${optionSetStableId}/`, nameText: valueAlias, origin });
const namespaceStableIdOf = ({ namespacePrefix, origin }) => mintedOf({ prefixText: `${STABLE_ID_PREFIX}${NAMESPACE_SEGMENT}`, nameText: namespacePrefix, origin });

module.exports = { ROOT_STABLE_ID, STABLE_ID_PATTERN, classStableIdOf, propertyStableIdOf, optionSetStableIdOf, optionValueStableIdOf, namespaceStableIdOf, moduleName };
