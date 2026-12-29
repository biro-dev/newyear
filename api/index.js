'use strict';

const { handleApiRequest } = require('../lib/api');

module.exports = async function handler(req, res) {
  await handleApiRequest(req, res);
};
