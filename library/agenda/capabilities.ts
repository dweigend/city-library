export type IssueId = () => string;
export type RetainParticipant = (value: unknown) => () => void;
export type ClonePayload = (value: unknown, options?: { preserveDeletedReferences?: boolean }) => unknown;
