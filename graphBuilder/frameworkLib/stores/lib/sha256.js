'use strict';

// The hash that names everything in the database, in lowercase hex. Text is hashed as UTF-8.

const crypto = require('crypto');

const sha256 = (textOrBuffer) => crypto.createHash('sha256').update(textOrBuffer).digest('hex');

module.exports = { sha256 };
