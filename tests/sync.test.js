const request = require('supertest');
const {buildTestApp, googleToken} = require('./helpers');

async function signedIn() {
  const context = buildTestApp();
  const res = await request(context.app)
    .post('/v1/auth/google')
    .send({idToken: googleToken('sync-user', 'sync@example.com'), deviceId: 'device-sync-1'});
  return {...context, auth: `Bearer ${res.body.accessToken}`};
}

const body = {
  deviceId: 'device-sync-1',
  events: [{id: 'o1:completed', type: 'completed', kind: 'alarm', alarmId: 'a1', label: 'Dawn', at: 1796000000000}],
  alarms: [{id: 'a1', hour: 6, minute: 30, enabled: true, label: 'Dawn', qnaAnswers: ['', 'Yes']}],
  rituals: [],
};

describe('POST /v1/sync', () => {
  test('needs a signed-in user', async () => {
    const {app} = buildTestApp();
    await request(app).post('/v1/sync').send(body).expect(401);
  });

  test('stores events once even when sent twice, and keeps the latest alarms', async () => {
    const {app, stores, auth} = await signedIn();
    await request(app).post('/v1/sync').set('authorization', auth).send(body).expect(200);
    await request(app).post('/v1/sync').set('authorization', auth).send(body).expect(200);
    expect(stores.wakeEvents.all()).toHaveLength(1);
    expect(stores.backups.all()[0].alarms[0].label).toBe('Dawn');
  });

  test('a batch without alarms leaves the saved alarms alone', async () => {
    const {app, stores, auth} = await signedIn();
    await request(app).post('/v1/sync').set('authorization', auth).send(body).expect(200);
    await request(app)
      .post('/v1/sync')
      .set('authorization', auth)
      .send({deviceId: body.deviceId, events: []})
      .expect(200);
    expect(stores.backups.all()[0].alarms).toHaveLength(1);
  });

  test('rejects unknown fields', async () => {
    const {app, auth} = await signedIn();
    await request(app)
      .post('/v1/sync')
      .set('authorization', auth)
      .send({...body, role: 'admin'})
      .expect(400);
  });
});
