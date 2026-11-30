export type GeneratedCodeFile = {
  path: string;
  content: string;
  language?: string;
};

export type GeneratedCodeAction = {
  id: string;
  type: 'chatbot-header' | 'chatbot-footer' | 'shell' | 'file';
  filePath?: string;
  content: string;
};
