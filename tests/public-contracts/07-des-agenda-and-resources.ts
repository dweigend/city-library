import assert from "node:assert/strict";
import { Agenda, EventTrace, Resource, ServiceQueue, Signal, Store, World } from "city-library";

const world = World.create();
const agenda = world.add(Agenda.create<string>());
const trace = EventTrace.create<string>({ capacity: 3 });
const queue = ServiceQueue.create<string>({ policy: "priority" });
const desks = Resource.create<string>({ capacity: 1 });
const forms = Store.create<string>({ capacity: 1 });
const completed = Signal.create(false);
const waitingForCompletion = completed.wait(value => value);

agenda.add({ at: 2, priority: 1, data: "appointment" });
agenda.add({ at: 2, priority: -1, data: "walk-in" });
const first = agenda.next({ until: 10 })!;
assert.equal(first.data, "walk-in");
trace.add({ at: first.at, value: first.data });
queue.add(first.data, { priority: 2 });
const second = agenda.next({ until: 10 })!;
trace.add({ at: second.at, value: second.data });
queue.add(second.data, { priority: 1 });

const appointment = desks.request({ owner: queue.take()! });
const walkIn = desks.request({ owner: queue.take()! });
assert.deepEqual([appointment.owner, appointment.status, walkIn.owner, walkIn.status],
  ["appointment", "granted", "walk-in", "waiting"]);
forms.add("appointment form");
const pendingForm = forms.add("walk-in form");
assert.equal(pendingForm.status, "waiting");

agenda.add({ at: agenda.time + 1, data: "appointment completes" });
const serviceEnd = agenda.next({ until: 10 })!;
trace.add({ at: serviceEnd.at, value: serviceEnd.data });
desks.release(appointment);
assert.equal(walkIn.status, "granted");
assert.equal(forms.take(), "appointment form");
assert.equal(pendingForm.status, "stored");
assert.equal(forms.take(), "walk-in form");
completed.set(true);
assert.equal(waitingForCompletion.status, "satisfied");
assert.deepEqual(trace.read().map(sample => [sample.at, sample.value]),
  [[2, "walk-in"], [2, "appointment"], [3, "appointment completes"]]);
assert.equal(agenda.time, 3);
assert.equal(world.tick.value, 0);
