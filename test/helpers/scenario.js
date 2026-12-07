// -----------------------------------------------------------------------------
// A scenario staging the trigger on the Pl Catalunya bus stop: the first read
// is silent; then, minute by minute (a tick each, no request), the countdowns
// cross the "arrival soon" thresholds.
// -----------------------------------------------------------------------------

import { CATALUNYA_BUS, action, create } from './world.js';

/** Resolves with the device and the scene events fired after the first read. */
export async function stageArrivals(world) {
  await action(world, 'add_stop', { mode: 'bus', stop: CATALUNYA_BUS });
  const device = await create(world, 'Portal');
  const before = world.fake.sceneEvents.length;
  for (let minute = 0; minute < 5; minute += 1) {
    world.clock.advance(60000);
    await world.service.tick();
  }
  return { device, events: world.fake.sceneEvents.slice(before) };
}
