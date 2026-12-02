import { bindAgenda, type Agenda as CoreAgenda } from "../agenda/agenda.ts";
import { bindEventTrace, type EventTrace as CoreEventTrace } from "../agenda/event-trace.ts";
import { bindResource, type Resource as CoreResource } from "../agenda/resource.ts";
import { bindServiceQueue, type ServiceQueue as CoreServiceQueue } from "../agenda/service-queue.ts";
import { bindSignal, type Signal as CoreSignal } from "../agenda/signal.ts";
import { bindStore, type Store as CoreStore } from "../agenda/store.ts";
import { issueId, registerFramework } from "./lifecycle.ts";
import { retainParticipant } from "./participation.ts";
import { cloneSupported } from "./state.ts";

export type Agenda<E = unknown> = CoreAgenda<E>;
export type EventTrace<T> = CoreEventTrace<T>;
export type Resource<T> = CoreResource<T>;
export type ServiceQueue<T> = CoreServiceQueue<T>;
export type Signal<T> = CoreSignal<T>;
export type Store<T> = CoreStore<T>;

export type { Event, EventHandle } from "../agenda/agenda.ts";
export type { TraceEvent } from "../agenda/event-trace.ts";
export type { ResourceRequest, ResourceStatus } from "../agenda/resource.ts";
export type { QueueHandle, QueuePolicy } from "../agenda/service-queue.ts";
export type { WaitRequest, WaitStatus } from "../agenda/signal.ts";
export type { StoreAddition, StoreRequest, StoreAdditionStatus, StoreRequestStatus } from "../agenda/store.ts";

export const Agenda = /*#__PURE__*/ bindAgenda(issueId, agenda => registerFramework(agenda, "agenda"), cloneSupported);
export const EventTrace = /*#__PURE__*/ bindEventTrace(cloneSupported);
export const Resource = /*#__PURE__*/ bindResource(issueId, retainParticipant);
export const ServiceQueue = /*#__PURE__*/ bindServiceQueue(issueId, retainParticipant);
export const Signal = /*#__PURE__*/ bindSignal(issueId);
export const Store = /*#__PURE__*/ bindStore(issueId, retainParticipant);
