export interface PlaygroundChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export type PlaygroundBackendMode = 'project' | 'legacy';
