/** draft: written by the agent or being edited; validated by the PO; synced to Jira. */
export type StoryStatus = "draft" | "validated" | "synced";

export interface UserStory {
  id: string;
  evolutionId: string;
  personaId: string | null;
  personaName: string;
  /** The whole story, as written by the agent, then edited by the product owner. */
  body: string;
  /** Written from requests that give a solution without the need: to check with customers. */
  hypothesis: boolean;
  status: StoryStatus;
  poEdited: boolean;
  position: number;
  model: string | null;
  createdAt: string;
}

export type WritingStatus = "pending" | "running" | "ready" | "failed";

/** Where the agent is for an evolution. */
export interface WritingJob {
  evolutionId: string;
  status: WritingStatus;
  error: string | null;
  updatedAt: string;
}
