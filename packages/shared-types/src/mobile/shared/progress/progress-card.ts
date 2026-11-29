type StageState = 'running' | 'done' | 'error';

export type StageCard = {
  id: string;
  title: string;
  description: string;
  state: StageState;
  icon: {
    ios: string;
    android: string;
    web: string;
  };
};
