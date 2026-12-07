const {OAuth2Client} = require('google-auth-library');

// Checks that a Pub/Sub push really comes from our Google Cloud subscription.
function createRtdnVerifier({audience, serviceAccountEmail}) {
  const client = new OAuth2Client();
  return {
    async verify(idToken) {
      const ticket = await client.verifyIdToken({idToken, audience});
      const payload = ticket.getPayload();
      if (!payload || payload.email_verified !== true || String(payload.email).toLowerCase() !== serviceAccountEmail) {
        throw new Error('Push identity does not match');
      }
      return payload;
    },
  };
}

module.exports = {createRtdnVerifier};
