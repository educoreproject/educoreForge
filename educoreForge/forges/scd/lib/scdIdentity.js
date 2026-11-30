'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scdIdentity.js — the identity rule of the SCD forge bundle (odite P1; DESIGN-scdForge-113026.md §4; README_identityRules.md):
//   DmeStandardRoot  scd:root
//   DmeClass         scd:<Class>                                   a Table 1 class name
//   DmeProperty      scd:<Class>/<property>                        a Clause 5 alias, owned by its class's table
//   DmeOptionSet     scd:<Class>/<property>/vocab                  'vocab' is SCD's own word (8.2 a: schemes live under …/scd/vocab/)
//   DmeOptionValue   scd:<Class>/<property>/vocab/<value>          a Table 5 or Table 7 alias
// The Clause 8 IRI is NOT identity: measured at 439f092f, description has one IRI in 6 classes, hasPart's IRI is both a Property and
// an Option Value, and id has none. A name outside NAME_PATTERN is refused at mint, never repaired (measured: none is).

const path = require('path');
const refuse = require(path.join(__dirname, '..', '..', '..', 'lib', 'forge-framework', 'refuse'));

const ROOT_STABLE_ID = 'scd:root';
const STABLE_ID_PREFIX = 'scd:';
const OPTION_SET_SEGMENT = 'vocab';
const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9]*$/;
const NAME_SOURCE = '[A-Za-z][A-Za-z0-9]*';
const STABLE_ID_PATTERN = Object.freeze({
	pattern: `^scd:(root|${NAME_SOURCE}(/${NAME_SOURCE}(/${OPTION_SET_SEGMENT}(/${NAME_SOURCE})?)?)?)$`,
	trimmed: true,
});

// checkedName — the source name verbatim, or a thrown refusal naming where it came from
const checkedName = ({ nameText, origin }) => {
	if (typeof nameText !== 'string' || !NAME_PATTERN.test(nameText)) {
		throw refuse.byName({ moduleName, what: `name ${JSON.stringify(nameText)} (${origin}) is outside ${NAME_PATTERN}`, where: 'an SCD name is a Clause 5 alias or a Table 1 class name; it is refused, never repaired' });
	}
	return nameText;
};

const classStableIdOf = ({ className, origin }) => `${STABLE_ID_PREFIX}${checkedName({ nameText: className, origin })}`;
const propertyStableIdOf = ({ classStableId, propertyAlias, origin }) => `${classStableId}/${checkedName({ nameText: propertyAlias, origin })}`;
const optionSetStableIdOf = ({ propertyStableId }) => `${propertyStableId}/${OPTION_SET_SEGMENT}`;
const optionValueStableIdOf = ({ optionSetStableId, valueAlias, origin }) => `${optionSetStableId}/${checkedName({ nameText: valueAlias, origin })}`;

module.exports = { ROOT_STABLE_ID, STABLE_ID_PATTERN, classStableIdOf, propertyStableIdOf, optionSetStableIdOf, optionValueStableIdOf, moduleName };
