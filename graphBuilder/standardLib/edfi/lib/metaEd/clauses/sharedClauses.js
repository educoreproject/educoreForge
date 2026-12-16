'use strict';

// Clauses that both constructs and properties have: the ID, the documentation, and the limits on a value.

const { afterOptional, afterRequired, asText, asCount } = require('./readShapes');

const moduleName = __filename.replace(__dirname + '/', '').replace(/.js$/, '');

const moduleFunction = ({ moduleName } = {}) => {
	// Limits stay text: 'big' is one of them.
	const readSignedInteger = (tokenReader) => {
		const sign = tokenReader.take('NEG_SIGN') ? '-' : '';
		if (!sign) {
			tokenReader.take('POS_SIGN');
		}
		return `${sign}${tokenReader.expect('UNSIGNED_INT').text}`;
	};

	const asLimitOfType = (tokenType, fieldName) => (tokenReader) => {
		const token = tokenReader.take(tokenType);
		return { [fieldName]: token ? token.text : readSignedInteger(tokenReader) };
	};

	return {
		metaEdId: (tokenReader) => ({ metaEdId: tokenReader.take('METAED_ID')?.text }),
		deprecated: afterOptional('DEPRECATED', asText('deprecatedText')),
		documentation: afterRequired('DOCUMENTATION', asText('documentationText')),

		totalDigits: afterRequired('TOTAL_DIGITS', asCount('totalDigits')),
		decimalPlaces: afterRequired('DECIMAL_PLACES', asCount('decimalPlaces')),
		minLength: afterOptional('MIN_LENGTH', asCount('minLength')),
		maxLength: afterRequired('MAX_LENGTH', asCount('maxLength')),
		minValue: afterOptional('MIN_VALUE', asLimitOfType('BIG', 'minValue')),
		maxValue: afterOptional('MAX_VALUE', asLimitOfType('BIG', 'maxValue')),
		minValueDecimal: afterOptional('MIN_VALUE', asLimitOfType('DECIMAL_VALUE', 'minValueDecimal')),
		maxValueDecimal: afterOptional('MAX_VALUE', asLimitOfType('DECIMAL_VALUE', 'maxValueDecimal')),
	};
};

module.exports = moduleFunction({ moduleName });
