const {OAuth2Client} = require('google-auth-library');

// Checks a Google ID token: signature, expiry and that it was issued for our client id.
function createGoogleVerifier(clientId) {
  const client = new OAuth2Client(clientId);
  return {
    async verify(idToken) {
      const ticket = await client.verifyIdToken({idToken, audience: clientId});
      const payload = ticket.getPayload();
      return {
        sub: payload.sub,
        email: payload.email || '',
        emailVerified: payload.email_verified === true,
        name: payload.name || '',
        picture: payload.picture || '',
      };
    },
  };
}

module.exports = {createGoogleVerifier};
