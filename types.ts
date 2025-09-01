export enum GenerationStatus {
  IDLE = 'IDLE',
  GENERATING = 'GENERATING',
  DONE = 'DONE',
  ERROR = 'ERROR',
}

export interface VideoHistoryItem {
  id: string;
  url: string;
  prompt: string;
}
