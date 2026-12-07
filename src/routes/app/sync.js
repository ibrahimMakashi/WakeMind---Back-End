const express = require('express');
const {z} = require('zod');
const {validateBody} = require('../../middleware/validate');

const event = z
  .object({
    id: z.string().min(1).max(120),
    type: z.enum(['completed', 'snoozed']),
    kind: z.enum(['alarm', 'manifestation']),
    alarmId: z.string().max(100).default(''),
    label: z.string().max(100).default(''),
    at: z.number().int().positive().max(8.64e15),
  })
  .strict();

const alarm = z
  .object({
    id: z.string().max(100),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    enabled: z.boolean(),
    vibrate: z.boolean(),
    label: z.string().max(100),
    repeatDays: z.array(z.union([z.string().max(12), z.number().int()])).max(7),
    difficulty: z.string().max(20),
    sound: z.string().max(300),
    qnaAnswers: z.array(z.string().max(500)).max(10),
    ritualText: z.string().max(2000),
    repetitionTarget: z.number().int().min(0).max(100),
  })
  .partial()
  .strict();

const syncBody = z
  .object({
    deviceId: z.string().min(1).max(100),
    events: z.array(event).max(200),
    alarms: z.array(alarm).max(100).optional(),
    rituals: z.array(alarm).max(20).optional(),
  })
  .strict();

// One-way backup from the phone. The phone stays the owner of its alarms.
function createSyncRouter({requireAuth, stores}) {
  const router = express.Router();

  router.post('/', requireAuth, validateBody(syncBody), async (req, res) => {
    const {deviceId, events, alarms, rituals} = req.body;
    const userId = req.user.id;
    await stores.wakeEvents.addMany(
      userId,
      events.map(item => ({...item, at: new Date(item.at)})),
    );
    if (alarms && rituals) {
      await stores.backups.save({userId, deviceId, alarms, rituals});
    }
    res.json({ok: true, received: events.length});
  });

  return router;
}

module.exports = {createSyncRouter};
