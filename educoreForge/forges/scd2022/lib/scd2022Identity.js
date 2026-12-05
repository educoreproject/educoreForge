'use strict';

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

// scd2022Identity.js — the identity rule of the SCD 2022 edition forge (odite P1c; ruling R2): every stableId is minted here and
// nowhere else. The prefix is scd2022:, the edition's own, so a 2022 node and a draft node (forges/scd, prefix scd:) never share an
// identifier even where they share a name; the declared edc:revisedAs edges join them (bridges/). The shapes are the draft forge's,
// minus the namespace node (this edition has no Clause 8, and Table 10 is not carried, R3):
//   scd2022:root                                     the standard root
//   scd2022:<Class>                                  a Table 1 class
//   scd2022:<Class>/<alias>                          a property, by its class and its Clause 5 alias
//   scd2022:<Class>/<alias>/vocab                    an option set, under the property it is the value space of
//   scd2022:<Class>/<alias>/vocab/<concept>          an option value
// A name outside NAME_PATTERN is refused by name, never repaired.

const ROOT_STABLE_ID = 'scd2022:root';
const STABLE_ID_PREFIX = 'scd2022:';
const OPTION_SET_SEGMENT = 'vocab';
const NAME_SOURCE = '[A-Za-z][A-Za-z0-9]*';
const NAME_PATTERN = new RegExp(`^${NAME_SOURCE}$`);
const STABLE_ID_PATTERN = Object.freeze({
	pattern: `^scd2022:(root|${NAME_SOURCE}(/${NAME_SOURCE}(/${OPTION_SET_SEGMENT}(/${NAME_SOURCE})?)?)?)$`,
	trimmed: true,
});

// mintedOf — { stableId } | { problemText }
const mintedOf = ({ prefixText, nameText, origin }) => (typeof nameText === 'string' && NAME_PATTERN.test(nameText)
	? { stableId: `${prefixText}${nameText}` }
	: { problemText: `name ${JSON.stringify(nameText)} (${origin}) is outside ${NAME_PATTERN}: an SCD 2022 name is a Clause 5 alias or a Table 1 class name, refused, never repaired` });

const classStableIdOf = ({ className, origin }) => mintedOf({ prefixText: STABLE_ID_PREFIX, nameText: className, origin });
const propertyStableIdOf = ({ classStableId, propertyAlias, origin }) => mintedOf({ prefixText: `${classStableId}/`, nameText: propertyAlias, origin });
const optionSetStableIdOf = ({ propertyStableId }) => ({ stableId: `${propertyStableId}/${OPTION_SET_SEGMENT}` });
const optionValueStableIdOf = ({ optionSetStableId, valueAlias, origin }) => mintedOf({ prefixText: `${optionSetStableId}/`, nameText: valueAlias, origin });

module.exports = { ROOT_STABLE_ID, STABLE_ID_PREFIX, STABLE_ID_PATTERN, classStableIdOf, propertyStableIdOf, optionSetStableIdOf, optionValueStableIdOf, moduleName };
