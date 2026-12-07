const express = require('express');
const {z} = require('zod');
const {validateBody} = require('../../middleware/validate');

const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

const googleSignInBody = z
  .object({
    idToken: z.string().min(20).max(4096),
    deviceId: z.string().regex(DEVICE_ID_PATTERN),
    device: z
      .object({
        model: z.string().max(80).optional(),
        androidVersion: z.string().max(20).optional(),
        appVersion: z.string().max(20).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const devSignInBody = z
  .object({email: z.string().email().max(200), deviceId: z.string().regex(DEVICE_ID_PATTERN), device: googleSignInBody.shape.device})
  .strict();

const refreshTokenBody = z.object({refreshToken: z.string().min(20).max(200)}).strict();

function createAuthRouter({authService, devLogin = false}) {
  const router = express.Router();

  if (devLogin) {
    router.post('/dev', validateBody(devSignInBody), async (req, res) => {
      res.json(await authService.signInDev(req.body));
    });
  }

  router.post('/google', validateBody(googleSignInBody), async (req, res) => {
    res.json(await authService.signInWithGoogle(req.body));
  });

  router.post('/refresh', validateBody(refreshTokenBody), async (req, res) => {
    res.json(await authService.refresh(req.body));
  });

  router.post('/logout', validateBody(refreshTokenBody), async (req, res) => {
    await authService.logout(req.body);
    res.status(204).end();
  });

  return router;
}

module.exports = {createAuthRouter};
